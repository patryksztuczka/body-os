import { ProviderConnectionStore, TelemetryCredentialError } from "@body-os/core/telemetry";
import type { EncryptedProviderConnection } from "@body-os/core/telemetry";
import type { UserId } from "@body-os/domain/identity/user";
import {
  TelemetryProviderAuthError,
  TelemetryProviderRateLimitedError,
  TelemetryProviderUnavailableError,
} from "@body-os/domain/telemetry/telemetry.errors";
import { DateTime, Duration, Effect, Redacted, Schema } from "effect";
import { Cookies, HttpClient, HttpClientRequest } from "effect/http";
import type { HttpClientResponse } from "effect/http";

import type {
  GarminCredentials,
  GarminOAuth1Token,
  GarminOAuth2Token,
} from "./garmin-credentials.ts";
import { buildOAuth1AuthorizationHeader } from "./oauth1.ts";
import { encryptGarminCredentials } from "./token-cipher.ts";

export const DEFAULT_GARMIN_SSO_BASE_URL = new URL("https://sso.garmin.com");

export const DEFAULT_GARMIN_CONNECT_API_BASE_URL = new URL("https://connectapi.garmin.com");

const DEFAULT_AUTH_TIMEOUT: Duration.Input = "15 seconds";

export const GARMIN_USER_AGENT = "com.garmin.android.apps.connectmobile";

const CSRF_TOKEN_PATTERN = /name="_csrf"\s+value="([^"]+)"/;

const SERVICE_TICKET_PATTERN = /ticket=(ST-[A-Za-z0-9-]+)/;

const MFA_INDICATOR_PATTERN = /name="mfa-code"|MFA Required|Enter verification code/i;

const OAuth2ResponseSchema = Schema.Struct({
  scope: Schema.optional(Schema.String),
  jti: Schema.optional(Schema.String),
  token_type: Schema.NonEmptyString,
  access_token: Schema.NonEmptyString,
  refresh_token: Schema.NonEmptyString,
  expires_in: Schema.Finite,
  refresh_token_expires_in: Schema.optional(Schema.NullOr(Schema.Finite)),
});

export interface GarminAuthOptions {
  readonly consumerKey: string;
  readonly consumerSecret: Redacted.Redacted<string>;
  readonly encryptionKey: Redacted.Redacted<string>;
  readonly ssoBaseUrl?: URL | undefined;
  readonly connectApiBaseUrl?: URL | undefined;
  readonly requestTimeout?: Duration.Input | undefined;
}

export interface GarminLoginCredentials {
  readonly email: string;
  readonly password: Redacted.Redacted<string>;
  readonly mfaCode?:
    | Effect.Effect<Redacted.Redacted<string>, TelemetryProviderAuthError>
    | undefined;
}

export type GarminAuthError =
  | TelemetryProviderAuthError
  | TelemetryProviderRateLimitedError
  | TelemetryProviderUnavailableError
  | TelemetryCredentialError;

export const parseRetryAfterSeconds = (
  response: HttpClientResponse.HttpClientResponse,
): number | null => {
  const raw = response.headers["retry-after"];

  if (raw === undefined) return null;

  const parsed = Number(raw);

  return Number.isInteger(parsed) && parsed >= 0 ? parsed : null;
};

const withCookies = (
  request: HttpClientRequest.HttpClientRequest,
  cookies: Cookies.Cookies,
): HttpClientRequest.HttpClientRequest => {
  const header = Cookies.toCookieHeader(cookies);

  return header.length > 0 ? HttpClientRequest.setHeader(request, "Cookie", header) : request;
};

const postSsoForm = (
  client: HttpClient.HttpClient,
  url: URL,
  referer: URL,
  form: URLSearchParams,
  cookies: Cookies.Cookies,
  operation: string,
  timeout: Duration.Input,
): Effect.Effect<
  { readonly html: string; readonly cookies: Cookies.Cookies },
  TelemetryProviderAuthError | TelemetryProviderRateLimitedError | TelemetryProviderUnavailableError
> =>
  Effect.gen(function* () {
    const request = HttpClientRequest.post(url).pipe(
      HttpClientRequest.setHeaders({
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": GARMIN_USER_AGENT,
        Referer: referer.toString(),
      }),
      HttpClientRequest.bodyText(form.toString(), "application/x-www-form-urlencoded"),
      (request) => withCookies(request, cookies),
    );

    const response = yield* executeWithTimeout(client, request, operation, timeout);

    yield* ensureOkStatus(response, operation);

    const html = yield* readResponseText(response, operation);

    return { html, cookies: Cookies.merge(cookies, response.cookies) };
  });

