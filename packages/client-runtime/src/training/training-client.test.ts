import { Day } from "@body-os/domain/telemetry/day";
import { ExerciseId } from "@body-os/domain/training/exercise";
import { TemplateExercise, TemplateId, TemplateName } from "@body-os/domain/training/template";
import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer, Match, Option, Predicate, Ref } from "effect";
import { HttpClient, HttpClientError, HttpClientResponse } from "effect/http";
import { Atom, AtomRegistry } from "effect/reactivity";

import { ApiOrigin } from "../api-origin/index.ts";
import { clientLayer } from "../atom-runtime/index.ts";
import { BodyClient } from "../body/index.ts";
import { CheckIns, Drinks } from "../context/index.ts";
import { DiagnosticsClient } from "../diagnostics/index.ts";
import { McpClientDirectory, SignInMethodsClient } from "../identity/index.ts";
import { SessionExpiry } from "../session/index.ts";
import { TelemetryClient } from "../telemetry/index.ts";
import { TrainingClient, TrainingHttpClientLayer } from "./training-client.ts";
import {
  createTemplate,
  logStrengthSession,
  removeTemplate,
  templates,
  trainingLoad,
} from "./training.atoms.ts";

type Seen = { readonly method: string; readonly url: string; readonly body: string };

const json = (status: number, body: string) =>
  new Response(body, {
    status,
    headers: { "content-type": "application/json" },
  });

type Json =
  | string
  | number
  | boolean
  | null
  | ReadonlyArray<Json>
  | { readonly [field: string]: Json };

const answer = (status: number, body: Json) => json(status, JSON.stringify(body));

const apiAnswering = (seen: Ref.Ref<ReadonlyArray<Seen>>, response: (request: Seen) => Response) =>
  Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request, url) => {
      const entry = {
        method: request.method,
        url: url.href,
        body: Predicate.isTagged(request.body, "Uint8Array")
          ? new TextDecoder().decode(request.body.body)
          : "",
      };

      return Ref.update(seen, (requests) => [...requests, entry]).pipe(
        Effect.as(HttpClientResponse.fromWeb(request, response(entry))),
      );
    }),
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

const training = (
  httpClient: Layer.Layer<HttpClient.HttpClient>,
  expiry: Layer.Layer<SessionExpiry> = Layer.succeed(SessionExpiry, { expire: Effect.void }),
) =>
  TrainingHttpClientLayer.pipe(
    Layer.provide([ApiOrigin.layer("http://api.test"), httpClient, expiry]),
  );

const squatId = ExerciseId.make("6f0f8f4e-3d3e-4c55-9e8f-1b2a3c4d5e6f");

const templateId = TemplateId.make("2b1d6a3e-8c4f-4a8e-9d3b-7e6f5a4b3c2d");

const sessionId = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";

const squat = {
  id: squatId,
  name: "Przysiad ze sztangą",
  primaryMuscleGroup: "quadriceps",
  secondaryMuscleGroups: ["glutes"],
  equipment: "barbell",
  builtIn: true,
  englishName: null,
  garminCategory: null,
  garminExerciseName: null,
  popular: false,
  favourite: false,
};

const legDay = {
  id: templateId,
  name: "Nogi",
  exercises: [
    { exerciseId: squatId, targetSets: 3, targetRepsMin: 5, targetRepsMax: 8, targetRir: 2 },
  ],
  createdAt: "2026-12-01T08:00:00.000Z",
  updatedAt: "2026-12-01T08:00:00.000Z",
};

const loggedSession = {
  id: sessionId,
  day: "2026-12-06",
  startedAt: "2026-12-06T07:00:00.000Z",
  endedAt: "2026-12-06T08:00:00.000Z",
  templateId,
  note: null,
  exercises: [
    {
      exerciseId: squatId,
      sets: [
        { kind: "warmUp", load: 60, reps: 8, rir: null },
        { kind: "working", load: 100, reps: 5, rir: 2 },
      ],
    },
  ],
  status: "confirmed",
  source: "manual",
  titleSnapshot: null,
  telemetryActivityId: null,
  plannedWorkoutId: null,
  perceivedExertion: null,
  draftReview: null,
  loggedAt: "2026-12-06T08:00:00.000Z",
};

