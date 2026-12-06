import type { ComponentProps } from "react";

import { cn } from "../lib/utils.ts";

export const Input = ({ className, type, ...props }: ComponentProps<"input">) => (
  <input
    type={type}
    data-slot="input"
    className={cn(
      "flex h-11 w-full min-w-0 rounded-control border border-input bg-surface-quiet px-4 font-sans text-base leading-5 text-ink-primary transition-[background-color,border-color,box-shadow] outline-none placeholder:text-ink-tertiary disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50",
      "focus-visible:border-tint-primary focus-visible:bg-surface-card focus-visible:shadow-focus",
      "aria-invalid:border-status-alert aria-invalid:bg-surface-card aria-invalid:shadow-focus-alert",
      className,
    )}
    {...props}
  />
);
