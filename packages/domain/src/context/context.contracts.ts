import { defineContract, toHttpApiGroup, toToolkit } from "@body-os/capability";
import { Schema } from "effect";
import { OpenApi } from "effect/http-api";

import { HttpAuthentication } from "../identity/authentication.ts";
import { Day } from "../telemetry/day.ts";
import { CheckInNotFoundError, DayRangeInvalidError } from "./check-in.errors.ts";
import { CheckIn, NewCheckIn, Tag } from "./check-in.ts";
import { Drink, DrinkDay, DrinkId, NewDrink, WaterGoal } from "./drink.ts";

export const LogDailyContext = defineContract("body_os.log_daily_context", {
  title: "Log the daily check-in",
  description:
    "Save the signed-in User's Check-in for one Day (YYYY-MM-DD, the User's calendar date). A Check-in holds Tags (up to 20 lower-case one-tap labels of 1 to 40 characters, such as the built-in 'późna kolacja', 'kofeina >15:00', 'alkohol', 'stres praca', 'sauna' and 'ekrany', or any custom one), Energy and Soreness (whole numbers from 1, lowest, to 5, highest) and a Note (1 to 280 characters). Every field is optional. A Day has at most one Check-in: logging the same Day again replaces all of its fields, so a field left out is cleared. To change one field, read the Check-in with body_os.get_check_in first and send every field back. A Tag belongs to the Day it happened on, even when it is logged the next morning. Returns the saved Check-in.",
  input: Schema.Struct({ day: Day, ...NewCheckIn.fields }),
  output: CheckIn,
  failure: Schema.Never,
  annotations: { idempotent: true },
  http: { method: "PUT", path: "/check-ins/:day" },
});

export const GetCheckIn = defineContract("body_os.get_check_in", {
  title: "Get the check-in of a day",
  description:
    "Return the signed-in User's Check-in for one Day (YYYY-MM-DD): its Tags, Energy and Soreness (1 to 5, or null when not given), Note (or null), and when it was first and last logged. Fails with a CheckInNotFoundError when nothing was logged for that Day.",
  input: Schema.Struct({ day: Day }),
  output: CheckIn,
  failure: CheckInNotFoundError,
  annotations: { readOnly: true, idempotent: true },
  http: { method: "GET", path: "/check-ins/:day" },
});

export const ListCheckIns = defineContract("body_os.list_check_ins", {
  title: "List the check-ins of a range of days",
  description:
    "Return the signed-in User's Check-ins from the Day `from` to the Day `to`, both included and written YYYY-MM-DD, oldest first. Days without a Check-in are left out. The range may span at most 366 Days; a range that ends before it starts or is longer fails with a DayRangeInvalidError.",
  input: Schema.Struct({ from: Day, to: Day }),
  output: Schema.Struct({ checkIns: Schema.Array(CheckIn) }),
  failure: DayRangeInvalidError,
  annotations: { readOnly: true, idempotent: true },
  http: { method: "GET", path: "/check-ins" },
});

export const ListTags = defineContract("body_os.list_tags", {
  title: "List the tags",
  description:
    "Return every Tag the signed-in User can tap in a Check-in: the built-in Tags first, then the custom Tags the User has logged before, in alphabetical order. A new custom Tag joins this list the first time it is logged.",
  input: Schema.Struct({}),
  output: Schema.Struct({ tags: Schema.Array(Tag) }),
  failure: Schema.Never,
  annotations: { readOnly: true, idempotent: true },
  http: { method: "GET", path: "/tags" },
});

const DRUNK_AT =
  "drunkAt is the moment the User drank it, an ISO 8601 date-time with the User's UTC offset, such as 2026-12-07T14:52:00+01:00 (a trailing Z is not accepted; write +00:00). Its date in that offset is the Day the Drink belongs to. Leave it out for now, in UTC, so send it with the User's offset when you know it.";

const DRINK_FIELDS =
  "A Drink has its id, its kind ('coffee' for any drink with caffeine, 'alcohol' for one serving of alcohol, 'water' for one glass of water), its Day (YYYY-MM-DD) and drunkAt (ISO 8601 with the User's offset). A Drink is a one-tap mark: it has no product, amount or calories and never counts towards the Food Day's Intake.";

export const LogDrink = defineContract("body_os.log_drink", {
  title: "Log a drink",
  description:
    "Log one Drink for the signed-in User: a coffee, a serving of alcohol or a glass of water, such as 'wypiłem kawę'. It needs an id the caller picks (a UUID; pick a new random one per Drink) and its kind. " +
    DRUNK_AT +
    " Logging an id that is already logged changes nothing and returns the stored Drink, so a retried call never logs twice. Returns the Drink. " +
    DRINK_FIELDS,
  input: NewDrink,
  output: Drink,
  failure: Schema.Never,
  annotations: { idempotent: true },
  http: { method: "PUT", path: "/drinks/:id" },
});

export const DeleteDrink = defineContract("body_os.delete_drink", {
  title: "Delete a drink",
  description:
    "Delete one of the signed-in User's Drinks for good. Deleting a Drink that is not there changes nothing, so a retried call succeeds.",
  input: Schema.Struct({ id: DrinkId }),
  output: Schema.Void,
  failure: Schema.Never,
  annotations: { destructive: true, idempotent: true },
  http: { method: "DELETE", path: "/drinks/:id" },
});

export const GetDrinkDay = defineContract("body_os.get_drink_day", {
  title: "Get the drinks of a day",
  description:
    "Return the signed-in User's Drinks of one Day (YYYY-MM-DD), oldest first, with the Water Goal: how many glasses of water a day the User aims for (glasses, 1 to 20) and how many ml one glass holds (glassMl, 100 to 1000). Before the User set a Water Goal it is 8 glasses of 250 ml. A Day without Drinks answers with an empty list. " +
    DRINK_FIELDS,
  input: Schema.Struct({ day: Day }),
  output: DrinkDay,
  failure: Schema.Never,
  annotations: { readOnly: true, idempotent: true },
  http: { method: "GET", path: "/drink-days/:day" },
});

export const SetWaterGoal = defineContract("body_os.set_water_goal", {
  title: "Set the water goal",
  description:
    "Set the signed-in User's Water Goal: how many glasses of water a day they aim for (glasses, a whole number from 1 to 20) and how many ml one glass holds (glassMl, a whole number from 100 to 1000). It applies to every Day, past ones included. Setting it again replaces it. Returns the goal.",
  input: Schema.Struct(WaterGoal.fields),
  output: WaterGoal,
  failure: Schema.Never,
  annotations: { idempotent: true },
  http: { method: "PUT", path: "/water-goal" },
});

export const ContextContracts = [
  LogDailyContext,
  GetCheckIn,
  ListCheckIns,
  ListTags,
  LogDrink,
  DeleteDrink,
  GetDrinkDay,
  SetWaterGoal,
] as const;

export class ContextHttpApi extends toHttpApiGroup("context", ContextContracts)
  .middleware(HttpAuthentication)
  .prefix("/api/context")
  .annotateMerge(OpenApi.annotations({ title: "Context" })) {}

export const ContextToolkit = toToolkit(ContextContracts);
