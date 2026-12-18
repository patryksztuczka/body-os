import { Schema } from "effect";

import { WeighIn } from "./weigh-in.ts";

export class WeighInCoveredByAppleHealthError extends Schema.TaggedError<
  WeighInCoveredByAppleHealthError,
  { readonly brand: unique symbol }
>()(
  "WeighInCoveredByAppleHealthError",
  { takenAt: Schema.DateTimeUtcFromString, appleHealthWeighIn: WeighIn },
  { httpApiStatus: 409 },
) {}

export class AppleHealthWeighInTimeFixedError extends Schema.TaggedError<
  AppleHealthWeighInTimeFixedError,
  { readonly brand: unique symbol }
>()(
  "AppleHealthWeighInTimeFixedError",
  { takenAt: Schema.DateTimeUtcFromString },
  { httpApiStatus: 422 },
) {}
