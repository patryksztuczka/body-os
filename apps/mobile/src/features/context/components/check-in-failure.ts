import type { CheckInsError } from "@body-os/client-runtime/context";
import { Match } from "effect";
import { AsyncResult } from "effect/reactivity";

export const failureReason = <A>(
  result: AsyncResult.AsyncResult<A, CheckInsError>,
): string | undefined =>
  AsyncResult.matchWithError(result, {
    onInitial: () => undefined,
    onSuccess: () => undefined,
    onError: (error) =>
      Match.valueTags(error, {
        UnauthorizedError: () => undefined,
        CheckInsUnavailableError: ({ reason }) => reason,
      }),
    onDefect: (defect) => String(defect),
  });
