import type { ComponentProps } from "react";

import { cn } from "../lib/utils.ts";

export const Card = ({ className, ...props }: ComponentProps<"div">) => (
  <div
    data-slot="card"
    className={cn(
      "flex flex-col gap-5 rounded-card bg-card p-5 text-card-foreground shadow-card",
      className,
    )}
    {...props}
  />
);

export const CardHeader = ({ className, ...props }: ComponentProps<"div">) => (
  <div data-slot="card-header" className={cn("grid gap-1.5", className)} {...props} />
);

export const CardTitle = ({ className, ...props }: ComponentProps<"div">) => (
  <div
    data-slot="card-title"
    className={cn("font-serif text-[22px] leading-[26px] font-medium text-ink-primary", className)}
    {...props}
  />
);

export const CardDescription = ({ className, ...props }: ComponentProps<"div">) => (
  <div
    data-slot="card-description"
    className={cn("text-[15px] leading-[22px] text-ink-secondary", className)}
    {...props}
  />
);

export const CardContent = ({ className, ...props }: ComponentProps<"div">) => (
  <div data-slot="card-content" className={className} {...props} />
);
