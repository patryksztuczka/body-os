import { TelemetryCredentialError } from "@body-os/core/telemetry";
import type { UserId } from "@body-os/domain/identity/user";
import type { TelemetryProviderKind } from "@body-os/domain/telemetry/telemetry";
import { Effect, Redacted, Schema } from "effect";

import { base64ToBytes, bytesToBase64 } from "./base64.ts";
import { GarminCredentials } from "./garmin-credentials.ts";

const AES_GCM_IV_BYTES = 12;

const MIN_ENCRYPTION_KEY_LENGTH = 16;

export const CURRENT_KEY_VERSION = 1;

const textEncoder = new TextEncoder();

const textDecoder = new TextDecoder();

const GarminCredentialsJson = Schema.fromJsonString(GarminCredentials);

const encodeCredentialsJson = Schema.encodeEffect(GarminCredentialsJson);

const decodeCredentialsJson = Schema.decodeUnknownEffect(GarminCredentialsJson);

export interface EncryptedPayload {
  readonly encryptedCredentials: string;
  readonly encryptionIv: string;
  readonly keyVersion: number;
}

const buildAad = (userId: UserId, provider: TelemetryProviderKind): Uint8Array<ArrayBuffer> =>
  textEncoder.encode(`${userId}:${provider}`);

const deriveAesGcmKey = (
  secret: Redacted.Redacted<string>,
  usage: "encrypt" | "decrypt",
): Effect.Effect<CryptoKey, TelemetryCredentialError> =>
  Effect.gen(function* () {
    const rawSecret = Redacted.value(secret);

    if (rawSecret.length < MIN_ENCRYPTION_KEY_LENGTH) {
      return yield* new TelemetryCredentialError({
        provider: "garmin",
        reason: `Encryption key must be at least ${MIN_ENCRYPTION_KEY_LENGTH} characters`,
        cause: "short-key",
      });
    }

    return yield* Effect.tryPromise({
      try: async () => {
        const digest = await globalThis.crypto.subtle.digest(
          "SHA-256",
          textEncoder.encode(rawSecret),
        );

        return await globalThis.crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, [
          usage,
        ]);
      },
      catch: (cause) =>
        new TelemetryCredentialError({
          provider: "garmin",
          reason: "Failed to derive AES-GCM encryption key",
          cause,
        }),
    });
  });

const randomIv = (): Effect.Effect<Uint8Array<ArrayBuffer>> =>
  Effect.sync(() => {
    const iv = new Uint8Array(new ArrayBuffer(AES_GCM_IV_BYTES));
    globalThis.crypto.getRandomValues(iv);

    return iv;
  });

export const encryptGarminCredentials = (
  credentials: GarminCredentials,
  encryptionKey: Redacted.Redacted<string>,
  userId: UserId,
  provider: TelemetryProviderKind = "garmin",
  explicitIv?: Uint8Array<ArrayBuffer>,
): Effect.Effect<EncryptedPayload, TelemetryCredentialError> =>
  Effect.gen(function* () {
    const plaintext = yield* encodeCredentialsJson(credentials).pipe(
      Effect.mapError(
        (cause) =>
          new TelemetryCredentialError({
            provider,
            reason: "Failed to serialize Garmin credentials",
            cause,
          }),
      ),
    );

    const key = yield* deriveAesGcmKey(encryptionKey, "encrypt");
    const iv = explicitIv ?? (yield* randomIv());
    const additionalData = buildAad(userId, provider);

    const ciphertext = yield* Effect.tryPromise({
      try: async () => {
        const encrypted = await globalThis.crypto.subtle.encrypt(
          { name: "AES-GCM", iv, additionalData },
          key,
          textEncoder.encode(plaintext),
        );

        return new Uint8Array(encrypted);
      },
      catch: (cause) =>
        new TelemetryCredentialError({
          provider,
          reason: "Failed to encrypt Garmin credentials",
          cause,
        }),
    });

    return {
      encryptedCredentials: bytesToBase64(ciphertext),
      encryptionIv: bytesToBase64(iv),
      keyVersion: CURRENT_KEY_VERSION,
    };
  });

export const decryptGarminCredentials = (
  encryptedCredentials: string,
  encryptionIv: string,
  encryptionKey: Redacted.Redacted<string>,
  userId: UserId,
  provider: TelemetryProviderKind = "garmin",
): Effect.Effect<GarminCredentials, TelemetryCredentialError> =>
  Effect.gen(function* () {
    const ciphertextRaw = base64ToBytes(encryptedCredentials);
    const ivRaw = base64ToBytes(encryptionIv);

    if (ciphertextRaw === null || ivRaw === null || ivRaw.length !== AES_GCM_IV_BYTES) {
      return yield* new TelemetryCredentialError({
        provider,
        reason: "Malformed base64 ciphertext or IV",
        cause: "malformed-base64",
      });
    }

    const ciphertext = new Uint8Array(new ArrayBuffer(ciphertextRaw.length));
    ciphertext.set(ciphertextRaw);

    const iv = new Uint8Array(new ArrayBuffer(ivRaw.length));
    iv.set(ivRaw);

    const key = yield* deriveAesGcmKey(encryptionKey, "decrypt");
    const additionalData = buildAad(userId, provider);

    const plaintext = yield* Effect.tryPromise({
      try: async () => {
        const decrypted = await globalThis.crypto.subtle.decrypt(
          { name: "AES-GCM", iv, additionalData },
          key,
          ciphertext,
        );

        return textDecoder.decode(decrypted);
      },
      catch: (cause) =>
        new TelemetryCredentialError({
          provider,
          reason: "Failed to decrypt Garmin credentials",
          cause,
        }),
    });

    return yield* decodeCredentialsJson(plaintext).pipe(
      Effect.mapError(
        (cause) =>
          new TelemetryCredentialError({
            provider,
            reason: "Decrypted Garmin credentials failed schema validation",
            cause,
          }),
      ),
    );
  });
