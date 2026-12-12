import type { Day } from "@body-os/domain/telemetry/day";
import { ExerciseId } from "@body-os/domain/training/exercise";
import type { Exercise } from "@body-os/domain/training/exercise";
import { PlannedWorkoutId } from "@body-os/domain/training/planned-workout";
import type { PlannedWorkout } from "@body-os/domain/training/planned-workout";
import { Load, Reps } from "@body-os/domain/training/set";
import type { NewSet } from "@body-os/domain/training/set";
import {
  PerceivedExertion,
  SESSION_NOTE_MAX_LENGTH,
  SessionNote,
} from "@body-os/domain/training/strength-session";
import type {
  NewSessionExercise,
  NewStrengthSession,
} from "@body-os/domain/training/strength-session";
import { TemplateId } from "@body-os/domain/training/template";
import type { Template, TemplateExercise } from "@body-os/domain/training/template";
import type { PreviousPerformance } from "@body-os/domain/training/training-load";
import { Array as Arr, DateTime, Option, Schema } from "effect";

import { decimalText, parseDecimal } from "../../shared/decimal.ts";

const SetDraft = Schema.Struct({
  key: Schema.Int,
  load: Schema.String,
  reps: Schema.String,
  rir: Schema.OptionFromNullOr(Schema.Finite),
  warmUp: Schema.Boolean,
  done: Schema.Boolean,
});

export type SetDraft = typeof SetDraft.Type;

const ExerciseDraft = Schema.Struct({
  key: Schema.Int,
  exerciseId: ExerciseId,
  name: Schema.String,
  bodyweight: Schema.Boolean,
  fromTemplate: Schema.Boolean,
  targetRepsMin: Schema.OptionFromNullOr(Schema.Int),
  targetRepsMax: Schema.OptionFromNullOr(Schema.Int),
  targetRir: Schema.OptionFromNullOr(Schema.Finite),
  restSeconds: Schema.OptionFromNullOr(Schema.Int),
  suggestedLoadKg: Schema.OptionFromNullOr(Schema.Finite),
  loadPrescribed: Schema.Boolean,
  warmUpSets: Schema.Int,
  sets: Schema.Array(SetDraft),
});

export type ExerciseDraft = typeof ExerciseDraft.Type;

export const SessionDraft = Schema.Struct({
  templateId: Schema.OptionFromNullOr(TemplateId),
  plannedWorkoutId: Schema.OptionFromNullOr(PlannedWorkoutId),
  title: Schema.OptionFromNullOr(Schema.String),
  startedAt: Schema.DateTimeUtcFromString,
  note: Schema.String,
  perceivedExertion: Schema.OptionFromNullOr(PerceivedExertion),
  restTimerEndsAt: Schema.OptionFromNullOr(Schema.Finite),
  nextKey: Schema.Int,
  exercises: Schema.Array(ExerciseDraft),
});

export type SessionDraft = typeof SessionDraft.Type;

export type SetSuggestion = {
  readonly load: Option.Option<number>;
  readonly reps: Option.Option<number>;
};

export const noSuggestion: SetSuggestion = { load: Option.none(), reps: Option.none() };

export type SetFields = Pick<SetDraft, "load" | "reps" | "rir" | "warmUp">;

export type SetChange = Partial<SetFields>;

const MILLISECONDS_PER_SECOND = 1000;

const AD_HOC_REST_SECONDS = 90;

const isLoad = Schema.is(Load);

const isReps = Schema.is(Reps);

const isSessionNote = Schema.is(SessionNote);

export const sessionNoteOf = (text: string): Option.Option<SessionNote> =>
  Option.liftPredicate(text.trim(), isSessionNote);

const emptySet = (key: number): SetDraft => ({
  key,
  load: "",
  reps: "",
  rir: Option.none(),
  warmUp: false,
  done: false,
});

export const isBodyweight = ({ equipment }: Pick<Exercise, "equipment">): boolean =>
  equipment === "bodyweight";

export const adHocSession = (startedAt: DateTime.Utc): SessionDraft => ({
  templateId: Option.none(),
  plannedWorkoutId: Option.none(),
  title: Option.none(),
  startedAt,
  note: "",
  perceivedExertion: Option.none(),
  restTimerEndsAt: Option.none(),
  nextKey: 0,
  exercises: [],
});

type PlannedSets = {
  readonly target: TemplateExercise;
  readonly fromTemplate: boolean;
  readonly suggestedLoadKg: Option.Option<number>;
  readonly workingLoad: Option.Option<number>;
};

