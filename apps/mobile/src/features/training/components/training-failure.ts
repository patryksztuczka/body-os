import type { TrainingClientError } from "@body-os/client-runtime/training";
import { Cause, Match, Option } from "effect";

import { m } from "../../../paraglide/messages.js";

type SaveFailure =
  | TrainingClientError
  | { readonly _tag: "ExerciseNotFoundError" }
  | { readonly _tag: "TemplateNotFoundError" }
  | { readonly _tag: "PlannedWorkoutNotFoundError" }
  | { readonly _tag: "ExerciseNameTakenError" };

export const failureReason = (cause: Cause.Cause<SaveFailure>): string =>
  Option.match(Cause.findErrorOption(cause), {
    onNone: () => String(Cause.squash(cause)),
    onSome: (error) =>
      Match.value(error).pipe(
        Match.tag("TrainingUnavailableError", ({ reason }) => reason),
        Match.tag("UnauthorizedError", () => m.auth_session_expired()),
        Match.orElse(({ _tag }) => _tag),
      ),
  });
