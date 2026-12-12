import type { Exercise, ExerciseId } from "@body-os/domain/training/exercise";
import { UNKNOWN_GARMIN_CATEGORY } from "@body-os/domain/training/exercise";
import type { LoggedSet } from "@body-os/domain/training/set";
import { DraftIssue } from "@body-os/domain/training/strength-session";
import type {
  DetectedExercise,
  DraftReview,
  NewSessionExercise,
  PerceivedExertion,
  StrengthSession,
} from "@body-os/domain/training/strength-session";
import { Array as Arr, Option } from "effect";

import { decimalText } from "../../shared/decimal.ts";
import { exerciseNameOf } from "./labels.ts";
import type { WatchName } from "./labels.ts";
import {
  isBodyweight,
  isLoadText,
  isRepsText,
  newSetOf,
  parsedReps,
  roundedLoad,
} from "./session-draft.ts";
import type { SetChange, SetFields } from "./session-draft.ts";

type NamedExercise = { readonly id: ExerciseId; readonly name: string };

type EditedSet = SetFields & { readonly key: number };

export type EditedExercise = {
  readonly key: number;
  readonly exercise: Option.Option<NamedExercise>;
  readonly detected: boolean;
  readonly watchName: Option.Option<WatchName>;
  readonly flagged: boolean;
  readonly sets: ReadonlyArray<EditedSet>;
};

export type SessionEdit = {
  readonly nextKey: number;
  readonly note: string;
  readonly perceivedExertion: Option.Option<PerceivedExertion>;
  readonly exercises: ReadonlyArray<EditedExercise>;
};

export type EditChange = (edit: SessionEdit) => SessionEdit;

const setFieldsOf = ({ kind, load, reps, rir }: LoggedSet): SetFields => ({
  load: decimalText(load),
  reps: String(reps),
  rir: Option.fromNullOr(rir),
  warmUp: kind === "warmUp",
});

type Entry = Omit<EditedExercise, "key" | "sets"> & { readonly sets: ReadonlyArray<SetFields> };

const withEntry = (edit: SessionEdit, { sets, ...entry }: Entry): SessionEdit => ({
  ...edit,
  nextKey: edit.nextKey + 1 + sets.length,
  exercises: Arr.append(edit.exercises, {
    ...entry,
    key: edit.nextKey,
    sets: sets.map((set, index) => ({ ...set, key: edit.nextKey + 1 + index })),
  }),
});

const plainEntry = {
  detected: false,
  watchName: Option.none(),
  flagged: false,
} as const;

const sameExercise = (left: EditedExercise, right: EditedExercise) =>
  Option.isSome(left.exercise) &&
  Option.isSome(right.exercise) &&
  left.exercise.value.id === right.exercise.value.id;

const mergeAdjacentExercises = (
  exercises: ReadonlyArray<EditedExercise>,
): ReadonlyArray<EditedExercise> => {
  const merged: Array<EditedExercise> = [];

  for (const exercise of exercises) {
    const previous = merged.at(-1);

    if (previous !== undefined && sameExercise(previous, exercise)) {
      merged[merged.length - 1] = {
        ...previous,
        detected: previous.detected || exercise.detected,
        watchName: Option.orElse(previous.watchName, () => exercise.watchName),
        flagged: previous.flagged || exercise.flagged,
        sets: [...previous.sets, ...exercise.sets],
      };
    } else {
      merged.push(exercise);
    }
  }

  return merged;
};

const inCatalog = (id: ExerciseId, catalog: ReadonlyArray<Exercise>): NamedExercise =>
  catalog.find((exercise) => exercise.id === id) ?? { id, name: exerciseNameOf(Option.none()) };

const editWith = (
  { note, perceivedExertion }: StrengthSession,
  entries: ReadonlyArray<Entry>,
): SessionEdit => {
  const built = entries.reduce<SessionEdit>(withEntry, {
    nextKey: 0,
    note: note ?? "",
    perceivedExertion: Option.fromNullOr(perceivedExertion),
    exercises: [],
  });

  return { ...built, exercises: mergeAdjacentExercises(built.exercises) };
};

export const editOfSession = (
  session: StrengthSession,
  catalog: ReadonlyArray<Exercise>,
): SessionEdit =>
  editWith(
    session,
    session.exercises.map(({ exerciseId, sets }) => ({
      ...plainEntry,
      exercise: Option.some(inCatalog(exerciseId, catalog)),
      sets: sets.map(setFieldsOf),
    })),
  );

const watchNameOf = ({
  garminCategory,
  garminExerciseName,
}: DetectedExercise): Option.Option<WatchName> =>
  garminCategory === null || garminCategory === UNKNOWN_GARMIN_CATEGORY
    ? Option.none()
    : Option.some({ garminCategory, garminExerciseName });

