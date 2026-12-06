import { Schema } from "effect";

export class PasswordLengthError extends Schema.TaggedError<
  PasswordLengthError,
  { readonly brand: unique symbol }
>()("PasswordLengthError", { minLength: Schema.Int, maxLength: Schema.Int }) {
  override get message(): string {
    return `the password must be ${this.minLength} to ${this.maxLength} characters long`;
  }
}

export class PasswordHashError extends Schema.TaggedError<
  PasswordHashError,
  { readonly brand: unique symbol }
>()("PasswordHashError", { cause: Schema.Defect() }) {}

export type PasswordCredentialError = PasswordLengthError | PasswordHashError;
