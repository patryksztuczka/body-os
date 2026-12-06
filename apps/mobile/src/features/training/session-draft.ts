import type { Day } from "@body-os/domain/telemetry/day";
import type { Exercise, ExerciseId } from "@body-os/domain/training/exercise";
import { Load, Reps } from "@body-os/domain/training/set";
import type { NewSet } from "@body-os/domain/training/set";
import type {
  NewSessionExercise,
  NewStrengthSession,
} from "@body-os/domain/training/strength-session";
import type { Template, TemplateId } from "@body-os/domain/training/template";
import type { PreviousPerformance } from "@body-os/domain/training/training-load";
import { Array as Arr, DateTime, Option, Schema } from "effect";

import { decimalText, parseDecimal } from "../../shared/decimal.ts";

export type SetDraft = {
  readonly key: number;
  readonly load: string;
  readonly reps: string;
  readonly rir: Option.Option<number>;
  readonly warmUp: boolean;
  readonly done: boolean;
};

export type ExerciseDraft = {
  readonly exerciseId: ExerciseId;
  readonly name: string;
  readonly fromTemplate: boolean;
  readonly sets: ReadonlyArray<SetDraft>;
};

export type SessionDraft = {
  readonly templateId: Option.Option<TemplateId>;
  readonly templateName: Option.Option<string>;
  readonly startedAt: DateTime.Utc;
  readonly nextKey: number;
  readonly exercises: ReadonlyArray<ExerciseDraft>;
};

export type SetSuggestion = { readonly load: number; readonly reps: number };

export type SetChange = Partial<Pick<SetDraft, "load" | "reps" | "rir" | "warmUp">>;

const isLoad = Schema.is(Load);

const isReps = Schema.is(Reps);

const emptySet = (key: number, rir: Option.Option<number>): SetDraft => ({
  key,
  load: "",
  reps: "",
  rir,
  warmUp: false,
  done: false,
});

export const sessionFromTemplate = (
  template: Template,
  catalog: ReadonlyArray<Exercise>,
  startedAt: DateTime.Utc,
): SessionDraft => {
  let nextKey = 0;

  const exercises = template.exercises.flatMap((planned) => {
    const exercise = catalog.find((candidate) => candidate.id === planned.exerciseId);

    if (exercise === undefined) return [];

    const rir = Option.fromNullishOr(planned.targetRir);
    const sets = Array.from({ length: planned.targetSets }, () => emptySet(nextKey++, rir));

    return [{ exerciseId: exercise.id, name: exercise.name, fromTemplate: true, sets }];
  });

  return {
    templateId: Option.some(template.id),
    templateName: Option.some(template.name),
    startedAt,
    nextKey,
    exercises,
  };
};

export const adHocSession = (startedAt: DateTime.Utc): SessionDraft => ({
  templateId: Option.none(),
  templateName: Option.none(),
  startedAt,
  nextKey: 0,
  exercises: [],
});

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
      exerciseId: exercise.id,
      name: exercise.name,
      fromTemplate: false,
      sets: [emptySet(draft.nextKey, Option.none())],
    },
  ],
});

export const addSet = (draft: SessionDraft, exerciseIndex: number): SessionDraft => ({
  ...updateExercise(draft, exerciseIndex, (exercise) => {
    const last = Arr.last(exercise.sets);

    const added = Option.match(last, {
      onNone: () => emptySet(draft.nextKey, Option.none()),
      onSome: (previous) => ({
        ...emptySet(draft.nextKey, previous.rir),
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

export const changeSet = (
  draft: SessionDraft,
  exerciseIndex: number,
  key: number,
  change: SetChange,
): SessionDraft =>
  updateSet(draft, exerciseIndex, key, (set) => ({
    ...set,
    ...change,
    done: change.load === undefined && change.reps === undefined ? set.done : false,
  }));

export const suggestionFor = (
  previous: Option.Option<PreviousPerformance>,
  setIndex: number,
): Option.Option<SetSuggestion> =>
  Option.flatMap(previous, ({ sets }) =>
    Option.map(
      Option.orElse(Arr.get(sets, setIndex), () => Arr.last(sets)),
      ({ load, reps }) => ({
        load,
        reps,
      }),
    ),
  );

const roundedLoad = (text: string) =>
  Option.filter(
    Option.map(parseDecimal(text), (load) => Math.round(load * 100) / 100),
    isLoad,
  );

const parsedReps = (text: string) => Option.filter(parseDecimal(text), isReps);

const newSetOf = (set: SetDraft): Option.Option<NewSet> =>
  Option.map(
    Option.all({ load: roundedLoad(set.load), reps: parsedReps(set.reps) }),
    ({ load, reps }) => ({
      kind: set.warmUp ? ("warmUp" as const) : ("working" as const),
      load,
      reps,
      ...Option.match(set.rir, { onNone: () => ({}), onSome: (rir) => ({ rir }) }),
    }),
  );

export const confirmSet = (
  draft: SessionDraft,
  exerciseIndex: number,
  key: number,
  suggestion: Option.Option<SetSuggestion>,
): Option.Option<SessionDraft> => {
  const set = draft.exercises[exerciseIndex]?.sets.find((candidate) => candidate.key === key);

  if (set === undefined) return Option.none();

  if (set.done)
    return Option.some(updateSet(draft, exerciseIndex, key, (s) => ({ ...s, done: false })));

  const filled: SetDraft = {
    ...set,
    load:
      set.load.trim() === ""
        ? Option.match(suggestion, { onNone: () => "", onSome: ({ load }) => decimalText(load) })
        : set.load,
    reps:
      set.reps.trim() === ""
        ? Option.match(suggestion, { onNone: () => "", onSome: ({ reps }) => String(reps) })
        : set.reps,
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
  });
};
