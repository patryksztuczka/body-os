import { Button } from "@body-os/ui/components/button";

import { m } from "../paraglide/messages.js";
import { PageHeading } from "../shared/components/page-heading.tsx";

interface ErrorScreenProps {
  readonly title: string;
  readonly description: string;
  readonly reload?: boolean;
}

export const ErrorScreen = ({ title, description, reload = false }: ErrorScreenProps) => (
  <section className="flex w-full max-w-[380px] flex-col gap-7">
    <PageHeading title={title} description={description} />
    <div className="flex flex-col gap-2.5 sm:flex-row">
      {reload ? (
        <Button type="button" className="sm:flex-1" onClick={() => globalThis.location.reload()}>
          {m.error_reload()}
        </Button>
      ) : undefined}
      <Button asChild variant={reload ? "outline" : "default"} className="sm:flex-1">
        <a href="/">{m.nav_home()}</a>
      </Button>
    </div>
  </section>
);
