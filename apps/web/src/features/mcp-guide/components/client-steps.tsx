import { cn } from "@body-os/ui/lib/utils";
import { useState } from "react";
import type { KeyboardEvent } from "react";

import { m } from "../../../paraglide/messages.js";
import type { McpClientGuide, Snippet, SnippetKind } from "../mcp-clients.ts";
import { CopyButton } from "./copy-button.tsx";
import { Emphasis } from "./emphasis.tsx";

const SNIPPET_NAMES: Record<SnippetKind, () => string> = {
  command: m.guide_snippet_command,
  config: m.guide_snippet_config,
  address: m.guide_snippet_address,
};

const NEXT_KEYS = new Map([
  ["ArrowRight", (index: number, count: number) => (index + 1) % count],
  ["ArrowLeft", (index: number, count: number) => (index - 1 + count) % count],
  ["Home", () => 0],
  ["End", (_: number, count: number) => count - 1],
]);

const tabId = (guide: McpClientGuide) => `mcp-guide-tab-${guide.id}`;

const PANEL_ID = "mcp-guide-steps";

const ClientTabs = ({
  guides,
  selected,
  onSelect,
}: {
  readonly guides: ReadonlyArray<McpClientGuide>;
  readonly selected: McpClientGuide;
  readonly onSelect: (guide: McpClientGuide) => void;
}) => {
  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    const next = NEXT_KEYS.get(event.key);

    if (next === undefined) return;

    event.preventDefault();

    const target = guides[next(guides.indexOf(selected), guides.length)];

    if (target === undefined) return;

    onSelect(target);
    event.currentTarget.querySelector<HTMLButtonElement>(`#${tabId(target)}`)?.focus();
  };

  return (
    <div
      role="tablist"
      aria-label={m.guide_clients_label()}
      className="grid grid-cols-2 gap-1 rounded-[22px] border border-input bg-surface-quiet p-1 sm:flex sm:rounded-full"
      onKeyDown={move}
    >
      {guides.map((guide) => {
        const active = guide.id === selected.id;

        return (
          <button
            key={guide.id}
            id={tabId(guide)}
            type="button"
            role="tab"
            aria-selected={active}
            aria-controls={PANEL_ID}
            tabIndex={active ? 0 : -1}
            className={cn(
              "h-9 rounded-full px-4 text-sm leading-[18px] whitespace-nowrap outline-none focus-visible:ring-4 focus-visible:ring-tint-primary/25",
              active
                ? "bg-white font-semibold text-ink-primary shadow-[0_4px_10px_-6px_#1C2A6E66,0_0_0_1px_#1B22360F]"
                : "font-medium text-ink-secondary hover:text-ink-primary",
            )}
            onClick={() => onSelect(guide)}
          >
            {guide.name}
          </button>
        );
      })}
    </div>
  );
};

const SnippetBlock = ({ snippet }: { readonly snippet: Snippet }) => (
  <div className="flex flex-col items-start gap-4 rounded-[22px] bg-ink-primary py-[18px] pr-[18px] pl-6 sm:flex-row sm:items-center sm:justify-between sm:gap-5">
    <div className="flex min-w-0 flex-col gap-1.5 self-stretch sm:self-auto">
      <p className="text-[13px] leading-[17px] text-[#A9B0CC]">{snippet.caption}</p>
      <pre className="overflow-x-auto font-mono text-sm leading-5 whitespace-pre-wrap text-surface-card [overflow-wrap:anywhere]">
        {snippet.kind === "command" ? (
          <span aria-hidden="true" className="text-[#8598D9]">
            {"$ "}
          </span>
        ) : undefined}
        <code>{snippet.text}</code>
      </pre>
    </div>
    <CopyButton
      tone="dark"
      value={snippet.text}
      label={m.guide_copy_snippet({ what: SNIPPET_NAMES[snippet.kind]() })}
    />
  </div>
);

export const ClientSteps = ({ guides }: { readonly guides: ReadonlyArray<McpClientGuide> }) => {
  const [first] = guides;
  const [selectedId, setSelectedId] = useState(first?.id);
  const selected = guides.find((guide) => guide.id === selectedId) ?? first;

  if (selected === undefined) return undefined;

  return (
    <section aria-labelledby="mcp-guide-steps-title" className="flex flex-col gap-8">
      <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-2">
          <h2
            id="mcp-guide-steps-title"
            className="font-serif text-[40px] leading-[44px] tracking-[-0.022em] text-ink-primary"
          >
            {m.guide_steps_title()}
          </h2>
          <p className="text-[15px] leading-[22px] text-ink-secondary">{m.guide_steps_hint()}</p>
        </div>
        <ClientTabs
          guides={guides}
          selected={selected}
          onSelect={(guide) => setSelectedId(guide.id)}
        />
      </div>
      <div
        id={PANEL_ID}
        role="tabpanel"
        aria-labelledby={tabId(selected)}
        className="flex flex-col gap-8"
      >
        <ol className="grid gap-4 md:grid-cols-3">
          {selected.steps.map((step, index) => (
            <li
              key={step.title}
              className="flex flex-col gap-4 rounded-[26px] border border-[#1B223612] bg-white p-[22px] shadow-step"
            >
              <span
                aria-hidden="true"
                className="flex size-11 shrink-0 items-center justify-center rounded-[14px] bg-tile font-serif text-[22px] leading-6 font-medium text-tint-primary lining-nums shadow-tile"
              >
                {index + 1}
              </span>
              <div className="flex flex-col gap-1.5">
                <h3 className="font-serif text-[22px] leading-[26px] font-medium tracking-[-0.01em] text-ink-primary">
                  {step.title}
                </h3>
                <p className="text-sm leading-[21px] text-ink-secondary">
                  <Emphasis text={step.body} />
                </p>
              </div>
            </li>
          ))}
        </ol>
        <SnippetBlock key={selected.id} snippet={selected.snippet} />
      </div>
    </section>
  );
};
