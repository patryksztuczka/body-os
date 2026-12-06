import { Input } from "@body-os/ui/components/input";
import { Label } from "@body-os/ui/components/label";
import type { ComponentProps, ReactNode } from "react";

export const FormField = ({
  label,
  labelAside,
  error,
  id,
  ...input
}: ComponentProps<"input"> & {
  readonly id: string;
  readonly label: string;
  readonly labelAside?: ReactNode;
  readonly error: string | undefined;
}) => (
  <div className="grid gap-[7px]">
    <div className="flex items-baseline justify-between gap-3 pr-1">
      <Label htmlFor={id}>{label}</Label>
      {labelAside}
    </div>
    <Input id={id} aria-invalid={error === undefined ? undefined : true} {...input} />
    <p className="min-h-[18px] pl-1 text-[13px] leading-[18px] text-status-alert">{error}</p>
  </div>
);
