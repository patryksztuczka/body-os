import type { AssessedLabResult, Bounds } from "@body-os/domain/body/lab-panel";
import { Option } from "effect";

export type LabStanding = "optimal" | "watch" | "alert" | "lab-normal" | "unknown";

export const labStanding = (result: AssessedLabResult): LabStanding => {
  const outsideLab = Option.exists(result.labRangePosition, (position) => position !== "within");

  if (outsideLab) return "alert";

  return Option.match(result.optimalRangePosition, {
    onSome: (position) => (position === "within" ? "optimal" : "watch"),
    onNone: () => (Option.isSome(result.labRangePosition) ? "lab-normal" : "unknown"),
  });
};

type Band = { readonly from: number; readonly to: number };

export type LabRangeScale = {
  readonly lab: Option.Option<Band>;
  readonly optimal: Option.Option<Band>;
  readonly value: number;
};

const MARGIN = 0.15;

const boundValues = (bounds: Option.Option<Bounds>) =>
  Option.match(bounds, {
    onNone: () => [],
    onSome: ({ min, max }) => [...Option.toArray(min), ...Option.toArray(max)],
  });

export const labRangeScale = (result: AssessedLabResult, width: number): LabRangeScale => {
  const values = [
    result.value,
    ...boundValues(result.labRange),
    ...boundValues(result.optimalRange),
  ];

  const lowest = Math.min(...values);
  const highest = Math.max(...values);
  const span = highest - lowest || Math.abs(highest) || 1;
  const start = lowest - span * MARGIN;
  const end = highest + span * MARGIN;
  const x = (value: number) => Number((((value - start) / (end - start)) * width).toFixed(1));

  const band = (bounds: Option.Option<Bounds>) =>
    Option.map(bounds, ({ min, max }) => ({
      from: Option.match(min, { onNone: () => 0, onSome: x }),
      to: Option.match(max, { onNone: () => width, onSome: x }),
    }));

  return { lab: band(result.labRange), optimal: band(result.optimalRange), value: x(result.value) };
};
