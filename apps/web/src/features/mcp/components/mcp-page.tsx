import { consents, mcpClientProfile } from "@body-os/client-runtime/identity";
import type { Consent } from "@body-os/client-runtime/identity";
import { Button } from "@body-os/ui/components/button";
import { Card, CardContent, CardHeader, CardTitle } from "@body-os/ui/components/card";
import { Input } from "@body-os/ui/components/input";
import { Label } from "@body-os/ui/components/label";
import { cn } from "@body-os/ui/lib/utils";
import { useAtomRefresh, useAtomValue } from "@effect/atom-react";
import { DateTime, Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { CheckIcon, CopyIcon } from "lucide-react";
import { useState } from "react";

import { m } from "../../../paraglide/messages.js";
import { getLocale } from "../../../paraglide/runtime.js";
import { PageHeading } from "../../../shared/components/page-heading.tsx";
import { failureMessage } from "./consent-failure.ts";

const MCP_PATH = "/api/mcp";

const mcpServerUrl = () => new URL(MCP_PATH, globalThis.location.origin).href;

const ServerAddress = () => {
  const address = mcpServerUrl();
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    await globalThis.navigator.clipboard.writeText(address);
    setCopied(true);
  };

  return (
    <Card>
      <div className="grid gap-[7px]">
        <Label htmlFor="mcp-server-address">{m.mcp_server_label()}</Label>
        <div className="flex flex-col gap-2.5 sm:flex-row">
          <Input id="mcp-server-address" readOnly value={address} className="font-mono text-sm" />
          <Button type="button" onClick={copy}>
            {copied ? <CheckIcon aria-hidden="true" /> : <CopyIcon aria-hidden="true" />}
            <span className="grid justify-items-center">
              <span
                aria-hidden={copied}
                className={cn("col-start-1 row-start-1", copied && "invisible")}
              >
                {m.mcp_copy()}
              </span>
              <span
                aria-hidden={!copied}
                className={cn("col-start-1 row-start-1", !copied && "invisible")}
              >
                {m.mcp_copied()}
              </span>
            </span>
          </Button>
        </div>
      </div>
      <p className="pl-1 text-[13px] leading-[18px] text-pretty text-ink-secondary">
        {m.mcp_server_hint()}
      </p>
    </Card>
  );
};

const ROW = "flex min-h-[66px] flex-col justify-center gap-1 py-3";

const ConsentRow = ({ consent }: { readonly consent: Consent }) => {
  const profile = useAtomValue(mcpClientProfile(consent.clientId));

  const name = Option.match(AsyncResult.value(profile), {
    onNone: () => consent.clientId,
    onSome: (found) => found.displayName,
  });

  const since = DateTime.toDateUtc(consent.createdAt).toLocaleDateString(getLocale());

  return (
    <li className={ROW}>
      <span className="text-[15px] leading-5 font-medium text-ink-primary">{name}</span>
      <span className="text-[13px] leading-[18px] text-ink-secondary">
        {m.mcp_client_since({ date: since })}
      </span>
    </li>
  );
};

const ConnectedClients = () => {
  const list = useAtomValue(consents);
  const refresh = useAtomRefresh(consents);
  const items = Option.getOrUndefined(AsyncResult.value(list));
  const failure = failureMessage(list);

  return (
    <Card aria-busy={list.waiting} className="gap-2">
      <CardHeader>
        <CardTitle>
          <h3>{m.mcp_clients_title()}</h3>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col">
        {failure === undefined ? undefined : (
          <div role="alert" className={cn(ROW, "flex-row items-center justify-between gap-3")}>
            <span className="text-sm leading-5 text-status-alert">{failure}</span>
            <Button variant="outline" onClick={refresh}>
              {m.mcp_retry()}
            </Button>
          </div>
        )}
        {items === undefined ? (
          failure === undefined ? (
            <div aria-hidden="true" className={ROW}>
              <span className="h-5 w-32 animate-pulse rounded-full bg-surface-quiet" />
              <span className="h-[18px] w-24 animate-pulse rounded-full bg-surface-quiet" />
            </div>
          ) : undefined
        ) : items.length === 0 ? (
          <p className={cn(ROW, "text-[15px] leading-5 text-ink-secondary")}>
            {m.mcp_clients_empty()}
          </p>
        ) : (
          <ul className="flex flex-col divide-y divide-surface-divider">
            {items.map((consent) => (
              <ConsentRow key={consent.id} consent={consent} />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
};

export const McpPage = () => (
  <section className="flex w-full max-w-[520px] flex-col gap-7">
    <PageHeading title={m.mcp_title()} description={m.mcp_description()} />
    <div className="flex flex-col gap-4">
      <ServerAddress />
      <ConnectedClients />
    </div>
  </section>
);
