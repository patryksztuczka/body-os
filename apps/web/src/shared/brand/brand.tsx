import { cn } from "@body-os/ui/lib/utils";

import { m } from "../../paraglide/messages.js";
import { BrandMark } from "./brand-mark.tsx";

export const Brand = ({ tone = "haze" }: { readonly tone?: "haze" | "paper" }) => (
  <span className="flex items-center gap-3">
    <span className="flex rounded-[9px] shadow-mark">
      <BrandMark />
    </span>
    <span
      className={cn(
        "font-serif text-[22px] leading-[26px] font-medium tracking-[-0.01em]",
        tone === "haze" ? "text-white" : "text-ink-primary",
      )}
    >
      {m.app_title()}
    </span>
  </span>
);
