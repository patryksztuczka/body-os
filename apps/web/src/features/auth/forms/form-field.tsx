import { Input } from "@body-os/ui/components/input";
import { Label } from "@body-os/ui/components/label";
import { cn } from "@body-os/ui/lib/utils";
import { EyeIcon, EyeOffIcon } from "lucide-react";
import { useState } from "react";
import type { ComponentProps, ReactNode } from "react";

import { m } from "../../../paraglide/messages.js";

const FIELD =
  "h-[50px] rounded-[16px] border-input bg-surface-quiet px-4 text-base text-ink-primary shadow-none placeholder:text-ink-tertiary md:text-base focus-visible:border-[1.5px] focus-visible:border-tint-primary focus-visible:bg-white focus-visible:ring-4 focus-visible:ring-tint-primary/11 aria-invalid:border-status-alert aria-invalid:ring-status-alert/15 motion-reduce:transition-none";

type FieldProps = ComponentProps<"input"> & {
  readonly id: string;
  readonly label: string;
  readonly error: string | undefined;
};

const FieldFrame = ({
  id,
  label,
  error,
  children,
}: {
  readonly id: string;
  readonly label: string;
  readonly error: string | undefined;
  readonly children: ReactNode;
}) => (
  <div className="flex flex-col gap-[7px]">
    <Label htmlFor={id} className="pl-1 text-[13px] leading-[17px] font-medium text-ink-secondary">
      {label}
    </Label>
    {children}
    {error === undefined ? undefined : (
      <p id={`${id}-error`} className="pl-1 text-[13px] leading-[18px] text-status-alert">
        {error}
      </p>
    )}
  </div>
);

const describedBy = (id: string, error: string | undefined) => ({
  "aria-invalid": error === undefined ? undefined : true,
  "aria-describedby": error === undefined ? undefined : `${id}-error`,
});

export const FormField = ({ label, error, id, className, ...input }: FieldProps) => (
  <FieldFrame id={id} label={label} error={error}>
    <Input id={id} className={cn(FIELD, className)} {...describedBy(id, error)} {...input} />
  </FieldFrame>
);

export const PasswordField = ({ label, error, id, className, ...input }: FieldProps) => {
  const [visible, setVisible] = useState(false);

  return (
    <FieldFrame id={id} label={label} error={error}>
      <div className="relative">
        <Input
          id={id}
          type={visible ? "text" : "password"}
          className={cn(FIELD, "pr-12", className)}
          {...describedBy(id, error)}
          {...input}
        />
        <button
          type="button"
          aria-label={m.auth_show_password()}
          aria-pressed={visible}
          aria-controls={id}
          className="absolute top-1/2 right-2 flex size-9 -translate-y-1/2 items-center justify-center rounded-[12px] text-ink-secondary outline-none hover:text-ink-primary focus-visible:ring-4 focus-visible:ring-tint-primary/20"
          onClick={() => setVisible((shown) => !shown)}
        >
          {visible ? (
            <EyeOffIcon aria-hidden="true" className="size-5" strokeWidth={1.8} />
          ) : (
            <EyeIcon aria-hidden="true" className="size-5" strokeWidth={1.8} />
          )}
        </button>
      </div>
    </FieldFrame>
  );
};
