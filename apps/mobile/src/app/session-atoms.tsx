import { clientLayer } from "@body-os/client-runtime/atom-runtime";
import { RegistryContext, RegistryProvider, useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { useContext, useEffect } from "react";
import type { ReactNode } from "react";

import { expireSession, useSessionUserId } from "../features/auth/index.ts";
import { appleHealthLayer } from "../features/body/index.ts";
import { foodScanner } from "../features/nutrition/index.ts";
import { watchSessionExpiry } from "./session-expiry.ts";

const SessionExpiryWatcher = ({ children }: { readonly children: ReactNode }) => {
  const registry = useContext(RegistryContext);

  useEffect(() => watchSessionExpiry(registry, expireSession), [registry]);

  return children;
};

export const SessionAtoms = ({ children }: { readonly children: ReactNode }) => {
  const layer = useAtomValue(clientLayer);
  const appleHealth = useAtomValue(appleHealthLayer);
  const scanner = useAtomValue(foodScanner);
  const userId = useSessionUserId();

  return (
    <RegistryProvider
      key={userId ?? "signed-out"}
      initialValues={[
        Atom.initialValue(clientLayer, layer),
        Atom.initialValue(appleHealthLayer, appleHealth),
        Atom.initialValue(foodScanner, scanner),
      ]}
    >
      <SessionExpiryWatcher>{children}</SessionExpiryWatcher>
    </RegistryProvider>
  );
};
