import { Button } from "@body-os/ui/components/button";
import { cn } from "@body-os/ui/lib/utils";
import { useState } from "react";

import { m } from "../../../paraglide/messages.js";

const CopyGlyph = ({ className }: { readonly className: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
    <rect
      x="8.5"
      y="8.5"
      width="11"
      height="11"
      rx="2.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
    />
    <path
      d="M15.5 8.5V6.5a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
    />
  </svg>
);

const TONES = {
  primary:
    "h-[54px] gap-2 rounded-[16px] bg-action px-5 text-[15px] has-[>svg]:px-5 font-semibold text-white shadow-action hover:bg-action hover:brightness-105 focus-visible:ring-4 focus-visible:ring-tint-primary/30",
  dark: "h-10 gap-2 rounded-[12px] border border-white/15 bg-white/10 px-3.5 text-sm has-[>svg]:px-3.5 font-medium text-white hover:bg-white/15 focus-visible:ring-4 focus-visible:ring-white/30",
};

export const CopyButton = ({
  value,
  label,
  tone,
  className,
}: {
  readonly value: string;
  readonly label: string;
  readonly tone: keyof typeof TONES;
  readonly className?: string;
}) => {
  const [copied, setCopied] = useState(false);

  const copy = () =>
    globalThis.navigator.clipboard.writeText(value).then(
      () => setCopied(true),
      () => setCopied(false),
    );

  return (
    <Button
      type="button"
      aria-label={copied ? m.guide_copied() : label}
      className={cn(TONES[tone], "shrink-0 motion-reduce:transition-none", className)}
      onClick={copy}
    >
      <CopyGlyph className={tone === "primary" ? "size-[18px]" : "size-4"} />
      <span aria-live="polite">{copied ? m.guide_copied() : m.guide_copy()}</span>
    </Button>
  );
};
