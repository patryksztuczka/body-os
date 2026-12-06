import type { ExpoConfig } from "expo/config";

export type AppVariant = "development" | "preview" | "production";

interface Variant {
  readonly name: string;
  readonly identifier: string;
  readonly scheme: string;
}

export const VARIANTS: Readonly<Record<AppVariant, Variant>> = {
  development: {
    name: "body-os (dev)",
    identifier: "com.bodyos.app.dev",
    scheme: "body-os-dev",
  },
  preview: {
    name: "body-os (preview)",
    identifier: "com.bodyos.app.preview",
    scheme: "body-os-preview",
  },
  production: {
    name: "body-os",
    identifier: "com.bodyos.app",
    scheme: "body-os",
  },
};

export const appVariant = (value: string | undefined): AppVariant => {
  if (value === undefined || value === "production") return "production";

  if (value === "development" || value === "preview") return value;

  throw new Error(
    `APP_VARIANT must be development, preview or production, got "${value}". Leave it unset for production.`,
  );
};

const WHITE = "#ffffff";

const HEALTH_SHARE_USAGE =
  "body-os czyta wagę, którą Mi Fitness zapisuje w Apple Health, i liczy z niej trend wagi.";

export const appConfig = (variant: AppVariant, apiUrl: string | undefined): ExpoConfig => {
  const { name, identifier, scheme } = VARIANTS[variant];

  return {
    name,
    slug: "body-os",
    scheme,
    version: "0.1.0",
    platforms: ["ios", "android"],
    orientation: "portrait",
    userInterfaceStyle: "light",
    icon: "./assets/icon.png",
    runtimeVersion: { policy: "fingerprint" },
    updates: { checkAutomatically: "ON_LOAD", fallbackToCacheTimeout: 0 },
    ios: {
      bundleIdentifier: identifier,
      supportsTablet: true,
      infoPlist: {
        ITSAppUsesNonExemptEncryption: false,
        NSHealthShareUsageDescription: HEALTH_SHARE_USAGE,
      },
      entitlements: {
        "com.apple.developer.healthkit": true,
        "com.apple.developer.healthkit.access": [],
      },
    },
    android: {
      package: identifier,
      adaptiveIcon: { foregroundImage: "./assets/adaptive-icon.png", backgroundColor: WHITE },
    },
    plugins: [
      "expo-secure-store",
      [
        "expo-splash-screen",
        { image: "./assets/splash-icon.png", imageWidth: 200, backgroundColor: WHITE },
      ],
    ],
    extra: { appVariant: variant, apiUrl: apiUrl ?? null },
  };
};

process.env["EXPO_NO_TYPESCRIPT_SETUP"] = "1";

export default appConfig(
  appVariant(process.env["APP_VARIANT"]),
  process.env["EXPO_PUBLIC_API_URL"],
);
