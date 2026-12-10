import { Schema } from "effect";

import { Day } from "../telemetry/day.ts";
import { ExerciseId, ExerciseName, MuscleGroup } from "./exercise.ts";
import { Load, LoggedSet } from "./set.ts";
import { StrengthSession, StrengthSessionId } from "./strength-session.ts";

export const MuscleGroupVolume = Schema.Struct({
  muscleGroup: MuscleGroup,
  workingSets: Schema.Finite,
});

export type MuscleGroupVolume = typeof MuscleGroupVolume.Type;

export const E1rmPoint = Schema.Struct({
  strengthSessionId: StrengthSessionId,
  day: Day,
  e1rm: Schema.Finite,
});

export type E1rmPoint = typeof E1rmPoint.Type;

export const ExerciseProgression = Schema.Struct({
  exerciseId: ExerciseId,
  exerciseName: ExerciseName,
  points: Schema.Array(E1rmPoint),
});

export type ExerciseProgression = typeof ExerciseProgression.Type;

export class TrainingLoad extends Schema.Class<TrainingLoad, { readonly brand: unique symbol }>(
  "TrainingLoad",
)({
  weekStart: Day,
  weekEnd: Day,
  weeklyVolume: Schema.Array(MuscleGroupVolume),
  recentSessions: Schema.Array(StrengthSession),
  e1rmProgression: Schema.Array(ExerciseProgression),
}) {}

export class PreviousPerformance extends Schema.Class<
  PreviousPerformance,
  { readonly brand: unique symbol }
>("PreviousPerformance")({
  exerciseId: ExerciseId,
  strengthSessionId: StrengthSessionId,
  day: Day,
  sets: Schema.Array(LoggedSet),
  topE1rm: Schema.NullOr(Schema.Finite),
}) {}

export const ExerciseProgress = Schema.Struct({
  exerciseId: ExerciseId,
  e1rm: Schema.NullOr(Schema.Finite),
  previousE1rm: Schema.NullOr(Schema.Finite),
  e1rmDeltaKg: Schema.NullOr(Schema.Finite),
  nextLoadKg: Schema.NullOr(Load),
});

export type ExerciseProgress = typeof ExerciseProgress.Type;

export class WorkoutConfirmation extends Schema.Class<
  WorkoutConfirmation,
  { readonly brand: unique symbol }
>("WorkoutConfirmation")({
  strengthSession: StrengthSession,
  progress: Schema.Array(ExerciseProgress),
  stalePlannedWorkouts: Schema.Int,
}) {}
