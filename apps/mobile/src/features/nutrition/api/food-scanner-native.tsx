import { Option } from "effect";
import { requireNativeView, requireOptionalNativeModule } from "expo";
import { StyleSheet } from "react-native";
import type { StyleProp, ViewStyle } from "react-native";

import { barcodeReadOf, foodScannerFrom, textFrameOf, textReadOf } from "./food-scanner.ts";
import type { FoodScannerNativeModule, ScannerCameraProps, ScannerMode } from "./food-scanner.ts";

type NativeCameraProps = {
  readonly mode: ScannerMode;
  readonly scanning: boolean;
  readonly torch: boolean;
  readonly onBarcode: (event: { readonly nativeEvent: unknown }) => void;
  readonly onText: (event: { readonly nativeEvent: unknown }) => void;
  readonly style: StyleProp<ViewStyle>;
  readonly testID: string;
};

const native = requireOptionalNativeModule<FoodScannerNativeModule>("FoodScanner");

const NativeCamera =
  native === null ? undefined : requireNativeView<NativeCameraProps>("FoodScanner");

const Camera = ({ onBarcode, onText, ...props }: ScannerCameraProps) =>
  NativeCamera === undefined ? null : (
    <NativeCamera
      {...props}
      style={StyleSheet.absoluteFill}
      onBarcode={({ nativeEvent }) =>
        Option.map(barcodeReadOf(nativeEvent), (read) => onBarcode?.(read))
      }
      onText={({ nativeEvent }) =>
        Option.map(textReadOf(nativeEvent), (read) => onText?.(textFrameOf(read)))
      }
    />
  );

export const nativeFoodScanner = foodScannerFrom(native, Camera);
