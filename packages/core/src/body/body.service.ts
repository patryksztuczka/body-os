import {
  BodyAndLabs,
  CircumferenceSummary,
  WeightSummary,
  WeightTrendPoint,
} from "@body-os/domain/body/body-and-labs";
import type { BodyProfile } from "@body-os/domain/body/body-profile";
import { BodySite, Circumference } from "@body-os/domain/body/circumference";
import { Day } from "@body-os/domain/body/day";
import type { AssessedLabPanel, NewLabPanel } from "@body-os/domain/body/lab-panel";
import type { WeighIn } from "@body-os/domain/body/weigh-in";
import type { UserId } from "@body-os/domain/identity/user";
import { Context, DateTime, Effect, Layer, Option } from "effect";

import { usNavyEstimate, whtr } from "./body-fat.ts";
import type { BodyStorageError } from "./body.errors.ts";
import { BodyStore } from "./body.store.ts";
import type { Measurements } from "./body.store.ts";
import { assessLabPanel } from "./lab-assessment.ts";
import { weeklyChange, weightTrend } from "./weight-trend.ts";

export const DEFAULT_HISTORY_DAYS = 90;

export interface BodyServiceApi {
  readonly setBodyProfile: (
    userId: UserId,
    profile: BodyProfile,
  ) => Effect.Effect<BodyProfile, BodyStorageError>;
  readonly logBodyMeasurement: (
    userId: UserId,
    measurements: Measurements,
  ) => Effect.Effect<Measurements, BodyStorageError>;
  readonly logLabResults: (
    userId: UserId,
    panel: NewLabPanel,
  ) => Effect.Effect<AssessedLabPanel, BodyStorageError>;
  readonly getBodyAndLabs: (
    userId: UserId,
    since: Option.Option<Day>,
  ) => Effect.Effect<BodyAndLabs, BodyStorageError>;
  readonly replaceCircumferencesForDay: (
    userId: UserId,
    day: Day,
    targetDay: Option.Option<Day>,
    entries: ReadonlyArray<{ readonly site: BodySite; readonly centimetres: number }>,
  ) => Effect.Effect<ReadonlyArray<Circumference>, BodyStorageError>;
  readonly deleteCircumference: (
    userId: UserId,
    day: Day,
    site: Option.Option<BodySite>,
  ) => Effect.Effect<void, BodyStorageError>;
  readonly updateWeighIn: (
    userId: UserId,
    originalTakenAt: DateTime.Utc,
    weighIn: WeighIn,
  ) => Effect.Effect<WeighIn, BodyStorageError>;
  readonly deleteWeighIn: (
    userId: UserId,
    takenAt: DateTime.Utc,
  ) => Effect.Effect<void, BodyStorageError>;
}

const lastByKey = <A>(items: ReadonlyArray<A>, keyOf: (item: A) => string): ReadonlyArray<A> => [
  ...new Map(items.map((item) => [keyOf(item), item])).values(),
];

const latestPerSite = (
  circumferences: ReadonlyArray<Circumference>,
): ReadonlyMap<BodySite, Circumference> =>
  new Map(
    circumferences
      .toSorted((left, right) => left.day.localeCompare(right.day))
      .map((circumference) => [circumference.site, circumference]),
  );

const summarizeCircumferences = (
  circumferences: ReadonlyArray<Circumference>,
  profile: Option.Option<BodyProfile>,
  since: Day,
): CircumferenceSummary => {
  const latest = latestPerSite(circumferences);

  const centimetresAt = (site: BodySite) =>
    Option.map(
      Option.fromNullishOr(latest.get(site)),
      (circumference) => circumference.centimetres,
    );

  return new CircumferenceSummary({
    latest: BodySite.literals.flatMap((site) =>
      Option.toArray(Option.fromNullishOr(latest.get(site))),
    ),
    history: circumferences.filter((circumference) => circumference.day >= since),
    whtr: Option.zipWith(centimetresAt("waist"), profile, (waistCm, { heightCm }) =>
      whtr(waistCm, heightCm),
    ),
    usNavyEstimatePercent: Option.flatMap(profile, ({ sex, heightCm }) =>
      Option.flatMap(
        Option.all({ waistCm: centimetresAt("waist"), neckCm: centimetresAt("neck") }),
        ({ waistCm, neckCm }) =>
          usNavyEstimate({ sex, heightCm, waistCm, neckCm, hipsCm: centimetresAt("hips") }),
      ),
    ),
  });
};

