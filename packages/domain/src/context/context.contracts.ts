import { defineContract, toHttpApiGroup, toToolkit } from "@body-os/capability";
import { Schema } from "effect";
import { OpenApi } from "effect/http-api";

import { HttpAuthentication } from "../identity/authentication.ts";
import { Day } from "../telemetry/day.ts";
import { CheckInNotFoundError, DayRangeInvalidError } from "./check-in.errors.ts";
import { CheckIn, NewCheckIn, Tag } from "./check-in.ts";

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

export const ContextContracts = [LogDailyContext, GetCheckIn, ListCheckIns, ListTags] as const;

export class ContextHttpApi extends toHttpApiGroup("context", ContextContracts)
  .middleware(HttpAuthentication)
  .prefix("/api/context")
  .annotateMerge(OpenApi.annotations({ title: "Context" })) {}

export const ContextToolkit = toToolkit(ContextContracts);
