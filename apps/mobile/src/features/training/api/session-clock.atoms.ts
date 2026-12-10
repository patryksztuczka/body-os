import { clientRuntime } from "@body-os/client-runtime/atom-runtime";
import { Clock, Duration, Effect, Stream } from "effect";
import { Atom } from "effect/reactivity";

const SECOND_MS = 1000;

const untilNextSecond = (sinceMs: number) =>
  Duration.millis(SECOND_MS - (((sinceMs % SECOND_MS) + SECOND_MS) % SECOND_MS));

export const secondsSince = Atom.family((moment: number) =>
  clientRuntime.atom(
    Stream.unfold(
      false,
      Effect.fnUntraced(function* (started) {
        if (started)
          yield* Effect.sleep(untilNextSecond((yield* Clock.currentTimeMillis) - moment));

        const now = yield* Clock.currentTimeMillis;

        return [Math.floor((now - moment) / SECOND_MS), true] as const;
      }),
    ),
  ),
);
