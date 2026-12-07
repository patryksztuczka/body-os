import { Effect, Schema } from "effect";
import type { ComponentType } from "react";

import type { ScannedBarcode } from "../barcode.ts";

export type CameraPermission = "granted" | "denied" | "restricted" | "undetermined";

export type ScannerAccess = "ready" | "denied" | "unsupported";

export type ScannerMode = "barcode";

export interface FoodScannerNativeModule {
  readonly isSupported: () => Promise<boolean>;
  readonly cameraPermission: () => CameraPermission;
  readonly requestCameraPermission: () => Promise<CameraPermission>;
}

export type ScannerCameraProps = {
  readonly mode: ScannerMode;
  readonly scanning: boolean;
  readonly torch: boolean;
  readonly onBarcode: (scanned: ScannedBarcode) => void;
  readonly testID: string;
};

export type FoodScanner = {
  readonly access: Effect.Effect<ScannerAccess>;
  readonly Camera: ComponentType<ScannerCameraProps>;
};

const NoCamera = (): null => null;

export const unavailableFoodScanner: FoodScanner = {
  access: Effect.succeed("unsupported"),
  Camera: NoCamera,
};

const BarcodeRead = Schema.Struct({
  payload: Schema.String,
  symbology: Schema.Literals(["ean13", "ean8", "upce"]),
});

export const barcodeReadOf = Schema.decodeUnknownOption(BarcodeRead);

export const foodScannerFrom = (
  native: FoodScannerNativeModule | null,
  Camera: ComponentType<ScannerCameraProps>,
): FoodScanner =>
  native === null
    ? unavailableFoodScanner
    : {
        access: Effect.gen(function* () {
          const current = native.cameraPermission();

          const permission =
            current === "undetermined"
              ? yield* Effect.promise(() => native.requestCameraPermission())
              : current;

          if (permission !== "granted") return "denied";

          return (yield* Effect.promise(() => native.isSupported())) ? "ready" : "unsupported";
        }),
        Camera,
      };
