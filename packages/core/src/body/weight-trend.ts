import { DateTime, Option, Order } from "effect";

export const TREND_SPAN_DAYS = 7;

const DAILY_RETENTION = 1 - 2 / (TREND_SPAN_DAYS + 1);

const DAY_MS = 86_400_000;

interface Weighed {
  readonly takenAt: DateTime.Utc;
  readonly weightKg: number;
}

export interface TrendPoint<W extends Weighed> {
  readonly weighIn: W;
  readonly trendKg: number;
}

const byTakenAt = Order.mapInput(DateTime.Order, (weighIn: Weighed) => weighIn.takenAt);

const elapsedDays = (from: DateTime.Utc, to: DateTime.Utc) =>
  (DateTime.toEpochMillis(to) - DateTime.toEpochMillis(from)) / DAY_MS;

export const weightTrend = <W extends Weighed>(
  weighIns: ReadonlyArray<W>,
): ReadonlyArray<TrendPoint<W>> => {
  const points: Array<TrendPoint<W>> = [];

  for (const weighIn of weighIns.toSorted(byTakenAt)) {
    const previous = points.at(-1);

    if (previous === undefined) {
      points.push({ weighIn, trendKg: weighIn.weightKg });
      continue;
    }

    const weight = 1 - DAILY_RETENTION ** elapsedDays(previous.weighIn.takenAt, weighIn.takenAt);

    points.push({
      weighIn,
      trendKg: previous.trendKg + weight * (weighIn.weightKg - previous.trendKg),
    });
  }

  return points;
};

export const weeklyChange = <W extends Weighed>(
  trend: ReadonlyArray<TrendPoint<W>>,
): Option.Option<number> =>
  Option.flatMap(Option.fromNullishOr(trend.at(-1)), (latest) => {
    const weekBefore = DateTime.subtract(latest.weighIn.takenAt, { days: 7 });

    return Option.map(
      Option.fromNullishOr(
        trend.findLast((point) => DateTime.isLessThanOrEqualTo(point.weighIn.takenAt, weekBefore)),
      ),
      (reference) => latest.trendKg - reference.trendKg,
    );
  });
