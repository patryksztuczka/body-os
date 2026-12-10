import { Schema } from "effect";

import { Day } from "../telemetry/day.ts";
import { Load } from "./set.ts";
import { orderedRepRange, TemplateExercise, TemplateId } from "./template.ts";

export const WORKOUT_TITLE_MAX_LENGTH = 100;

export const WORKOUT_NOTE_MAX_LENGTH = 1000;

export const MAX_RECURRENCE_DAYS = 366;

export const MAX_WATCH_STEPS = 50;

const STEPS_OF_REPEATED_SETS = 3;

const MILLISECONDS_PER_DAY = 86_400_000;

export const PlannedWorkoutId = Schema.String.check(Schema.isUUID()).pipe(
  Schema.brand("PlannedWorkoutId"),
);

export type PlannedWorkoutId = typeof PlannedWorkoutId.Type;

export const RecurrenceGroupId = Schema.String.check(Schema.isUUID()).pipe(
  Schema.brand("RecurrenceGroupId"),
);

export type RecurrenceGroupId = typeof RecurrenceGroupId.Type;

export const ExternalWorkoutId = Schema.NonEmptyString.pipe(Schema.brand("ExternalWorkoutId"));

export type ExternalWorkoutId = typeof ExternalWorkoutId.Type;

export const ExternalScheduleId = Schema.NonEmptyString.pipe(Schema.brand("ExternalScheduleId"));

export type ExternalScheduleId = typeof ExternalScheduleId.Type;

export const WorkoutTitle = Schema.Trimmed.check(
  Schema.isNonEmpty(),
  Schema.isMaxLength(WORKOUT_TITLE_MAX_LENGTH),
).pipe(Schema.brand("WorkoutTitle"));

export type WorkoutTitle = typeof WorkoutTitle.Type;

export const WorkoutNote = Schema.Trimmed.check(
  Schema.isNonEmpty(),
  Schema.isMaxLength(WORKOUT_NOTE_MAX_LENGTH),
).pipe(Schema.brand("WorkoutNote"));

export type WorkoutNote = typeof WorkoutNote.Type;

export const RecurrencePattern = Schema.Literals(["weekly", "biweekly"]);

export type RecurrencePattern = typeof RecurrencePattern.Type;

export const PlannedWorkoutStatus = Schema.Literals(["planned", "completed", "skipped"]);

export type PlannedWorkoutStatus = typeof PlannedWorkoutStatus.Type;

export const WorkoutSyncStatus = Schema.Literals([
  "pending",
  "synced",
  "dirty",
  "failed",
  "not_synced",
]);

export type WorkoutSyncStatus = typeof WorkoutSyncStatus.Type;

export const RecurrenceScope = Schema.Literals(["single", "following"]);

export type RecurrenceScope = typeof RecurrenceScope.Type;

export const PlannedWorkoutExercise = Schema.Struct({
  ...TemplateExercise.fields,
  suggestedLoadKg: Schema.NullOr(Load),
}).check(orderedRepRange);

export type PlannedWorkoutExercise = typeof PlannedWorkoutExercise.Type;

const watchStepsOfSets = (sets: number) => (sets > 1 ? STEPS_OF_REPEATED_SETS : sets);

type SetsToWatch = Pick<TemplateExercise, "targetSets" | "warmUpSets">;

export interface GarminExerciseSteps {
  readonly firstStep: number;
  readonly firstWorkingStep: number;
  readonly afterLastStep: number;
}

export const garminStepLayout = (
  exercises: ReadonlyArray<SetsToWatch>,
): ReadonlyArray<GarminExerciseSteps> => {
  let nextStep = 0;

  return exercises.map(({ targetSets, warmUpSets }) => {
    const firstStep = nextStep;
    const firstWorkingStep = firstStep + watchStepsOfSets(warmUpSets);

    nextStep = firstWorkingStep + watchStepsOfSets(targetSets);

    return { firstStep, firstWorkingStep, afterLastStep: nextStep };
  });
};

export const estimateGarminStepCount = (exercises: ReadonlyArray<SetsToWatch>) =>
  garminStepLayout(exercises).at(-1)?.afterLastStep ?? 0;

export class PlannedWorkout extends Schema.Class<PlannedWorkout, { readonly brand: unique symbol }>(
  "PlannedWorkout",
)({
  id: PlannedWorkoutId,
  day: Day,
  title: WorkoutTitle,
  templateId: Schema.NullOr(TemplateId),
  recurrenceGroupId: Schema.NullOr(RecurrenceGroupId),
  recurrencePattern: Schema.NullOr(RecurrencePattern),
  recurrenceUntil: Schema.NullOr(Day),
  status: PlannedWorkoutStatus,
  adjustedForRecovery: Schema.Boolean,
  note: Schema.NullOr(WorkoutNote),
  exercises: Schema.Array(PlannedWorkoutExercise),
  garminWorkoutId: Schema.NullOr(ExternalWorkoutId),
  garminScheduleId: Schema.NullOr(ExternalScheduleId),
  syncStatus: WorkoutSyncStatus,
  syncError: Schema.NullOr(Schema.String),
  lastSyncedAt: Schema.NullOr(Schema.DateTimeUtcFromString),
  createdAt: Schema.DateTimeUtcFromString,
  updatedAt: Schema.DateTimeUtcFromString,
}) {}

export const Recurrence = Schema.Struct({ pattern: RecurrencePattern, until: Day });

export type Recurrence = typeof Recurrence.Type;

const PlannedExercises = Schema.Array(TemplateExercise).check(Schema.isMinLength(1));

const hasSomethingToPlan = (workout: {
  readonly templateId?: TemplateId | undefined;
  readonly title?: WorkoutTitle | undefined;
  readonly exercises?: ReadonlyArray<TemplateExercise> | undefined;
}) =>
  workout.templateId !== undefined ||
  (workout.title !== undefined && workout.exercises !== undefined);

const repeatsWithinAYear = (workout: {
  readonly day: Day;
  readonly repeat?: Recurrence | undefined;
}) =>
  workout.repeat === undefined ||
  (workout.repeat.until >= workout.day &&
    Date.parse(workout.repeat.until) - Date.parse(workout.day) <=
      MAX_RECURRENCE_DAYS * MILLISECONDS_PER_DAY);

export const NewPlannedWorkout = Schema.Struct({
  day: Day,
  title: Schema.optional(WorkoutTitle),
  templateId: Schema.optional(TemplateId),
  exercises: Schema.optional(PlannedExercises),
  note: Schema.optional(WorkoutNote),
  repeat: Schema.optional(Recurrence),
}).check(
  Schema.makeFilter(hasSomethingToPlan, {
    expected: "a templateId, or both a title and exercises",
  }),
  Schema.makeFilter(repeatsWithinAYear, {
    expected: `repeat.until no earlier than day and at most ${MAX_RECURRENCE_DAYS} days after it`,
  }),
);

export type NewPlannedWorkout = typeof NewPlannedWorkout.Type;

export const PlannedWorkoutUpdate = Schema.Struct({
  title: WorkoutTitle,
  exercises: PlannedExercises,
  note: Schema.optional(WorkoutNote),
  status: Schema.optional(PlannedWorkoutStatus),
  scope: Schema.optional(RecurrenceScope),
});

export type PlannedWorkoutUpdate = typeof PlannedWorkoutUpdate.Type;

export const PlannedWorkoutRange = Schema.Struct({ from: Day, to: Day }).check(
  Schema.makeFilter(({ from, to }) => from <= to, { expected: "from no later than to" }),
);
