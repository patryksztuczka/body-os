import { Brand, isBarcode, ProductName } from "@body-os/domain/nutrition/catalog-product";
import type { Barcode, CatalogProduct } from "@body-os/domain/nutrition/catalog-product";
import { checkConsistency } from "@body-os/domain/nutrition/consistency-check";
import {
  CALORIES_MAX,
  GRAMS_MAX,
  NutritionValues,
} from "@body-os/domain/nutrition/nutrition-values";
import type { NutritionBasis } from "@body-os/domain/nutrition/nutrition-values";
import type {
  InconsistentField,
  NutritionValuesInconsistentError,
} from "@body-os/domain/nutrition/nutrition.errors";
import type {
  NewPersonalProduct,
  PersonalProduct,
} from "@body-os/domain/nutrition/personal-product";
import type { Serving } from "@body-os/domain/nutrition/serving";
import { Data, Option, Result, Schema } from "effect";

import { decimalText, parseDecimal } from "../../shared/decimal.ts";
import { typedBarcode } from "./barcode.ts";

export const MAIN_FIELDS = ["calories", "protein", "carbohydrates", "fat"] as const;

export const EXTRA_FIELDS = ["sugars", "salt", "fibre", "saturatedFat"] as const;

export type MainField = (typeof MAIN_FIELDS)[number];

export type ExtraField = (typeof EXTRA_FIELDS)[number];

export type NutritionField = MainField | ExtraField;

export type NutritionReading = Partial<Readonly<Record<NutritionField, number>>>;

export type LabelReading = {
  readonly basis: NutritionBasis;
  readonly values: NutritionReading;
};

export type ProductFormStart = Data.TaggedEnum<{
  New: {
    readonly name: string;
    readonly barcode: Barcode | null;
    readonly scanned: boolean;
    readonly label: LabelReading | null;
  };
  Correct: { readonly product: CatalogProduct };
  Edit: { readonly product: PersonalProduct };
}>;

export const ProductFormStart = Data.taggedEnum<ProductFormStart>();

export type ProductDraft = {
  readonly name: string;
  readonly brand: string;
  readonly barcode: string;
  readonly basis: NutritionBasis;
  readonly values: Readonly<Record<NutritionField, string>>;
  readonly fromLabel: ReadonlyArray<NutritionField>;
  readonly servings: ReadonlyArray<Serving>;
};

export type DraftProblem = Data.TaggedEnum<{
  Name: {};
  Brand: {};
  Barcode: {};
  Value: { readonly field: NutritionField };
  Inconsistent: {
    readonly field: InconsistentField;
    readonly actual: number;
    readonly expected: number;
  };
}>;

export const DraftProblem = Data.taggedEnum<DraftProblem>();

const FIELDS: ReadonlyArray<NutritionField> = [...MAIN_FIELDS, ...EXTRA_FIELDS];

const EXTRA: ReadonlySet<NutritionField> = new Set(EXTRA_FIELDS);

const textOf = (value: number | null | undefined): string =>
  value === null || value === undefined ? "" : decimalText(value);

const valuesTextOf = (
  reading: NutritionReading | NutritionValues,
): Readonly<Record<NutritionField, string>> => ({
  calories: textOf(reading.calories),
  protein: textOf(reading.protein),
  carbohydrates: textOf(reading.carbohydrates),
  fat: textOf(reading.fat),
  sugars: textOf(reading.sugars),
  salt: textOf(reading.salt),
  fibre: textOf(reading.fibre),
  saturatedFat: textOf(reading.saturatedFat),
});

const productDraftOf = (product: CatalogProduct | PersonalProduct): ProductDraft => ({
  name: product.name,
  brand: product.brand ?? "",
  barcode: product.barcode !== null && isBarcode(product.barcode) ? product.barcode : "",
  basis: product.nutritionBasis,
  values: valuesTextOf(product.nutritionValues),
  fromLabel: [],
  servings: product.servings,
});

export const draftOf = (start: ProductFormStart): ProductDraft =>
  ProductFormStart.$match(start, {
    New: ({ name, barcode, label }) => ({
      name,
      brand: "",
      barcode: barcode ?? "",
      basis: label?.basis ?? "g",
      values: valuesTextOf(label?.values ?? {}),
      fromLabel: FIELDS.filter((field) => label?.values[field] !== undefined),
      servings: [],
    }),
    Correct: ({ product }) => productDraftOf(product),
    Edit: ({ product }) => productDraftOf(product),
  });

