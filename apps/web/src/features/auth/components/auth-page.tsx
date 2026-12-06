import { cn } from "@body-os/ui/lib/utils";
import type { ReactNode } from "react";

export const AuthHeading = ({
  title,
  description,
  children,
}: {
  readonly title: string;
  readonly description?: ReactNode;
  readonly children?: ReactNode;
}) => (
  <div className="flex flex-col gap-3">
    {children}
    <h1 className="font-serif text-[40px] leading-[44px] tracking-[-0.022em] text-balance text-ink-primary">
      {title}
    </h1>
    {description === undefined ? undefined : (
      <p className="text-[15px] leading-[22px] text-pretty text-ink-secondary">{description}</p>
    )}
  </div>
);

export const Notice = ({
  tone = "info",
  children,
}: {
  readonly tone?: "info" | "error";
  readonly children: ReactNode;
}) => (
  <p
    role={tone === "error" ? "alert" : "status"}
    className={cn(
      "rounded-[16px] px-4 py-3 text-sm leading-5",
      tone === "error"
        ? "bg-status-alert-bg text-status-alert"
        : "bg-surface-quiet text-ink-primary",
    )}
  >
    {children}
  </p>
);

export const Divider = ({ label }: { readonly label: string }) => (
  <div className="flex items-center gap-3.5 text-[13px] leading-4 text-ink-secondary">
    <span className="h-px flex-1 bg-surface-divider" />
    {label}
    <span className="h-px flex-1 bg-surface-divider" />
  </div>
);

export const ClientInitial = ({
  name,
  size = "small",
}: {
  readonly name: string;
  readonly size?: "small" | "large";
}) => (
  <span
    aria-hidden="true"
    className={cn(
      "flex shrink-0 items-center justify-center font-serif font-medium text-ink-primary",
      size === "small"
        ? "size-6 rounded-[12px] bg-white text-sm leading-4 shadow-[0_0_0_1px_#1B22360F]"
        : "size-14 rounded-[18px] bg-tile text-[26px] leading-7 shadow-tile-lg",
    )}
  >
    {name.charAt(0).toUpperCase()}
  </span>
);
