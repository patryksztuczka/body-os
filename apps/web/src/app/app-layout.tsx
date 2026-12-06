import { Button } from "@body-os/ui/components/button";
import { Link, Outlet, useNavigate } from "react-router";

import { authClient } from "../features/auth/index.ts";
import { m } from "../paraglide/messages.js";
import { Wordmark } from "../shared/brand/wordmark.tsx";
import { PageShell } from "../shared/components/page-shell.tsx";

export const AppLayout = () => {
  const navigate = useNavigate();
  const session = authClient.useSession();

  const signOut = async () => {
    await authClient.signOut();
    await navigate("/sign-in");
  };

  return (
    <PageShell
      home={
        <Link to="/" className="rounded-[10px] outline-none focus-visible:shadow-focus">
          <Wordmark />
        </Link>
      }
      nav={
        session.data === null ? (
          <Button asChild variant="outline">
            <Link to="/sign-in">{m.nav_sign_in()}</Link>
          </Button>
        ) : (
          <Button variant="outline" onClick={signOut}>
            {m.nav_sign_out()}
          </Button>
        )
      }
    >
      <Outlet />
    </PageShell>
  );
};
