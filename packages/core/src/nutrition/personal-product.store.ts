import type { UserId } from "@body-os/domain/identity/user";
import type { Barcode, Brand, ProductName } from "@body-os/domain/nutrition/catalog-product";
import type { NutritionBasis, NutritionValues } from "@body-os/domain/nutrition/nutrition-values";
import type {
  PersonalProduct,
  PersonalProductId,
} from "@body-os/domain/nutrition/personal-product";
import type { Serving } from "@body-os/domain/nutrition/serving";
import { Context } from "effect";
import type { Array as Arr, DateTime, Effect, Option } from "effect";

import type { WordMatching } from "./catalog.store.ts";
import type { NutritionStorageError } from "./nutrition.errors.ts";

export interface PersonalProductRecord {
  readonly userId: UserId;
  readonly barcode: Barcode | null;
  readonly name: ProductName;
  readonly brand: Brand | null;
  readonly nutritionBasis: NutritionBasis;
  readonly nutritionValues: NutritionValues;
  readonly savedAt: DateTime.Utc;
}

export interface PersonalProductMatches {
  readonly count: number;
  readonly products: ReadonlyArray<PersonalProduct>;
}

export interface PersonalProductStoreApi {
  readonly search: (
    userId: UserId,
    words: Arr.NonEmptyReadonlyArray<string>,
    matching: WordMatching,
    limit: number,
  ) => Effect.Effect<PersonalProductMatches, NutritionStorageError>;
  readonly findById: (
    userId: UserId,
    id: PersonalProductId,
  ) => Effect.Effect<Option.Option<PersonalProduct>, NutritionStorageError>;
  readonly findByIds: (
    userId: UserId,
    ids: ReadonlyArray<PersonalProductId>,
  ) => Effect.Effect<ReadonlyArray<PersonalProduct>, NutritionStorageError>;
  readonly findFirstByBarcode: (
    userId: UserId,
    barcodes: Arr.NonEmptyReadonlyArray<Barcode>,
  ) => Effect.Effect<Option.Option<PersonalProduct>, NutritionStorageError>;
  readonly insert: (
    record: PersonalProductRecord,
    servings: ReadonlyArray<Serving>,
  ) => Effect.Effect<Option.Option<PersonalProduct>, NutritionStorageError>;
  readonly replace: (
    id: PersonalProductId,
    record: PersonalProductRecord,
  ) => Effect.Effect<Option.Option<PersonalProduct>, NutritionStorageError>;
  readonly remove: (
    userId: UserId,
    id: PersonalProductId,
  ) => Effect.Effect<boolean, NutritionStorageError>;
}

export class PersonalProductStore extends Context.Service<
  PersonalProductStore,
  PersonalProductStoreApi
>()("body-os/core/nutrition/PersonalProductStore") {}