const withPlannedSets = (
  draft: SessionDraft,
  planned: ReadonlyArray<PlannedSets>,
  catalog: ReadonlyArray<Exercise>,
): SessionDraft => {
  let nextKey = draft.nextKey;

  const exercises = planned.flatMap(({ target, fromTemplate, suggestedLoadKg, workingLoad }) => {
    const exercise = catalog.find((candidate) => candidate.id === target.exerciseId);

    if (exercise === undefined) return [];

    const key = nextKey;

    const warmUps = Array.from({ length: target.warmUpSets }, () => ({
      ...emptySet(nextKey++),
      warmUp: true,
    }));

    const working = Array.from({ length: target.targetSets }, () => ({
      ...emptySet(nextKey++),
      load: Option.match(workingLoad, { onNone: () => "", onSome: decimalText }),
    }));

    return [
      {
        key,
        exerciseId: exercise.id,
        name: exercise.name,
        bodyweight: isBodyweight(exercise),
        fromTemplate,
        targetRepsMin: Option.some(target.targetRepsMin),
        targetRepsMax: Option.some(target.targetRepsMax),
        targetRir: Option.fromNullishOr(target.targetRir),
        restSeconds: Option.fromNullishOr(target.restSeconds),
        suggestedLoadKg,
        loadPrescribed: Option.isSome(workingLoad),
        warmUpSets: target.warmUpSets,
        sets: [...warmUps, ...working],
      },
    ];
  });

  return { ...draft, nextKey, exercises };
};

export const sessionFromTemplate = (
  template: Template,
  catalog: ReadonlyArray<Exercise>,
  startedAt: DateTime.Utc,
): SessionDraft =>
  withPlannedSets(
    {
      ...adHocSession(startedAt),
      templateId: Option.some(template.id),
      title: Option.some(template.name),
    },
    template.exercises.map((target) => {
      const targetLoad = Option.fromNullishOr(target.targetLoadKg);

      return {
        target,
        fromTemplate: true,
        suggestedLoadKg: targetLoad,
        workingLoad: Option.filter(targetLoad, () => target.loadMode === "fixed"),
      };
    }),
    catalog,
  );

export const sessionFromPlannedWorkout = (
  workout: PlannedWorkout,
  catalog: ReadonlyArray<Exercise>,
  startedAt: DateTime.Utc,
): SessionDraft =>
  withPlannedSets(
    {
      ...adHocSession(startedAt),
      templateId: Option.fromNullishOr(workout.templateId),
      plannedWorkoutId: Option.some(workout.id),
      title: Option.some(workout.title),
    },
    workout.exercises.map((target) => {
      const suggestedLoadKg = Option.fromNullishOr(target.suggestedLoadKg);

      return { target, fromTemplate: false, suggestedLoadKg, workingLoad: suggestedLoadKg };
    }),
    catalog,
  );

const updateExercise = (
  draft: SessionDraft,
  exerciseIndex: number,
  update: (exercise: ExerciseDraft) => ExerciseDraft,
): SessionDraft => ({
  ...draft,
  exercises: draft.exercises.map((exercise, index) =>
    index === exerciseIndex ? update(exercise) : exercise,
  ),
});

const updateSet = (
  draft: SessionDraft,
  exerciseIndex: number,
  key: number,
  update: (set: SetDraft) => SetDraft,
): SessionDraft =>
  updateExercise(draft, exerciseIndex, (exercise) => ({
    ...exercise,
    sets: exercise.sets.map((set) => (set.key === key ? update(set) : set)),
  }));

export const addExercise = (draft: SessionDraft, exercise: Exercise): SessionDraft => ({
  ...draft,
  nextKey: draft.nextKey + 1,
  exercises: [
    ...draft.exercises,
    {
      key: draft.nextKey,
      exerciseId: exercise.id,
      name: exercise.name,
      bodyweight: isBodyweight(exercise),
      fromTemplate: false,
      targetRepsMin: Option.none(),
      targetRepsMax: Option.none(),
      targetRir: Option.none(),
      restSeconds: Option.some(AD_HOC_REST_SECONDS),
      suggestedLoadKg: Option.none(),
      loadPrescribed: false,
      warmUpSets: 0,
      sets: [emptySet(draft.nextKey)],
    },
  ],
});

export const removeExercise = (draft: SessionDraft, index: number): SessionDraft => ({
  ...draft,
  exercises: draft.exercises.filter((_, candidate) => candidate !== index),
});

