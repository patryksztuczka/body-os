import { CheckIn, Tag } from "@body-os/domain/context/check-in";
import {
  EnergyBalance,
  EnergyBalanceDay,
  EnergyExpenditure,
  GoalProposal,
} from "@body-os/domain/diagnostics/energy-balance";
import { ExperimentId, Hypothesis, Intervention } from "@body-os/domain/diagnostics/experiment";
import {
  DAY_CLOSED_HINT,
  FoodDayGuidance,
  FoodDayHint,
  MealCutoff,
} from "@body-os/domain/diagnostics/food-day-guidance";
import { DerivedTargets } from "@body-os/domain/nutrition/nutrition-goal";
import type { Pace } from "@body-os/domain/nutrition/nutrition-goal";
import { Day } from "@body-os/domain/telemetry/day";
import { assert, describe, it } from "@effect/vitest";
import { DateTime, Effect, Layer, Match, Ref, Schema } from "effect";
import { HttpClient, HttpClientError, HttpClientResponse } from "effect/http";
import type { HttpBody } from "effect/http";
import { Atom, AtomRegistry } from "effect/reactivity";

import { ApiOrigin } from "../api-origin/index.ts";
import { clientLayer } from "../atom-runtime/index.ts";
import { BodyClient } from "../body/index.ts";
import { CheckIns, Drinks, logCheckIn } from "../context/index.ts";
import { McpClientDirectory, SignInMethodsClient } from "../identity/index.ts";
import { NutritionClient } from "../nutrition/index.ts";
import { SessionExpiry } from "../session/index.ts";
import { TelemetryClient } from "../telemetry/index.ts";
import { TrainingClient } from "../training/index.ts";
import { DiagnosticsClient, DiagnosticsHttpClientLayer } from "./diagnostics-client.ts";
import { dailyCockpit, experiments, logExperimentAdherence } from "./diagnostics.atoms.ts";

type Seen = { readonly method: string; readonly url: string; readonly body: string };

const json = (status: number, body: string) =>
  new Response(body, { status, headers: { "content-type": "application/json" } });

const textOf = (body: HttpBody.HttpBody) =>
  Match.value(body).pipe(
    Match.tag("Uint8Array", ({ body: bytes }) => new TextDecoder().decode(bytes)),
    Match.orElse(() => ""),
  );

const apiAnswering = (seen: Ref.Ref<ReadonlyArray<Seen>>, response: (url: URL) => Response) =>
  Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request, url) =>
      Ref.update(seen, (requests) => [
        ...requests,
        { method: request.method, url: url.href, body: textOf(request.body) },
      ]).pipe(Effect.as(HttpClientResponse.fromWeb(request, response(url)))),
    ),
  );

const apiUnreachable = Layer.succeed(
  HttpClient.HttpClient,
  HttpClient.make((request) =>
    Effect.fail(
      new HttpClientError.HttpClientError({
        reason: new HttpClientError.TransportError({ request, description: "connection refused" }),
      }),
    ),
  ),
);

const countingExpiries = (expiries: Ref.Ref<number>) =>
  Layer.succeed(SessionExpiry, { expire: Ref.update(expiries, (count) => count + 1) });

const diagnostics = (
  httpClient: Layer.Layer<HttpClient.HttpClient>,
  expiry: Layer.Layer<SessionExpiry> = Layer.succeed(SessionExpiry, { expire: Effect.void }),
) =>
  DiagnosticsHttpClientLayer.pipe(
    Layer.provide([ApiOrigin.layer("http://api.test"), httpClient, expiry]),
  );

const sunday = Day.make("2026-12-06");

const experimentId = ExperimentId.make("5d6e3c1a-9b2f-4c7e-8a1d-2f3b4c5d6e7f");

const at = "2026-12-06T07:00:00.000Z";

