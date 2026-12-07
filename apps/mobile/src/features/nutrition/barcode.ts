import { Barcode } from "@body-os/domain/nutrition/catalog-product";
import { Option, Result } from "effect";

export const BARCODE_LENGTH = 13;

const EAN_8 = 8;

const UPC_A = 12;

export type BarcodeSymbology = "ean13" | "ean8" | "upce";

export type ScannedBarcode = {
  readonly payload: string;
  readonly symbology: BarcodeSymbology;
};

export type BarcodeRefusal = "incomplete" | "checkDigit";

export const barcodeDigits = (text: string): string =>
  text.replace(/\D/g, "").slice(0, BARCODE_LENGTH);

const checkDigitOf = (body: string): number => {
  const sum = body
    .split("")
    .reverse()
    .reduce((total, digit, index) => total + Number(digit) * (index % 2 === 0 ? 3 : 1), 0);

  return (10 - (sum % 10)) % 10;
};

const hasCheckDigit = (digits: string): boolean =>
  checkDigitOf(digits.slice(0, -1)) === Number(digits.charAt(digits.length - 1));

const upcAOf = (upcE: string): Option.Option<string> => {
  if (upcE.length !== EAN_8 || (upcE[0] !== "0" && upcE[0] !== "1")) return Option.none();

  const [system = "", x1 = "", x2 = "", x3 = "", x4 = "", x5 = "", x6 = "", check = ""] = upcE;

  const body =
    x6 === "0" || x6 === "1" || x6 === "2"
      ? `${x1}${x2}${x6}0000${x3}${x4}${x5}`
      : x6 === "3"
        ? `${x1}${x2}${x3}00000${x4}${x5}`
        : x6 === "4"
          ? `${x1}${x2}${x3}${x4}00000${x5}`
          : `${x1}${x2}${x3}${x4}${x5}0000${x6}`;

  const upcA = `${system}${body}${check}`;

  return hasCheckDigit(upcA) ? Option.some(upcA) : Option.none();
};

export const typedBarcode = (digits: string): Result.Result<Barcode, BarcodeRefusal> => {
  if (!/^\d+$/.test(digits)) return Result.fail("incomplete");

  if (digits.length === BARCODE_LENGTH || digits.length === UPC_A) {
    return hasCheckDigit(digits) ? Result.succeed(Barcode.make(digits)) : Result.fail("checkDigit");
  }

  if (digits.length !== EAN_8) return Result.fail("incomplete");

  if (hasCheckDigit(digits)) return Result.succeed(Barcode.make(digits));

  return Option.match(upcAOf(digits), {
    onNone: () => Result.fail("checkDigit"),
    onSome: (upcA) => Result.succeed(Barcode.make(upcA)),
  });
};

export const scannedBarcode = ({ payload, symbology }: ScannedBarcode): Option.Option<Barcode> => {
  if (symbology === "upce") return Option.map(upcAOf(payload), (upcA) => Barcode.make(upcA));

  return Result.getSuccess(typedBarcode(payload));
};