const load = (sessions: ReadonlyArray<typeof loggedSession>) => ({
  weekStart: "2026-11-30",
  weekEnd: "2026-12-06",
  weeklyVolume: sessions.length === 0 ? [] : [{ muscleGroup: "quadriceps", workingSets: 1 }],
  recentSessions: sessions,
  e1rmProgression: [],
});

const previous = {
  exerciseId: squatId,
  strengthSessionId: sessionId,
  day: "2026-12-06",
  sets: [{ kind: "working", load: 100, reps: 5, rir: 2 }],
  topE1rm: 129.17,
};

const cockpit = {
  day: "2026-12-06",
  overallSeverity: "watch",
  headline: "Blokada nocnej regeneracji",
  verdict: "Noc nie dała pełnej regeneracji.",
  facts: [],
  pillars: [],
  pillarsNotAssessed: ["training", "body_composition"],
  findings: [
    {
      ruleId: "recovery_nocturnal_blockage",
      pillar: "well_being",
      severity: "watch",
      title: "Blokada nocnej regeneracji",
      verdict: "Stres nocny wyżej niż zwykle.",
      recommendation: "Odpuść dziś ciężki trening.",
      relatedTags: [],
      evidence: [],
    },
  ],
  checkIn: { logged: false, checkIn: null },
  experiments: [],
  evidence: [],
  insufficientSignals: [],
  dayStrip: [
    {
      day: "2026-12-06",
      completeness: 1,
      hasTelemetry: true,
      hasCheckIn: false,
      severity: "watch",
    },
  ],
  computedAt: "2026-12-06T08:00:00.000Z",
};

const requests = (seen: Ref.Ref<ReadonlyArray<Seen>>) =>
  Effect.map(Ref.get(seen), (all) =>
    all.map(({ method, url }) => `${method} ${new URL(url).pathname}${new URL(url).search}`),
  );

