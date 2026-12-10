import { Equal, Option } from "effect";
import { useState } from "react";

import { editedExercisesOf, exerciseIssueCount } from "../session-edit.ts";
import type { EditChange, SessionEdit } from "../session-edit.ts";

export const useSessionEdit = (initial: () => SessionEdit) => {
  const [untouched] = useState(initial);
  const [edit, setEdit] = useState(untouched);

  const [opened, setOpened] = useState<ReadonlySet<number>>(
    () => new Set(edit.exercises.flatMap(({ key, flagged }) => (flagged ? [key] : []))),
  );

  const open = (keys: ReadonlyArray<number>) =>
    setOpened((current) => new Set([...current, ...keys]));

  const toggle = (key: number) =>
    setOpened((current) => {
      const next = new Set(current);

      if (!next.delete(key)) next.add(key);

      return next;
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
    change: (update: EditChange) => setEdit(update),
  };
};