const EXPERIMENT = {
  id: experimentId,
  intervention: "bez ekranów po 22:00",
  hypothesis: "Niższy stres nocny",
  startDay: "2026-12-01",
  endDay: "2026-12-14",
  targetSignals: ["night_stress"],
  status: "active",
  notes: null,
  createdAt: at,
  updatedAt: at,
};

const ADHERENCE = JSON.stringify({
  experimentId,
  day: "2026-12-06",
  adhered: true,
  note: null,
  createdAt: at,
  updatedAt: at,
});

const COCKPIT = JSON.stringify({
  day: "2026-12-06",
  overallSeverity: "watch",
  headline: "Wczesny sygnał infekcji lub stanu zapalnego",
  verdict: "Tętno spoczynkowe powyżej Twojej normy.",
  facts: [
    {
      signal: "resting_heart_rate",
      label: "Tętno spoczynkowe",
      value: 56,
      unit: "bpm",
      baselineMean: 51,
      delta: 5,
      deviation: 2,
      direction: "higher",
      summary: "Powyżej normy (+5 bpm)",
    },
  ],
  pillars: [],
  pillarsNotAssessed: ["training", "body_composition"],
  findings: [],
  checkIn: { logged: false, checkIn: null },
  experiments: [{ experiment: EXPERIMENT, dayOfExperiment: 6, plannedDays: 14, adherence: null }],
  evidence: [],
  insufficientSignals: [],
  dayStrip: [
    {
      day: "2026-12-06",
      completeness: 0.86,
      hasTelemetry: true,
      hasCheckIn: false,
      severity: "watch",
    },
  ],
  computedAt: at,
});

const REPORT = JSON.stringify({
  experiment: EXPERIMENT,
  baselineFrom: "2026-10-02",
  baselineTo: "2026-11-30",
  evaluatedFrom: "2026-12-01",
  evaluatedTo: "2026-12-06",
  minimumRequired: 7,
  minimumSampleMet: false,
  adherence: { plannedDays: 14, elapsedDays: 6, loggedDays: 4, adheredDays: 3, adherenceRate: 75 },
  signals: [],
  summary: "Za mało danych, żeby ocenić eksperyment.",
});

const TAG_CORRELATIONS = JSON.stringify({
  from: "2026-09-08",
  to: "2026-12-06",
  minimumRequired: 7,
  signals: ["night_stress"],
  correlations: [
    {
      tag: "sauna",
      signal: "night_stress",
      label: "Stres nocny",
      unit: "pts",
      status: "ready",
      nWith: 9,
      nWithout: 31,
      minimumRequired: 7,
      meanWith: 21.2,
      meanWithout: 24.4,
      delta: -3.2,
      percentDelta: -13.1,
      summary: "Po dniach z sauną stres nocny niższy.",
    },
  ],
});

const goalProposal = (pace: Pace | null, calories: number) =>
  new GoalProposal({
    pace,
    calories,
    proteinPerKilogram: 2,
    referenceWeight: 82,
    targets: new DerivedTargets({ protein: 165, fat: 75, carbohydrates: 255, fibre: 30 }),
  });

const ENERGY_BALANCE = JSON.stringify(
  Schema.encodeSync(EnergyBalance)(
    new EnergyBalance({
      from: Day.make("2026-11-09"),
      to: sunday,
      windowDays: 28,
      days: [new EnergyBalanceDay({ day: sunday, calories: 2310, full: true, goalCalories: 2400 })],
      fullDays: 24,
      weighIns: 20,
      averageIntake: 2385,
      weightTrendKg: 82,
      weightTrendChangeKg: -0.9,
      expenditure: EnergyExpenditure.cases.Estimated.make({
        calories: 2630,
        goalProposals: [goalProposal(-0.25, 2350)],
      }),
      startingGoal: goalProposal(null, 2450),
    }),
  ),
);

const WARSAW_WINTER = DateTime.zoneMakeOffset(60 * 60 * 1000);