export const moveExercise = (
  draft: SessionDraft,
  fromIndex: number,
  toIndex: number,
): SessionDraft => {
  const moved = draft.exercises[fromIndex];

  if (moved === undefined || draft.exercises[toIndex] === undefined) return draft;

  const others = removeExercise(draft, fromIndex).exercises;

  return {
    ...draft,
    exercises: [...others.slice(0, toIndex), moved, ...others.slice(toIndex)],
  };
};

export const setSessionNote = (draft: SessionDraft, note: string): SessionDraft => ({
  ...draft,
  note: note.slice(0, SESSION_NOTE_MAX_LENGTH),
});

export const setPerceivedExertion = (
  draft: SessionDraft,
  perceivedExertion: Option.Option<PerceivedExertion>,
): SessionDraft => ({ ...draft, perceivedExertion });

export const startRestTimer = (
  draft: SessionDraft,
  durationSeconds: number,
  nowMs: number,
): SessionDraft => ({
  ...draft,
  restTimerEndsAt: Option.some(nowMs + durationSeconds * MILLISECONDS_PER_SECOND),
});

export const adjustRestTimer = (draft: SessionDraft, deltaSeconds: number): SessionDraft => ({
  ...draft,
  restTimerEndsAt: Option.map(
    draft.restTimerEndsAt,
    (endsAt) => endsAt + deltaSeconds * MILLISECONDS_PER_SECOND,
  ),
});

export const clearRestTimer = (draft: SessionDraft): SessionDraft => ({
  ...draft,
  restTimerEndsAt: Option.none(),
});

export const addSet = (draft: SessionDraft, exerciseIndex: number): SessionDraft => ({
  ...updateExercise(draft, exerciseIndex, (exercise) => {
    const last = Arr.last(exercise.sets);

    const added = Option.match(last, {
      onNone: () => emptySet(draft.nextKey),
      onSome: (previous) => ({
        ...emptySet(draft.nextKey),
        load: previous.load,
        reps: previous.reps,
      }),
    });

    return { ...exercise, sets: [...exercise.sets, added] };
  }),
  nextKey: draft.nextKey + 1,
});

export const removeSet = (
  draft: SessionDraft,
  exerciseIndex: number,
  key: number,
): SessionDraft => {
  const removed = updateExercise(draft, exerciseIndex, (exercise) => ({
    ...exercise,
    sets: exercise.sets.filter((set) => set.key !== key),
  }));

  return {
    ...removed,
    exercises: removed.exercises.filter((exercise) => exercise.sets.length > 0),
  };
};

export const roundedLoad = (text: string) =>
  Option.filter(
    Option.map(parseDecimal(text), (load) => Math.round(load * 100) / 100),
    isLoad,
  );

export const parsedReps = (text: string) => Option.filter(parseDecimal(text), isReps);

export const isLoadText = (text: string): boolean => Option.isSome(roundedLoad(text));

export const isRepsText = (text: string): boolean => Option.isSome(parsedReps(text));

export const newSetOf = (set: SetFields): Option.Option<NewSet> =>
  Option.map(
    Option.all({ load: roundedLoad(set.load), reps: parsedReps(set.reps) }),
    ({ load, reps }) => ({
      kind: set.warmUp ? ("warmUp" as const) : ("working" as const),
      load,
      reps,
      ...Option.match(set.rir, { onNone: () => ({}), onSome: (rir) => ({ rir }) }),
    }),
  );

export const changeSet = (
  draft: SessionDraft,
  exerciseIndex: number,
  key: number,
  change: SetChange,
): SessionDraft =>
  updateSet(draft, exerciseIndex, key, (set) => {
    const changed = { ...set, ...change };

    return { ...changed, done: set.done && Option.isSome(newSetOf(changed)) };
  });

const suggestionWithoutHistory = (exercise: ExerciseDraft, warmUp: boolean): SetSuggestion => {
  const bodyweightLoad = exercise.bodyweight ? Option.some(0) : Option.none();

  return warmUp
    ? { load: bodyweightLoad, reps: Option.none() }
    : {
        load: Option.orElse(exercise.suggestedLoadKg, () => bodyweightLoad),
        reps: exercise.targetRepsMin,
      };
};

