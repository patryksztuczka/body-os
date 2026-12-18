import { clientRuntime } from "@body-os/client-runtime/atom-runtime";
import { BodyClient, bodyReactivity } from "@body-os/client-runtime/body";
import { DateTime, Effect } from "effect";
import type { Layer } from "effect";
import { Atom } from "effect/reactivity";

import { AppleHealth } from "./apple-health.ts";

const SYNC_WINDOW = { days: 365 };

export const appleHealthLayer = Atom.make<Layer.Layer<AppleHealth>>(
  AppleHealth.layerUnavailable,
).pipe(Atom.keepAlive);

export const syncAppleHealth = clientRuntime.fn(
  (_: void, get) =>
    Effect.gen(function* () {
      const since = DateTime.subtract(yield* DateTime.now, SYNC_WINDOW);

      const weighIns = yield* AppleHealth.use((health) => health.weighInsSince(since)).pipe(
        Effect.provide(get(appleHealthLayer)),
      );

      if (weighIns.length === 0) return 0;

      const saved = yield* BodyClient.use((client) => client.logBodyMeasurement({ weighIns })).pipe(
        Effect.catchTag("WeighInCoveredByAppleHealthError", Effect.die),
      );

      return saved.weighIns.length;
    }),
  { reactivityKeys: bodyReactivity },
);
