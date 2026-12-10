import { Schema } from "effect";

import { Day } from "../telemetry/day.ts";
import { PlannedWorkout } from "./planned-workout.ts";
import { StrengthSession } from "./strength-session.ts";

export const MAX_WATCH_PULL_DAYS = 31;

export const WatchPullDays = Schema.Int.check(
  Schema.isBetween({ minimum: 1, maximum: MAX_WATCH_PULL_DAYS }),
);

const UNMAPPED_EXERCISES = "Brak odpowiednika na zegarku Garmin dla: ";

export const unmappedExercisesRefusal = (names: ReadonlyArray<string>) =>
  `${UNMAPPED_EXERCISES}${[...new Set(names)].join(", ")}.`;

export const namesUnmappedExercises = (syncError: string) =>
  syncError.startsWith(UNMAPPED_EXERCISES);

export class WatchPullSummary extends Schema.Class<
  WatchPullSummary,
  { readonly brand: unique symbol }
>("WatchPullSummary")({
  from: Day,
  to: Day,
  drafts: Schema.Array(StrengthSession),
  skippedActivities: Schema.Int,
}) {}

export class WatchPushSummary extends Schema.Class<
  WatchPushSummary,
  { readonly brand: unique symbol }
>("WatchPushSummary")({
  from: Day,
  to: Day,
  pushed: Schema.Int,
  failed: Schema.Int,
  plannedWorkouts: Schema.Array(PlannedWorkout),
}) {}
