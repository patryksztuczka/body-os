import { clientLayer } from "@body-os/client-runtime/atom-runtime";
import { foodJournalSync, layerWithFoodJournal } from "@body-os/client-runtime/nutrition";
import { RegistryContext, RegistryProvider, useAtomMount, useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { useContext, useEffect, useMemo } from "react";
import type { ReactNode } from "react";

import { expireSession, useSessionUserId } from "../features/auth/index.ts";
import { appleHealthLayer } from "../features/body/index.ts";
import { foodScanner, phoneFoodJournal } from "../features/nutrition/index.ts";
import {
  activeSessionStorage,
  layerWithTrainingStorage,
  phoneTrainingStorage,
  sessionUploadSync,
} from "../features/training/index.ts";
import { watchSessionExpiry } from "./session-expiry.ts";

const SessionExpiryWatcher = ({ children }: { readonly children: ReactNode }) => {
  const registry = useContext(RegistryContext);

  useEffect(() => watchSessionExpiry(registry, expireSession), [registry]);

  return children;
};

const FoodJournalSync = ({ children }: { readonly children: ReactNode }) => {
  useAtomMount(foodJournalSync);

  return children;
};

const TrainingStorage = ({ children }: { readonly children: ReactNode }) => {
  useAtomMount(activeSessionStorage);
  useAtomMount(sessionUploadSync);

  return children;
};

export const SessionAtoms = ({ children }: { readonly children: ReactNode }) => {
  const layer = useAtomValue(clientLayer);
  const appleHealth = useAtomValue(appleHealthLayer);
  const scanner = useAtomValue(foodScanner);
  const foodJournal = useAtomValue(phoneFoodJournal);
  const trainingStorage = useAtomValue(phoneTrainingStorage);
  const userId = useSessionUserId();

  const sessionLayer = useMemo(() => {
    if (userId === undefined) return layer;

    const withJournal =
      foodJournal === undefined ? layer : layerWithFoodJournal(layer, foodJournal(userId));

    return trainingStorage === undefined
      ? withJournal
      : layerWithTrainingStorage(withJournal, trainingStorage(userId));
  }, [layer, foodJournal, trainingStorage, userId]);

  return (
    <RegistryProvider
      key={userId ?? "signed-out"}
      initialValues={[
        Atom.initialValue(clientLayer, sessionLayer),
        Atom.initialValue(appleHealthLayer, appleHealth),
        Atom.initialValue(foodScanner, scanner),
      ]}
    >
      <SessionExpiryWatcher>
        <FoodJournalSync>
          <TrainingStorage>{children}</TrainingStorage>
        </FoodJournalSync>
      </SessionExpiryWatcher>
    </RegistryProvider>
  );
};
