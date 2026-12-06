import { DateTime, Schema } from "effect";

import { Day } from "../telemetry/day.ts";
import { ExerciseId } from "./exercise.ts";
import { LoggedSet, NewSet } from "./set.ts";
import { TemplateId } from "./template.ts";

export const SESSION_NOTE_MAX_LENGTH = 1000;

export const StrengthSessionId = Schema.String.check(Schema.isUUID()).pipe(
  Schema.brand("StrengthSessionId"),
);

export type StrengthSessionId = typeof StrengthSessionId.Type;

export const SessionNote = Schema.Trimmed.check(
  Schema.isNonEmpty(),
  Schema.isMaxLength(SESSION_NOTE_MAX_LENGTH),
).pipe(Schema.brand("SessionNote"));

export type SessionNote = typeof SessionNote.Type;

export const SessionExercise = Schema.Struct({
  exerciseId: ExerciseId,
  sets: Schema.Array(LoggedSet),
});

export type SessionExercise = typeof SessionExercise.Type;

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

export const NewStrengthSession = Schema.Struct({
  day: Day,
  startedAt: Schema.optional(Schema.DateTimeUtcFromString),
  endedAt: Schema.optional(Schema.DateTimeUtcFromString),
  templateId: Schema.optional(TemplateId),
  note: Schema.optional(SessionNote),
  exercises: Schema.Array(NewSessionExercise).check(Schema.isMinLength(1)),
}).check(Schema.makeFilter(endsAfterItStarts, { expected: "endedAt no earlier than startedAt" }));

export type NewStrengthSession = typeof NewStrengthSession.Type;