export const suggestionFor = (
  previous: Option.Option<PreviousPerformance>,
  exercise: ExerciseDraft,
  set: SetDraft,
): SetSuggestion => {
  const kind = set.warmUp ? "warmUp" : "working";

  const index = exercise.sets
    .filter((candidate) => candidate.warmUp === set.warmUp)
    .findIndex((candidate) => candidate.key === set.key);

  const before = Option.flatMap(previous, ({ sets }) => {
    const sameKind = sets.filter((candidate) => candidate.kind === kind);

    return Option.orElse(Arr.get(sameKind, index), () => Arr.last(sameKind));
  });

  const prescribedLoad = Option.filter(
    exercise.suggestedLoadKg,
    () => exercise.loadPrescribed && !set.warmUp,
  );

  return Option.match(before, {
    onNone: () => suggestionWithoutHistory(exercise, set.warmUp),
    onSome: ({ load, reps }) =>
      Option.exists(prescribedLoad, (prescribed) => prescribed !== load)
        ? {
            load: prescribedLoad,
            reps: Option.orElse(exercise.targetRepsMin, () => Option.some(reps)),
          }
        : { load: Option.some(load), reps: Option.some(reps) },
  });
};

export const restAfterSet = (
  draft: SessionDraft,
  { restSeconds }: ExerciseDraft,
  nowMs: number,
): SessionDraft =>
  Option.match(restSeconds, {
    onNone: () => clearRestTimer(draft),
    onSome: (seconds) => startRestTimer(draft, seconds, nowMs),
  });

const filledWith = (text: string, suggested: Option.Option<number>) =>
  text.trim() === "" ? Option.match(suggested, { onNone: () => "", onSome: decimalText }) : text;

export const confirmSet = (
  draft: SessionDraft,
  exerciseIndex: number,
  key: number,
  suggestion: SetSuggestion,
): Option.Option<SessionDraft> => {
  const set = draft.exercises[exerciseIndex]?.sets.find((candidate) => candidate.key === key);

  if (set === undefined) return Option.none();

  if (set.done)
    return Option.some(updateSet(draft, exerciseIndex, key, (s) => ({ ...s, done: false })));

  const filled: SetDraft = {
    ...set,
    load: filledWith(set.load, suggestion.load),
    reps: filledWith(set.reps, suggestion.reps),
  };

  return Option.map(newSetOf(filled), () =>
    updateSet(draft, exerciseIndex, key, () => ({ ...filled, done: true })),
  );
};

export const doneSetCount = (draft: SessionDraft): number =>
  draft.exercises.reduce(
    (count, exercise) => count + exercise.sets.filter((set) => set.done).length,
    0,
  );

export const unconfirmedFilledSetCount = (draft: SessionDraft): number =>
  draft.exercises.reduce(
    (count, exercise) =>
      count + exercise.sets.filter((set) => !set.done && Option.isSome(newSetOf(set))).length,
    0,
  );

export const confirmFilledSets = (draft: SessionDraft): SessionDraft => ({
  ...draft,
  exercises: draft.exercises.map((exercise) => ({
    ...exercise,
    sets: exercise.sets.map((set) => ({ ...set, done: set.done || Option.isSome(newSetOf(set)) })),
  })),
});

export const newStrengthSessionFrom = (
  draft: SessionDraft,
  day: Day,
  endedAt: DateTime.Utc,
): Option.Option<NewStrengthSession> => {
  const exercises: ReadonlyArray<NewSessionExercise> = draft.exercises.flatMap((exercise) => {
    const sets = exercise.sets
      .filter((set) => set.done)
      .flatMap((set) => Option.toArray(newSetOf(set)));

    return Arr.isReadonlyArrayNonEmpty(sets) ? [{ exerciseId: exercise.exerciseId, sets }] : [];
  });

  if (!Arr.isReadonlyArrayNonEmpty(exercises)) return Option.none();

  return Option.some({
    day,
    startedAt: draft.startedAt,
    endedAt: DateTime.max(draft.startedAt, endedAt),
    exercises,
    ...Option.match(draft.templateId, {
      onNone: () => ({}),
      onSome: (templateId) => ({ templateId }),
    }),
    ...Option.match(draft.plannedWorkoutId, {
      onNone: () => ({}),
      onSome: (plannedWorkoutId) => ({ plannedWorkoutId }),
    }),
    ...Option.match(draft.perceivedExertion, {
      onNone: () => ({}),
      onSome: (perceivedExertion) => ({ perceivedExertion }),
    }),
    ...Option.match(sessionNoteOf(draft.note), {
      onNone: () => ({}),
      onSome: (note) => ({ note }),
    }),
  });
};
