import { Equal, Option } from "effect";
import { useState } from "react";

import { editedExercisesOf, exerciseIssueCount } from "../session-edit.ts";
import type { EditChange, SessionEdit } from "../session-edit.ts";

export const useSessionEdit = (initial: () => SessionEdit) => {
  const [untouched] = useState(initial);

  const [{ edit, opened }, setState] = useState<{
    readonly edit: SessionEdit;
    readonly opened: ReadonlySet<number>;
  }>(() => ({
    edit: untouched,
    opened: new Set(untouched.exercises.flatMap(({ key, flagged }) => (flagged ? [key] : []))),
  }));

  const open = (keys: ReadonlyArray<number>) =>
    setState((current) => ({ ...current, opened: new Set([...current.opened, ...keys]) }));

  const toggle = (key: number) =>
    setState((current) => {
      const next = new Set(current.opened);

      if (!next.delete(key)) next.add(key);

      return { ...current, opened: next };
    });

  const change = (update: EditChange) =>
    setState((current) => {
      const currentKeys = new Set(current.edit.exercises.map(({ key }) => key));
      const pendingOpen = [...current.opened].some((key) => !currentKeys.has(key));

      const currentSetKeys = new Set(
        current.edit.exercises.flatMap(({ sets }) => sets.map(({ key }) => key)),
      );

      const openedSetKeys = new Set(
        current.edit.exercises.flatMap((exercise) =>
          current.opened.has(exercise.key) ? exercise.sets.map(({ key }) => key) : [],
        ),
      );

      const nextEdit = update(current.edit);

      const nextOpened = new Set(
        nextEdit.exercises.flatMap((exercise) =>
          current.opened.has(exercise.key) ||
          exercise.sets.some(({ key }) => openedSetKeys.has(key)) ||
          (pendingOpen && exercise.sets.some(({ key }) => !currentSetKeys.has(key)))
            ? [exercise.key]
            : [],
        ),
      );

      return { edit: nextEdit, opened: nextOpened };
    });

  const complete = () => {
    const exercises = editedExercisesOf(edit);

    if (Option.isNone(exercises)) {
      open(
        edit.exercises.flatMap((exercise) =>
          exerciseIssueCount(exercise) > 0 ? [exercise.key] : [],
        ),
      );
    }

    return exercises;
  };

  return {
    edit,
    isChanged: !Equal.equals(edit, untouched),
    opened,
    toggle,
    open,
    complete,
    change,
  };
};
