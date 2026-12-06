import { Barcode } from "@body-os/domain/nutrition/catalog-product";
import type { Array as Arr } from "effect";

const UPC_A_LENGTH = 12;

const EAN_13_LENGTH = 13;

export const barcodeCandidates = (barcode: Barcode): Arr.NonEmptyReadonlyArray<Barcode> => {
  if (barcode.length === UPC_A_LENGTH) {
    return [barcode, Barcode.make(`0${barcode}`)];
  }

  if (barcode.length === EAN_13_LENGTH && barcode.startsWith("0")) {
    return [barcode, Barcode.make(barcode.slice(1))];
  }

  return [barcode];
};
