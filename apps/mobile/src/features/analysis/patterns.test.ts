import { Tag } from "@body-os/domain/context/check-in";
import { TagCorrelation, TagCorrelationReport } from "@body-os/domain/diagnostics/tag-correlation";
import { Day } from "@body-os/domain/telemetry/day";
import { describe, expect, it } from "vite-plus/test";

import { patternsOf } from "./patterns.ts";

const correlationOf = (
  tag: string,
  fields: Partial<ConstructorParameters<typeof TagCorrelation>[0]> = {},
) =>
  new TagCorrelation({
    tag: Tag.make(tag),
    signal: "night_stress",
    label: "Stres nocny",
    unit: "pts",
    status: "insufficient_sample",
    nWith: 3,
    nWithout: 20,
    minimumRequired: 7,
    meanWith: null,
    meanWithout: null,
    delta: null,
    percentDelta: null,
    summary: "Brakuje jeszcze 4 nocy z tagiem.",
    ...fields,
  });

const correlationReportOf = (correlations: ReadonlyArray<TagCorrelation>) =>
  new TagCorrelationReport({
    from: Day.make("2026-09-08"),
    to: Day.make("2026-12-06"),
    minimumRequired: 7,
    signals: ["night_stress", "hrv"],
    correlations,
  });

const ready = (
  tag: string,
  percentDelta: number,
  signal: "hrv" | "night_stress" = "night_stress",
) =>
  correlationOf(tag, {
    signal,
    status: "ready",
    nWith: 9,
    nWithout: 30,
    meanWith: 30,
    meanWithout: 25,
    delta: 5,
    percentDelta,
    summary: "Po dniach z tagiem stres nocny wyższy.",
  });

describe("patternsOf", () => {
  it("lists the confirmed correlations, strongest first", () => {
    const patterns = patternsOf(
      correlationReportOf([ready("sauna", -6), ready("alkohol", 21), ready("alkohol", -13, "hrv")]),
    );

    expect(patterns.confirmed.map((correlation) => correlation.percentDelta)).toStrictEqual([
      21, -13, -6,
    ]);
    expect(patterns.collecting).toStrictEqual([]);
  });

  it("keeps a Tag below the Minimum Sample out of the conclusions, with its best counts", () => {
    const patterns = patternsOf(
      correlationReportOf([
        correlationOf("joga", { nWith: 2, nWithout: 20 }),
        correlationOf("joga", { signal: "hrv", nWith: 4, nWithout: 18 }),
        correlationOf("kofeina", { nWith: 5, nWithout: 25 }),
        ready("sauna", -6),
        correlationOf("sauna", { signal: "hrv", nWith: 6 }),
      ]),
    );

    expect(patterns.confirmed.map((correlation) => correlation.tag)).toStrictEqual(["sauna"]);
    expect(patterns.collecting).toStrictEqual([
      { tag: "kofeina", nWith: 5, nWithout: 25 },
      { tag: "joga", nWith: 4, nWithout: 20 },
    ]);
  });
});
