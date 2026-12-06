import { cva } from "class-variance-authority";
import type { VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import type { ComponentProps } from "react";

import { cn } from "../lib/utils.ts";

export const buttonVariants = cva(
  "inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-full font-sans text-[15px] leading-5 font-medium whitespace-nowrap transition-[background-color,box-shadow,filter,opacity] outline-none focus-visible:shadow-focus disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-[18px]",
  {
    variants: {
      variant: {
        default:
          "bg-tint-primary bg-linear-to-b from-tint-primary-top to-tint-primary font-semibold text-ink-on-haze shadow-tint hover:brightness-105 focus-visible:shadow-[var(--shadow-tint),var(--shadow-focus)]",
        destructive: "bg-status-alert font-semibold text-ink-on-haze hover:brightness-105",
        outline:
          "border border-border bg-surface-card text-ink-primary shadow-control hover:bg-surface-quiet",
        secondary: "bg-surface-quiet text-ink-primary hover:bg-surface-quiet/70",
        ghost: "text-ink-primary hover:bg-surface-quiet",
        link: "rounded-none text-tint-primary underline-offset-4 hover:underline",
      },
      size: {
        default: "h-11 px-5",
        sm: "h-9 gap-1.5 px-4 text-sm",
        lg: "h-12 px-6 text-base",
        icon: "size-11",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export const Button = ({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & { readonly asChild?: boolean }) => {
  const Component = asChild ? Slot.Root : "button";

  return (
    <Component
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
};
