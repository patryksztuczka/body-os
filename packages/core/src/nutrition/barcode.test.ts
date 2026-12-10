import { Barcode, CatalogSlug } from "@body-os/domain/nutrition/catalog-product";
import { assert, describe, it } from "@effect/vitest";

import { barcodeCandidates } from "./barcode.ts";

describe("barcodeCandidates", () => {
  it("also tries a UPC-A with the leading zero Open Food Facts stores it with", () => {
    assert.deepStrictEqual<ReadonlyArray<string>>(barcodeCandidates(Barcode.make("012345678905")), [
      "012345678905",
      "0012345678905",
    ]);
  });

  it("also tries an EAN-13 that starts with zero as the UPC-A it encodes", () => {
    assert.deepStrictEqual<ReadonlyArray<string>>(
      barcodeCandidates(Barcode.make("0012345678905")),
      ["0012345678905", "012345678905"],
    );
  });

  it("tries a Polish EAN-13 and an EAN-8 as they are", () => {
    assert.deepStrictEqual<ReadonlyArray<string>>(
      barcodeCandidates(Barcode.make("5900820000165")),
      ["5900820000165"],
    );
    assert.deepStrictEqual<ReadonlyArray<string>>(barcodeCandidates(Barcode.make("96385074")), [
      "96385074",
    ]);
  });

  it("leaves a CatalogSlug untouched even when it has 12 or 13 characters", () => {
    assert.deepStrictEqual<ReadonlyArray<string>>(
      barcodeCandidates(CatalogSlug.make("chleb-graham")),
      ["chleb-graham"],
    );
    assert.deepStrictEqual<ReadonlyArray<string>>(
      barcodeCandidates(CatalogSlug.make("cebula-zolta1")),
      ["cebula-zolta1"],
    );
  });
});
