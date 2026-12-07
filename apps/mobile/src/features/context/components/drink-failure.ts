import type { DrinksError } from "@body-os/client-runtime/context";
import { Cause, Match, Option } from "effect";

import { m } from "../../../paraglide/messages.js";

export const drinkFailureReason = (cause: Cause.Cause<DrinksError>): string =>
  Option.match(Cause.findErrorOption(cause), {
    onNone: () => String(Cause.squash(cause)),
    onSome: (error) =>
      Match.valueTags(error, {
        UnauthorizedError: () => m.auth_session_expired(),
        DrinksUnavailableError: ({ reason }) => reason,
      }),
  });
