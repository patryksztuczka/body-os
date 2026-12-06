import { m } from "../../../paraglide/messages.js";
import { Brand } from "../../../shared/brand/brand.tsx";
import { mcpClientGuides, mcpServerUrl } from "../mcp-clients.ts";
import { ClientSteps } from "./client-steps.tsx";
import { CopyButton } from "./copy-button.tsx";

const QUESTIONS = [m.guide_question_recovery, m.guide_question_dinner, m.guide_question_ferritin];

const ServerAddress = ({ address }: { readonly address: string }) => (
  <div className="flex w-full max-w-[620px] flex-col gap-3 rounded-[30px] bg-surface-card p-4 shadow-float sm:p-5">
    <label
      htmlFor="mcp-server-address"
      className="pl-1 text-[13px] leading-[17px] font-medium text-ink-secondary"
    >
      {m.guide_server_label()}
    </label>
    <div className="flex flex-col gap-2.5 sm:flex-row">
      <input
        id="mcp-server-address"
        readOnly
        value={address}
        className="h-[54px] min-w-0 flex-1 rounded-[16px] border border-input bg-surface-quiet px-[18px] font-mono text-[15px] leading-5 text-ink-primary outline-none focus-visible:border-tint-primary focus-visible:ring-4 focus-visible:ring-tint-primary/11"
        onFocus={(event) => event.currentTarget.select()}
      />
      <CopyButton tone="primary" value={address} label={m.guide_copy_address()} />
    </div>
  </div>
);

const Hero = ({ address }: { readonly address: string }) => (
  <header className="flex flex-col items-center gap-10 self-stretch overflow-clip rounded-[32px] bg-haze-wide px-5 pt-6 pb-8 sm:gap-14 sm:px-12 sm:pt-9 sm:pb-16">
    <div className="flex flex-wrap items-center justify-between gap-3 self-stretch">
      <Brand />
      <p className="text-sm leading-5 text-white/85">{m.guide_badge()}</p>
    </div>
    <div className="flex max-w-[760px] flex-col items-center gap-[18px] text-center">
      <h1 className="font-serif text-[40px] leading-[44px] tracking-[-0.028em] text-balance text-white text-shadow-haze sm:text-[68px] sm:leading-[70px]">
        {m.guide_title()}
      </h1>
      <p className="max-w-[640px] text-[17px] leading-[26px] text-pretty text-white text-shadow-haze-soft sm:text-lg sm:leading-[27px]">
        {m.guide_lead()}
      </p>
    </div>
    <ServerAddress address={address} />
  </header>
);

const Questions = () => (
  <section aria-labelledby="mcp-guide-questions" className="flex flex-col gap-6 pt-2">
    <h2
      id="mcp-guide-questions"
      className="text-xs leading-4 font-medium tracking-[0.08em] text-ink-secondary uppercase"
    >
      {m.guide_questions_title()}
    </h2>
    <ul className="grid gap-6 md:grid-cols-3 md:gap-10">
      {QUESTIONS.map((question) => (
        <li
          key={question()}
          className="border-t border-surface-divider pt-4 font-serif text-[22px] leading-[30px] text-ink-primary italic"
        >
          {question()}
        </li>
      ))}
    </ul>
  </section>
);

export const McpGuidePage = () => {
  const address = mcpServerUrl(globalThis.location.origin);

  return (
    <div className="flex min-h-svh flex-col items-center gap-14 bg-surface-card px-4 pt-4 pb-14 sm:gap-[72px]">
      <Hero address={address} />
      <main className="flex w-full max-w-[1040px] flex-col gap-14 sm:gap-[72px]">
        <ClientSteps guides={mcpClientGuides(address)} />
        <Questions />
      </main>
      <footer className="flex w-full max-w-[1040px] flex-col gap-2 border-t border-[#1B223612] pt-6 sm:flex-row sm:items-center sm:justify-between">
        <p className="font-serif text-[15px] leading-5 text-ink-tertiary italic">
          {m.guide_footer_motto()}
        </p>
        <p className="text-[13px] leading-[18px] text-ink-tertiary">{m.guide_footer_privacy()}</p>
      </footer>
    </div>
  );
};
