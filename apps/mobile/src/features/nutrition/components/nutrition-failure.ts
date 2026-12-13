import type { NutritionClientError } from "@body-os/client-runtime/nutrition";
import { Cause, Match, Option } from "effect";

import { m } from "../../../paraglide/messages.js";
import { formatWhole } from "../../../shared/decimal.ts";

export type NutritionFailure =
  | NutritionClientError
  | { readonly _tag: "FoodDayClosedError" }
  | { readonly _tag: "FoodDayEmptyError" }
  | { readonly _tag: "FoodEntryNotFoundError" }
  | { readonly _tag: "MealNotFoundError" }
  | { readonly _tag: "EatenAtOutsideDayError" }
  | { readonly _tag: "ProductNotFoundError" }
  | { readonly _tag: "PersonalProductNotFoundError" }
  | { readonly _tag: "RecipeNotFoundError" }
  | { readonly _tag: "BarcodeTakenError" }
  | { readonly _tag: "NutritionValuesInconsistentError" }
  | { readonly _tag: "CookedWeightTooLowError"; readonly minimum: number };

export const failureReason = (cause: Cause.Cause<NutritionFailure>): string =>
  Option.match(Cause.findErrorOption(cause), {
    onNone: () => String(Cause.squash(cause)),
    onSome: (error) =>
      Match.value(error).pipe(
        Match.tag("NutritionUnavailableError", ({ reason }) => reason),
        Match.tag("UnauthorizedError", () => m.auth_session_expired()),
        Match.tag("FoodDayClosedError", () => m.food_closed_hint()),
        Match.tag("FoodEntryNotFoundError", () => m.food_entry_missing()),
        Match.tag("EatenAtOutsideDayError", () => m.food_time_outside_day()),
        Match.tag("BarcodeTakenError", () => m.food_product_barcode_taken()),
        Match.tag("CookedWeightTooLowError", ({ minimum }) =>
          m.food_recipe_too_light({ minimum: formatWhole(minimum) }),
        ),
        Match.orElse(({ _tag }) => _tag),
      ),
  });
