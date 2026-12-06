import { mcpClientProfile } from "@body-os/client-runtime/identity";
import { Button } from "@body-os/ui/components/button";
import { useAtomRefresh, useAtomValue } from "@effect/atom-react";
import { Match } from "effect";
import { AsyncResult } from "effect/reactivity";
import { CheckIcon } from "lucide-react";
import { useState } from "react";
import { useSearchParams } from "react-router";

import { m } from "../../../paraglide/messages.js";
import { BrandMark } from "../../../shared/brand/wordmark.tsx";
import { useAuthGateway } from "../api/auth-gateway-context.tsx";
import { AuthPage, Notice } from "../components/auth-page.tsx";
import { isMcpRequestExpired, mcpClientRequest } from "../mcp-client-request.ts";
import type { McpClientRequest } from "../mcp-client-request.ts";

const SCOPE_LABELS = new Map<string, () => string>([
  ["openid", m.auth_consent_scope_openid],
  ["profile", m.auth_consent_scope_profile],
  ["email", m.auth_consent_scope_email],
  ["offline_access", m.auth_consent_scope_offline_access],
]);

const scopeLabel = (scope: string) =>
  SCOPE_LABELS.get(scope)?.() ?? m.auth_consent_scope_other({ scope });

const InvalidRequest = () => (
  <AuthPage title={m.auth_consent_invalid_title()} description={m.auth_consent_invalid_body()} />
);

const ClientMeetsBrand = ({ client }: { readonly client: string }) => (
  <div aria-hidden="true" className="flex items-center gap-3">
    <span className="flex size-14 items-center justify-center rounded-[18px] bg-linear-to-b from-white to-[#eff1fa] font-serif text-[26px] leading-7 font-medium text-ink-primary shadow-[inset_0_1px_0_#fff,inset_0_-3px_0_rgba(67,85,199,0.09),0_0_0_1px_rgba(27,34,54,0.06),0_8px_14px_-8px_rgba(28,42,110,0.32)]">
      {client.slice(0, 1).toUpperCase()}
    </span>
    <span className="flex gap-1">
      <span className="size-1 rounded-full bg-[#b9bed3]" />
      <span className="size-1 rounded-full bg-ink-tertiary" />
      <span className="size-1 rounded-full bg-tint-primary" />
    </span>
    <BrandMark className="size-14 rounded-[14px] shadow-[0_8px_14px_-8px_rgba(20,30,90,0.55)]" />
  </div>
);

type Decision =
  | { readonly kind: "idle" }
  | { readonly kind: "sending" }
  | { readonly kind: "failed"; readonly reason: string }
  | { readonly kind: "expired" };

const ConsentForm = ({
  request,
  client,
}: {
  readonly request: McpClientRequest;
  readonly client: string;
}) => {
  const gateway = useAuthGateway();
  const [decision, setDecision] = useState<Decision>({ kind: "idle" });

  const answer = async (allow: boolean) => {
    setDecision({ kind: "sending" });

    const result = await gateway.answerConsent(allow);

    if (result.ok && result.url !== undefined) {
      gateway.followRedirect(result.url);
    } else if (!result.ok && !isMcpRequestExpired(result.code)) {
      setDecision({ kind: "failed", reason: result.message });
    } else {
      setDecision({ kind: "expired" });
    }
  };

  if (decision.kind === "expired") return <InvalidRequest />;

  return (
    <AuthPage
      lead={<ClientMeetsBrand client={client} />}
      title={m.auth_consent_title({ client })}
      description={m.auth_consent_description({ client })}
    >
      <ul className="flex flex-col rounded-panel border border-surface-divider bg-surface-card px-[18px] py-1.5 shadow-control">
        {request.scopes.map((scope) => (
          <li
            key={scope}
            className="flex items-center gap-3 border-b border-surface-divider py-3 text-[15px] leading-5 text-ink-primary last:border-b-0"
          >
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-tint-soft">
              <CheckIcon
                aria-hidden="true"
                strokeWidth={2.6}
                className="size-3.5 text-tint-primary"
              />
            </span>
            {scopeLabel(scope)}
          </li>
        ))}
      </ul>
      <div className="flex flex-col gap-4">
        <div className="flex gap-2.5">
          <Button
            type="button"
            variant="outline"
            className="flex-1"
            disabled={decision.kind === "sending"}
            onClick={() => answer(false)}
          >
            {m.auth_consent_deny()}
          </Button>
          <Button
            type="button"
            className="flex-1"
            disabled={decision.kind === "sending"}
            onClick={() => answer(true)}
          >
            {m.auth_consent_allow()}
          </Button>
        </div>
        {request.returnsTo === undefined ? undefined : (
          <p className="text-center text-[13px] leading-[18px] text-ink-tertiary">
            {m.auth_consent_returns_to({ host: request.returnsTo })}
          </p>
        )}
        {decision.kind === "failed" ? (
          <Notice tone="error">{m.auth_failed({ reason: decision.reason })}</Notice>
        ) : undefined}
      </div>
    </AuthPage>
  );
};

const ProfileUnavailable = ({
  reason,
  onRetry,
}: {
  readonly reason: string;
  readonly onRetry: () => void;
}) => (
  <AuthPage title={m.auth_consent_unavailable_title()}>
    <Notice tone="error">{m.auth_failed({ reason })}</Notice>
    <Button type="button" variant="outline" className="w-full" onClick={onRetry}>
      {m.auth_consent_retry()}
    </Button>
  </AuthPage>
);

const Consent = ({ request }: { readonly request: McpClientRequest }) => {
  const profileAtom = mcpClientProfile(request.clientId);
  const profile = useAtomValue(profileAtom);
  const retry = useAtomRefresh(profileAtom);

  return AsyncResult.matchWithError(profile, {
    onInitial: () => undefined,
    onSuccess: ({ value }) => <ConsentForm request={request} client={value.displayName} />,
    onError: (error) =>
      Match.valueTags(error, {
        McpClientNotFoundError: () => <InvalidRequest />,
        UnauthorizedError: () => undefined,
        McpClientDirectoryUnavailableError: ({ reason }) => (
          <ProfileUnavailable reason={reason} onRetry={retry} />
        ),
      }),
    onDefect: (defect) => <ProfileUnavailable reason={String(defect)} onRetry={retry} />,
  });
};

export const ConsentPage = () => {
  const [searchParams] = useSearchParams();
  const request = mcpClientRequest(searchParams);

  if (request === undefined) return <InvalidRequest />;

  return <Consent request={request} />;
};
