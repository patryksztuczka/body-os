import type { NewCheckIn } from "@body-os/domain/context/check-in";
import type { Day } from "@body-os/domain/telemetry/day";
import { Effect } from "effect";
import { Atom } from "effect/reactivity";

import { clientRuntime } from "../atom-runtime/index.ts";
import { CheckIns } from "./check-ins.ts";

export const checkInReactivity = ["check-ins"] as const;

const tagKeys = ["tags"];

export const checkIn = Atom.family((day: Day) =>
  clientRuntime
    .atom(
      CheckIns.use((client) => client.get(day)).pipe(
        Effect.asSome,
        Effect.catchTag("CheckInNotFoundError", () => Effect.succeedNone),
      ),
    )
    .pipe(Atom.withReactivity(checkInReactivity)),
);

export const tags = clientRuntime
  .atom(CheckIns.use((client) => client.listTags))
  .pipe(Atom.withReactivity(tagKeys));

export const logCheckIn = clientRuntime.fn(
  ({ day, checkIn }: { readonly day: Day; readonly checkIn: NewCheckIn }) =>
    CheckIns.use((client) => client.log(day, checkIn)),
  { reactivityKeys: [...checkInReactivity, ...tagKeys] },
);
