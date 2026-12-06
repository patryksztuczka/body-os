import type { ReactNode } from "react";

import { m } from "../../paraglide/messages.js";

export const PageShell = ({
  home,
  nav,
  children,
}: {
  readonly home: ReactNode;
  readonly nav?: ReactNode;
  readonly children: ReactNode;
}) => (
  <div className="relative flex min-h-svh flex-col gap-3 bg-page p-3 lg:flex-row lg:gap-0 lg:p-4">
    <aside className="flex shrink-0 flex-col justify-between gap-10 overflow-clip rounded-haze bg-haze px-5 py-5 text-ink-on-haze lg:sticky lg:top-4 lg:h-[calc(100svh-2rem)] lg:min-h-[560px] lg:w-1/2 lg:max-w-[680px] lg:px-12 lg:pt-10 lg:pb-11">
      <h1 className="text-ink-on-haze">{home}</h1>
      <div className="hidden max-w-[580px] flex-col gap-5 lg:flex">
        <p className="font-display text-[56px] leading-[60px] tracking-[-0.028em] text-on-haze xl:text-[64px] xl:leading-[66px]">
          {m.brand_headline()}
        </p>
        <p className="max-w-[440px] text-[17px] leading-[26px] text-pretty text-ink-on-haze [text-shadow:0_1px_16px_rgba(34,48,116,0.45)]">
          {m.brand_body()}
        </p>
      </div>
    </aside>
    <div className="flex min-w-0 flex-1 flex-col px-2 pb-4 lg:px-10 lg:pt-7 lg:pb-7">
      <header className="flex h-11 shrink-0 items-center justify-end max-lg:absolute max-lg:top-[26px] max-lg:right-6">
        {nav === undefined ? undefined : <nav className="flex items-center gap-3">{nav}</nav>}
      </header>
      <main className="flex flex-1 flex-col items-center pt-6 pb-12 lg:pt-[max(1.5rem,calc(50svh-22rem))]">
        {children}
      </main>
      <footer className="text-center text-[13px] leading-[18px] text-pretty text-ink-tertiary">
        {m.brand_privacy()}
      </footer>
    </div>
  </div>
);
