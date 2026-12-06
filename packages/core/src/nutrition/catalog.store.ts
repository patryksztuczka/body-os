import type { UserId } from "@body-os/domain/identity/user";
import type { Barcode, Brand, ProductName } from "@body-os/domain/nutrition/catalog-product";
import type { NutritionBasis, NutritionValues } from "@body-os/domain/nutrition/nutrition-values";
import { Context } from "effect";
import type { Array as Arr, DateTime, Effect, Option } from "effect";

import type { CatalogStorageError } from "./catalog.errors.ts";

export interface CatalogProductRecord {
  readonly barcode: Barcode;
  readonly name: ProductName;
  readonly brand: Brand | null;
  readonly nutritionBasis: NutritionBasis;
  readonly nutritionValues: NutritionValues;
  readonly packageAmount: number | null;
  readonly servingAmount: number | null;
  readonly uniqueScans: number;
  readonly lastModifiedAt: DateTime.Utc | null;
}

export type WordMatching = "prefix" | "similar";

export interface CatalogMatches {
  readonly count: number;
  readonly products: ReadonlyArray<CatalogProductRecord>;
}

export interface CatalogStoreApi {
  readonly search: (
    userId: UserId,
    words: Arr.NonEmptyReadonlyArray<string>,
    matching: WordMatching,
    limit: number,
  ) => Effect.Effect<CatalogMatches, CatalogStorageError>;
  readonly findFirstByBarcode: (
    barcodes: Arr.NonEmptyReadonlyArray<Barcode>,
  ) => Effect.Effect<Option.Option<CatalogProductRecord>, CatalogStorageError>;
  readonly findByBarcodes: (
    barcodes: ReadonlyArray<Barcode>,
  ) => Effect.Effect<ReadonlyArray<CatalogProductRecord>, CatalogStorageError>;
}

export class CatalogStore extends Context.Service<CatalogStore, CatalogStoreApi>()(
  "body-os/core/nutrition/CatalogStore",
) {}
