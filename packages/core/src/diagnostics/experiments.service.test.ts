import {
  Experiment,
  ExperimentAdherence,
  ExperimentId,
  Hypothesis,
  Intervention,
} from "@body-os/domain/diagnostics/experiment";
import type { ExperimentStatus, FoodIntervention } from "@body-os/domain/diagnostics/experiment";
import { UserId } from "@body-os/domain/identity/user";
import { FoodDaySummary } from "@body-os/domain/nutrition/food-day";
import { Intake } from "@body-os/domain/nutrition/intake";
import { derivedTargets, NutritionGoal } from "@body-os/domain/nutrition/nutrition-goal";
import { Day } from "@body-os/domain/telemetry/day";
import type { DayRange } from "@body-os/domain/telemetry/telemetry";
import { assert, describe, it } from "@effect/vitest";
import { DateTime, Effect, Layer, Option } from "effect";
import { TestClock } from "effect/testing";

import { FoodDaysService } from "../nutrition/index.ts";
import { TelemetryStore } from "../telemetry/index.ts";
import { AdherenceService } from "./adherence.service.ts";
import type { AdherenceRecord, ExperimentRecord, ExperimentStoreApi } from "./experiment.store.ts";
import { ExperimentStore } from "./experiment.store.ts";
import { ExperimentsService } from "./experiments.service.ts";

const alice = UserId.make("user-alice");

const experimentId = ExperimentId.make("66666666-6666-4666-8666-666666666666");

const createdAt = DateTime.makeUnsafe("2026-10-31T20:00:00.000Z");

const stored = (
  status: ExperimentStatus = "active",
  foodIntervention: FoodIntervention | null = null,
) =>
  new Experiment({
    id: experimentId,
    intervention: Intervention.make("bez ekranów po 22:00"),
    hypothesis: Hypothesis.make("HRV wzrośnie"),
    startDay: Day.make("2026-11-01"),
    endDay: Day.make("2026-11-14"),
    targetSignals: ["hrv"],
    foodIntervention,
    status,
    notes: null,
    createdAt,
    updatedAt: createdAt,
  });

const toExperiment = (record: ExperimentRecord) =>
  new Experiment({
    id: experimentId,
    intervention: record.intervention,
    hypothesis: record.hypothesis,
    startDay: record.startDay,
    endDay: record.endDay,
    targetSignals: record.targetSignals,
    foodIntervention: record.foodIntervention,
    status: "active",
    notes: record.notes,
    createdAt: record.createdAt,
    updatedAt: record.createdAt,
  });

const toAdherence = (record: AdherenceRecord) =>
  new ExperimentAdherence({
    experimentId: record.experimentId,
    day: record.day,
    adhered: record.adhered,
    note: record.note,
    createdAt: record.loggedAt,
    updatedAt: record.loggedAt,
  });

const withStore = (
  store: Partial<ExperimentStoreApi>,
  listDailyTelemetry: (range: DayRange) => void = () => undefined,
  foodDays: ReadonlyArray<FoodDaySummary> = [],
) =>
  ExperimentsService.layer.pipe(
    Layer.provide(AdherenceService.layer),
    Layer.provide(
      Layer.mergeAll(
        Layer.mock(ExperimentStore)({
          insert: (record) => Effect.succeed(toExperiment(record)),
          find: () => Effect.succeed(Option.some(stored())),
          saveAdherence: (record) => Effect.succeed(toAdherence(record)),
          listAdherence: () => Effect.succeed([]),
          ...store,
        }),
        Layer.mock(TelemetryStore)({
          listDailyTelemetry: (_userId, range) =>
            Effect.sync(() => listDailyTelemetry(range)).pipe(Effect.as([])),
        }),
        Layer.mock(FoodDaysService)({
          list: (_userId, from, to) =>
            Effect.succeed(foodDays.filter(({ day }) => day >= from && day <= to)),
        }),
      ),
    ),
  );

const newExperiment = (startDay: string, endDay: string) => ({
  intervention: Intervention.make("bez ekranów po 22:00"),
  hypothesis: Hypothesis.make("HRV wzrośnie"),
  startDay: Day.make(startDay),
  endDay: Day.make(endDay),
  targetSignals: ["hrv", "night_stress", "hrv"] as const,
});

describe("ExperimentsService.start", () => {
  it.effect("starts an active Experiment stamped with the clock, each Signal once", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(Date.parse("2026-10-31T20:00:00.000Z"));
      const experiments = yield* ExperimentsService;

      const started = yield* experiments.start(alice, newExperiment("2026-11-01", "2026-11-14"));

      assert.strictEqual(started.status, "active");
      assert.deepStrictEqual(started.targetSignals, ["hrv", "night_stress"]);
      assert.isNull(started.notes);
      assert.strictEqual(DateTime.formatIso(started.createdAt), "2026-10-31T20:00:00.000Z");
    }).pipe(Effect.provide(withStore({}))),
  );

  it.effect("refuses a Period shorter than 7 Days or one that ends before it starts", () =>
    Effect.gen(function* () {
      const experiments = yield* ExperimentsService;

      const short = yield* Effect.flip(
        experiments.start(alice, newExperiment("2026-11-01", "2026-11-06")),
      );

      const reversed = yield* Effect.flip(
        experiments.start(alice, newExperiment("2026-11-14", "2026-11-01")),
      );

      assert.strictEqual(short._tag, "ExperimentPeriodInvalidError");
      assert.strictEqual(reversed._tag, "ExperimentPeriodInvalidError");
    }).pipe(Effect.provide(withStore({}))),
  );
});

