import { DateTime, Schema } from "effect";

import { Day } from "../telemetry/day.ts";
import { ActivityId } from "../telemetry/telemetry.ts";
import { ExerciseId, GarminCategory, GarminExerciseName } from "./exercise.ts";
import { PlannedWorkoutId, WorkoutTitle } from "./planned-workout.ts";
import { LoggedSet, NewSet } from "./set.ts";
import { TemplateId } from "./template.ts";
import { NewExerciseWatchAlias } from "./watch-alias.ts";

export const SESSION_NOTE_MAX_LENGTH = 1000;

export const MAX_PERCEIVED_EXERTION = 10;

export const StrengthSessionId = Schema.String.check(Schema.isUUID()).pipe(
  Schema.brand("StrengthSessionId"),
);

export type StrengthSessionId = typeof StrengthSessionId.Type;

export const SessionNote = Schema.Trimmed.check(
  Schema.isNonEmpty(),
  Schema.isMaxLength(SESSION_NOTE_MAX_LENGTH),
).pipe(Schema.brand("SessionNote"));

export type SessionNote = typeof SessionNote.Type;

export const PerceivedExertion = Schema.Int.check(
  Schema.isBetween({ minimum: 1, maximum: MAX_PERCEIVED_EXERTION }),
);

export type PerceivedExertion = typeof PerceivedExertion.Type;

export const StrengthSessionStatus = Schema.Literals(["draft", "confirmed"]);

export type StrengthSessionStatus = typeof StrengthSessionStatus.Type;

export const StrengthSessionSource = Schema.Literals(["manual", "garmin", "mcp"]);

export type StrengthSessionSource = typeof StrengthSessionSource.Type;

export const SessionExercise = Schema.Struct({
  exerciseId: ExerciseId,
  sets: Schema.Array(LoggedSet),
});

export type SessionExercise = typeof SessionExercise.Type;

const DetectedPosition = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0));

const SetNumber = Schema.Int.check(Schema.isGreaterThanOrEqualTo(1));

export const DetectedExercise = Schema.Struct({
  position: DetectedPosition,
  garminCategory: Schema.NullOr(GarminCategory),
  garminExerciseName: Schema.NullOr(GarminExerciseName),
  exerciseId: Schema.NullOr(ExerciseId),
  sets: Schema.Array(LoggedSet),
});

export type DetectedExercise = typeof DetectedExercise.Type;

export const DraftIssue = Schema.TaggedUnion({
  UnmatchedExercise: { position: DetectedPosition },
  MissingLoad: { position: DetectedPosition, setNumber: SetNumber },
  MissingReps: { position: DetectedPosition, setNumber: SetNumber },
  SkippedPlannedExercise: { exerciseId: ExerciseId },
});

export type DraftIssue = typeof DraftIssue.Type;

export const DraftReview = Schema.Struct({
  detectedExercises: Schema.Array(DetectedExercise),
  issues: Schema.Array(DraftIssue),
});

export type DraftReview = typeof DraftReview.Type;

export class StrengthSession extends Schema.Class<
  StrengthSession,
  { readonly brand: unique symbol }
>("StrengthSession")({
  id: StrengthSessionId,
  day: Day,
  startedAt: Schema.NullOr(Schema.DateTimeUtcFromString),
  endedAt: Schema.NullOr(Schema.DateTimeUtcFromString),
  templateId: Schema.NullOr(TemplateId),
  note: Schema.NullOr(SessionNote),
  exercises: Schema.Array(SessionExercise),
  status: StrengthSessionStatus,
  source: StrengthSessionSource,
  titleSnapshot: Schema.NullOr(WorkoutTitle),
  telemetryActivityId: Schema.NullOr(ActivityId),
  plannedWorkoutId: Schema.NullOr(PlannedWorkoutId),
  perceivedExertion: Schema.NullOr(PerceivedExertion),
  draftReview: Schema.NullOr(DraftReview),
  loggedAt: Schema.DateTimeUtcFromString,
}) {}

export const NewSessionExercise = Schema.Struct({
  exerciseId: ExerciseId,
  sets: Schema.Array(NewSet).check(Schema.isMinLength(1)),
});

export type NewSessionExercise = typeof NewSessionExercise.Type;

const endsAfterItStarts = (session: {
  readonly startedAt?: DateTime.Utc | undefined;
  readonly endedAt?: DateTime.Utc | undefined;
}) =>
  session.startedAt === undefined ||
  session.endedAt === undefined ||
  DateTime.isLessThanOrEqualTo(session.startedAt, session.endedAt);

const sessionTimesInOrder = Schema.makeFilter(endsAfterItStarts, {
  expected: "endedAt no earlier than startedAt",
});

const SessionExercises = Schema.Array(NewSessionExercise).check(Schema.isMinLength(1));

export const StrengthSessionDetails = Schema.Struct({
  day: Day,
  startedAt: Schema.optional(Schema.DateTimeUtcFromString),
  endedAt: Schema.optional(Schema.DateTimeUtcFromString),
  note: Schema.optional(SessionNote),
  perceivedExertion: Schema.optional(PerceivedExertion),
  exercises: SessionExercises,
});

export type StrengthSessionDetails = typeof StrengthSessionDetails.Type;

export const StrengthSessionUpdate = Schema.Struct({
  id: StrengthSessionId,
  ...StrengthSessionDetails.fields,
}).check(sessionTimesInOrder);

export const NewStrengthSession = Schema.Struct({
  ...StrengthSessionDetails.fields,
  templateId: Schema.optional(TemplateId),
  plannedWorkoutId: Schema.optional(PlannedWorkoutId),
  source: Schema.optional(Schema.Literals(["manual", "mcp"])),
}).check(sessionTimesInOrder);

export type NewStrengthSession = typeof NewStrengthSession.Type;

export const DraftConfirmation = Schema.Struct({
  exercises: SessionExercises,
  perceivedExertion: Schema.optional(Schema.NullOr(PerceivedExertion)),
  note: Schema.optional(SessionNote),
  rememberAliases: Schema.optional(Schema.Array(NewExerciseWatchAlias)),
});

export type DraftConfirmation = typeof DraftConfirmation.Type;

export const WorkoutDraftUpdate = Schema.Struct({
  draftReview: DraftReview,
  perceivedExertion: Schema.optional(Schema.NullOr(PerceivedExertion)),
  note: Schema.optional(Schema.NullOr(SessionNote)),
});

export type WorkoutDraftUpdate = typeof WorkoutDraftUpdate.Type;
