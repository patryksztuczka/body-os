import type { ReactNode } from "react";

import { PageHeading } from "../../../shared/components/page-heading.tsx";

export const TEXT_LINK =
  "rounded-sm text-sm font-medium text-tint-primary underline-offset-4 outline-none hover:underline focus-visible:underline";

export const AuthPage = ({
  lead,
  title,
  description,
  children,
}: {
  readonly lead?: ReactNode;
  readonly title: string;
  readonly description?: ReactNode;
  readonly children?: ReactNode;
}) => (
  <section className="flex w-full max-w-[380px] flex-col gap-7">
    {lead}
    <PageHeading title={title} description={description} />
    {children}
  </section>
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
    className={
      tone === "error"
        ? "rounded-control bg-status-alert-bg px-4 py-3 text-sm leading-5 text-status-alert"
        : "rounded-control bg-surface-quiet px-4 py-3 text-sm leading-5 text-ink-primary"
    }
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
