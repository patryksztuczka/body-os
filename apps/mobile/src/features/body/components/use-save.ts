import type { BodyClientError } from "@body-os/client-runtime/body";
import { useAtomSet } from "@effect/atom-react";
import { Cause, Data, Exit, Match, Option } from "effect";
import type { Atom } from "effect/reactivity";
import { useState } from "react";

import { m } from "../../../paraglide/messages.js";

export type SaveState = Data.TaggedEnum<{
  Idle: {};
  Invalid: { readonly message: string };
  Saving: {};
  Saved: {};
  Failed: { readonly reason: string };
}>;

export const SaveState = Data.taggedEnum<SaveState>();

const reasonOf = (cause: Cause.Cause<BodyClientError>) =>
  Option.match(Cause.findErrorOption(cause), {
    onNone: () => String(Cause.squash(cause)),
    onSome: Match.valueTags({
      BodyUnavailableError: ({ reason }) => reason,
      UnauthorizedError: () => m.auth_session_expired(),
    }),
  });

export const useSave = <Input, Output>(atom: Atom.AtomResultFn<Input, Output, BodyClientError>) => {
  const save = useAtomSet(atom, { mode: "promiseExit" });
  const [state, setState] = useState<SaveState>(SaveState.Idle());

  const run = async (input: Input) => {
    setState(SaveState.Saving());

    const exit = await save(input);

    setState(
      Exit.isSuccess(exit) ? SaveState.Saved() : SaveState.Failed({ reason: reasonOf(exit.cause) }),
    );

    return Exit.isSuccess(exit);
  };

  const refuse = (message: string) => setState(SaveState.Invalid({ message }));

  return { state, saving: SaveState.$is("Saving")(state), run, refuse } as const;
};
