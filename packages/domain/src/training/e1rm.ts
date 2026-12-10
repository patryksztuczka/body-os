import type { LoggedSet } from "./set.ts";

const EPLEY_DIVISOR = 30;

const roundToTenth = (value: number) => Math.round(value * 10) / 10;

export const estimateE1rm = (set: Pick<LoggedSet, "load" | "reps" | "rir">): number => {
  const repsToFailure = set.reps + (set.rir ?? 0);

  return roundToTenth(
    repsToFailure === 1 ? set.load : set.load * (1 + repsToFailure / EPLEY_DIVISOR),
  );
};
