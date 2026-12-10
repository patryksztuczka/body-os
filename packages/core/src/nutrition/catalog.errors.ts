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

export class VerifiedCatalogInvalidRowError extends Schema.TaggedError<
  VerifiedCatalogInvalidRowError,
  { readonly brand: unique symbol }
>()("VerifiedCatalogInvalidRowError", {
  line: Schema.Int,
  slug: Schema.String,
  reason: Schema.String,
}) {
  override get message(): string {
    const target = this.slug.length > 0 ? ` (${this.slug})` : "";

    return `Verified catalog row ${this.line}${target} is invalid: ${this.reason}`;
  }
}
