import {
  ATTRIBUTION,
  Barcode,
  Brand,
  ProductName,
} from "@body-os/domain/nutrition/catalog-product";
import { Calories, Grams, NutritionValues } from "@body-os/domain/nutrition/nutrition-values";
import type { NutritionBasis } from "@body-os/domain/nutrition/nutrition-values";
import { Amount } from "@body-os/domain/nutrition/serving";
import { DateTime, Option, Result, Schema, SchemaTransformation } from "effect";

import type { CatalogProductRecord } from "./catalog.store.ts";

export const POLAND = "en:poland";

export type CatalogImportSkip =
  | "notSoldInPoland"
  | "withoutCalories"
  | "withoutMacronutrients"
  | "withoutName"
  | "invalidBarcode"
  | "unreadable";

const Unusable = Schema.Unknown.pipe(
  Schema.decodeTo(
    Schema.Null,
    SchemaTransformation.transform<null, unknown>({ decode: () => null, encode: () => null }),
  ),
);

const lenient = <S extends Schema.Top & { readonly DecodingServices: never }>(schema: S) =>
  Schema.optional(Schema.Union([schema, Unusable]));

const NumericString = Schema.String.check(Schema.isPattern(/^\s*-?\d+(\.\d+)?\s*$/));

const OffNumber = Schema.Union([
  Schema.Finite,
  NumericString.pipe(Schema.decodeTo(Schema.FiniteFromString)),
]);

const OffNutrient = Schema.Struct({
  value: lenient(OffNumber),
  unit: lenient(Schema.String),
  source: lenient(Schema.String),
});

const nutrientKeys = {
  calories: "energy-kcal",
  protein: "proteins",
  carbohydrates: "carbohydrates",
  fat: "fat",
  sugars: "sugars",
  saturatedFat: "saturated-fat",
  fibre: "fiber",
  salt: "salt",
} as const;

type NutrientField = keyof typeof nutrientKeys;

const OffNutrients = Schema.Struct({
  "energy-kcal": lenient(OffNutrient),
  proteins: lenient(OffNutrient),
  carbohydrates: lenient(OffNutrient),
  fat: lenient(OffNutrient),
  sugars: lenient(OffNutrient),
  "saturated-fat": lenient(OffNutrient),
  fiber: lenient(OffNutrient),
  salt: lenient(OffNutrient),
});

const OffNutriments = Schema.Struct({
  "energy-kcal_100g": lenient(OffNumber),
  proteins_100g: lenient(OffNumber),
  carbohydrates_100g: lenient(OffNumber),
  fat_100g: lenient(OffNumber),
  sugars_100g: lenient(OffNumber),
  "saturated-fat_100g": lenient(OffNumber),
  fiber_100g: lenient(OffNumber),
  salt_100g: lenient(OffNumber),
});

const OffProduct = Schema.Struct({
  code: Schema.String,
  product_name_pl: lenient(Schema.String),
  product_name_en: lenient(Schema.String),
  product_name: lenient(Schema.String),
  brands: lenient(Schema.String),
  product_quantity: lenient(OffNumber),
  product_quantity_unit: lenient(Schema.String),
  serving_quantity: lenient(OffNumber),
  serving_quantity_unit: lenient(Schema.String),
  countries_tags: lenient(Schema.Array(Schema.String)),
  unique_scans_n: lenient(OffNumber),
  last_modified_t: lenient(OffNumber),
  nutriments: lenient(OffNutriments),
  nutrition: lenient(
    Schema.Struct({
      aggregated_set: lenient(
        Schema.Struct({
          per: lenient(Schema.String),
          preparation: lenient(Schema.String),
          nutrients: lenient(OffNutrients),
        }),
      ),
    }),
  ),
});

type OffProduct = typeof OffProduct.Type;

const OffProductLine = Schema.fromJsonString(OffProduct);

const decodeLine = Schema.decodeUnknownResult(OffProductLine);

const isBarcode = Schema.is(Barcode);

const isProductName = Schema.is(ProductName);

const isBrand = Schema.is(Brand);

const isCalories = Schema.is(Calories);

const isGrams = Schema.is(Grams);

const isAmount = Schema.is(Amount);

const round = (value: number, decimals: number) => {
  const factor = 10 ** decimals;

  return Math.round(value * factor) / factor;
};

const present = <A>(value: A | null | undefined): Option.Option<A> => Option.fromNullishOr(value);

const productName = (product: OffProduct) =>
  [product.product_name_pl, product.product_name_en, product.product_name]
    .map((name) => (name ?? "").replace(/\s+/g, " ").trim())
    .find((name) => name.length > 0);

const firstBrand = (brands: string | null | undefined): Brand | null => {
  const brand = (brands ?? "").split(",")[0]?.trim() ?? "";

  return isBrand(brand) ? brand : null;
};

type NutrientValues = { readonly [Field in NutrientField]: Option.Option<number> };

interface Nutrition {
  readonly basis: NutritionBasis;
  readonly values: NutrientValues;
}

const perBasis = (per: string | null | undefined): Option.Option<NutritionBasis> => {
  if (per === "100g") {
    return Option.some("g");
  }

  return per === "100ml" ? Option.some("ml") : Option.none();
};

const nutrientValues = (valueOf: (field: NutrientField) => Option.Option<number>) => ({
  calories: valueOf("calories"),
  protein: valueOf("protein"),
  carbohydrates: valueOf("carbohydrates"),
  fat: valueOf("fat"),
  sugars: valueOf("sugars"),
  saturatedFat: valueOf("saturatedFat"),
  fibre: valueOf("fibre"),
  salt: valueOf("salt"),
});

