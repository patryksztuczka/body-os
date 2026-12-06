import type { ConsentsError } from "@body-os/client-runtime/identity";
import { Match } from "effect";
import { AsyncResult } from "effect/reactivity";

import { m } from "../../../paraglide/messages.js";

export const failureMessage = <A>(
  result: AsyncResult.AsyncResult<A, ConsentsError>,
): string | undefined =>
  AsyncResult.matchWithError(result, {
    onInitial: () => undefined,
    onSuccess: () => undefined,
    onError: (error) =>
      Match.valueTags(error, {
        UnauthorizedError: () => undefined,
        ConsentsUnavailableError: ({ reason }) => m.mcp_clients_failed({ reason }),
      }),
    onDefect: (defect) => m.mcp_clients_failed({ reason: String(defect) }),
  });
