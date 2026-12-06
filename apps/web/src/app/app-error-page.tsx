import { m } from "../paraglide/messages.js";
import { Brand } from "../shared/brand/brand.tsx";
import { ErrorScreen } from "./error-screen.tsx";

export const AppErrorPage = ({ notFound = false }: { readonly notFound?: boolean }) => (
  <div className="mx-auto flex min-h-svh max-w-[768px] flex-col gap-10 px-4 py-7 sm:px-6 sm:py-9">
    <header>
      <a href="/" className="inline-flex rounded-[10px]">
        <Brand tone="paper" />
      </a>
    </header>
    <main className="flex-1">
      <ErrorScreen
        title={notFound ? m.not_found_title() : m.error_title()}
        description={notFound ? m.not_found_body() : m.error_body()}
        reload={!notFound}
      />
    </main>
  </div>
);