describe("TrainingHttpClientLayer", () => {
  it.effect("lists the Exercise Catalog and the Templates", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      const [catalog, saved] = yield* Effect.all([
        TrainingClient.use((client) => client.listExercises),
        TrainingClient.use((client) => client.listTemplates),
      ]).pipe(
        Effect.provide(
          training(
            apiAnswering(seen, ({ url }) =>
              url.endsWith("/exercises")
                ? answer(200, { exercises: [squat] })
                : answer(200, { templates: [legDay] }),
            ),
          ),
        ),
      );

      assert.deepStrictEqual(yield* requests(seen), [
        "GET /api/training/exercises",
        "GET /api/training/templates",
      ]);
      assert.deepStrictEqual(
        catalog.map((exercise) => exercise.name),
        ["Przysiad ze sztangą"],
      );
      assert.deepStrictEqual(
        saved.map((template) => template.exercises[0]?.targetSets),
        [3],
      );
    }),
  );

  it.effect("creates, updates and removes a Template", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      const plan = {
        name: TemplateName.make("Nogi"),
        exercises: [
          TemplateExercise.make({
            exerciseId: squatId,
            targetSets: 3,
            targetRepsMin: 5,
            targetRepsMax: 8,
            targetRir: 2,
          }),
        ],
      };

      yield* Effect.all([
        TrainingClient.use((client) => client.createTemplate(plan)),
        TrainingClient.use((client) => client.updateTemplate({ id: templateId, ...plan })),
        TrainingClient.use((client) => client.removeTemplate(templateId)),
      ]).pipe(
        Effect.provide(
          training(
            apiAnswering(seen, ({ method }) =>
              method === "DELETE"
                ? new Response(null, { status: 204 })
                : answer(method === "POST" ? 201 : 200, legDay),
            ),
          ),
        ),
      );

      const all = yield* Ref.get(seen);

      assert.deepStrictEqual(yield* requests(seen), [
        "POST /api/training/templates",
        `PUT /api/training/templates/${templateId}`,
        `DELETE /api/training/templates/${templateId}`,
      ]);
      assert.deepStrictEqual(JSON.parse(all[0]?.body ?? ""), plan);
      assert.deepStrictEqual(JSON.parse(all[1]?.body ?? ""), plan);
    }),
  );

  it.effect("passes a missing Template through as TemplateNotFoundError", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      const error = yield* TrainingClient.use((client) => client.removeTemplate(templateId)).pipe(
        Effect.flip,
        Effect.provide(
          training(
            apiAnswering(seen, () =>
              json(404, `{"_tag":"TemplateNotFoundError","id":"${templateId}"}`),
            ),
          ),
        ),
      );

      assert.strictEqual(error._tag, "TemplateNotFoundError");
    }),
  );

  it.effect("reads the Previous Performance of an Exercise and of a Template", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      const [logged, fromTemplate] = yield* Effect.all([
        TrainingClient.use((client) => client.getPreviousPerformance(squatId)),
        TrainingClient.use((client) => client.getTemplatePreviousPerformance(templateId)),
      ]).pipe(
        Effect.provide(
          training(
            apiAnswering(seen, ({ url }) =>
              url.includes("/templates/")
                ? answer(200, { previousPerformances: [previous] })
                : answer(200, { previousPerformance: previous }),
            ),
          ),
        ),
      );

      assert.deepStrictEqual(yield* requests(seen), [
        `GET /api/training/exercises/${squatId}/previous-performance`,
        `GET /api/training/templates/${templateId}/previous-performance`,
      ]);
      assert.deepStrictEqual(
        Option.map(logged, (performance) => performance.sets.map((set) => set.load)),
        Option.some([100]),
      );
      assert.deepStrictEqual(
        fromTemplate.map((performance) => performance.topE1rm),
        [129.17],
      );
    }),
  );

  it.effect("reads no Previous Performance for an Exercise never logged", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      const found = yield* TrainingClient.use((client) =>
        client.getPreviousPerformance(squatId),
      ).pipe(
        Effect.provide(
          training(apiAnswering(seen, () => answer(200, { previousPerformance: null }))),
        ),
      );

      assert.isTrue(Option.isNone(found));
    }),
  );

  it.effect("logs a Strength Session and reads the Training Load of a week", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      const [saved, week] = yield* Effect.all([
        TrainingClient.use((client) =>
          client.logStrengthSession({
            day: Day.make("2026-12-06"),
            templateId,
            exercises: [
              {
                exerciseId: squatId,
                sets: [
                  { kind: "warmUp", load: 60, reps: 8 },
                  { kind: "working", load: 100, reps: 5, rir: 2 },
                ],
              },
            ],
          }),
        ),
        TrainingClient.use((client) => client.getTrainingLoad(Option.some(Day.make("2026-12-06")))),
      ]).pipe(
        Effect.provide(
          training(
            apiAnswering(seen, ({ method }) =>
              method === "POST" ? answer(201, loggedSession) : answer(200, load([loggedSession])),
            ),
          ),
        ),
      );

      const all = yield* Ref.get(seen);

      assert.deepStrictEqual(yield* requests(seen), [
        "POST /api/training/strength-sessions",
        "GET /api/training/load?day=2026-12-06",
      ]);
      assert.deepStrictEqual(JSON.parse(all[0]?.body ?? ""), {
        day: "2026-12-06",
        templateId,
        exercises: [
          {
            exerciseId: squatId,
            sets: [
              { kind: "warmUp", load: 60, reps: 8 },
              { kind: "working", load: 100, reps: 5, rir: 2 },
            ],
          },
        ],
      });
      assert.strictEqual(saved.exercises[0]?.sets.length, 2);
      assert.deepStrictEqual(week.weeklyVolume, [{ muscleGroup: "quadriceps", workingSets: 1 }]);
    }),
  );

  it.effect("reads the Daily Cockpit for the recovery signal", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      const found = yield* TrainingClient.use((client) => client.getDailyCockpit).pipe(
        Effect.provide(training(apiAnswering(seen, () => answer(200, cockpit)))),
      );

      assert.deepStrictEqual(yield* requests(seen), ["GET /api/diagnostics/cockpit"]);
      assert.strictEqual(found.overallSeverity, "watch");
      assert.strictEqual(found.findings[0]?.recommendation, "Odpuść dziś ciężki trening.");
    }),
  );

  it.effect("passes a refused session through as UnauthorizedError and reports it", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);
      const expiries = yield* Ref.make(0);

      const error = yield* TrainingClient.use((client) => client.listTemplates).pipe(
        Effect.flip,
        Effect.provide(
          training(
            apiAnswering(seen, () => json(401, '{"_tag":"UnauthorizedError"}')),
            countingExpiries(expiries),
          ),
        ),
      );

      assert.strictEqual(error._tag, "UnauthorizedError");
      assert.strictEqual(yield* Ref.get(expiries), 1);
    }),
  );

  it.effect("fails with TrainingUnavailableError when the api cannot be reached", () =>
    Effect.gen(function* () {
      const expiries = yield* Ref.make(0);

      const error = yield* TrainingClient.use((client) => client.getDailyCockpit).pipe(
        Effect.flip,
        Effect.provide(training(apiUnreachable, countingExpiries(expiries))),
      );

      assert.strictEqual(error._tag, "TrainingUnavailableError");
      assert.strictEqual(yield* Ref.get(expiries), 0);
    }),
  );
});

