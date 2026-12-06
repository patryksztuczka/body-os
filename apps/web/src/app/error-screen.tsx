import { Button } from "@body-os/ui/components/button";

import { m } from "../paraglide/messages.js";
import { PRIMARY_ACTION, SECONDARY_ACTION } from "../shared/ui/action.ts";

interface ErrorScreenProps {
  readonly title: string;
  readonly description: string;
  readonly reload?: boolean;
}

export const ErrorScreen = ({ title, description, reload = false }: ErrorScreenProps) => (
  <section className="flex flex-col items-center gap-8 pt-8 pb-12 text-center sm:pt-[72px]">
    <div className="flex flex-col items-center gap-3.5">
      <h2 className="font-serif text-[40px] leading-[44px] tracking-[-0.022em] text-balance text-ink-primary sm:text-[56px] sm:leading-[60px]">
        {title}
      </h2>
      <p className="max-w-[460px] text-[17px] leading-[26px] text-pretty text-ink-secondary">
        {description}
      </p>
    </div>
    <div className="flex flex-wrap justify-center gap-2.5">
      {reload ? (
        <Button
          type="button"
          className={PRIMARY_ACTION}
          onClick={() => globalThis.location.reload()}
        >
          {m.error_reload()}
        </Button>
      ) : undefined}
      <Button asChild variant="outline" className={reload ? SECONDARY_ACTION : PRIMARY_ACTION}>
        <a href="/">{m.nav_home()}</a>
      </Button>
    </div>
  </section>
);