describe("ExperimentsService.logAdherence", () => {
  it.effect("saves the Adherence of a Day inside the Period", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(Date.parse("2026-11-03T07:00:00.000Z"));
      const experiments = yield* ExperimentsService;

      const logged = yield* experiments.logAdherence(alice, experimentId, {
        day: Day.make("2026-11-02"),
        adhered: true,
      });

      assert.isTrue(logged.adhered);
      assert.isNull(logged.note);
      assert.strictEqual(DateTime.formatIso(logged.updatedAt), "2026-11-03T07:00:00.000Z");
    }).pipe(Effect.provide(withStore({}))),
  );

  it.effect("refuses a Day outside the Period", () =>
    Effect.gen(function* () {
      const experiments = yield* ExperimentsService;

      const before = yield* Effect.flip(
        experiments.logAdherence(alice, experimentId, {
          day: Day.make("2026-10-31"),
          adhered: true,
        }),
      );

      const after = yield* Effect.flip(
        experiments.logAdherence(alice, experimentId, {
          day: Day.make("2026-11-15"),
          adhered: false,
        }),
      );

      assert.strictEqual(before._tag, "AdherenceDayOutsideExperimentError");
      assert.strictEqual(after._tag, "AdherenceDayOutsideExperimentError");
    }).pipe(Effect.provide(withStore({}))),
  );

  it.effect("fails with ExperimentNotFoundError for an Experiment the User does not have", () =>
    Effect.gen(function* () {
      const experiments = yield* ExperimentsService;

      const error = yield* Effect.flip(
        experiments.logAdherence(alice, experimentId, {
          day: Day.make("2026-11-02"),
          adhered: true,
        }),
      );

      assert.strictEqual(error._tag, "ExperimentNotFoundError");
    }).pipe(Effect.provide(withStore({ find: () => Effect.succeedNone }))),
  );
});

describe("ExperimentsService.getReport", () => {
  it.effect("reads the baseline window and the Night after the last evaluated Day", () => {
    const ranges: Array<DayRange> = [];

    return Effect.gen(function* () {
      yield* TestClock.setTime(Date.parse("2026-11-05T09:00:00.000Z"));
      const experiments = yield* ExperimentsService;

      const report = yield* experiments.getReport(alice, experimentId);

      assert.deepStrictEqual(ranges, [{ from: "2026-09-02", to: "2026-11-06" }]);
      assert.strictEqual(report.evaluatedTo, "2026-11-05");
      assert.strictEqual(report.signals[0]?.status, "insufficient_sample");
    }).pipe(Effect.provide(withStore({}, (range) => ranges.push(range))));
  });
});

describe("ExperimentsService.getReport with a Food Intervention", () => {
  const goal = new NutritionGoal({
    calories: 2350,
    proteinPerKilogram: 2,
    referenceWeight: 82,
    pace: -0.25,
    appliesFrom: Day.make("2026-10-01"),
    setAt: DateTime.makeUnsafe("2026-10-01T08:00:00.000Z"),
    targets: derivedTargets({ calories: 2350, proteinPerKilogram: 2, referenceWeight: 82 }),
  });

  const fullDay = (day: string, protein: number) =>
    new FoodDaySummary({
      day: Day.make(day),
      intake: new Intake({ calories: 2300, protein, carbohydrates: 250, fat: 70, fibre: 25 }),
      full: true,
      goal,
      lastEatenAt: null,
    });

  it.effect("counts the Adherence worked out from the food log, not only the logged one", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(Date.parse("2026-11-05T09:00:00.000Z"));
      const experiments = yield* ExperimentsService;

      const report = yield* experiments.getReport(alice, experimentId);

      assert.strictEqual(report.adherence.loggedDays, 2);
      assert.strictEqual(report.adherence.adheredDays, 1);
    }).pipe(
      Effect.provide(
        withStore(
          {
            find: () => Effect.succeed(Option.some(stored("active", "protein_target"))),
          },
          () => undefined,
          [fullDay("2026-11-01", 170), fullDay("2026-11-02", 120), fullDay("2026-10-31", 170)],
        ),
      ),
    ),
  );
});

describe("ExperimentsService.end", () => {
  it.effect("ends an active Experiment with the status given", () =>
    Effect.gen(function* () {
      const experiments = yield* ExperimentsService;

      const ended = yield* experiments.end(alice, experimentId, "completed");

      assert.strictEqual(ended.status, "completed");
    }).pipe(
      Effect.provide(
        withStore({
          updateStatus: () => Effect.succeed(Option.some(stored("completed"))),
        }),
      ),
    ),
  );

  it.effect("returns an Experiment already ended with that status unchanged", () =>
    Effect.gen(function* () {
      const experiments = yield* ExperimentsService;

      const ended = yield* experiments.end(alice, experimentId, "cancelled");

      assert.strictEqual(ended.status, "cancelled");
    }).pipe(
      Effect.provide(withStore({ find: () => Effect.succeed(Option.some(stored("cancelled"))) })),
    ),
  );

  it.effect("refuses to end an Experiment that ended with the other status", () =>
    Effect.gen(function* () {
      const experiments = yield* ExperimentsService;

      const error = yield* Effect.flip(experiments.end(alice, experimentId, "cancelled"));

      assert.strictEqual(error._tag, "ExperimentAlreadyEndedError");
    }).pipe(
      Effect.provide(withStore({ find: () => Effect.succeed(Option.some(stored("completed"))) })),
    ),
  );
});
