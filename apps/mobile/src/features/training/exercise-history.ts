import { estimateE1rm } from "@body-os/domain/training/e1rm";
import type { ExerciseId } from "@body-os/domain/training/exercise";
import type { LoggedSet } from "@body-os/domain/training/set";
import type { StrengthSession } from "@body-os/domain/training/strength-session";
import type { E1rmPoint, TrainingLoad } from "@body-os/domain/training/training-load";
import { Array as Arr, Option, Order } from "effect";

import type { AreaTrendPoint, AreaTrendTick } from "../../shared/charts/index.ts";
import { shiftDay, epochOf } from "./calendar.ts";
import { dayLabel } from "./labels.ts";

const MS_PER_DAY = 86_400_000;

const TICK_GAPS = 3;

const byDay = Order.mapInput(Order.String, (point: E1rmPoint) => point.day);

const byE1rm = Order.mapInput(Order.Number, (point: E1rmPoint) => point.e1rm);

const bySetE1rm = Order.mapInput(Order.Number, (set: LoggedSet) => estimateE1rm(set));

export type ExerciseHistory = {
  readonly points: ReadonlyArray<E1rmPoint>;
  readonly latest: Option.Option<E1rmPoint>;
  readonly change: Option.Option<number>;
  readonly best: Option.Option<E1rmPoint>;
};

const bestOfEachDay = (points: ReadonlyArray<E1rmPoint>): ReadonlyArray<E1rmPoint> => {
  const best = new Map<E1rmPoint["day"], E1rmPoint>();

  for (const point of points) {
    const known = best.get(point.day);

    if (known === undefined || known.e1rm < point.e1rm) best.set(point.day, point);
  }

  return Arr.sort(best.values(), byDay);
};

export const exerciseHistoryOf = (
  { e1rmProgression }: Pick<TrainingLoad, "e1rmProgression">,
  exerciseId: ExerciseId,
): ExerciseHistory => {
  const points = bestOfEachDay(
    e1rmProgression.find((progression) => progression.exerciseId === exerciseId)?.points ?? [],
  );

  const first = Arr.head(points);
  const latest = Arr.last(points);

  return {
    points,
    latest,
    change:
      points.length < 2
        ? Option.none()
        : Option.map(Option.all([first, latest]), ([from, to]) => to.e1rm - from.e1rm),
    best: Arr.isReadonlyArrayNonEmpty(points)
      ? Option.some(Arr.max(points, byE1rm))
      : Option.none(),
  };
};

export const setsOfExercise = (
  session: StrengthSession,
  exerciseId: ExerciseId,
): ReadonlyArray<LoggedSet> =>
  session.exercises.flatMap((logged) => (logged.exerciseId === exerciseId ? logged.sets : []));

export const bestSetOf = (sets: ReadonlyArray<LoggedSet>): Option.Option<LoggedSet> => {
  const working = sets.filter(({ kind }) => kind === "working");

  return Arr.isReadonlyArrayNonEmpty(working)
    ? Option.some(Arr.max(working, bySetE1rm))
    : Option.none();
};

export const chartPointsOf = (points: ReadonlyArray<E1rmPoint>): ReadonlyArray<AreaTrendPoint> =>
  points.map(({ day, e1rm }) => ({ t: epochOf(day), value: e1rm }));

export const chartTicksOf = (points: ReadonlyArray<E1rmPoint>): ReadonlyArray<AreaTrendTick> => {
  const first = points[0];
  const last = points.at(-1);

  if (first === undefined || last === undefined) return [];

  const span = Math.round((epochOf(last.day) - epochOf(first.day)) / MS_PER_DAY);
  const gaps = Math.min(TICK_GAPS, span);

  return Arr.makeBy(gaps + 1, (index) => {
    const day = index === gaps ? last.day : shiftDay(first.day, Math.round((span * index) / gaps));

    return { t: epochOf(day), label: dayLabel(day), emphasized: index === gaps };
  });
};

export type ExerciseSession = Pick<StrengthSession, "id" | "day">;

const latestSessionFirst = Order.flip(
  Order.mapInput(Order.String, (session: ExerciseSession) => session.day),
);

export const sessionsOfExercise = (
  { recentSessions, e1rmProgression }: Pick<TrainingLoad, "recentSessions" | "e1rmProgression">,
  exerciseId: ExerciseId,
): ReadonlyArray<ExerciseSession> => {
  const sessions = new Map<StrengthSession["id"], ExerciseSession>();

  for (const session of recentSessions) {
    if (setsOfExercise(session, exerciseId).length > 0) {
      sessions.set(session.id, { id: session.id, day: session.day });
    }
  }

  for (const progression of e1rmProgression) {
    if (progression.exerciseId !== exerciseId) continue;

    for (const { strengthSessionId, day } of progression.points) {
      sessions.set(strengthSessionId, { id: strengthSessionId, day });
    }
  }

  return Arr.sort(sessions.values(), latestSessionFirst);
};