export const withValue = (
  draft: ProductDraft,
  field: NutritionField,
  text: string,
): ProductDraft => ({
  ...draft,
  values: { ...draft.values, [field]: text },
  fromLabel: draft.fromLabel.filter((read) => read !== field),
});

export const withServing = (draft: ProductDraft, serving: Serving): ProductDraft => ({
  ...draft,
  servings: [
    ...draft.servings.filter(({ name }) => name.toLowerCase() !== serving.name.toLowerCase()),
    serving,
  ],
});

export const addedServings = (
  product: PersonalProduct,
  draft: ProductDraft,
): ReadonlyArray<Serving> =>
  draft.servings.filter(
    (serving) =>
      !product.servings.some(
        ({ name, amount }) => name === serving.name && amount === serving.amount,
      ),
  );

const decodeName = Schema.decodeUnknownOption(ProductName);

const decodeBrand = Schema.decodeUnknownOption(Brand);

const maximumOf = (field: NutritionField) => (field === "calories" ? CALORIES_MAX : GRAMS_MAX);

const valueOf = (
  draft: ProductDraft,
  field: NutritionField,
): Result.Result<number | null, DraftProblem> => {
  const text = draft.values[field].trim();
  const optional = EXTRA.has(field);

  if (text === "") {
    return optional ? Result.succeed(null) : Result.fail(DraftProblem.Value({ field }));
  }

  return Option.match(
    Option.filter(parseDecimal(text), (value) => value <= maximumOf(field)),
    {
      onNone: () => Result.fail(DraftProblem.Value({ field })),
      onSome: (value) => Result.succeed(value),
    },
  );
};

export const inconsistencyOf = (error: NutritionValuesInconsistentError): DraftProblem =>
  DraftProblem.Inconsistent({ field: error.field, actual: error.actual, expected: error.expected });

export const personalProductOf = (
  draft: ProductDraft,
): Result.Result<NewPersonalProduct, DraftProblem> =>
  Result.gen(function* () {
    const name = yield* Result.fromOption(decodeName(draft.name.trim()), () => DraftProblem.Name());

    const brandText = draft.brand.trim();

    const brand =
      brandText === ""
        ? null
        : yield* Result.fromOption(decodeBrand(brandText), () => DraftProblem.Brand());

    const barcode =
      draft.barcode === ""
        ? null
        : yield* Result.mapError(typedBarcode(draft.barcode), () => DraftProblem.Barcode());

    const calories = yield* valueOf(draft, "calories");
    const protein = yield* valueOf(draft, "protein");
    const carbohydrates = yield* valueOf(draft, "carbohydrates");
    const fat = yield* valueOf(draft, "fat");
    const sugars = yield* valueOf(draft, "sugars");
    const saturatedFat = yield* valueOf(draft, "saturatedFat");
    const fibre = yield* valueOf(draft, "fibre");
    const salt = yield* valueOf(draft, "salt");

    const nutritionValues = yield* Result.mapError(
      checkConsistency(
        new NutritionValues({
          calories: calories ?? 0,
          protein: protein ?? 0,
          carbohydrates: carbohydrates ?? 0,
          fat: fat ?? 0,
          sugars,
          saturatedFat,
          fibre,
          salt,
        }),
      ),
      inconsistencyOf,
    );

    return {
      name,
      brand,
      barcode,
      nutritionBasis: draft.basis,
      nutritionValues,
      servings: draft.servings,
    };
  });

export const fieldsOf = (problem: DraftProblem | undefined): ReadonlyArray<NutritionField> => {
  if (problem === undefined) return [];

  return DraftProblem.$match(problem, {
    Name: (): ReadonlyArray<NutritionField> => [],
    Brand: (): ReadonlyArray<NutritionField> => [],
    Barcode: (): ReadonlyArray<NutritionField> => [],
    Value: ({ field }): ReadonlyArray<NutritionField> => [field],
    Inconsistent: ({ field }): ReadonlyArray<NutritionField> =>
      field === "macronutrients" ? ["protein", "carbohydrates", "fat"] : [field],
  });
};

export const hasExtraProblem = (problem: DraftProblem | undefined): boolean =>
  fieldsOf(problem).some((field) => EXTRA.has(field));
