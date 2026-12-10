export {
  authenticateWithGarminSso,
  connectGarminAccount,
  DEFAULT_GARMIN_CONNECT_API_BASE_URL,
  DEFAULT_GARMIN_SSO_BASE_URL,
  exchangeOAuth2Token,
  exchangePreauthorizedOAuth1,
} from "./garmin-auth.ts";

export type { GarminAuthError, GarminAuthOptions, GarminLoginCredentials } from "./garmin-auth.ts";

export { GarminConnect } from "./garmin-connect.ts";

export type { GarminConnectApi } from "./garmin-connect.ts";

export {
  GarminCredentials,
  GarminOAuth1Token,
  GarminOAuth2Token,
  isOAuth2TokenExpired,
} from "./garmin-credentials.ts";

export {
  computeNightWindowMetrics,
  computePayloadHash,
  GarminActivityListPayload,
  GarminActivityPayload,
  GarminDailySummaryPayload,
  GarminHrvPayload,
  GarminSleepDataPayload,
  normalizeActivity,
  normalizeDailyTelemetry,
} from "./garmin-payloads.ts";

export { GarminTelemetryProvider } from "./garmin-telemetry-provider.ts";

export type { GarminProviderOptions } from "./garmin-client.ts";

export { GarminWorkoutSyncProvider } from "./garmin-workout-sync-provider.ts";

export { buildOAuth1AuthorizationHeader, buildOAuth1BaseString, percentEncode } from "./oauth1.ts";

export type { OAuth1SignInput } from "./oauth1.ts";

export {
  CURRENT_KEY_VERSION,
  decryptGarminCredentials,
  encryptGarminCredentials,
} from "./token-cipher.ts";

export type { EncryptedPayload } from "./token-cipher.ts";
