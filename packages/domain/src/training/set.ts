import { Schema } from "effect";

export const MAX_LOAD_KG = 1000;

export const MAX_REPS = 100;

export const MAX_RIR = 10;

export const Load = Schema.Finite.check(
  Schema.isBetween({ minimum: 0, maximum: MAX_LOAD_KG }),
  Schema.isMultipleOf(0.01),
);

export const Reps = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: MAX_REPS }));

export const Rir = Schema.Finite.check(
  Schema.isBetween({ minimum: 0, maximum: MAX_RIR }),
  Schema.isMultipleOf(0.5),
);

export const SetKind = Schema.Literals(["working", "warmUp"]);

export type SetKind = typeof SetKind.Type;

export const LoggedSet = Schema.Struct({
  kind: SetKind,
  load: Load,
  reps: Reps,
  rir: Schema.NullOr(Rir),
});

export type LoggedSet = typeof LoggedSet.Type;

export const NewSet = Schema.Struct({
  kind: Schema.optional(SetKind),
  load: Load,
  reps: Reps,
  rir: Schema.optional(Rir),
});

export type NewSet = typeof NewSet.Type;
