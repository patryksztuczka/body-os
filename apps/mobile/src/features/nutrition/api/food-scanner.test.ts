import { assert, describe, it } from "@effect/vitest";
import { Effect, Option } from "effect";

import { barcodeReadOf, foodScannerFrom, textFrameOf, textReadOf } from "./food-scanner.ts";
import type { CameraPermission, FoodScannerNativeModule } from "./food-scanner.ts";

const NoCamera = () => null;

const nativeWith = (
  permission: CameraPermission,
  answer: CameraPermission,
  supported: boolean,
  asked: Array<string>,
): FoodScannerNativeModule => ({
  cameraPermission: () => permission,
  requestCameraPermission: () => {
    asked.push("camera");

    return Promise.resolve(answer);
  },
  isSupported: () => Promise.resolve(supported),
});

const accessWith = (native: FoodScannerNativeModule | null) =>
  foodScannerFrom(native, NoCamera).access;

describe("foodScannerFrom", () => {
  it.effect("says the scanner is unsupported in a build without the module", () =>
    Effect.gen(function* () {
      assert.strictEqual(yield* accessWith(null), "unsupported");
    }),
  );

  it.effect("asks for the camera the first time and scans once the User allows it", () =>
    Effect.gen(function* () {
      const asked: Array<string> = [];

      assert.strictEqual(
        yield* accessWith(nativeWith("undetermined", "granted", true, asked)),
        "ready",
      );
      assert.deepStrictEqual(asked, ["camera"]);
    }),
  );

  it.effect("does not ask again after the User said no", () =>
    Effect.gen(function* () {
      const asked: Array<string> = [];

      assert.strictEqual(yield* accessWith(nativeWith("denied", "granted", true, asked)), "denied");
      assert.strictEqual(
        yield* accessWith(nativeWith("undetermined", "denied", true, asked)),
        "denied",
      );
      assert.strictEqual(
        yield* accessWith(nativeWith("restricted", "granted", true, asked)),
        "denied",
      );
      assert.deepStrictEqual(asked, ["camera"]);
    }),
  );

  it.effect("says the scanner is unsupported on a device without a scanning camera", () =>
    Effect.gen(function* () {
      assert.strictEqual(
        yield* accessWith(nativeWith("granted", "granted", false, [])),
        "unsupported",
      );
    }),
  );
});

describe("barcodeReadOf", () => {
  it("reads what the native view sends and drops the rest", () => {
    assert.deepStrictEqual(
      barcodeReadOf({ payload: "5900820000165", symbology: "ean13" }),
      Option.some({ payload: "5900820000165", symbology: "ean13" }),
    );
    assert.deepStrictEqual(
      barcodeReadOf({ payload: "5900820000165", symbology: "qr" }),
      Option.none(),
    );
  });
});

describe("textReadOf", () => {
  it("turns what the native view recognised into lines of words with their boxes", () => {
    const read = textReadOf({
      at: 1250,
      lines: [{ words: [{ text: "Białko", x: 0.1, y: 0.4, width: 0.2, height: 0.03 }] }],
    });

    assert.deepStrictEqual(
      Option.map(read, textFrameOf),
      Option.some({
        at: 1250,
        lines: [{ words: [{ text: "Białko", box: { x: 0.1, y: 0.4, width: 0.2, height: 0.03 } }] }],
      }),
    );
    assert.deepStrictEqual(
      textReadOf({ at: 1250, lines: [{ words: [{ text: 7 }] }] }),
      Option.none(),
    );
  });
});
