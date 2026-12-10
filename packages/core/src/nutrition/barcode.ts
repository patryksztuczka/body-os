import { Barcode, isBarcode } from "@body-os/domain/nutrition/catalog-product";
import type { CatalogCode } from "@body-os/domain/nutrition/catalog-product";
import type { Array as Arr } from "effect";

const UPC_A_LENGTH = 12;

const EAN_13_LENGTH = 13;

export const barcodeCandidates = (code: CatalogCode): Arr.NonEmptyReadonlyArray<CatalogCode> => {
  if (!isBarcode(code)) {
    return [code];
  }

  if (code.length === UPC_A_LENGTH) {
    return [code, Barcode.make(`0${code}`)];
  }

  if (code.length === EAN_13_LENGTH && code.startsWith("0")) {
    return [code, Barcode.make(code.slice(1))];
  }

  return [code];
};
