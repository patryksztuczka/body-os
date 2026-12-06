import type { Tag } from "@body-os/domain/context/check-in";
import type {
  TagCorrelation,
  TagCorrelationReport,
} from "@body-os/domain/diagnostics/tag-correlation";

export type CollectingTag = {
  readonly tag: Tag;
  readonly nWith: number;
  readonly nWithout: number;
};

export type Patterns = {
  readonly minimumRequired: number;
  readonly confirmed: ReadonlyArray<TagCorrelation>;
  readonly collecting: ReadonlyArray<CollectingTag>;
};

const strength = (correlation: TagCorrelation) => Math.abs(correlation.percentDelta ?? 0);

export const patternsOf = (report: TagCorrelationReport): Patterns => {
  const confirmed = report.correlations
    .filter((correlation) => correlation.status === "ready")
    .toSorted((left, right) => strength(right) - strength(left));

  const confirmedTags = new Set(confirmed.map((correlation) => correlation.tag));
  const collecting = new Map<Tag, CollectingTag>();

  for (const correlation of report.correlations) {
    if (confirmedTags.has(correlation.tag)) continue;

    const seen = collecting.get(correlation.tag);

    collecting.set(correlation.tag, {
      tag: correlation.tag,
      nWith: Math.max(seen?.nWith ?? 0, correlation.nWith),
      nWithout: Math.max(seen?.nWithout ?? 0, correlation.nWithout),
    });
  }

  return {
    minimumRequired: report.minimumRequired,
    confirmed,
    collecting: [...collecting.values()].toSorted((left, right) => right.nWith - left.nWith),
  };
};
