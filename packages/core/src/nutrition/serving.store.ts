import type { UserId } from "@body-os/domain/identity/user";
import type { CatalogCode } from "@body-os/domain/nutrition/catalog-product";
import type { ProductReference } from "@body-os/domain/nutrition/product";
import type { Serving } from "@body-os/domain/nutrition/serving";
import { Context } from "effect";
import type { DateTime, Effect } from "effect";

import type { NutritionStorageError } from "./nutrition.errors.ts";

export interface CatalogProductServing {
  readonly barcode: CatalogCode;
  readonly serving: Serving;
}

export interface ServingStoreApi {
  readonly save: (
    userId: UserId,
    product: ProductReference,
    serving: Serving,
    savedAt: DateTime.Utc,
  ) => Effect.Effect<void, NutritionStorageError>;
  readonly listForCatalogProducts: (
    userId: UserId,
    barcodes: ReadonlyArray<CatalogCode>,
  ) => Effect.Effect<ReadonlyArray<CatalogProductServing>, NutritionStorageError>;
}

export class ServingStore extends Context.Service<ServingStore, ServingStoreApi>()(
  "body-os/core/nutrition/ServingStore",
) {}
