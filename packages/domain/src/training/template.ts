import { Schema } from "effect";

import { ExerciseId } from "./exercise.ts";
import { MAX_REPS, Rir } from "./set.ts";

export const TEMPLATE_NAME_MAX_LENGTH = 100;

export const MAX_TARGET_SETS = 20;

export const TemplateId = Schema.String.check(Schema.isUUID()).pipe(Schema.brand("TemplateId"));

export type TemplateId = typeof TemplateId.Type;

export const TemplateName = Schema.Trimmed.check(
  Schema.isNonEmpty(),
  Schema.isMaxLength(TEMPLATE_NAME_MAX_LENGTH),
).pipe(Schema.brand("TemplateName"));

export type TemplateName = typeof TemplateName.Type;

const TargetReps = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: MAX_REPS }));

const hasOrderedRepRange = (exercise: {
  readonly targetRepsMin: number;
  readonly targetRepsMax: number;
}) => exercise.targetRepsMin <= exercise.targetRepsMax;

export const TemplateExercise = Schema.Struct({
  exerciseId: ExerciseId,
  targetSets: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: MAX_TARGET_SETS })),
  targetRepsMin: TargetReps,
  targetRepsMax: TargetReps,
  targetRir: Schema.NullOr(Rir),
}).check(
  Schema.makeFilter(hasOrderedRepRange, {
    expected: "targetRepsMin no greater than targetRepsMax",
  }),
);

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
