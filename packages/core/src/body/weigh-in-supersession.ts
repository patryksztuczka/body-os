import { SupersededWeighIn } from "@body-os/domain/body/body-and-labs";
import type { WeighIn } from "@body-os/domain/body/weigh-in";
import { DateTime, Option, Order } from "effect";

export const SUPERSESSION_WINDOW_HOURS = 2;

const SUPERSESSION_WINDOW_MS = SUPERSESSION_WINDOW_HOURS * 3_600_000;

const millisBetween = (left: DateTime.Utc, right: DateTime.Utc) =>
  Math.abs(DateTime.toEpochMillis(left) - DateTime.toEpochMillis(right));

export const nearestAppleHealthWeighIn = (
  weighIns: ReadonlyArray<WeighIn>,
  takenAt: DateTime.Utc,
): Option.Option<WeighIn> => {
  const byDistance = Order.mapInput(Order.Number, (weighIn: WeighIn) =>
    millisBetween(weighIn.takenAt, takenAt),
  );

  return Option.fromNullishOr(
    weighIns
      .filter(
        (weighIn) =>
          weighIn.source === "apple-health" &&
          millisBetween(weighIn.takenAt, takenAt) <= SUPERSESSION_WINDOW_MS,
      )
      .toSorted(byDistance)
      .at(0),
  );
};

export interface Supersession {
  readonly counted: ReadonlyArray<WeighIn>;
  readonly superseded: ReadonlyArray<SupersededWeighIn>;
}

export const supersession = (weighIns: ReadonlyArray<WeighIn>): Supersession => {
  const matched = weighIns.map((weighIn) => ({
    weighIn,
    supersededBy:
      weighIn.source === "manual"
        ? nearestAppleHealthWeighIn(weighIns, weighIn.takenAt)
        : Option.none<WeighIn>(),
  }));

  return {
    counted: matched.flatMap(({ weighIn, supersededBy }) =>
      Option.isNone(supersededBy) ? [weighIn] : [],
    ),
    superseded: matched.flatMap(({ weighIn, supersededBy }) =>
      Option.toArray(
        Option.map(supersededBy, (by) => new SupersededWeighIn({ weighIn, supersededBy: by })),
      ),
    ),
  };
};
