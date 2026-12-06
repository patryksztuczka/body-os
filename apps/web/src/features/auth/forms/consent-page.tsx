import { mcpClientProfile } from "@body-os/client-runtime/identity";
import { Button } from "@body-os/ui/components/button";
import { useAtomRefresh, useAtomValue } from "@effect/atom-react";
import { Match } from "effect";
import { AsyncResult } from "effect/reactivity";
import { CheckIcon } from "lucide-react";
import { useState } from "react";
import { useSearchParams } from "react-router";

import { m } from "../../../paraglide/messages.js";
import { BrandMark } from "../../../shared/brand/brand-mark.tsx";
import { PRIMARY_ACTION, SECONDARY_ACTION } from "../../../shared/ui/action.ts";
import { useAuthGateway } from "../api/auth-gateway-context.tsx";
import { AuthLayout } from "../components/auth-layout.tsx";
import { AuthHeading, ClientInitial, Notice } from "../components/auth-page.tsx";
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
  <AuthHeading title={m.auth_consent_invalid_title()} description={m.auth_consent_invalid_body()} />
);

const Handshake = ({ client }: { readonly client: string }) => (
  <div aria-hidden="true" className="flex items-center gap-3">
    <ClientInitial name={client} size="large" />
    <span className="flex gap-1">
      <span className="size-1 rounded-[2px] bg-[#B9BED3]" />
      <span className="size-1 rounded-[2px] bg-ink-tertiary" />
      <span className="size-1 rounded-[2px] bg-tint-primary" />
    </span>
    <span className="flex rounded-[14px] shadow-[0_8px_14px_-8px_#141E5A8C]">
      <BrandMark className="size-14" />
    </span>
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
    <>
      <Handshake client={client} />
      <AuthHeading
        title={m.auth_consent_title({ client })}
        description={m.auth_consent_description({ client })}
      />
      <ul className="flex flex-col divide-y divide-surface-divider rounded-[22px] border border-[#1B223614] bg-white px-[18px] py-1.5 shadow-quiet">
        {request.scopes.map((scope) => (
          <li
            key={scope}
            className="flex items-center gap-3 py-3 text-[15px] leading-5 text-ink-primary"
          >
            <span
              aria-hidden="true"
              className="flex size-6 shrink-0 items-center justify-center rounded-[12px] bg-tint-soft"
            >
              <CheckIcon className="size-3.5 text-tint-primary" strokeWidth={2.6} />
            </span>
            {scopeLabel(scope)}
          </li>
        ))}
      </ul>
      {decision.kind === "failed" ? (
        <Notice tone="error">{m.auth_failed({ reason: decision.reason })}</Notice>
      ) : undefined}
      <div className="flex flex-col items-center gap-4">
        <div className="flex gap-2.5 self-stretch">
          <Button
            type="button"
            variant="outline"
            className={`${SECONDARY_ACTION} flex-1`}
            disabled={decision.kind === "sending"}
            onClick={() => answer(false)}
          >
            {m.auth_consent_deny()}
          </Button>
          <Button
            type="button"
            className={`${PRIMARY_ACTION} flex-1`}
            disabled={decision.kind === "sending"}
            onClick={() => answer(true)}
          >
            {m.auth_consent_allow()}
          </Button>
        </div>
        {request.returnsTo === undefined ? undefined : (
          <p className="text-center text-[13px] leading-[18px] text-ink-tertiary">
            {m.auth_consent_returns_to()}{" "}
            <span className="font-medium text-ink-secondary">{request.returnsTo}</span>
          </p>
        )}
      </div>
    </>
  );
};

const ProfileUnavailable = ({
  reason,
  onRetry,
}: {
  readonly reason: string;
  readonly onRetry: () => void;
}) => (
  <>
    <AuthHeading title={m.auth_consent_unavailable_title()} />
    <Notice tone="error">{m.auth_failed({ reason })}</Notice>
    <Button type="button" variant="outline" className={SECONDARY_ACTION} onClick={onRetry}>
      {m.auth_consent_retry()}
    </Button>
  </>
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

  return (
    <AuthLayout>
      {request === undefined ? <InvalidRequest /> : <Consent request={request} />}
    </AuthLayout>
  );
};
