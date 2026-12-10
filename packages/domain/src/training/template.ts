import { Effect, Schema } from "effect";

import { ExerciseId } from "./exercise.ts";
import { Load, MAX_REPS, Rir } from "./set.ts";

export const TEMPLATE_NAME_MAX_LENGTH = 100;

export const MAX_TARGET_SETS = 20;

export const MAX_WARM_UP_SETS = 10;

export const MIN_REST_SECONDS = 10;

export const MAX_REST_SECONDS = 600;

export const TemplateId = Schema.String.check(Schema.isUUID()).pipe(Schema.brand("TemplateId"));

export type TemplateId = typeof TemplateId.Type;

export const TemplateName = Schema.Trimmed.check(
  Schema.isNonEmpty(),
  Schema.isMaxLength(TEMPLATE_NAME_MAX_LENGTH),
).pipe(Schema.brand("TemplateName"));

export type TemplateName = typeof TemplateName.Type;

const TargetReps = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: MAX_REPS }));

export const LoadMode = Schema.Literals(["progression", "fixed"]);

export type LoadMode = typeof LoadMode.Type;

const hasOrderedRepRange = (exercise: {
  readonly targetRepsMin: number;
  readonly targetRepsMax: number;
}) => exercise.targetRepsMin <= exercise.targetRepsMax;

export const orderedRepRange = Schema.makeFilter(hasOrderedRepRange, {
  expected: "targetRepsMin no greater than targetRepsMax",
});

export const TemplateExercise = Schema.Struct({
  exerciseId: ExerciseId,
  targetSets: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: MAX_TARGET_SETS })),
  targetRepsMin: TargetReps,
  targetRepsMax: TargetReps,
  targetRir: Schema.NullOr(Rir),
  restSeconds: Schema.NullOr(
    Schema.Int.check(Schema.isBetween({ minimum: MIN_REST_SECONDS, maximum: MAX_REST_SECONDS })),
  ).pipe(
    Schema.withDecodingDefaultKey(Effect.succeed(null)),
    Schema.withConstructorDefault(Effect.succeed(null)),
  ),
  warmUpSets: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: MAX_WARM_UP_SETS })).pipe(
    Schema.withDecodingDefaultKey(Effect.succeed(0)),
    Schema.withConstructorDefault(Effect.succeed(0)),
  ),
  targetLoadKg: Schema.NullOr(Load).pipe(
    Schema.withDecodingDefaultKey(Effect.succeed(null)),
    Schema.withConstructorDefault(Effect.succeed(null)),
  ),
  loadMode: LoadMode.pipe(
    Schema.withDecodingDefaultKey(Effect.succeed<LoadMode>("progression")),
    Schema.withConstructorDefault(Effect.succeed<LoadMode>("progression")),
  ),
}).check(orderedRepRange);

export type TemplateExercise = typeof TemplateExercise.Type;

export class Template extends Schema.Class<Template, { readonly brand: unique symbol }>("Template")(
  {
    id: TemplateId,
    name: TemplateName,
    exercises: Schema.Array(TemplateExercise),
    createdAt: Schema.DateTimeUtcFromString,
    updatedAt: Schema.DateTimeUtcFromString,
  },
) {}

export const NewTemplate = Schema.Struct({
  name: TemplateName,
  exercises: Schema.Array(TemplateExercise).check(Schema.isMinLength(1)),
});

export type NewTemplate = typeof NewTemplate.Type;
