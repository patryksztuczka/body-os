import type { CheckIn, Tag } from "@body-os/domain/context/check-in";
import { MINIMUM_SAMPLE } from "@body-os/domain/diagnostics/diagnostics";
import type { BaselineSignal } from "@body-os/domain/diagnostics/diagnostics";
import {
  TAG_CORRELATION_SIGNALS,
  TagCorrelation,
} from "@body-os/domain/diagnostics/tag-correlation";
import type { DailyTelemetry } from "@body-os/domain/telemetry/telemetry";

import { SIGNAL_METADATA } from "./baseline.ts";
import {
  compareMeans,
  formatChangePl,
  formatValuePl,
  indexTelemetryByDay,
  signalValueAfterDay,
} from "./signal-values.ts";

export interface TagCorrelationInput {
  readonly checkIns: ReadonlyArray<CheckIn>;
  readonly telemetry: ReadonlyArray<DailyTelemetry>;
  readonly signals?: ReadonlyArray<BaselineSignal>;
  readonly minimumSample?: number;
}

const loggedTags = (checkIns: ReadonlyArray<CheckIn>): ReadonlyArray<Tag> =>
  [...new Set(checkIns.flatMap((checkIn) => checkIn.tags))].toSorted((a, b) =>
    a.localeCompare(b, "pl"),
  );

const correlate = (
  tag: Tag,
  signal: BaselineSignal,
  withTag: ReadonlyArray<number>,
  withoutTag: ReadonlyArray<number>,
  minimumSample: number,
): TagCorrelation => {
  const { label, unit } = SIGNAL_METADATA[signal];
  const nWith = withTag.length;
  const nWithout = withoutTag.length;
  const counts = `nocy z tagiem: ${nWith}, bez: ${nWithout}`;
  const comparison = compareMeans(withTag, withoutTag);

  if (nWith < minimumSample || nWithout < minimumSample || comparison === null) {
    return new TagCorrelation({
      tag,
      signal,
      label,
      unit,
      status: "insufficient_sample",
      nWith,
      nWithout,
      minimumRequired: minimumSample,
      meanWith: null,
      meanWithout: null,
      delta: null,
      percentDelta: null,
      summary: `${label} po dniach z tagiem „${tag}”: za mało danych, by coś stwierdzić (${counts}; potrzeba co najmniej ${minimumSample} po każdej stronie).`,
    });
  }

  const change = comparison.delta === 0 ? "bez różnicy" : formatChangePl(comparison, unit);

  return new TagCorrelation({
    tag,
    signal,
    label,
    unit,
    status: "ready",
    nWith,
    nWithout,
    minimumRequired: minimumSample,
    meanWith: comparison.mean,
    meanWithout: comparison.reference,
    delta: comparison.delta,
    percentDelta: comparison.percentDelta,
    summary: `${label} po dniach z tagiem „${tag}”: średnio ${formatValuePl(comparison.mean, unit)} wobec ${formatValuePl(comparison.reference, unit)} bez niego (${change}; ${counts}).`,
  });
};

export const computeTagCorrelations = (
  input: TagCorrelationInput,
): ReadonlyArray<TagCorrelation> => {
  const signals = input.signals ?? TAG_CORRELATION_SIGNALS;
  const minimumSample = input.minimumSample ?? MINIMUM_SAMPLE;
  const telemetryByDay = indexTelemetryByDay(input.telemetry);
  const checkIns = [...new Map(input.checkIns.map((checkIn) => [checkIn.day, checkIn])).values()];

  return loggedTags(checkIns).flatMap((tag) =>
    signals.map((signal) => {
      const withTag: Array<number> = [];
      const withoutTag: Array<number> = [];

      for (const checkIn of checkIns) {
        const value = signalValueAfterDay(telemetryByDay, checkIn.day, signal);

        if (value === null) {
          continue;
        }

        if (checkIn.tags.includes(tag)) {
          withTag.push(value);
        } else {
          withoutTag.push(value);
        }
      }

      return correlate(tag, signal, withTag, withoutTag, minimumSample);
    }),
  );
};