const GUIDANCE = JSON.stringify(
  Schema.encodeSync(FoodDayGuidance)(
    new FoodDayGuidance({
      day: sunday,
      mealCutoff: new MealCutoff({
        at: DateTime.makeZonedUnsafe("2026-12-06T20:10:00+01:00", { timeZone: WARSAW_WINTER }),
        sleepOnsetAt: DateTime.makeZonedUnsafe("2026-12-06T23:10:00+01:00", {
          timeZone: WARSAW_WINTER,
        }),
        label: "Do 20:10 · 3 h przed snem",
        sampleCount: 21,
      }),
      hint: FoodDayHint.cases.DayClosed.make({ text: DAY_CLOSED_HINT }),
    }),
  ),
);

const requestsOf = (seen: Ref.Ref<ReadonlyArray<Seen>>) =>
  Ref.get(seen).pipe(
    Effect.map((requests) =>
      requests.map(({ method, url, body }) => ({
        call: `${method} ${url}`,
        body: body === "" ? undefined : JSON.parse(body),
      })),
    ),
  );

describe("DiagnosticsHttpClientLayer", () => {
  it.effect("reads the Daily Cockpit of the Day asked for", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      const cockpit = yield* DiagnosticsClient.use((client) => client.getDailyCockpit(sunday)).pipe(
        Effect.provide(diagnostics(apiAnswering(seen, () => json(200, COCKPIT)))),
      );

      assert.deepStrictEqual(yield* requestsOf(seen), [
        { call: "GET http://api.test/api/diagnostics/cockpit?day=2026-12-06", body: undefined },
      ]);
      assert.strictEqual(cockpit.overallSeverity, "watch");
      assert.strictEqual(cockpit.facts[0]?.value, 56);
      assert.strictEqual(cockpit.experiments[0]?.experiment.id, experimentId);
    }),
  );

  it.effect("reads the Energy Balance and the Food Day Guidance of the Day asked for", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      const layer = diagnostics(
        apiAnswering(seen, (url) =>
          json(200, url.pathname.endsWith("/energy-balance") ? ENERGY_BALANCE : GUIDANCE),
        ),
      );

      const balance = yield* DiagnosticsClient.use((client) =>
        client.getEnergyBalance(sunday),
      ).pipe(Effect.provide(layer));

      const guidance = yield* DiagnosticsClient.use((client) =>
        client.getFoodDayGuidance(sunday),
      ).pipe(Effect.provide(layer));

      assert.deepStrictEqual(
        (yield* requestsOf(seen)).map(({ call }) => call),
        [
          "GET http://api.test/api/diagnostics/energy-balance?day=2026-12-06",
          "GET http://api.test/api/diagnostics/food-day-guidance?day=2026-12-06",
        ],
      );
      assert.strictEqual(balance.expenditure._tag, "Estimated");
      assert.strictEqual(balance.startingGoal?.calories, 2450);
      assert.strictEqual(guidance.mealCutoff?.label, "Do 20:10 · 3 h przed snem");
      assert.strictEqual(guidance.hint?._tag, "DayClosed");
    }),
  );

  it.effect("reads the Tag Correlations and the Experiments with their defaults", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      const layer = diagnostics(
        apiAnswering(seen, (url) =>
          json(
            200,
            url.pathname.endsWith("/tag-correlations")
              ? TAG_CORRELATIONS
              : JSON.stringify({ experiments: [EXPERIMENT] }),
          ),
        ),
      );

      const report = yield* DiagnosticsClient.use((client) => client.getTagCorrelations).pipe(
        Effect.provide(layer),
      );

      const listed = yield* DiagnosticsClient.use((client) => client.listExperiments).pipe(
        Effect.provide(layer),
      );

      assert.deepStrictEqual(
        (yield* requestsOf(seen)).map(({ call }) => call),
        [
          "GET http://api.test/api/diagnostics/tag-correlations",
          "GET http://api.test/api/diagnostics/experiments",
        ],
      );
      assert.deepStrictEqual(
        report.correlations.map((correlation) => [correlation.tag, correlation.percentDelta]),
        [[Tag.make("sauna"), -13.1]],
      );
      assert.deepStrictEqual(
        listed.map((experiment) => experiment.intervention),
        ["bez ekranów po 22:00"],
      );
    }),
  );

  it.effect("starts, logs Adherence for, reports on and ends an Experiment", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      const layer = diagnostics(
        apiAnswering(seen, (url) =>
          url.pathname.endsWith("/adherence/2026-12-06")
            ? json(200, ADHERENCE)
            : url.pathname.endsWith("/report")
              ? json(200, REPORT)
              : url.pathname.endsWith("/experiments")
                ? json(201, JSON.stringify(EXPERIMENT))
                : json(200, JSON.stringify({ ...EXPERIMENT, status: "completed" })),
        ),
      );

      yield* Effect.gen(function* () {
        const client = yield* DiagnosticsClient;

        yield* client.startExperiment({
          intervention: Intervention.make("bez ekranów po 22:00"),
          hypothesis: Hypothesis.make("Niższy stres nocny"),
          startDay: Day.make("2026-12-01"),
          endDay: Day.make("2026-12-14"),
          targetSignals: ["night_stress"],
        });

        const adherence = yield* client.logExperimentAdherence({
          experimentId,
          day: sunday,
          adhered: true,
        });

        const report = yield* client.getExperimentReport(experimentId);
        const ended = yield* client.endExperiment({ experimentId, status: "completed" });

        assert.isTrue(adherence.adhered);
        assert.strictEqual(report.adherence.adherenceRate, 75);
        assert.strictEqual(ended.status, "completed");
      }).pipe(Effect.provide(layer));

      assert.deepStrictEqual(yield* requestsOf(seen), [
        {
          call: "POST http://api.test/api/diagnostics/experiments",
          body: {
            intervention: "bez ekranów po 22:00",
            hypothesis: "Niższy stres nocny",
            startDay: "2026-12-01",
            endDay: "2026-12-14",
            targetSignals: ["night_stress"],
          },
        },
        {
          call: `PUT http://api.test/api/diagnostics/experiments/${experimentId}/adherence/2026-12-06`,
          body: { adhered: true },
        },
        {
          call: `GET http://api.test/api/diagnostics/experiments/${experimentId}/report`,
          body: undefined,
        },
        {
          call: `POST http://api.test/api/diagnostics/experiments/${experimentId}/end`,
          body: { status: "completed" },
        },
      ]);
    }),
  );

  it.effect("keeps the typed failure of an Experiment the User does not have", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      const error = yield* DiagnosticsClient.use((client) =>
        client.getExperimentReport(experimentId),
      ).pipe(
        Effect.flip,
        Effect.provide(
          diagnostics(
            apiAnswering(seen, () =>
              json(404, `{"_tag":"ExperimentNotFoundError","id":"${experimentId}"}`),
            ),
          ),
        ),
      );

      assert.strictEqual(error._tag, "ExperimentNotFoundError");
    }),
  );

  it.effect("passes a refused session through as UnauthorizedError and reports it", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);
      const expiries = yield* Ref.make(0);

      const error = yield* DiagnosticsClient.use((client) => client.getDailyCockpit(sunday)).pipe(
        Effect.flip,
        Effect.provide(
          diagnostics(
            apiAnswering(seen, () => json(401, '{"_tag":"UnauthorizedError"}')),
            countingExpiries(expiries),
          ),
        ),
      );

      assert.strictEqual(error._tag, "UnauthorizedError");
      assert.strictEqual(yield* Ref.get(expiries), 1);
    }),
  );

  it.effect("fails with DiagnosticsUnavailableError when the api cannot be reached", () =>
    Effect.gen(function* () {
      const expiries = yield* Ref.make(0);

      const error = yield* DiagnosticsClient.use((client) => client.listExperiments).pipe(
        Effect.flip,
        Effect.provide(diagnostics(apiUnreachable, countingExpiries(expiries))),
      );

      assert.strictEqual(error._tag, "DiagnosticsUnavailableError");
      assert.strictEqual(yield* Ref.get(expiries), 0);
    }),
  );
});