const submitMfaCode = (
  client: HttpClient.HttpClient,
  mfaPage: { readonly html: string; readonly cookies: Cookies.Cookies },
  mfaCode: Effect.Effect<Redacted.Redacted<string>, TelemetryProviderAuthError>,
  options: { readonly ssoBaseUrl: URL; readonly signinUrl: URL; readonly timeout: Duration.Input },
): Effect.Effect<
  string,
  TelemetryProviderAuthError | TelemetryProviderRateLimitedError | TelemetryProviderUnavailableError
> =>
  Effect.gen(function* () {
    const csrfToken = CSRF_TOKEN_PATTERN.exec(mfaPage.html)?.[1];

    if (csrfToken === undefined) {
      return yield* new TelemetryProviderAuthError({
        provider: "garmin",
        reason: "Garmin MFA page did not include a CSRF token",
      });
    }

    const code = yield* mfaCode;
    const verifyUrl = new URL("/sso/verifyMFA/loginEnterMfaCode", options.ssoBaseUrl);
    verifyUrl.search = options.signinUrl.search;

    const form = new URLSearchParams();
    form.set("mfa-code", Redacted.value(code).trim());
    form.set("embed", "true");
    form.set("_csrf", csrfToken);
    form.set("fromPage", "setupEnterMfaCode");

    const verified = yield* postSsoForm(
      client,
      verifyUrl,
      options.signinUrl,
      form,
      mfaPage.cookies,
      "garminSsoVerifyMfa",
      options.timeout,
    );

    if (!SERVICE_TICKET_PATTERN.test(verified.html) && MFA_INDICATOR_PATTERN.test(verified.html)) {
      return yield* new TelemetryProviderAuthError({
        provider: "garmin",
        reason: "Garmin rejected the MFA verification code",
      });
    }

    return verified.html;
  });

export const executeWithTimeout = (
  client: HttpClient.HttpClient,
  request: HttpClientRequest.HttpClientRequest,
  operation: string,
  timeout: Duration.Input,
): Effect.Effect<HttpClientResponse.HttpClientResponse, TelemetryProviderUnavailableError> =>
  client.execute(request).pipe(
    Effect.timeout(timeout),
    Effect.mapError(
      (error) =>
        new TelemetryProviderUnavailableError({
          provider: "garmin",
          operation,
          reason: error.message,
        }),
    ),
  );

export const readResponseText = (
  response: HttpClientResponse.HttpClientResponse,
  operation: string,
): Effect.Effect<string, TelemetryProviderUnavailableError> =>
  response.text.pipe(
    Effect.mapError(
      (error) =>
        new TelemetryProviderUnavailableError({
          provider: "garmin",
          operation,
          reason: error.message,
        }),
    ),
  );

const ensureOkStatus = (
  response: HttpClientResponse.HttpClientResponse,
  operation: string,
): Effect.Effect<
  void,
  TelemetryProviderAuthError | TelemetryProviderRateLimitedError | TelemetryProviderUnavailableError
> => {
  if (response.status >= 200 && response.status < 300) return Effect.void;

  if (response.status === 401 || response.status === 403) {
    return Effect.fail(
      new TelemetryProviderAuthError({
        provider: "garmin",
        reason: `${operation} rejected with HTTP ${response.status}`,
      }),
    );
  }

  if (response.status === 429) {
    return Effect.fail(
      new TelemetryProviderRateLimitedError({
        provider: "garmin",
        retryAfterSeconds: parseRetryAfterSeconds(response),
      }),
    );
  }

  return Effect.fail(
    new TelemetryProviderUnavailableError({
      provider: "garmin",
      operation,
      reason: `HTTP ${response.status}`,
    }),
  );
};

