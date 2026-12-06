import { DateTime, Schema } from "effect";

export const GarminOAuth1Token = Schema.Struct({
  oauthToken: Schema.NonEmptyString,
  oauthTokenSecret: Schema.NonEmptyString,
  mfaToken: Schema.NullOr(Schema.String),
  mfaExpirationTimestamp: Schema.NullOr(Schema.String),
});

export type GarminOAuth1Token = typeof GarminOAuth1Token.Type;

export const GarminOAuth2Token = Schema.Struct({
  scope: Schema.String,
  jti: Schema.String,
  tokenType: Schema.NonEmptyString,
  accessToken: Schema.NonEmptyString,
  refreshToken: Schema.NonEmptyString,
  expiresAt: Schema.DateTimeUtcFromString,
  refreshTokenExpiresAt: Schema.NullOr(Schema.DateTimeUtcFromString),
});

export type GarminOAuth2Token = typeof GarminOAuth2Token.Type;

export const GarminCredentials = Schema.Struct({
  oauth1: GarminOAuth1Token,
  oauth2: GarminOAuth2Token,
});

export type GarminCredentials = typeof GarminCredentials.Type;

const DEFAULT_EXPIRY_SKEW_SECONDS = 60;

export const isOAuth2TokenExpired = (
  credentials: GarminCredentials,
  now: DateTime.Utc,
  skewSeconds: number = DEFAULT_EXPIRY_SKEW_SECONDS,
): boolean => {
  const threshold = DateTime.add(now, { seconds: skewSeconds });

  return credentials.oauth2.expiresAt.epochMilliseconds <= threshold.epochMilliseconds;
};