const missingFieldsOf = (issues: ReadonlyArray<DraftIssue>, position: number) => {
  const loads = new Set<number>();
  const reps = new Set<number>();

  for (const issue of issues) {
    if (DraftIssue.guards.MissingLoad(issue) && issue.position === position) {
      loads.add(issue.setNumber);
    }

    if (DraftIssue.guards.MissingReps(issue) && issue.position === position) {
      reps.add(issue.setNumber);
    }
  }

  return { loads, reps };
};

export const editOfDraft = (
  draft: StrengthSession,
  catalog: ReadonlyArray<Exercise>,
): SessionEdit => {
  if (draft.draftReview === null) return editOfSession(draft, catalog);

  const { detectedExercises, issues } = draft.draftReview;

  return editWith(
    draft,
    detectedExercises.map((detected) => {
      const missing = missingFieldsOf(issues, detected.position);

      return {
        ...plainEntry,
        detected: true,
        exercise: Option.map(Option.fromNullOr(detected.exerciseId), (id) =>
          inCatalog(id, catalog),
        ),
        watchName: watchNameOf(detected),
        flagged: detected.exerciseId === null || missing.loads.size + missing.reps.size > 0,
        sets: detected.sets.map((set, index) => {
          const fields = setFieldsOf(set);

          return {
            ...fields,
            load: missing.loads.has(index + 1) ? "" : fields.load,
            reps: missing.reps.has(index + 1) ? "" : fields.reps,
          };
        }),
      };
    }),
  );
};

export const skippedExercisesOf = ({ draftReview }: StrengthSession): ReadonlyArray<ExerciseId> =>
  (draftReview?.issues ?? []).flatMap((issue) =>
    DraftIssue.guards.SkippedPlannedExercise(issue) ? [issue.exerciseId] : [],
  );

const updateExercise =
  (key: number, update: (exercise: EditedExercise) => EditedExercise): EditChange =>
  (edit) => ({
    ...edit,
    exercises: edit.exercises.map((exercise) =>
      exercise.key === key ? update(exercise) : exercise,
    ),
  });

export const changeEditedSet = (key: number, setKey: number, change: SetChange): EditChange =>
  updateExercise(key, (exercise) => ({
    ...exercise,
    sets: exercise.sets.map((set) => (set.key === setKey ? { ...set, ...change } : set)),
  }));

export const addEditedSet =
  (key: number): EditChange =>
  (edit) => ({
    ...updateExercise(key, (exercise) => {
      const last = exercise.sets.at(-1);

      return {
        ...exercise,
        sets: [
          ...exercise.sets,
          {
            key: edit.nextKey,
            load: last?.load ?? "",
            reps: last?.reps ?? "",
            rir: Option.none(),
            warmUp: false,
          },
        ],
      };
    })(edit),
    nextKey: edit.nextKey + 1,
  });

export const removeEditedExercise =
  (key: number): EditChange =>
  (edit) => ({
    ...edit,
    exercises: mergeAdjacentExercises(edit.exercises.filter((exercise) => exercise.key !== key)),
  });

export const removeEditedSet =
  (key: number, setKey: number): EditChange =>
  (edit) => {
    const removed = updateExercise(key, (exercise) => ({
      ...exercise,
      sets: exercise.sets.filter((set) => set.key !== setKey),
    }))(edit);

    return {
      ...removed,
      exercises: mergeAdjacentExercises(
        removed.exercises.filter((exercise) => exercise.sets.length > 0),
      ),
    };
  };

const blankLoadOf = (exercise: Exercise) => (isBodyweight(exercise) ? "0" : "");

export const addEditedExercise =
  (exercise: Exercise): EditChange =>
  (edit) => {
    const added = withEntry(edit, {
      ...plainEntry,
      exercise: Option.some(exercise),
      sets: [{ load: blankLoadOf(exercise), reps: "", rir: Option.none(), warmUp: false }],
    });

    return { ...added, exercises: mergeAdjacentExercises(added.exercises) };
  };

const watchNameKey = ({ garminCategory, garminExerciseName }: WatchName) =>
  `${garminCategory}/${garminExerciseName ?? ""}`;

const hasSameWatchName = (left: EditedExercise, right: EditedExercise) =>
  Option.exists(Option.map(left.watchName, watchNameKey), (name) =>
    Option.contains(Option.map(right.watchName, watchNameKey), name),
  );