describe("diagnostics atoms", () => {
  const registryOver = (seen: Ref.Ref<ReadonlyArray<Seen>>) =>
    Effect.acquireRelease(
      Effect.sync(() =>
        AtomRegistry.make({
          initialValues: [
            Atom.initialValue(
              clientLayer,
              Layer.mergeAll(
                DiagnosticsHttpClientLayer.pipe(
                  Layer.provide([
                    ApiOrigin.layer("http://api.test"),
                    apiAnswering(seen, (url) =>
                      url.pathname.includes("/adherence/")
                        ? json(200, ADHERENCE)
                        : url.pathname.endsWith("/experiments")
                          ? json(200, JSON.stringify({ experiments: [EXPERIMENT] }))
                          : json(200, COCKPIT),
                    ),
                  ]),
                ),
                Layer.mock(CheckIns, {
                  log: (day) =>
                    Effect.succeed(
                      new CheckIn({
                        day,
                        tags: [],
                        energy: null,
                        soreness: null,
                        note: null,
                        createdAt: DateTime.makeUnsafe(at),
                        updatedAt: DateTime.makeUnsafe(at),
                      }),
                    ),
                }),
                Layer.mock(BodyClient, {}),
                Layer.mock(Drinks, {}),
                Layer.mock(SignInMethodsClient, {}),
                Layer.mock(McpClientDirectory, {}),
                Layer.mock(TelemetryClient, {}),
                Layer.mock(TrainingClient, {}),
                Layer.mock(NutritionClient, {}),
              ),
            ),
          ],
        }),
      ),
      (registry) => Effect.sync(() => registry.dispose()),
    );

  it.effect("read the cockpit and the Experiments again after Adherence is logged", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);
      const registry = yield* registryOver(seen);

      registry.mount(dailyCockpit(sunday));
      registry.mount(experiments);
      yield* AtomRegistry.getResult(registry, dailyCockpit(sunday));
      yield* AtomRegistry.getResult(registry, experiments);

      registry.mount(logExperimentAdherence);
      registry.set(logExperimentAdherence, { experimentId, day: sunday, adhered: true });
      yield* AtomRegistry.getResult(registry, logExperimentAdherence);
      yield* AtomRegistry.getResult(registry, dailyCockpit(sunday));
      yield* AtomRegistry.getResult(registry, experiments);

      const paths = (yield* Ref.get(seen)).map(
        ({ method, url }) => `${method} ${new URL(url).pathname}`,
      );

      assert.deepStrictEqual(paths.sort(), [
        "GET /api/diagnostics/cockpit",
        "GET /api/diagnostics/cockpit",
        "GET /api/diagnostics/experiments",
        "GET /api/diagnostics/experiments",
        `PUT /api/diagnostics/experiments/${experimentId}/adherence/2026-12-06`,
      ]);
    }),
  );

  it.effect("read the cockpit again after a Check-in is logged", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);
      const registry = yield* registryOver(seen);

      registry.mount(dailyCockpit(sunday));
      yield* AtomRegistry.getResult(registry, dailyCockpit(sunday));

      registry.mount(logCheckIn);
      registry.set(logCheckIn, { day: sunday, checkIn: {} });
      yield* AtomRegistry.getResult(registry, logCheckIn);
      yield* AtomRegistry.getResult(registry, dailyCockpit(sunday));

      assert.deepStrictEqual(
        (yield* Ref.get(seen)).map(({ url }) => new URL(url).pathname),
        ["/api/diagnostics/cockpit", "/api/diagnostics/cockpit"],
      );
    }),
  );
});
