import { assert, describe, it } from "@effect/vitest";

import { catalogServings } from "./catalog-product.ts";

describe("catalogServings", () => {
  it("offers the Open Food Facts serving first, so a product opens on one portion, then the package", () => {
    assert.deepStrictEqual(
      catalogServings(700, 30).map(({ name, amount }) => [name, amount]),
      [
        ["Porcja", 30],
        ["Opakowanie", 700],
      ],
    );
  });

  it("offers the package once when the serving is the whole package", () => {
    assert.deepStrictEqual(
      catalogServings(150, 150).map(({ name }) => name),
      ["Opakowanie"],
    );
  });

  it("offers only what Open Food Facts knows", () => {
    assert.deepStrictEqual(
      catalogServings(null, 25).map(({ name }) => name),
      ["Porcja"],
    );
    assert.deepStrictEqual(catalogServings(null, null), []);
  });
});
