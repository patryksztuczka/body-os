import { useAtomSet, useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { useEffect, useEffectEvent, useRef, useState } from "react";

const AUTOSAVE_PAUSE = "700 millis";

const pausedDraftOf = (draft: string) => {
  const typed = Atom.make(draft);

  return { typed, paused: Atom.debounce(typed, AUTOSAVE_PAUSE) };
};

export const useAutosave = (draft: string, save: () => void): (() => void) => {
  const [atoms] = useState(() => pausedDraftOf(draft));
  const setTyped = useAtomSet(atoms.typed);
  const paused = useAtomValue(atoms.paused);
  const saved = useRef(draft);
  const onPause = useEffectEvent(save);

  useEffect(() => setTyped(draft), [draft, setTyped]);

  useEffect(() => {
    if (paused === saved.current) return;

    saved.current = paused;
    onPause();
  }, [paused]);

  return () => {
    if (draft === saved.current) return;

    saved.current = draft;
    save();
  };
};
