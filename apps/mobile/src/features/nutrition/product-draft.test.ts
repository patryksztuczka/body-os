import { Barcode } from "@body-os/domain/nutrition/catalog-product";
import { NutritionValuesInconsistentError } from "@body-os/domain/nutrition/nutrition.errors";
import { Serving, ServingName } from "@body-os/domain/nutrition/serving";
import { Option, Result } from "effect";
import { describe, expect, it } from "vite-plus/test";

import {
  EXTRA_FIELDS,
  MAIN_FIELDS,
  DraftProblem,
  draftOf,
  fieldsOf,
  hasExtraProblem,
  inconsistencyOf,
  personalProductOf,
  ProductFormStart,
  withServing,
  withValue,
} from "./product-draft.ts";
import type { NutritionField, ProductDraft } from "./product-draft.ts";
import { productOf } from "./testing/food-in-memory.ts";

const scanned = draftOf(
  ProductFormStart.New({
    name: "",
    barcode: Barcode.make("5900820000165"),
    scanned: true,
    label: null,
  }),
);

const FIELDS: ReadonlyArray<NutritionField> = [...MAIN_FIELDS, ...EXTRA_FIELDS];

const typed = (draft: ProductDraft, values: Partial<Record<NutritionField, string>>) =>
  FIELDS.reduce<ProductDraft>((next, field) => {
    const text = values[field];

    return text === undefined ? next : withValue(next, field, text);
  }, draft);

const twarog = typed(
  { ...scanned, name: "  Twaróg półtłusty ", brand: "Piątnica" },
  { calories: "133", protein: "18", carbohydrates: "3,5", fat: "4", sugars: "3,5", salt: "0,1" },
);

const problemOf = (draft: ProductDraft) => Result.getFailure(personalProductOf(draft));

describe("draftOf", () => {
  it("starts a new product from a scanned Barcode with empty values", () => {
    expect(scanned.barcode).toBe("5900820000165");
    expect(scanned.basis).toBe("g");
    expect(Object.values(scanned.values).every((text) => text === "")).toBe(true);
    expect(scanned.fromLabel).toStrictEqual([]);
  });

  it("marks the values a label reading filled in", () => {
    const fromLabel = draftOf(
      ProductFormStart.New({
        name: "",
        barcode: null,
        scanned: false,
        label: { basis: "ml", values: { calories: 63, protein: 3.2, salt: 0.1 } },
      }),
    );

    expect(fromLabel.basis).toBe("ml");
    expect(fromLabel.values.protein).toBe("3,2");
    expect(fromLabel.fromLabel).toStrictEqual(["calories", "protein", "salt"]);
    expect(withValue(fromLabel, "protein", "3,4").fromLabel).toStrictEqual(["calories", "salt"]);
  });

  it("copies a Catalog Product to correct it", () => {
    const skyr = productOf({
      barcode: "4056489000017",
      name: "Skyr Natural",
      brand: "Milbona",
      kcalPer100: 63,
      proteinPer100: 11,
      servings: [{ name: "Kubek", amount: 150 }],
    });

    const draft = draftOf(ProductFormStart.Correct({ product: skyr }));

    expect([draft.name, draft.brand, draft.barcode]).toStrictEqual([
      "Skyr Natural",
      "Milbona",
      "4056489000017",
    ]);
    expect(draft.values.calories).toBe("63");
    expect(draft.values.sugars).toBe("");
    expect(draft.servings.map(({ name }) => name)).toStrictEqual(["Kubek"]);
  });

  it("leaves the barcode empty when starting from a slug-coded Catalog Product", () => {
    const apple = productOf({
      barcode: "jablko",
      name: "Jabłko",
      brand: null,
      kcalPer100: 52,
      proteinPer100: 0.3,
      servings: [],
      verified: true,
      attribution: "ANSES Ciqual 2025",
    });

    const draft = draftOf(ProductFormStart.Correct({ product: apple }));

    expect(draft.barcode).toBe("");
    expect(draft.brand).toBe("");
  });
});

describe("personalProductOf", () => {
  it("turns the typed values into a Personal Product with decimal commas", () => {
    const product = Result.getOrThrow(personalProductOf(twarog));

    expect(product.name).toBe("Twaróg półtłusty");
    expect(product.brand).toBe("Piątnica");
    expect(product.barcode).toBe("5900820000165");
    expect(product.nutritionValues.carbohydrates).toBe(3.5);
    expect(product.nutritionValues.fibre).toBeNull();
    expect(product.servings).toStrictEqual([]);
  });

  it("keeps the Servings added on the form, the last of one name winning", () => {
    const opakowanie = (amount: number) =>
      new Serving({ name: ServingName.make("Opakowanie"), amount });

    const draft = withServing(withServing(twarog, opakowanie(250)), opakowanie(200));

    expect(Result.getOrThrow(personalProductOf(draft)).servings).toStrictEqual([opakowanie(200)]);
  });

  it.each([
    ["a missing name", { ...twarog, name: " " }, DraftProblem.Name()],
    [
      "a Barcode with a wrong check digit",
      { ...twarog, barcode: "5900820000166" },
      DraftProblem.Barcode(),
    ],
    [
      "missing calories",
      typed(twarog, { calories: "" }),
      DraftProblem.Value({ field: "calories" }),
    ],
    ["fat above 100 g", typed(twarog, { fat: "120" }), DraftProblem.Value({ field: "fat" })],
    [
      "salt that is not a number",
      typed(twarog, { salt: "0,1g" }),
      DraftProblem.Value({ field: "salt" }),
    ],
  ])("refuses %s", (_, draft, problem) => {
    expect(problemOf(draft)).toStrictEqual(Option.some(problem));
  });

  it("runs the same Consistency Check as the api before saving", () => {
    const problem = problemOf(typed(twarog, { calories: "300" }));

    expect(problem).toStrictEqual(
      Option.some(DraftProblem.Inconsistent({ field: "calories", actual: 300, expected: 122 })),
    );
  });
});

describe("fieldsOf", () => {
  it("points at the rows to highlight", () => {
    expect(
      fieldsOf(DraftProblem.Inconsistent({ field: "macronutrients", actual: 120, expected: 100 })),
    ).toStrictEqual(["protein", "carbohydrates", "fat"]);

    const sugars = inconsistencyOf(
      new NutritionValuesInconsistentError({ field: "sugars", actual: 9, expected: 3.5 }),
    );

    expect(fieldsOf(sugars)).toStrictEqual(["sugars"]);
    expect(hasExtraProblem(sugars)).toBe(true);
    expect(hasExtraProblem(DraftProblem.Value({ field: "calories" }))).toBe(false);
    expect(fieldsOf(undefined)).toStrictEqual([]);
  });
});
