import { Day } from "@body-os/domain/telemetry/day";
import { ExerciseId, ExerciseName } from "@body-os/domain/training/exercise";
import { PlannedWorkoutId, WorkoutTitle } from "@body-os/domain/training/planned-workout";
import { SessionNote, StrengthSessionId } from "@body-os/domain/training/strength-session";
import { TemplateExercise, TemplateId, TemplateName } from "@body-os/domain/training/template";
import { ExerciseWatchAliasId } from "@body-os/domain/training/watch-alias";
import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer, Option, Predicate, Ref } from "effect";
import { HttpClient, HttpClientError, HttpClientResponse } from "effect/http";
import { Atom, AtomRegistry } from "effect/reactivity";
import type { AsyncResult } from "effect/reactivity";

import { ApiOrigin } from "../api-origin/index.ts";
import { clientLayer } from "../atom-runtime/index.ts";
import { BodyClient } from "../body/index.ts";
import { CheckIns, Drinks } from "../context/index.ts";
import { dailyCockpit, DiagnosticsHttpClientLayer } from "../diagnostics/index.ts";
import { McpClientDirectory, SignInMethodsClient } from "../identity/index.ts";
import { NutritionClient } from "../nutrition/index.ts";
import { SessionExpiry } from "../session/index.ts";
import { syncTelemetryNow, TelemetryHttpClientLayer } from "../telemetry/index.ts";
import { TrainingClient, TrainingHttpClientLayer } from "./training-client.ts";
import type { TrainingClientApi } from "./training-client.ts";
import {
  applyRecoveryAdjustment,
  confirmWorkoutDraft,
  createExercise,
  createPlannedWorkout,
  createTemplate,
  exercises,
  logStrengthSession,
  plannedWorkouts,
  previousPerformance,
  pushWorkoutsToWatch,
  removePlannedWorkout,
  removeStrengthSession,
  removeTemplate,
  removeWatchAlias,
  reschedulePlannedWorkout,
  setExerciseFavourite,
  setWatchAlias,
  strengthSession,
  syncSettings,
  syncTrainingFromWatch,
  templatePreviousPerformance,
  templates,
  updateExerciseMapping,
  updatePlannedWorkout,
  updateStrengthSession,
  updateSyncSettings,
  updateTemplate,
  watchAliases,
  weekTrainingLoad,
  workoutDrafts,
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

const sessionId = StrengthSessionId.make("9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d");

const plannedId = PlannedWorkoutId.make("3c2d1e0f-5e4f-4a3b-8c2d-1e0f9a8b7c6d");

const aliasId = ExerciseWatchAliasId.make("4d3c2b1a-5e4f-4a3b-8c2d-1e0f9a8b7c6d");

const sunday = Day.make("2026-12-06");

const monday = Day.make("2026-12-07");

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
  lastUsedAt: null,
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

const plannedWorkout = {
  id: plannedId,
  day: "2026-12-07",
  title: "Nogi",
  templateId,
  recurrenceGroupId: null,
  recurrencePattern: null,
  recurrenceUntil: null,
  status: "planned",
  adjustedForRecovery: false,
  note: null,
  exercises: [
    {
      exerciseId: squatId,
      targetSets: 3,
      targetRepsMin: 5,
      targetRepsMax: 8,
      targetRir: 2,
      suggestedLoadKg: 102.5,
    },
  ],
  garminWorkoutId: null,
  garminScheduleId: null,
  syncStatus: "pending",
  syncError: null,
  lastSyncedAt: null,
  createdAt: "2026-12-01T08:00:00.000Z",
  updatedAt: "2026-12-01T08:00:00.000Z",
};

const alias = {
  id: aliasId,
  garminCategory: "SQUAT",
  garminExerciseName: null,
  exerciseId: squatId,
  createdAt: "2026-12-01T08:00:00.000Z",
};

const settings = { autoPushEnabled: true, horizonDays: 14, updatedAt: null };

const confirmation = { strengthSession: loggedSession, progress: [], stalePlannedWorkouts: 1 };

const pullSummary = { from: "2026-11-30", to: "2026-12-06", drafts: [], skippedActivities: 2 };

const pushSummary = {
  from: "2026-12-06",
  to: "2026-12-20",
  pushed: 1,
  failed: 0,
  plannedWorkouts: [plannedWorkout],
};

const syncSummary = {
  provider: "garmin",
  range: { from: "2026-12-06", to: "2026-12-06" },
  syncedDays: 1,
  syncedActivities: 1,
  syncedAt: "2026-12-06T08:00:00.000Z",
};

const squatTarget = TemplateExercise.make({
  exerciseId: squatId,
  targetSets: 3,
  targetRepsMin: 5,
  targetRepsMax: 8,
  targetRir: 2,
});

const legPlan = { name: TemplateName.make("Nogi"), exercises: [squatTarget] };

const oneSquatSet = [{ exerciseId: squatId, sets: [{ load: 100, reps: 5 }] }];

const trainingAnswers = new Map<string, readonly [status: number, body: Json]>([
  ["GET /api/training/exercises", [200, { exercises: [squat] }]],
  ["POST /api/training/exercises", [201, squat]],
  ["PUT /api/training/exercises/:id/garmin-mapping", [200, squat]],
  ["PUT /api/training/exercises/:id/favourite", [200, squat]],
  [
    "GET /api/training/exercises/:id/previous-performance",
    [200, { previousPerformance: previous }],
  ],
  ["GET /api/training/watch-aliases", [200, { aliases: [alias] }]],
  ["PUT /api/training/watch-aliases", [200, alias]],
  ["GET /api/training/templates", [200, { templates: [legDay] }]],
  ["POST /api/training/templates", [201, legDay]],
  ["PUT /api/training/templates/:id", [200, legDay]],
  [
    "GET /api/training/templates/:id/previous-performance",
    [200, { previousPerformances: [previous] }],
  ],
  ["GET /api/training/planned-workouts", [200, { plannedWorkouts: [plannedWorkout] }]],
  ["POST /api/training/planned-workouts", [201, { plannedWorkouts: [plannedWorkout] }]],
  ["PUT /api/training/planned-workouts/:id", [200, { plannedWorkouts: [plannedWorkout] }]],
  [
    "POST /api/training/planned-workouts/:id/reschedule",
    [200, { plannedWorkouts: [plannedWorkout] }],
  ],
  ["POST /api/training/planned-workouts/:id/recovery-adjustment", [200, plannedWorkout]],
  ["POST /api/training/strength-sessions", [201, loggedSession]],
  ["GET /api/training/strength-sessions/:id", [200, loggedSession]],
  ["PUT /api/training/strength-sessions/:id", [200, loggedSession]],
  ["GET /api/training/workout-drafts", [200, { drafts: [] }]],
  ["POST /api/training/workout-drafts/:id/confirm", [200, confirmation]],
  ["GET /api/training/load", [200, load([loggedSession])]],
  ["GET /api/training/sync-settings", [200, settings]],
  ["PUT /api/training/sync-settings", [200, settings]],
  ["POST /api/training/sync/pull", [200, pullSummary]],
  ["POST /api/training/sync/push", [200, pushSummary]],
  ["GET /api/diagnostics/cockpit", [200, cockpit]],
  ["POST /api/telemetry/sync", [200, syncSummary]],
]);

const trainingAnswer = ({ method, url }: Seen) => {
  if (method === "DELETE") return new Response(null, { status: 204 });

  const path = new URL(url).pathname.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/, ":id");
  const [status, body] = trainingAnswers.get(`${method} ${path}`) ?? [500, "no such route"];

  return answer(status, body);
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
        TrainingClient.use((client) => client.listExercises()),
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

  it.effect("narrows the Exercise Catalog by every filter given", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      yield* TrainingClient.use((client) =>
        client.listExercises({
          query: "wyciskanie hantli",
          muscleGroup: "chest",
          equipment: "dumbbell",
          popularOnly: true,
          limit: 20,
        }),
      ).pipe(Effect.provide(training(apiAnswering(seen, trainingAnswer))));

      const [request] = yield* Ref.get(seen);

      assert.deepStrictEqual(
        Object.fromEntries(new URL(request?.url ?? "http://none").searchParams),
        {
          query: "wyciskanie hantli",
          muscleGroup: "chest",
          equipment: "dumbbell",
          popularOnly: "true",
          limit: "20",
        },
      );
    }),
  );

  type Call = {
    readonly request: string;
    readonly body?: Json;
    readonly run: (client: TrainingClientApi) => Effect.Effect<unknown, { readonly _tag: string }>;
  };

  const calls: ReadonlyArray<Call> = [
    {
      request: "POST /api/training/exercises",
      body: { name: "Przysiad", primaryMuscleGroup: "quadriceps" },
      run: (client) =>
        client.createExercise({
          name: ExerciseName.make("Przysiad"),
          primaryMuscleGroup: "quadriceps",
        }),
    },
    {
      request: `PUT /api/training/exercises/${squatId}/garmin-mapping`,
      body: { garminCategory: "SQUAT", garminExerciseName: "BARBELL_BACK_SQUAT" },
      run: (client) =>
        client.updateExerciseMapping({
          id: squatId,
          garminCategory: "SQUAT",
          garminExerciseName: "BARBELL_BACK_SQUAT",
        }),
    },
    {
      request: `PUT /api/training/exercises/${squatId}/favourite`,
      body: { favourite: true },
      run: (client) => client.setExerciseFavourite({ id: squatId, favourite: true }),
    },
    {
      request: "GET /api/training/watch-aliases",
      run: (client) => client.listWatchAliases,
    },
    {
      request: "PUT /api/training/watch-aliases",
      body: { garminCategory: "SQUAT", garminExerciseName: null, exerciseId: squatId },
      run: (client) =>
        client.setWatchAlias({
          garminCategory: "SQUAT",
          garminExerciseName: null,
          exerciseId: squatId,
        }),
    },
    {
      request: `DELETE /api/training/watch-aliases/${aliasId}`,
      run: (client) => client.removeWatchAlias(aliasId),
    },
    {
      request: "GET /api/training/planned-workouts?from=2026-12-06&to=2026-12-07",
      run: (client) => client.listPlannedWorkouts(sunday, monday),
    },
    {
      request: "POST /api/training/planned-workouts",
      body: { day: "2026-12-07", templateId },
      run: (client) => client.createPlannedWorkout({ day: monday, templateId }),
    },
    {
      request: `PUT /api/training/planned-workouts/${plannedId}`,
      body: { title: "Nogi", exercises: [squatTarget], scope: "following" },
      run: (client) =>
        client.updatePlannedWorkout({
          id: plannedId,
          title: WorkoutTitle.make("Nogi"),
          exercises: [squatTarget],
          scope: "following",
        }),
    },
    {
      request: `POST /api/training/planned-workouts/${plannedId}/reschedule`,
      body: { day: "2026-12-07", scope: "single" },
      run: (client) =>
        client.reschedulePlannedWorkout({ id: plannedId, day: monday, scope: "single" }),
    },
    {
      request: `DELETE /api/training/planned-workouts/${plannedId}?scope=following`,
      run: (client) => client.removePlannedWorkout({ id: plannedId, scope: "following" }),
    },
    {
      request: `POST /api/training/planned-workouts/${plannedId}/recovery-adjustment`,
      run: (client) => client.applyRecoveryAdjustment(plannedId),
    },
    {
      request: `GET /api/training/strength-sessions/${sessionId}`,
      run: (client) => client.getStrengthSession(sessionId),
    },
    {
      request: `PUT /api/training/strength-sessions/${sessionId}`,
      body: { day: "2026-12-06", note: "Lekko", exercises: oneSquatSet },
      run: (client) =>
        client.updateStrengthSession({
          id: sessionId,
          day: sunday,
          note: SessionNote.make("Lekko"),
          exercises: oneSquatSet,
        }),
    },
    {
      request: `DELETE /api/training/strength-sessions/${sessionId}`,
      run: (client) => client.removeStrengthSession(sessionId),
    },
    {
      request: "GET /api/training/workout-drafts",
      run: (client) => client.listWorkoutDrafts,
    },
    {
      request: `POST /api/training/workout-drafts/${sessionId}/confirm`,
      body: { exercises: oneSquatSet, perceivedExertion: null },
      run: (client) =>
        client.confirmWorkoutDraft({
          id: sessionId,
          exercises: oneSquatSet,
          perceivedExertion: null,
        }),
    },
    {
      request: "GET /api/training/load",
      run: (client) => client.getTrainingLoad(Option.none()),
    },
    {
      request: "GET /api/training/sync-settings",
      run: (client) => client.getSyncSettings,
    },
    {
      request: "PUT /api/training/sync-settings",
      body: { autoPushEnabled: false, horizonDays: 7 },
      run: (client) => client.updateSyncSettings({ autoPushEnabled: false, horizonDays: 7 }),
    },
    {
      request: "POST /api/training/sync/pull",
      body: { day: "2026-12-06", days: 3 },
      run: (client) => client.syncTrainingFromWatch({ day: sunday, days: 3 }),
    },
    {
      request: "POST /api/training/sync/push",
      body: { day: "2026-12-06" },
      run: (client) => client.pushWorkoutsToWatch({ day: sunday }),
    },
  ];

  it.effect.each(calls)("sends $request", ({ request, body, run }) =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      yield* TrainingClient.use(run).pipe(
        Effect.provide(training(apiAnswering(seen, trainingAnswer))),
      );

      const [sent] = yield* Ref.get(seen);

      assert.deepStrictEqual(yield* requests(seen), [request]);

      if (body !== undefined) assert.deepStrictEqual(JSON.parse(sent?.body ?? ""), body);
    }),
  );

  it.effect("keeps the User signed in when Garmin, not the api, refuses the sign-in", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);
      const expiries = yield* Ref.make(0);

      const error = yield* TrainingClient.use((client) => client.pushWorkoutsToWatch({})).pipe(
        Effect.flip,
        Effect.provide(
          training(
            apiAnswering(seen, () =>
              json(424, '{"_tag":"WorkoutSyncAuthError","reason":"expired"}'),
            ),
            countingExpiries(expiries),
          ),
        ),
      );

      assert.strictEqual(error._tag, "WorkoutSyncAuthError");
      assert.strictEqual(yield* Ref.get(expiries), 0);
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

      const error = yield* TrainingClient.use((client) => client.listWorkoutDrafts).pipe(
        Effect.flip,
        Effect.provide(training(apiUnreachable, countingExpiries(expiries))),
      );

      assert.strictEqual(error._tag, "TrainingUnavailableError");
      assert.strictEqual(yield* Ref.get(expiries), 0);
    }),
  );

  it.effect.each([
    ["an answer it cannot decode", answer(200, { drafts: [{ id: 1 }] }), "TrainingProtocolError"],
    ["a page instead of JSON", new Response("<html>"), "TrainingProtocolError"],
    ["a refused payload", answer(400, {}), "TrainingProtocolError"],
    ["a broken server", answer(500, {}), "TrainingUnavailableError"],
    ["a broken gateway", answer(502, {}), "TrainingUnavailableError"],
  ] as const)("tells %s from a missing connection", ([, response, tag]) =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      const error = yield* TrainingClient.use((client) => client.listWorkoutDrafts).pipe(
        Effect.flip,
        Effect.provide(training(apiAnswering(seen, () => response))),
      );

      assert.strictEqual(error._tag, tag);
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
                Layer.mergeAll(
                  TrainingHttpClientLayer,
                  DiagnosticsHttpClientLayer,
                  TelemetryHttpClientLayer,
                ).pipe(
                  Layer.provide([ApiOrigin.layer("http://api.test"), apiAnswering(seen, answer)]),
                ),
                Layer.mock(BodyClient, {}),
                Layer.mock(CheckIns, {}),
                Layer.mock(Drinks, {}),
                Layer.mock(SignInMethodsClient, {}),
                Layer.mock(McpClientDirectory, {}),
                Layer.mock(NutritionClient, {}),
              ),
            ),
          ],
        }),
      ),
      (registry) => Effect.sync(() => registry.dispose()),
    );

  const reads = {
    exercises,
    templates,
    aliases: watchAliases,
    drafts: workoutDrafts,
    settings: syncSettings,
    planned: plannedWorkouts(`${sunday}:${monday}`),
    session: strengthSession(sessionId),
    load: weekTrainingLoad(sunday),
    previous: previousPerformance(squatId),
    templatePrevious: templatePreviousPerformance(templateId),
    cockpit: dailyCockpit(sunday),
  };

  const readOf = new Map([
    ["/api/training/exercises", "exercises"],
    ["/api/training/templates", "templates"],
    ["/api/training/watch-aliases", "aliases"],
    ["/api/training/workout-drafts", "drafts"],
    ["/api/training/sync-settings", "settings"],
    ["/api/training/planned-workouts", "planned"],
    [`/api/training/strength-sessions/${sessionId}`, "session"],
    ["/api/training/load", "load"],
    [`/api/training/exercises/${squatId}/previous-performance`, "previous"],
    [`/api/training/templates/${templateId}/previous-performance`, "templatePrevious"],
    ["/api/diagnostics/cockpit", "cockpit"],
  ]);

  const readAgainAfter = <W, A, E>(
    write: Atom.Writable<AsyncResult.AsyncResult<A, E>, W>,
    input: W,
  ) =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);
      const registry = yield* registryOver(seen, trainingAnswer);

      const settle = <Found, Failure>(atom: Atom.Atom<AsyncResult.AsyncResult<Found, Failure>>) =>
        AtomRegistry.getResult(registry, atom, { suspendOnWaiting: true });

      const settled = Effect.all([
        settle(reads.exercises),
        settle(reads.templates),
        settle(reads.aliases),
        settle(reads.drafts),
        settle(reads.settings),
        settle(reads.planned),
        settle(reads.session),
        settle(reads.load),
        settle(reads.previous),
        settle(reads.templatePrevious),
        settle(reads.cockpit),
      ]);

      for (const atom of Object.values<Atom.Atom<unknown>>(reads)) registry.mount(atom);

      yield* settled;
      yield* Ref.set(seen, []);

      registry.mount(write);
      registry.set(write, input);
      yield* settle(write);
      yield* settled;

      const after = yield* Ref.get(seen);

      return after
        .flatMap(({ method, url }) => {
          const read = readOf.get(new URL(url).pathname);

          return method === "GET" && read !== undefined ? [read] : [];
        })
        .sort();
    });

  it.effect("read again what an Exercise or Exercise Alias write changes", () =>
    Effect.gen(function* () {
      const squatAlias = {
        garminCategory: "SQUAT",
        garminExerciseName: null,
        exerciseId: squatId,
      };

      assert.deepStrictEqual(
        yield* readAgainAfter(createExercise, {
          name: ExerciseName.make("Przysiad"),
          primaryMuscleGroup: "quadriceps",
        }),
        ["exercises"],
      );
      assert.deepStrictEqual(
        yield* readAgainAfter(updateExerciseMapping, {
          id: squatId,
          garminCategory: "SQUAT",
          garminExerciseName: null,
        }),
        ["exercises", "planned"],
      );
      assert.deepStrictEqual(yield* readAgainAfter(setExerciseFavourite(squatId), true), [
        "exercises",
      ]);
      assert.deepStrictEqual(yield* readAgainAfter(setWatchAlias, squatAlias), ["aliases"]);
      assert.deepStrictEqual(yield* readAgainAfter(removeWatchAlias, aliasId), ["aliases"]);
    }),
  );

  it.effect("read the Templates and the Planned Workouts again after a Template write", () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(yield* readAgainAfter(createTemplate, legPlan), [
        "planned",
        "templates",
      ]);
      assert.deepStrictEqual(
        yield* readAgainAfter(updateTemplate, { id: templateId, ...legPlan }),
        ["planned", "previous", "templatePrevious", "templates"],
      );
      assert.deepStrictEqual(yield* readAgainAfter(removeTemplate, templateId), [
        "planned",
        "templates",
      ]);
    }),
  );

  it.effect("read the Planned Workouts again after each change to the calendar", () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(
        yield* readAgainAfter(createPlannedWorkout, { day: monday, templateId }),
        ["planned"],
      );
      assert.deepStrictEqual(
        yield* readAgainAfter(updatePlannedWorkout, {
          id: plannedId,
          title: WorkoutTitle.make("Nogi"),
          exercises: [squatTarget],
        }),
        ["planned"],
      );
      assert.deepStrictEqual(
        yield* readAgainAfter(reschedulePlannedWorkout, { id: plannedId, day: monday }),
        ["planned"],
      );
      assert.deepStrictEqual(yield* readAgainAfter(removePlannedWorkout, { id: plannedId }), [
        "planned",
      ]);
      assert.deepStrictEqual(yield* readAgainAfter(applyRecoveryAdjustment, plannedId), [
        "planned",
      ]);
      assert.deepStrictEqual(yield* readAgainAfter(pushWorkoutsToWatch, {}), ["planned"]);
      assert.deepStrictEqual(
        yield* readAgainAfter(updateSyncSettings, { autoPushEnabled: false, horizonDays: 7 }),
        ["planned", "settings"],
      );
    }),
  );

  it.effect("read the Daily Cockpit again after every write to a Strength Session", () =>
    Effect.gen(function* () {
      const afterSession = [
        "cockpit",
        "load",
        "planned",
        "previous",
        "session",
        "templatePrevious",
      ];

      const afterDraft = [...afterSession, "drafts"].sort();

      assert.deepStrictEqual(
        yield* readAgainAfter(logStrengthSession, { day: sunday, exercises: oneSquatSet }),
        afterSession,
      );
      assert.deepStrictEqual(
        yield* readAgainAfter(updateStrengthSession, {
          id: sessionId,
          day: sunday,
          exercises: oneSquatSet,
        }),
        afterDraft,
      );
      assert.deepStrictEqual(yield* readAgainAfter(removeStrengthSession, sessionId), afterDraft);
      assert.deepStrictEqual(
        yield* readAgainAfter(confirmWorkoutDraft, { id: sessionId, exercises: oneSquatSet }),
        [...afterDraft, "aliases"].sort(),
      );
    }),
  );

  it.effect("read the Workout Drafts again after the watch is read here or in Telemetry", () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(yield* readAgainAfter(syncTrainingFromWatch, {}), [
        "drafts",
        "session",
      ]);
      assert.deepStrictEqual(yield* readAgainAfter(syncTelemetryNow, undefined), [
        "cockpit",
        "drafts",
        "session",
      ]);
    }),
  );

  it.effect("keep the lists a tab shows after the tab is left", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);
      const registry = yield* registryOver(seen, trainingAnswer);

      for (const atom of [exercises, templates, watchAliases, workoutDrafts, syncSettings]) {
        assert.isTrue(atom.keepAlive);
      }

      const leave = registry.mount(templates);

      yield* AtomRegistry.getResult(registry, templates);
      leave();
      yield* Effect.yieldNow;
      registry.mount(templates);
      yield* AtomRegistry.getResult(registry, templates);

      assert.deepStrictEqual(yield* requests(seen), ["GET /api/training/templates"]);
    }),
  );

  it.effect("keep the typed failure of a refused save", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      const registry = yield* registryOver(seen, () =>
        json(404, `{"_tag":"ExerciseNotFoundError","id":"${squatId}"}`),
      );

      registry.mount(logStrengthSession);
      registry.set(logStrengthSession, { day: sunday, exercises: oneSquatSet });

      const error = yield* AtomRegistry.getResult(registry, logStrengthSession).pipe(Effect.flip);

      assert.strictEqual(error._tag, "ExerciseNotFoundError");
    }),
  );
});