export const exchangePreauthorizedOAuth1 = (
  client: HttpClient.HttpClient,
  ticket: string,
  options: {
    readonly consumerKey: string;
    readonly consumerSecret: Redacted.Redacted<string>;
    readonly ssoBaseUrl: URL;
    readonly connectApiBaseUrl: URL;
    readonly requestTimeout: Duration.Input;
  },
): Effect.Effect<GarminOAuth1Token, GarminAuthError> =>
  Effect.gen(function* () {
    const loginUrl = new URL("/sso/embed", options.ssoBaseUrl).toString();
    const url = new URL("/oauth-service/oauth/preauthorized", options.connectApiBaseUrl);

    url.searchParams.set("ticket", ticket);
    url.searchParams.set("login-url", loginUrl);
    url.searchParams.set("accepts-mfa-tokens", "true");

    const authorization = yield* buildOAuth1AuthorizationHeader({
      method: "GET",
      url,
      consumerKey: options.consumerKey,
      consumerSecret: options.consumerSecret,
    });

    const request = HttpClientRequest.get(url).pipe(
      HttpClientRequest.setHeaders({
        Authorization: authorization,
        "User-Agent": GARMIN_USER_AGENT,
      }),
    );

    const response = yield* executeWithTimeout(
      client,
      request,
      "exchangePreauthorizedOAuth1",
      options.requestTimeout,
    );

    yield* ensureOkStatus(response, "exchangePreauthorizedOAuth1");

    const body = yield* readResponseText(response, "exchangePreauthorizedOAuth1");
    const params = new URLSearchParams(body);
    const oauthToken = params.get("oauth_token");
    const oauthTokenSecret = params.get("oauth_token_secret");

    if (
      oauthToken === null ||
      oauthToken.length === 0 ||
      oauthTokenSecret === null ||
      oauthTokenSecret.length === 0
    ) {
      return yield* new TelemetryProviderAuthError({
        provider: "garmin",
        reason: "Garmin preauthorized OAuth1 response did not include token credentials",
      });
    }

    return {
      oauthToken,
      oauthTokenSecret,
      mfaToken: params.get("mfa_token"),
      mfaExpirationTimestamp: params.get("mfa_expiration_timestamp"),
    };
  });

export const exchangeOAuth2Token = (
  client: HttpClient.HttpClient,
  oauth1: GarminOAuth1Token,
  options: {
    readonly consumerKey: string;
    readonly consumerSecret: Redacted.Redacted<string>;
    readonly connectApiBaseUrl: URL;
    readonly requestTimeout: Duration.Input;
  },
): Effect.Effect<GarminOAuth2Token, GarminAuthError> =>
  Effect.gen(function* () {
    const url = new URL("/oauth-service/oauth/exchange/user/2.0", options.connectApiBaseUrl);

    const bodyParams: ReadonlyArray<readonly [string, string]> =
      oauth1.mfaToken !== null && oauth1.mfaToken.length > 0
        ? [["mfa_token", oauth1.mfaToken]]
        : [];

    const authorization = yield* buildOAuth1AuthorizationHeader({
      method: "POST",
      url,
      consumerKey: options.consumerKey,
      consumerSecret: options.consumerSecret,
      token: oauth1.oauthToken,
      tokenSecret: Redacted.make(oauth1.oauthTokenSecret),
      bodyParams,
    });

    const formBody = new URLSearchParams();

    for (const [key, value] of bodyParams) {
      formBody.set(key, value);
    }

    const request = HttpClientRequest.post(url).pipe(
      HttpClientRequest.setHeaders({
        Authorization: authorization,
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": GARMIN_USER_AGENT,
      }),
      HttpClientRequest.bodyText(formBody.toString(), "application/x-www-form-urlencoded"),
    );

    const response = yield* executeWithTimeout(
      client,
      request,
      "exchangeOAuth2Token",
      options.requestTimeout,
    );

    yield* ensureOkStatus(response, "exchangeOAuth2Token");

    const text = yield* readResponseText(response, "exchangeOAuth2Token");

    const decoded = yield* Schema.decodeEffect(Schema.fromJsonString(OAuth2ResponseSchema))(
      text,
    ).pipe(
      Effect.mapError(
        (cause) =>
          new TelemetryCredentialError({
            provider: "garmin",
            reason: "Failed to decode Garmin OAuth2 token exchange response",
            cause,
          }),
      ),
    );

    const now = yield* DateTime.now;
    const expiresAt = DateTime.add(now, { seconds: Math.max(0, Math.floor(decoded.expires_in)) });

    const refreshTokenExpiresAt =
      decoded.refresh_token_expires_in !== undefined && decoded.refresh_token_expires_in !== null
        ? DateTime.add(now, { seconds: Math.max(0, Math.floor(decoded.refresh_token_expires_in)) })
        : null;

    return {
      scope: decoded.scope ?? "",
      jti: decoded.jti ?? "",
      tokenType: decoded.token_type,
      accessToken: decoded.access_token,
      refreshToken: decoded.refresh_token,
      expiresAt,
      refreshTokenExpiresAt,
    };
  });

