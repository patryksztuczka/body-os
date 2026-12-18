import type { ExpoConfig } from "expo/config";

export type AppVariant = "development" | "preview" | "production";

interface Variant {
  readonly name: string;
  readonly identifier: string;
  readonly scheme: string;
}

export const VARIANTS: Readonly<Record<AppVariant, Variant>> = {
  development: {
    name: "BodyOS (dev)",
    identifier: "com.patryksztuczka.bodyos.dev",
    scheme: "body-os-dev",
  },
  preview: {
    name: "BodyOS (preview)",
    identifier: "com.patryksztuczka.bodyos.preview",
    scheme: "body-os-preview",
  },
  production: {
    name: "BodyOS",
    identifier: "com.patryksztuczka.bodyos",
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

const EAS_PROJECT_ID = "da163f14-0f99-4393-a97c-5b7893d1f06f";

const HAZE = "#6E82C8";

const HAZE_DEEP = "#5A6FB5";

const HEALTH_UPDATE_USAGE = "BodyOS nie zapisuje niczego w Apple Health, tylko czyta z niego wagę.";

const HEALTH_SHARE_USAGE =
  "BodyOS czyta wagę, którą Mi Fitness zapisuje w Apple Health, i liczy z niej trend wagi.";

const CAMERA_USAGE =
  "BodyOS czyta aparatem kod kreskowy z opakowania, żeby od razu znaleźć produkt. Obraz zostaje w telefonie.";

export const appConfig = (variant: AppVariant, apiUrl: string | undefined): ExpoConfig => {
  const { name, identifier, scheme } = VARIANTS[variant];

  return {
    name,
    slug: "body-os",
    owner: "patsztuczka",
    scheme,
    version: "0.1.0",
    platforms: ["ios", "android"],
    orientation: "portrait",
    userInterfaceStyle: "light",
    icon: "./assets/icon.png",
    runtimeVersion: { policy: "fingerprint" },
    updates: {
      url: `https://u.expo.dev/${EAS_PROJECT_ID}`,
      checkAutomatically: "ON_LOAD",
      fallbackToCacheTimeout: 0,
    },
    ios: {
      bundleIdentifier: identifier,
      supportsTablet: true,
      infoPlist: {
        ITSAppUsesNonExemptEncryption: false,
        NSHealthShareUsageDescription: HEALTH_SHARE_USAGE,
        NSHealthUpdateUsageDescription: HEALTH_UPDATE_USAGE,
        NSCameraUsageDescription: CAMERA_USAGE,
      },
      entitlements: {
        "com.apple.developer.healthkit": true,
        "com.apple.developer.healthkit.access": [],
      },
    },
    android: {
      package: identifier,
      adaptiveIcon: {
        foregroundImage: "./assets/adaptive-icon.png",
        backgroundImage: "./assets/adaptive-icon-background.png",
        monochromeImage: "./assets/adaptive-icon.png",
        backgroundColor: HAZE_DEEP,
      },
    },
    plugins: [
      "expo-secure-store",
      [
        "expo-splash-screen",
        {
          backgroundColor: HAZE,
          ios: {
            image: "./assets/splash.png",
            enableFullScreenImage_legacy: true,
            resizeMode: "cover",
          },
          android: { image: "./assets/splash-icon.png", imageWidth: 132 },
        },
      ],
    ],
    extra: { appVariant: variant, apiUrl: apiUrl ?? null, eas: { projectId: EAS_PROJECT_ID } },
  };
};

process.env["EXPO_NO_TYPESCRIPT_SETUP"] = "1";

export default appConfig(
  appVariant(process.env["APP_VARIANT"]),
  process.env["EXPO_PUBLIC_API_URL"],
);
