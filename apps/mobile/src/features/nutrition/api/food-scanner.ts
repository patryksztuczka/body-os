import { Effect, Schema } from "effect";
import type { ComponentType } from "react";

import type { ScannedBarcode } from "../barcode.ts";
import type { TextLine } from "../label-parser.ts";

export type CameraPermission = "granted" | "denied" | "restricted" | "undetermined";

export type ScannerAccess = "ready" | "denied" | "unsupported";

export type ScannerMode = "barcode" | "label";

export type TextFrame = { readonly lines: ReadonlyArray<TextLine>; readonly at: number };

export interface FoodScannerNativeModule {
  readonly isSupported: () => Promise<boolean>;
  readonly cameraPermission: () => CameraPermission;
  readonly requestCameraPermission: () => Promise<CameraPermission>;
}

export type ScannerCameraProps = {
  readonly mode: ScannerMode;
  readonly scanning: boolean;
  readonly torch: boolean;
  readonly onBarcode?: (scanned: ScannedBarcode) => void;
  readonly onText?: (frame: TextFrame) => void;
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

const WordRead = Schema.Struct({
  text: Schema.String,
  x: Schema.Finite,
  y: Schema.Finite,
  width: Schema.Finite,
  height: Schema.Finite,
});

const TextRead = Schema.Struct({
  lines: Schema.Array(Schema.Struct({ words: Schema.Array(WordRead) })),
  at: Schema.Finite,
});

export const textReadOf = Schema.decodeUnknownOption(TextRead);

export const textFrameOf = (read: typeof TextRead.Type): TextFrame => ({
  at: read.at,
  lines: read.lines.map(({ words }) => ({
    words: words.map(({ text, x, y, width, height }) => ({ text, box: { x, y, width, height } })),
  })),
});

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
