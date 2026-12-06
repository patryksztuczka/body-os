import { UserId } from "@body-os/domain/identity/user";
import { assert, describe, it } from "@effect/vitest";
import { DateTime, Effect, Redacted } from "effect";

import type { GarminCredentials } from "./garmin-credentials.ts";
import { decryptGarminCredentials, encryptGarminCredentials } from "./token-cipher.ts";

const alice = UserId.make("user-alice");

const bob = UserId.make("user-bob");

const strongKey = Redacted.make("telemetry-test-encryption-key-256-bit-secret");

const wrongKey = Redacted.make("another-completely-different-256-bit-secret");

const sampleCredentials: GarminCredentials = {
  oauth1: {
    oauthToken: "oauth1-token-abc",
    oauthTokenSecret: "oauth1-secret-xyz",
    mfaToken: null,
    mfaExpirationTimestamp: null,
  },
  oauth2: {
    scope: "CONNECT_READ",
    jti: "jti-123",
    tokenType: "Bearer",
    accessToken: "oauth2-access-token-secret",
    refreshToken: "oauth2-refresh-token-secret",
    expiresAt: DateTime.makeUnsafe("2026-11-10T12:00:00.000Z"),
    refreshTokenExpiresAt: DateTime.makeUnsafe("2026-12-10T12:00:00.000Z"),
  },
};

describe("token-cipher (Web Crypto AES-256-GCM)", () => {
  it.effect("round-trips Garmin credentials with fresh IVs per encryption", () =>
    Effect.gen(function* () {
      const first = yield* encryptGarminCredentials(sampleCredentials, strongKey, alice);
      const second = yield* encryptGarminCredentials(sampleCredentials, strongKey, alice);

      assert.notStrictEqual(first.encryptionIv, second.encryptionIv);
      assert.notStrictEqual(first.encryptedCredentials, second.encryptedCredentials);
      assert.notInclude(first.encryptedCredentials, "oauth2-access-token-secret");

      const decrypted = yield* decryptGarminCredentials(
        first.encryptedCredentials,
        first.encryptionIv,
        strongKey,
        alice,
      );

      assert.strictEqual(decrypted.oauth1.oauthToken, sampleCredentials.oauth1.oauthToken);
      assert.strictEqual(decrypted.oauth2.accessToken, sampleCredentials.oauth2.accessToken);
      assert.isTrue(
        DateTime.Equivalence(decrypted.oauth2.expiresAt, sampleCredentials.oauth2.expiresAt),
      );
    }),
  );

  it.effect("refuses decryption with a wrong key", () =>
    Effect.gen(function* () {
      const encrypted = yield* encryptGarminCredentials(sampleCredentials, strongKey, alice);

      const error = yield* decryptGarminCredentials(
        encrypted.encryptedCredentials,
        encrypted.encryptionIv,
        wrongKey,
        alice,
      ).pipe(Effect.flip);

      assert.strictEqual(error._tag, "TelemetryCredentialError");
    }),
  );

  it.effect("refuses decryption when AAD userId does not match", () =>
    Effect.gen(function* () {
      const encrypted = yield* encryptGarminCredentials(sampleCredentials, strongKey, alice);

      const error = yield* decryptGarminCredentials(
        encrypted.encryptedCredentials,
        encrypted.encryptionIv,
        strongKey,
        bob,
      ).pipe(Effect.flip);

      assert.strictEqual(error._tag, "TelemetryCredentialError");
    }),
  );

  it.effect("refuses tampered ciphertext and short keys", () =>
    Effect.gen(function* () {
      const encrypted = yield* encryptGarminCredentials(sampleCredentials, strongKey, alice);
      const tampered = `${encrypted.encryptedCredentials.slice(0, -4)}AAAA`;

      const tamperError = yield* decryptGarminCredentials(
        tampered,
        encrypted.encryptionIv,
        strongKey,
        alice,
      ).pipe(Effect.flip);

      const shortKeyError = yield* encryptGarminCredentials(
        sampleCredentials,
        Redacted.make("too-short"),
        alice,
      ).pipe(Effect.flip);

      assert.strictEqual(tamperError._tag, "TelemetryCredentialError");
      assert.strictEqual(shortKeyError._tag, "TelemetryCredentialError");
    }),
  );
});
