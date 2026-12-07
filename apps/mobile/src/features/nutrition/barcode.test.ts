import { Option, Result } from "effect";
import { describe, expect, it } from "vite-plus/test";

import { barcodeDigits, scannedBarcode, typedBarcode } from "./barcode.ts";

describe("barcodeDigits", () => {
  it("keeps only digits, at most thirteen", () => {
    expect(barcodeDigits("5 900820-000165")).toBe("5900820000165");
    expect(barcodeDigits("59008200001659999")).toBe("5900820000165");
  });
});

describe("typedBarcode", () => {
  it.each([
    ["an EAN-13", "5900820000165", "5900820000165"],
    ["the EAN-8 of a Polish twaróg", "20858063", "20858063"],
    ["a UPC-A", "036000291452", "036000291452"],
    ["an EAN-8", "96385074", "96385074"],
    ["a UPC-E, as its UPC-A", "01234531", "012300000451"],
    ["eight digits that read as both EAN-8 and UPC-E, as EAN-8", "01234565", "01234565"],
  ])("accepts %s", (_, typed, barcode) => {
    expect(Result.getSuccess(typedBarcode(typed))).toStrictEqual(Option.some(barcode));
  });

  it.each([
    ["a code still being typed", "5900820", "incomplete"],
    ["a code between the lengths", "5900820000", "incomplete"],
    ["an EAN-13 with a wrong last digit", "5900820000166", "checkDigit"],
    ["a UPC-A with a wrong last digit", "036000291453", "checkDigit"],
    ["eight digits that are neither EAN-8 nor UPC-E", "96385075", "checkDigit"],
    ["nothing", "", "incomplete"],
  ])("refuses %s", (_, typed, refusal) => {
    expect(typedBarcode(typed)).toStrictEqual(Result.fail(refusal));
  });
});

describe("scannedBarcode", () => {
  it("takes an EAN-13 and an EAN-8 as read", () => {
    expect(scannedBarcode({ payload: "5900820000165", symbology: "ean13" })).toStrictEqual(
      Option.some("5900820000165"),
    );
    expect(scannedBarcode({ payload: "96385074", symbology: "ean8" })).toStrictEqual(
      Option.some("96385074"),
    );
  });

  it.each([
    ["0", "01234505", "012000003455"],
    ["3", "01234531", "012300000451"],
    ["4", "01234543", "012340000053"],
    ["5 to 9", "01234565", "012345000065"],
  ])("expands a UPC-E ending in %s into the UPC-A the catalog stores", (_, upcE, upcA) => {
    expect(scannedBarcode({ payload: upcE, symbology: "upce" })).toStrictEqual(Option.some(upcA));
  });

  it("drops a read whose check digit does not match", () => {
    expect(scannedBarcode({ payload: "5900820000166", symbology: "ean13" })).toStrictEqual(
      Option.none(),
    );
    expect(scannedBarcode({ payload: "01234566", symbology: "upce" })).toStrictEqual(Option.none());
  });
});
