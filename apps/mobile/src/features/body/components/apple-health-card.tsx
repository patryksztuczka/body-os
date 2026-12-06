import type { BodyClientError } from "@body-os/client-runtime/body";
import { useAtom } from "@effect/atom-react";
import { Match } from "effect";
import { AsyncResult } from "effect/reactivity";

import { m } from "../../../paraglide/messages.js";
import { ActionPromptCard } from "../../../shared/ui/action-prompt-card.tsx";
import { syncAppleHealth } from "../api/apple-health.atoms.ts";
import type { AppleHealthError } from "../api/apple-health.ts";

type SyncResult = AsyncResult.AsyncResult<number, AppleHealthError | BodyClientError>;

const statusOf = (result: SyncResult): string => {
  if (result.waiting) return m.body_apple_health_syncing();

  return AsyncResult.matchWithError(result, {
    onInitial: () => m.body_apple_health_idle(),
    onSuccess: ({ value }) =>
      value === 0 ? m.body_apple_health_nothing() : m.body_apple_health_synced({ count: value }),
    onError: Match.valueTags({
      AppleHealthUnavailableError: () => m.body_apple_health_unavailable(),
      AppleHealthReadError: ({ reason }) => m.body_apple_health_failed({ reason }),
      BodyUnavailableError: ({ reason }) => m.body_save_failed({ reason }),
      UnauthorizedError: () => m.auth_session_expired(),
    }),
    onDefect: (defect) => m.body_apple_health_failed({ reason: String(defect) }),
  });
};

export const AppleHealthCard = () => {
  const [result, sync] = useAtom(syncAppleHealth);

  return (
    <ActionPromptCard
      title={m.body_apple_health_title()}
      body={statusOf(result)}
      actionLabel={m.body_apple_health_sync()}
      onAction={() => sync()}
      testID="body-apple-health"
    />
  );
};
