import type { ReactNode } from "react";

import { m } from "../../../paraglide/messages.js";
import { Brand } from "../../../shared/brand/brand.tsx";

const SIGNALS = [
  {
    label: m.auth_panel_sleep,
    value: "7h 12m",
    status: m.auth_panel_in_range,
    dot: "bg-[#9FE3C1]",
  },
  {
    label: m.auth_panel_resting_heart_rate,
    value: "+4 bpm",
    status: m.auth_panel_watch,
    dot: "bg-[#F6C48F]",
  },
  {
    label: m.auth_panel_ferritin,
    value: "62 ng/mL",
    status: m.auth_panel_in_range,
    dot: "bg-[#9FE3C1]",
  },
];

const HazePanel = () => (
  <aside className="hidden w-[680px] max-w-[50%] shrink-0 flex-col justify-between gap-10 overflow-clip rounded-[32px] bg-haze px-12 pt-10 pb-11 lg:flex">
    <Brand />
    <div className="flex max-w-[580px] flex-col gap-5">
      <p className="font-serif text-[48px] leading-[52px] tracking-[-0.028em] text-balance text-white text-shadow-haze xl:text-[64px] xl:leading-[66px]">
        {m.auth_panel_title()}
      </p>
      <p className="max-w-[440px] text-[17px] leading-[26px] text-white text-shadow-haze-soft">
        {m.auth_panel_body()}
      </p>
    </div>
    <ul aria-hidden="true" className="flex flex-wrap gap-2.5">
      {SIGNALS.map((signal) => (
        <li
          key={signal.value}
          className="flex min-w-[150px] flex-col gap-1 rounded-[20px] border border-white/32 bg-white/18 px-4 py-3.5 backdrop-blur-[20px]"
        >
          <span className="text-xs text-white/85">{signal.label()}</span>
          <span className="text-[17px] leading-[22px] font-medium text-white tabular-nums">
            {signal.value}
          </span>
          <span className="flex items-center gap-1.5 text-xs text-white/85">
            <span className={`size-1.5 shrink-0 rounded-[3px] ${signal.dot}`} />
            {signal.status()}
          </span>
        </li>
      ))}
    </ul>
  </aside>
);

export const AuthLayout = ({ children }: { readonly children: ReactNode }) => (
  <div className="flex min-h-svh flex-col gap-4 bg-surface-card p-4 lg:flex-row">
    <HazePanel />
    <header className="rounded-[24px] bg-haze px-5 py-5 lg:hidden">
      <Brand />
    </header>
    <div className="flex flex-1 flex-col items-center justify-between gap-12 pt-6 pb-2 lg:px-10 lg:py-7">
      <span aria-hidden="true" className="hidden h-9 lg:block" />
      <main className="flex w-full max-w-[380px] flex-col gap-7">{children}</main>
      <p className="text-center text-[13px] leading-[18px] text-ink-tertiary">{m.auth_footer()}</p>
    </div>
  </div>
);
