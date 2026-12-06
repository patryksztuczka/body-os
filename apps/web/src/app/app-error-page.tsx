import { m } from "../paraglide/messages.js";
import { Wordmark } from "../shared/brand/wordmark.tsx";
import { PageShell } from "../shared/components/page-shell.tsx";
import { ErrorScreen } from "./error-screen.tsx";

export const AppErrorPage = ({ notFound = false }: { readonly notFound?: boolean }) => (
  <PageShell
    home={
      <a href="/" className="rounded-[10px] outline-none focus-visible:shadow-focus">
        <Wordmark />
      </a>
    }
  >
    <ErrorScreen
      title={notFound ? m.not_found_title() : m.error_title()}
      description={notFound ? m.not_found_body() : m.error_body()}
      reload={!notFound}
    />
  </PageShell>
);
