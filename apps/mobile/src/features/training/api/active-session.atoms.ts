import { Option } from "effect";
import { Atom } from "effect/reactivity";

import type { SessionDraft } from "../session-draft.ts";

export const activeSession = Atom.make<Option.Option<SessionDraft>>(Option.none()).pipe(
  Atom.keepAlive,
);
