import { assert, describe, it } from "@effect/vitest";

import { amountLabel } from "./amount-label.ts";
import { LoggedServing } from "./food-entry.ts";
import { ServingName } from "./serving.ts";

const serving = (name: string, count: number) =>
  new LoggedServing({ name: ServingName.make(name), count });

describe("amountLabel", () => {
  it("writes grams or millilitres alone when no Serving was picked", () => {
    assert.strictEqual(amountLabel(200, null, "g"), "200 g");
    assert.strictEqual(amountLabel(250, null, "ml"), "250 ml");
    assert.strictEqual(amountLabel(12.25, null, "g"), "12,3 g");
  });

  it("declines the Catalog's Servings like Polish does", () => {
    assert.strictEqual(amountLabel(200, serving("Opakowanie", 1), "g"), "1 opakowanie · 200 g");
    assert.strictEqual(amountLabel(300, serving("Opakowanie", 1.5), "g"), "1,5 opakowania · 300 g");
    assert.strictEqual(amountLabel(600, serving("Opakowanie", 3), "g"), "3 opakowania · 600 g");
    assert.strictEqual(amountLabel(1000, serving("Opakowanie", 5), "g"), "5 opakowań · 1000 g");
    assert.strictEqual(amountLabel(2400, serving("Opakowanie", 12), "g"), "12 opakowań · 2400 g");
    assert.strictEqual(amountLabel(660, serving("Porcja", 22), "g"), "22 porcje · 660 g");
    assert.strictEqual(amountLabel(15, serving("Porcja", 0.5), "g"), "0,5 porcji · 15 g");
  });

  it("counts a Serving the User named with a multiplication sign", () => {
    assert.strictEqual(amountLabel(80, serving("Kromka", 2), "g"), "2 × kromka · 80 g");
  });
});
