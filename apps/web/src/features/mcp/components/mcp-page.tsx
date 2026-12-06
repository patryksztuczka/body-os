import { consents, mcpClientProfile } from "@body-os/client-runtime/identity";
import type { Consent } from "@body-os/client-runtime/identity";
import { Button } from "@body-os/ui/components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@body-os/ui/components/card";
import { Input } from "@body-os/ui/components/input";
import { useAtomRefresh, useAtomValue } from "@effect/atom-react";
import { DateTime, Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useState } from "react";

import { m } from "../../../paraglide/messages.js";
import { getLocale } from "../../../paraglide/runtime.js";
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
    <div className="grid gap-2">
      <label htmlFor="mcp-server-address" className="text-sm font-medium">
        {m.mcp_server_label()}
      </label>
      <div className="flex gap-2">
        <Input id="mcp-server-address" readOnly value={address} className="font-mono" />
        <Button type="button" variant="outline" onClick={copy}>
          {copied ? m.mcp_copied() : m.mcp_copy()}
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">{m.mcp_server_hint()}</p>
    </div>
  );
};

const ConsentRow = ({ consent }: { readonly consent: Consent }) => {
  const profile = useAtomValue(mcpClientProfile(consent.clientId));

  const name = Option.match(AsyncResult.value(profile), {
    onNone: () => consent.clientId,
    onSome: (found) => found.displayName,
  });

  const since = DateTime.toDateUtc(consent.createdAt).toLocaleDateString(getLocale());

  return (
    <li className="flex flex-col gap-1 py-3">
      <span className="font-medium">{name}</span>
      <span className="text-sm text-muted-foreground">{m.mcp_client_since({ date: since })}</span>
    </li>
  );
};

const ConnectedClients = () => {
  const list = useAtomValue(consents);
  const refresh = useAtomRefresh(consents);
  const items = Option.getOrUndefined(AsyncResult.value(list));
  const failure = failureMessage(list);

  return (
    <div className="grid gap-3" aria-busy={list.waiting}>
      <h3 className="text-base font-semibold">{m.mcp_clients_title()}</h3>
      {failure === undefined ? undefined : (
        <div role="alert" className="flex items-center justify-between gap-3 text-sm">
          <span className="text-destructive">{failure}</span>
          <Button variant="outline" size="sm" onClick={refresh}>
            {m.mcp_retry()}
          </Button>
        </div>
      )}
      {items === undefined ? undefined : items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{m.mcp_clients_empty()}</p>
      ) : (
        <ul className="divide-y">
          {items.map((consent) => (
            <ConsentRow key={consent.id} consent={consent} />
          ))}
        </ul>
      )}
    </div>
  );
};

export const McpPage = () => (
  <Card>
    <CardHeader>
      <CardTitle>{m.mcp_title()}</CardTitle>
      <CardDescription>{m.mcp_description()}</CardDescription>
    </CardHeader>
    <CardContent className="grid gap-8">
      <ServerAddress />
      <ConnectedClients />
    </CardContent>
  </Card>
);
