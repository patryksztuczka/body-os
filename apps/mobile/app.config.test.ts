import { describe, expect, it } from "vite-plus/test";

import { appConfig, appVariant } from "./app.config.ts";

describe("appVariant", () => {
  it("defaults to production", () => {
    expect(appVariant(undefined)).toBe("production");
  });

  it("refuses a name it does not know", () => {
    expect(() => appVariant("prod")).toThrow(
      "APP_VARIANT must be development, preview or production",
    );
  });
});

describe("appConfig", () => {
  it.each([
    ["development", "BodyOS (dev)", "com.patryksztuczka.bodyos.dev", "body-os-dev"],
    ["preview", "BodyOS (preview)", "com.patryksztuczka.bodyos.preview", "body-os-preview"],
    ["production", "BodyOS", "com.patryksztuczka.bodyos", "body-os"],
  ] as const)(
    "gives the %s variant its own name, identifiers and scheme",
    (variant, name, id, scheme) => {
      const config = appConfig(variant, "https://app.example.com");

      expect(config.name).toBe(name);
      expect(config.ios?.bundleIdentifier).toBe(id);
      expect(config.android?.package).toBe(id);
      expect(config.scheme).toBe(scheme);
      expect(config.extra).toStrictEqual({
        appVariant: variant,
        apiUrl: "https://app.example.com",
        eas: { projectId: "da163f14-0f99-4393-a97c-5b7893d1f06f" },
      });
    },
  );

  it("ships updates by native fingerprint", () => {
    expect(appConfig("production", undefined).runtimeVersion).toStrictEqual({
      policy: "fingerprint",
    });
  });

  it("fetches updates from its own EAS project", () => {
    expect(appConfig("production", undefined).updates?.url).toBe(
      "https://u.expo.dev/da163f14-0f99-4393-a97c-5b7893d1f06f",
    );
  });

  it("asks to read Apple Health, says it writes nothing there, and carries the HealthKit entitlement on iOS", () => {
    const { ios } = appConfig("development", undefined);

    expect(ios?.infoPlist?.["NSHealthShareUsageDescription"]).toContain("Apple Health");
    expect(ios?.infoPlist?.["NSHealthUpdateUsageDescription"]).toContain("nie zapisuje");
    expect(ios?.entitlements).toStrictEqual({
      "com.apple.developer.healthkit": true,
      "com.apple.developer.healthkit.access": [],
    });
  });

  it("says why it asks for the camera on iOS", () => {
    const { ios } = appConfig("production", undefined);

    expect(ios?.infoPlist?.["NSCameraUsageDescription"]).toContain("kod kreskowy");
  });
});
