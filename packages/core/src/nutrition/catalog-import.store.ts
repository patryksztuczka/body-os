import { Context } from "effect";
import type { Effect, Stream } from "effect";

import type { CatalogDumpEmptyError, CatalogStorageError } from "./catalog.errors.ts";
import type { CatalogProductRecord } from "./catalog.store.ts";

export interface CatalogReplacement {
  readonly loaded: number;
  readonly added: number;
  readonly changed: number;
  readonly removed: number;
}

export interface CatalogImportStoreApi {
  readonly replace: <E, R>(
    products: Stream.Stream<CatalogProductRecord, E, R>,
  ) => Effect.Effect<CatalogReplacement, E | CatalogDumpEmptyError | CatalogStorageError, R>;
  readonly replaceVerified: (
    products: ReadonlyArray<CatalogProductRecord>,
  ) => Effect.Effect<CatalogReplacement, CatalogDumpEmptyError | CatalogStorageError>;
}

export class CatalogImportStore extends Context.Service<
  CatalogImportStore,
  CatalogImportStoreApi
>()("body-os/core/nutrition/CatalogImportStore") {}
