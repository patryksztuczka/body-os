import { Schema } from "effect";

import { Barcode } from "./catalog-product.ts";

export class ProductNotFoundError extends Schema.TaggedError<
  ProductNotFoundError,
  { readonly brand: unique symbol }
>()("ProductNotFoundError", { barcode: Barcode }, { httpApiStatus: 404 }) {}