const summarizeWeight = (weighIns: ReadonlyArray<WeighIn>, since: Day): WeightSummary => {
  const trend = weightTrend(weighIns);

  return new WeightSummary({
    weightTrend: trend
      .filter((point) => DateTime.formatIsoDateUtc(point.weighIn.takenAt) >= since)
      .map((point) => new WeightTrendPoint(point)),
    trendKg: Option.map(Option.fromNullishOr(trend.at(-1)), (point) => point.trendKg),
    weeklyChangeKg: weeklyChange(trend),
  });
};

export class BodyService extends Context.Service<BodyService, BodyServiceApi>()(
  "body-os/core/body/BodyService",
  {
    make: Effect.gen(function* () {
      const store = yield* BodyStore;

      const setBodyProfile = Effect.fn("BodyService.setBodyProfile")(function* (
        userId: UserId,
        profile: BodyProfile,
      ) {
        return yield* store.saveBodyProfile(userId, profile);
      });

      const logBodyMeasurement = Effect.fn("BodyService.logBodyMeasurement")(function* (
        userId: UserId,
        measurements: Measurements,
      ) {
        return yield* store.saveMeasurements(userId, {
          weighIns: lastByKey(measurements.weighIns, (weighIn) =>
            DateTime.formatIso(weighIn.takenAt),
          ),
          circumferences: lastByKey(
            measurements.circumferences,
            (circumference) => `${circumference.day}/${circumference.site}`,
          ),
        });
      });

      const logLabResults = Effect.fn("BodyService.logLabResults")(function* (
        userId: UserId,
        panel: NewLabPanel,
      ) {
        const saved = yield* store.saveLabPanel(userId, {
          ...panel,
          results: lastByKey(panel.results, (result) => result.biomarker),
        });

        const profile = yield* store.findBodyProfile(userId);

        return assessLabPanel(
          saved,
          Option.map(profile, ({ sex }) => sex),
        );
      });

      const getBodyAndLabs = Effect.fn("BodyService.getBodyAndLabs")(function* (
        userId: UserId,
        since: Option.Option<Day>,
      ) {
        const now = yield* DateTime.now;

        const from = Option.getOrElse(since, () =>
          Day.make(
            DateTime.formatIsoDateUtc(DateTime.subtract(now, { days: DEFAULT_HISTORY_DAYS })),
          ),
        );

        const profile = yield* store.findBodyProfile(userId);
        const weighIns = yield* store.listWeighIns(userId);
        const circumferences = yield* store.listCircumferences(userId);
        const labPanels = yield* store.listLabPanels(userId);
        const sex = Option.map(profile, ({ sex: known }) => known);

        return new BodyAndLabs({
          bodyProfile: profile,
          weight: summarizeWeight(weighIns, from),
          circumferences: summarizeCircumferences(circumferences, profile, from),
          labPanels: labPanels.map((panel) => assessLabPanel(panel, sex)),
        });
      });

      const replaceCircumferencesForDay = Effect.fn("BodyService.replaceCircumferencesForDay")(
        function* (
          userId: UserId,
          day: Day,
          targetDay: Option.Option<Day>,
          entries: ReadonlyArray<{ readonly site: BodySite; readonly centimetres: number }>,
        ) {
          const effectiveDay = Option.getOrElse(targetDay, () => day);

          const deduplicated = lastByKey(entries, (entry) => entry.site).map(
            (entry) =>
              new Circumference({
                day: effectiveDay,
                site: entry.site,
                centimetres: entry.centimetres,
              }),
          );

          return yield* store.replaceCircumferencesForDay(userId, day, deduplicated);
        },
      );

      const deleteCircumference = Effect.fn("BodyService.deleteCircumference")(function* (
        userId: UserId,
        day: Day,
        site: Option.Option<BodySite>,
      ) {
        return yield* store.deleteCircumference(userId, day, site);
      });

      const updateWeighIn = Effect.fn("BodyService.updateWeighIn")(function* (
        userId: UserId,
        originalTakenAt: DateTime.Utc,
        weighIn: WeighIn,
      ) {
        return yield* store.updateWeighIn(userId, originalTakenAt, weighIn);
      });

      const deleteWeighIn = Effect.fn("BodyService.deleteWeighIn")(function* (
        userId: UserId,
        takenAt: DateTime.Utc,
      ) {
        return yield* store.deleteWeighIn(userId, takenAt);
      });

      return {
        setBodyProfile,
        logBodyMeasurement,
        logLabResults,
        getBodyAndLabs,
        replaceCircumferencesForDay,
        deleteCircumference,
        updateWeighIn,
        deleteWeighIn,
      };
    }),
  },
) {
  static readonly layer = Layer.effect(this, this.make);
}