const nutritionFromAggregatedSet = (product: OffProduct): Option.Option<Nutrition> =>
  Option.gen(function* () {
    const set = yield* present(product.nutrition?.aggregated_set);
    const basis = yield* perBasis(set.per);
    const preparation = set.preparation ?? "as_sold";

    if (preparation !== "as_sold") {
      return yield* Option.none();
    }

    const nutrients = set.nutrients ?? {};

    const valueOf = (field: NutrientField): Option.Option<number> =>
      present(nutrients[nutrientKeys[field]]).pipe(
        Option.filter(
          (nutrient) =>
            nutrient.source !== "estimate" &&
            nutrient.unit === (field === "calories" ? "kcal" : "g"),
        ),
        Option.flatMap((nutrient) => present(nutrient.value)),
      );

    return { basis, values: nutrientValues(valueOf) };
  });

const nutritionFromNutriments = (product: OffProduct): Option.Option<Nutrition> =>
  present(product.nutriments).pipe(
    Option.map((nutriments) => {
      const valuesByField: NutrientValues = {
        calories: present(nutriments["energy-kcal_100g"]),
        protein: present(nutriments.proteins_100g),
        carbohydrates: present(nutriments.carbohydrates_100g),
        fat: present(nutriments.fat_100g),
        sugars: present(nutriments.sugars_100g),
        saturatedFat: present(nutriments["saturated-fat_100g"]),
        fibre: present(nutriments.fiber_100g),
        salt: present(nutriments.salt_100g),
      };

      return {
        basis: product.product_quantity_unit === "ml" ? "ml" : "g",
        values: valuesByField,
      };
    }),
  );

const grams = (value: Option.Option<number>) =>
  value.pipe(
    Option.map((amount) => round(amount, 2)),
    Option.filter(isGrams),
  );

const nutritionValuesOf = (
  values: NutrientValues,
): Result.Result<NutritionValues, CatalogImportSkip> => {
  const calories = values.calories.pipe(
    Option.map((amount) => round(amount, 1)),
    Option.filter(isCalories),
  );

  if (Option.isNone(calories)) {
    return Result.fail("withoutCalories");
  }

  const protein = grams(values.protein);
  const carbohydrates = grams(values.carbohydrates);
  const fat = grams(values.fat);

  if (Option.isNone(protein) || Option.isNone(carbohydrates) || Option.isNone(fat)) {
    return Result.fail("withoutMacronutrients");
  }

  return Result.succeed(
    new NutritionValues({
      calories: calories.value,
      protein: protein.value,
      carbohydrates: carbohydrates.value,
      fat: fat.value,
      sugars: Option.getOrNull(grams(values.sugars)),
      saturatedFat: Option.getOrNull(grams(values.saturatedFat)),
      fibre: Option.getOrNull(grams(values.fibre)),
      salt: Option.getOrNull(grams(values.salt)),
    }),
  );
};

const amountIn = (
  basis: NutritionBasis,
  amount: number | null | undefined,
  unit: string | null | undefined,
): number | null =>
  present(amount).pipe(
    Option.filter(() => unit === basis),
    Option.map((value) => round(value, 1)),
    Option.filter(isAmount),
    Option.getOrNull,
  );

const lastModifiedAt = (seconds: number | null | undefined): DateTime.Utc | null =>
  present(seconds).pipe(
    Option.flatMap((value) => DateTime.make(value * 1000)),
    Option.getOrNull,
  );

const uniqueScans = (scans: number | null | undefined) =>
  present(scans).pipe(
    Option.filter((value) => Number.isInteger(value) && value >= 0),
    Option.getOrElse(() => 0),
  );

export const toCatalogProductRecord = (
  product: OffProduct,
): Result.Result<CatalogProductRecord, CatalogImportSkip> => {
  if (!(product.countries_tags ?? []).includes(POLAND)) {
    return Result.fail("notSoldInPoland");
  }

  const nutrition = Option.orElse(nutritionFromAggregatedSet(product), () =>
    nutritionFromNutriments(product),
  );

  if (Option.isNone(nutrition)) {
    return Result.fail("withoutCalories");
  }

  const { basis, values } = nutrition.value;
  const nutritionValues = nutritionValuesOf(values);

  if (Result.isFailure(nutritionValues)) {
    return Result.fail(nutritionValues.failure);
  }

  const name = productName(product);

  if (name === undefined || !isProductName(name)) {
    return Result.fail("withoutName");
  }

  if (!isBarcode(product.code)) {
    return Result.fail("invalidBarcode");
  }

  return Result.succeed({
    barcode: product.code,
    name,
    brand: firstBrand(product.brands),
    nutritionBasis: basis,
    nutritionValues: nutritionValues.success,
    packageAmount: amountIn(basis, product.product_quantity, product.product_quantity_unit),
    servingAmount: amountIn(basis, product.serving_quantity, product.serving_quantity_unit),
    uniqueScans: uniqueScans(product.unique_scans_n),
    lastModifiedAt: lastModifiedAt(product.last_modified_t),
    verified: false,
    attribution: ATTRIBUTION,
    sourceId: null,
    aliases: "",
    servings: [],
  });
};

export const readOpenFoodFactsLine = (
  line: string,
): Result.Result<CatalogProductRecord, CatalogImportSkip> => {
  if (!line.includes(`"${POLAND}"`)) {
    return Result.fail("notSoldInPoland");
  }

  return Result.match(decodeLine(line), {
    onFailure: () => Result.fail("unreadable"),
    onSuccess: toCatalogProductRecord,
  });
};
