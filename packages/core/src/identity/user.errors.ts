import { Schema } from "effect";

export class UserStorageError extends Schema.TaggedError<
  UserStorageError,
  { readonly brand: unique symbol }
>()("UserStorageError", { operation: Schema.String, cause: Schema.Defect() }) {}

export class UserEmailTakenError extends Schema.TaggedError<
  UserEmailTakenError,
  { readonly brand: unique symbol }
>()("UserEmailTakenError", { email: Schema.String }) {}

export class UserNotFoundError extends Schema.TaggedError<
  UserNotFoundError,
  { readonly brand: unique symbol }
>()("UserNotFoundError", { email: Schema.String }) {}
