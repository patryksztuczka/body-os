import { Schema } from "effect";

export class CatalogStorageError extends Schema.TaggedError<
  CatalogStorageError,
  { readonly brand: unique symbol }
>()("CatalogStorageError", { operation: Schema.String, cause: Schema.Defect() }) {}

export class CatalogDumpEmptyError extends Schema.TaggedError<
  CatalogDumpEmptyError,
  { readonly brand: unique symbol }
>()("CatalogDumpEmptyError", {}) {
  override get message(): string {
    return "The dump held no product to load, so the Catalog was left as it was. Check that the file is an Open Food Facts JSONL dump.";
  }
}