describe("training atoms", () => {
  const registryOver = (seen: Ref.Ref<ReadonlyArray<Seen>>, answer: (request: Seen) => Response) =>
    Effect.acquireRelease(
      Effect.sync(() =>
        AtomRegistry.make({
          initialValues: [
            Atom.initialValue(
              clientLayer,
              Layer.mergeAll(
                TrainingHttpClientLayer.pipe(
                  Layer.provide([ApiOrigin.layer("http://api.test"), apiAnswering(seen, answer)]),
                ),
                Layer.mock(BodyClient, {}),
                Layer.mock(CheckIns, {}),
                Layer.mock(DiagnosticsClient, {}),
                Layer.mock(Drinks, {}),
                Layer.mock(SignInMethodsClient, {}),
                Layer.mock(McpClientDirectory, {}),
                Layer.mock(TelemetryClient, {}),
              ),
            ),
          ],
        }),
      ),
      (registry) => Effect.sync(() => registry.dispose()),
    );

  it.effect("read the Training Load again after a Strength Session is logged", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      const registry = yield* registryOver(seen, ({ method }) =>
        method === "POST" ? answer(201, loggedSession) : answer(200, load([loggedSession])),
      );

      registry.mount(trainingLoad);
      yield* AtomRegistry.getResult(registry, trainingLoad);

      registry.mount(logStrengthSession);
      registry.set(logStrengthSession, {
        day: Day.make("2026-12-06"),
        exercises: [{ exerciseId: squatId, sets: [{ load: 100, reps: 5 }] }],
      });
      yield* AtomRegistry.getResult(registry, logStrengthSession);
      yield* AtomRegistry.getResult(registry, trainingLoad);

      assert.deepStrictEqual(yield* requests(seen), [
        "GET /api/training/load",
        "POST /api/training/strength-sessions",
        "GET /api/training/load",
      ]);
    }),
  );

  it.effect("read the Templates again after one is created or removed", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      const registry = yield* registryOver(seen, ({ method }) =>
        Match.value(method).pipe(
          Match.when("GET", () => answer(200, { templates: [legDay] })),
          Match.when("DELETE", () => new Response(null, { status: 204 })),
          Match.orElse(() => answer(201, legDay)),
        ),
      );

      registry.mount(templates);
      yield* AtomRegistry.getResult(registry, templates);

      registry.mount(createTemplate);
      registry.set(createTemplate, {
        name: TemplateName.make("Nogi"),
        exercises: [
          TemplateExercise.make({
            exerciseId: squatId,
            targetSets: 3,
            targetRepsMin: 5,
            targetRepsMax: 8,
            targetRir: 2,
          }),
        ],
      });
      yield* AtomRegistry.getResult(registry, createTemplate);
      yield* AtomRegistry.getResult(registry, templates);

      registry.mount(removeTemplate);
      registry.set(removeTemplate, templateId);
      yield* AtomRegistry.getResult(registry, removeTemplate);
      yield* AtomRegistry.getResult(registry, templates);

      assert.deepStrictEqual(yield* requests(seen), [
        "GET /api/training/templates",
        "POST /api/training/templates",
        "GET /api/training/templates",
        `DELETE /api/training/templates/${templateId}`,
        "GET /api/training/templates",
      ]);
    }),
  );

  it.effect("keep the typed failure of a refused save", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      const registry = yield* registryOver(seen, () =>
        json(404, `{"_tag":"ExerciseNotFoundError","id":"${squatId}"}`),
      );

      registry.mount(logStrengthSession);
      registry.set(logStrengthSession, {
        day: Day.make("2026-12-06"),
        exercises: [{ exerciseId: squatId, sets: [{ load: 100, reps: 5 }] }],
      });

      const error = yield* AtomRegistry.getResult(registry, logStrengthSession).pipe(Effect.flip);

      assert.strictEqual(error._tag, "ExerciseNotFoundError");
    }),
  );
});