export const matchEditedExercise =
  (key: number, exercise: Exercise): EditChange =>
  (edit) => {
    const target = edit.exercises.find((candidate) => candidate.key === key);

    if (target === undefined) return edit;

    return {
      ...edit,
      exercises: mergeAdjacentExercises(
        edit.exercises.map((candidate) =>
          candidate.key === key ||
          (Option.isNone(candidate.exercise) && hasSameWatchName(candidate, target))
            ? {
                ...candidate,
                exercise: Option.some(exercise),
                sets: candidate.sets.map((set) => ({
                  ...set,
                  load: set.load.trim() === "" ? blankLoadOf(exercise) : set.load,
                })),
              }
            : candidate,
        ),
      ),
    };
  };

export const reassignEditedSet =
  (exerciseKey: number, setKey: number, exercise: Exercise): EditChange =>
  (edit) => {
    const cardIndex = edit.exercises.findIndex((candidate) => candidate.key === exerciseKey);
    const card = edit.exercises[cardIndex];

    if (card === undefined || Option.exists(card.exercise, ({ id }) => id === exercise.id)) {
      return edit;
    }

    const setIndex = card.sets.findIndex((candidate) => candidate.key === setKey);
    const target = card.sets[setIndex];

    if (target === undefined) return edit;

    const before = card.sets.slice(0, setIndex);
    const after = card.sets.slice(setIndex + 1);

    const moved: EditedSet = {
      ...target,
      load: target.load.trim() === "" ? blankLoadOf(exercise) : target.load,
    };

    const movedKey = edit.nextKey;
    const afterKey = edit.nextKey + 1;
    const nextKey = after.length > 0 ? edit.nextKey + 2 : edit.nextKey + 1;

    const replacement: ReadonlyArray<EditedExercise> = [
      ...(before.length > 0 ? [{ ...card, sets: before }] : []),
      {
        key: movedKey,
        exercise: Option.some(exercise),
        detected: card.detected,
        watchName: before.length === 0 && after.length === 0 ? card.watchName : Option.none(),
        flagged: card.flagged,
        sets: [moved],
      },
      ...(after.length > 0 ? [{ ...card, key: afterKey, sets: after }] : []),
    ];

    return {
      ...edit,
      nextKey,
      exercises: mergeAdjacentExercises([
        ...edit.exercises.slice(0, cardIndex),
        ...replacement,
        ...edit.exercises.slice(cardIndex + 1),
      ]),
    };
  };

export const exerciseIssueCount = ({ exercise, sets }: EditedExercise): number =>
  sets.reduce(
    (count, { load, reps }) => count + (isLoadText(load) ? 0 : 1) + (isRepsText(reps) ? 0 : 1),
    Option.isNone(exercise) ? 1 : 0,
  );

export const editedExercisesOf = ({
  exercises,
}: SessionEdit): Option.Option<ReadonlyArray<NewSessionExercise>> =>
  Option.filter(
    Option.all(
      exercises.map(({ exercise, sets }) =>
        Option.map(Option.all([exercise, Option.all(sets.map(newSetOf))]), ([{ id }, logged]) => ({
          exerciseId: id,
          sets: logged,
        })),
      ),
    ),
    (logged) => logged.length > 0,
  );

export const draftReviewOf = (
  { exercises }: SessionEdit,
  skipped: ReadonlyArray<ExerciseId>,
): DraftReview => {
  const issues: Array<DraftIssue> = [];

  const detectedExercises: ReadonlyArray<DetectedExercise> = exercises.map(
    ({ exercise, watchName, sets }, position) => {
      const exerciseId = Option.match(exercise, {
        onNone: () => null,
        onSome: ({ id }) => id,
      });

      if (exerciseId === null) {
        issues.push(DraftIssue.cases.UnmatchedExercise.make({ position }));
      }

      const logged = sets.map((set, index): LoggedSet => {
        const setNumber = index + 1;
        const load = roundedLoad(set.load);
        const reps = parsedReps(set.reps);

        if (Option.isNone(load)) {
          issues.push(DraftIssue.cases.MissingLoad.make({ position, setNumber }));
        }

        if (Option.isNone(reps)) {
          issues.push(DraftIssue.cases.MissingReps.make({ position, setNumber }));
        }

        return {
          kind: set.warmUp ? "warmUp" : "working",
          load: Option.getOrElse(load, () => 0),
          reps: Option.getOrElse(reps, () => 1),
          rir: Option.getOrNull(set.rir),
        };
      });

      return {
        position,
        garminCategory: Option.match(watchName, {
          onNone: () => null,
          onSome: ({ garminCategory }) => garminCategory,
        }),
        garminExerciseName: Option.match(watchName, {
          onNone: () => null,
          onSome: ({ garminExerciseName }) => garminExerciseName,
        }),
        exerciseId,
        sets: logged,
      };
    },
  );

  for (const exerciseId of skipped) {
    issues.push(DraftIssue.cases.SkippedPlannedExercise.make({ exerciseId }));
  }

  return { detectedExercises, issues };
};
