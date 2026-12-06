import { TelemetryCredentialError } from "@body-os/core/telemetry";
import { DateTime, Effect, Redacted } from "effect";

import { bytesToBase64, bytesToHex } from "./base64.ts";

const textEncoder = new TextEncoder();

export interface OAuth1SignInput {
  readonly method: "GET" | "POST";
  readonly url: URL;
  readonly consumerKey: string;
  readonly consumerSecret: Redacted.Redacted<string>;
  readonly token?: string | undefined;
  readonly tokenSecret?: Redacted.Redacted<string> | undefined;
  readonly bodyParams?: ReadonlyArray<readonly [string, string]> | undefined;
  readonly timestampSeconds?: number | undefined;
  readonly nonce?: string | undefined;
}

export const percentEncode = (value: string): string =>
  encodeURIComponent(value).replace(
    /[!'()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );

const generateNonce = (): Effect.Effect<string> =>
  Effect.sync(() => {
    const bytes = new Uint8Array(16);
    globalThis.crypto.getRandomValues(bytes);

    return bytesToHex(bytes);
  });

const hmacSha1Base64 = (
  keyMaterial: string,
  message: string,
): Effect.Effect<string, TelemetryCredentialError> =>
  Effect.tryPromise({
    try: async () => {
      const cryptoKey = await globalThis.crypto.subtle.importKey(
        "raw",
        textEncoder.encode(keyMaterial),
        { name: "HMAC", hash: "SHA-1" },
        false,
        ["sign"],
      );

      const signature = await globalThis.crypto.subtle.sign(
        "HMAC",
        cryptoKey,
        textEncoder.encode(message),
      );

      return bytesToBase64(new Uint8Array(signature));
    },
    catch: (cause) =>
      new TelemetryCredentialError({
        provider: "garmin",
        reason: "Failed to compute OAuth1 HMAC-SHA1 signature",
        cause,
      }),
  });

export const buildOAuth1BaseString = (
  method: "GET" | "POST",
  url: URL,
  parameters: ReadonlyArray<readonly [string, string]>,
): string => {
  const baseUrl = `${url.protocol}//${url.host}${url.pathname}`;

  const encodedParameters = parameters
    .map(([key, value]): readonly [string, string] => [percentEncode(key), percentEncode(value)])
    .toSorted(([leftKey, leftValue], [rightKey, rightValue]) =>
      leftKey === rightKey
        ? leftValue < rightValue
          ? -1
          : leftValue > rightValue
            ? 1
            : 0
        : leftKey < rightKey
          ? -1
          : 1,
    )
    .map(([key, value]) => `${key}=${value}`)
    .join("&");

  return `${method.toUpperCase()}&${percentEncode(baseUrl)}&${percentEncode(encodedParameters)}`;
};

export const buildOAuth1AuthorizationHeader = (
  input: OAuth1SignInput,
): Effect.Effect<string, TelemetryCredentialError> =>
  Effect.gen(function* () {
    const now = yield* DateTime.now;
    const timestamp = String(input.timestampSeconds ?? Math.floor(now.epochMilliseconds / 1000));
    const nonce = input.nonce ?? (yield* generateNonce());

    const oauthParams: Array<readonly [string, string]> = [
      ["oauth_consumer_key", input.consumerKey],
      ["oauth_nonce", nonce],
      ["oauth_signature_method", "HMAC-SHA1"],
      ["oauth_timestamp", timestamp],
      ["oauth_version", "1.0"],
    ];

    if (input.token !== undefined) {
      oauthParams.push(["oauth_token", input.token]);
    }

    const queryParams: Array<readonly [string, string]> = [];

    urlParamsInto(input.url.searchParams, queryParams);

    const allParams: ReadonlyArray<readonly [string, string]> = [
      ...oauthParams,
      ...queryParams,
      ...(input.bodyParams ?? []),
    ];

    const baseString = buildOAuth1BaseString(input.method, input.url, allParams);

    const signingKey = `${percentEncode(Redacted.value(input.consumerSecret))}&${percentEncode(
      input.tokenSecret !== undefined ? Redacted.value(input.tokenSecret) : "",
    )}`;

    const signature = yield* hmacSha1Base64(signingKey, baseString);

    const signatureEntry: readonly [string, string] = ["oauth_signature", signature];

    const headerEntries: ReadonlyArray<readonly [string, string]> = [
      ...oauthParams,
      signatureEntry,
    ].toSorted(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0));

    const headerValue = headerEntries
      .map(([key, value]) => `${percentEncode(key)}="${percentEncode(value)}"`)
      .join(", ");

    return `OAuth ${headerValue}`;
  });

const urlParamsInto = (
  searchParams: URLSearchParams,
  target: Array<readonly [string, string]>,
): void => {
  searchParams.forEach((value, key) => {
    target.push([key, value]);
  });
};