export const authenticateWithGarminSso = (
  client: HttpClient.HttpClient,
  login: GarminLoginCredentials,
  options: GarminAuthOptions,
): Effect.Effect<GarminCredentials, GarminAuthError> =>
  Effect.gen(function* () {
    const ssoBaseUrl = options.ssoBaseUrl ?? DEFAULT_GARMIN_SSO_BASE_URL;
    const connectApiBaseUrl = options.connectApiBaseUrl ?? DEFAULT_GARMIN_CONNECT_API_BASE_URL;
    const requestTimeout = options.requestTimeout ?? DEFAULT_AUTH_TIMEOUT;
    const embedUrl = new URL("/sso/embed", ssoBaseUrl).toString();

    const signinUrl = new URL("/sso/signin", ssoBaseUrl);
    signinUrl.searchParams.set("id", "gauth-widget");
    signinUrl.searchParams.set("embedWidget", "true");
    signinUrl.searchParams.set("gauthHost", embedUrl);
    signinUrl.searchParams.set("service", embedUrl);
    signinUrl.searchParams.set("source", embedUrl);
    signinUrl.searchParams.set("redirectAfterAccountLoginUrl", embedUrl);
    signinUrl.searchParams.set("redirectAfterAccountCreationUrl", embedUrl);

    const getRequest = HttpClientRequest.get(signinUrl).pipe(
      HttpClientRequest.setHeaders({
        "User-Agent": GARMIN_USER_AGENT,
        Referer: embedUrl,
      }),
    );

    const getResponse = yield* executeWithTimeout(
      client,
      getRequest,
      "garminSsoSigninPage",
      requestTimeout,
    );

    yield* ensureOkStatus(getResponse, "garminSsoSigninPage");

    const signinHtml = yield* readResponseText(getResponse, "garminSsoSigninPage");
    const csrfMatch = CSRF_TOKEN_PATTERN.exec(signinHtml);
    const csrfToken = csrfMatch?.[1];

    if (csrfToken === undefined) {
      return yield* new TelemetryProviderAuthError({
        provider: "garmin",
        reason: "Garmin SSO sign-in page did not include a CSRF token",
      });
    }

    const form = new URLSearchParams();
    form.set("username", login.email);
    form.set("password", Redacted.value(login.password));
    form.set("embed", "true");
    form.set("_csrf", csrfToken);

    const submitted = yield* postSsoForm(
      client,
      signinUrl,
      signinUrl,
      form,
      getResponse.cookies,
      "garminSsoSubmit",
      requestTimeout,
    );

    const mfaRequired = MFA_INDICATOR_PATTERN.test(submitted.html);

    if (mfaRequired && login.mfaCode === undefined) {
      return yield* new TelemetryProviderAuthError({
        provider: "garmin",
        reason: "Garmin account requires MFA verification",
      });
    }

    const postHtml =
      mfaRequired && login.mfaCode !== undefined
        ? yield* submitMfaCode(client, submitted, login.mfaCode, {
            ssoBaseUrl,
            signinUrl,
            timeout: requestTimeout,
          })
        : submitted.html;

    const ticketMatch = SERVICE_TICKET_PATTERN.exec(postHtml);
    const ticket = ticketMatch?.[1];

    if (ticket === undefined) {
      return yield* new TelemetryProviderAuthError({
        provider: "garmin",
        reason: "Garmin SSO sign-in did not issue a service ticket",
      });
    }

    const oauth1 = yield* exchangePreauthorizedOAuth1(client, ticket, {
      consumerKey: options.consumerKey,
      consumerSecret: options.consumerSecret,
      ssoBaseUrl,
      connectApiBaseUrl,
      requestTimeout,
    });

    const oauth2 = yield* exchangeOAuth2Token(client, oauth1, {
      consumerKey: options.consumerKey,
      consumerSecret: options.consumerSecret,
      connectApiBaseUrl,
      requestTimeout,
    });

    return { oauth1, oauth2 };
  });

export const connectGarminAccount = (
  userId: UserId,
  login: GarminLoginCredentials,
  options: GarminAuthOptions,
): Effect.Effect<
  EncryptedProviderConnection,
  GarminAuthError | import("@body-os/core/telemetry").TelemetryStorageError,
  HttpClient.HttpClient | ProviderConnectionStore
> =>
  Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient;
    const connectionStore = yield* ProviderConnectionStore;
    const credentials = yield* authenticateWithGarminSso(client, login, options);

    const encrypted = yield* encryptGarminCredentials(
      credentials,
      options.encryptionKey,
      userId,
      "garmin",
    );

    const now = yield* DateTime.now;

    return yield* connectionStore.upsert({
      userId,
      provider: "garmin",
      encryptedCredentials: encrypted.encryptedCredentials,
      encryptionIv: encrypted.encryptionIv,
      keyVersion: encrypted.keyVersion,
      status: "active",
      expiresAt: credentials.oauth2.expiresAt,
      now,
    });
  });
