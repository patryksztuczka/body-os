import type { ReactNode } from "react";

export const PageHeading = ({
  title,
  description,
}: {
  readonly title: string;
  readonly description?: ReactNode;
}) => (
  <div className="flex flex-col gap-3">
    <h2 className="font-display text-[40px] leading-[44px] text-balance text-ink-primary">
      {title}
      <span className="text-tint-primary">.</span>
    </h2>
    {description === undefined ? undefined : (
      <p className="text-[15px] leading-[22px] text-pretty text-ink-secondary">{description}</p>
    )}
  </div>
);
