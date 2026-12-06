import { ExperimentStore } from "@body-os/core/diagnostics";
import type { ExperimentRecord } from "@body-os/core/diagnostics";
import {
  AdherenceNote,
  ExperimentNotes,
  Hypothesis,
  Intervention,
} from "@body-os/domain/diagnostics/experiment";
import { UserId } from "@body-os/domain/identity/user";
import { Day } from "@body-os/domain/telemetry/day";
import { assert, describe, layer } from "@effect/vitest";
import { DateTime, Effect, Layer, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { ExperimentRepository } from "./experiment.repository.ts";
import { insertUser, PgTestLayer } from "./testing/index.ts";

const createdAt = DateTime.makeUnsafe("2026-10-31T20:00:00.000Z");

const loggedAt = DateTime.makeUnsafe("2026-11-02T07:00:00.000Z");

const record = (userId: UserId, overrides: Partial<ExperimentRecord> = {}): ExperimentRecord => ({
  userId,
  intervention: Intervention.make("bez ekranów po 22:00"),
  hypothesis: Hypothesis.make("HRV wzrośnie"),
  startDay: Day.make("2026-11-01"),
  endDay: Day.make("2026-11-14"),
  targetSignals: ["hrv", "night_stress"],
  foodIntervention: null,
  notes: ExperimentNotes.make("Telefon zostaje w kuchni."),
  createdAt,
  ...overrides,
});

const CountRow = Schema.Struct({ count: Schema.NumberFromString });

const countAdherenceDays = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  const [row] = yield* SqlSchema.findAll({
    Request: Schema.Void,
    Result: CountRow,
    execute: () => sql`
      select count(*)::text as "count" from "diagnostics_experiment_adherence_days"
    `,
  })(undefined);

  return row?.count ?? 0;
});

const deleteUser = (userId: UserId) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;

    yield* SqlSchema.void({
      Request: UserId,
      execute: (id) => sql`delete from "users" where "id" = ${id}`,
    })(userId);
  });

const ExperimentsOnPostgres = ExperimentRepository.layer.pipe(Layer.provideMerge(PgTestLayer));

describe("ExperimentRepository on Postgres", () => {
  layer(ExperimentsOnPostgres)((it) => {
    it.effect("inserts an active Experiment and finds it for its User only", () =>
      Effect.gen(function* () {
        const alice = yield* insertUser("experiment-alice");
        const bob = yield* insertUser("experiment-bob");
        const store = yield* ExperimentStore;

        const inserted = yield* store.insert(record(alice));
        const found = yield* store.find(alice, inserted.id);
        const forBob = yield* store.find(bob, inserted.id);

        assert.strictEqual(inserted.status, "active");
        assert.strictEqual(inserted.startDay, "2026-11-01");
        assert.strictEqual(inserted.endDay, "2026-11-14");
        assert.deepStrictEqual(inserted.targetSignals, ["hrv", "night_stress"]);
        assert.strictEqual(inserted.notes, "Telefon zostaje w kuchni.");
        assert.strictEqual(DateTime.formatIso(inserted.updatedAt), "2026-10-31T20:00:00.000Z");
        assert.deepStrictEqual(found, Option.some(inserted));
        assert.isTrue(Option.isNone(forBob));
      }),
    );

    it.effect("keeps the Food Intervention of an Experiment and none for any other", () =>
      Effect.gen(function* () {
        const alice = yield* insertUser("food-intervention-alice");
        const store = yield* ExperimentStore;

        const mealCutoff = yield* store.insert(
          record(alice, {
            intervention: Intervention.make("kolacja 3 h przed snem"),
            foodIntervention: "meal_cutoff",
          }),
        );

        const plain = yield* store.insert(record(alice));
        const found = yield* store.find(alice, mealCutoff.id);

        assert.strictEqual(mealCutoff.foodIntervention, "meal_cutoff");
        assert.isNull(plain.foodIntervention);
        assert.deepStrictEqual(
          Option.map(found, (experiment) => experiment.foodIntervention).pipe(Option.getOrNull),
          "meal_cutoff",
        );
      }),
    );

    it.effect("lists a User's Experiments latest start first and by status", () =>
      Effect.gen(function* () {
        const alice = yield* insertUser("list-alice");
        const bob = yield* insertUser("list-bob");
        const store = yield* ExperimentStore;

        const older = yield* store.insert(record(alice, { notes: null }));

        const newer = yield* store.insert(
          record(alice, { startDay: Day.make("2026-12-01"), endDay: Day.make("2026-12-14") }),
        );

        yield* store.insert(record(bob));

        const ended = yield* store.updateStatus(
          alice,
          older.id,
          "cancelled",
          DateTime.makeUnsafe("2026-11-05T10:00:00.000Z"),
        );

        const all = yield* store.list(alice, Option.none());
        const active = yield* store.list(alice, Option.some("active"));
        const cancelled = yield* store.list(alice, Option.some("cancelled"));

        assert.deepStrictEqual(
          all.map((experiment) => experiment.id),
          [newer.id, older.id],
        );
        assert.deepStrictEqual(
          active.map((experiment) => experiment.id),
          [newer.id],
        );
        assert.deepStrictEqual(
          cancelled.map((experiment) => experiment.id),
          [older.id],
        );
        assert.isTrue(Option.isSome(ended));
        assert.strictEqual(
          Option.map(ended, (experiment) => DateTime.formatIso(experiment.updatedAt)).pipe(
            Option.getOrNull,
          ),
          "2026-11-05T10:00:00.000Z",
        );
      }),
    );

    it.effect("does not change another User's Experiment status", () =>
      Effect.gen(function* () {
        const alice = yield* insertUser("status-alice");
        const bob = yield* insertUser("status-bob");
        const store = yield* ExperimentStore;

        const experiment = yield* store.insert(record(alice));
        const byBob = yield* store.updateStatus(bob, experiment.id, "cancelled", loggedAt);
        const unchanged = yield* store.find(alice, experiment.id);

        assert.isTrue(Option.isNone(byBob));
        assert.strictEqual(
          Option.map(unchanged, (found) => found.status).pipe(Option.getOrNull),
          "active",
        );
      }),
    );

    it.effect("upserts one Adherence per Day and lists it for the owner only", () =>
      Effect.gen(function* () {
        const alice = yield* insertUser("adherence-alice");
        const bob = yield* insertUser("adherence-bob");
        const store = yield* ExperimentStore;
        const experiment = yield* store.insert(record(alice));

        const first = yield* store.saveAdherence({
          experimentId: experiment.id,
          day: Day.make("2026-11-02"),
          adhered: false,
          note: AdherenceNote.make("Serial do 23:30"),
          loggedAt,
        });

        const replaced = yield* store.saveAdherence({
          experimentId: experiment.id,
          day: Day.make("2026-11-02"),
          adhered: true,
          note: null,
          loggedAt: DateTime.makeUnsafe("2026-11-02T21:00:00.000Z"),
        });

        yield* store.saveAdherence({
          experimentId: experiment.id,
          day: Day.make("2026-11-01"),
          adhered: true,
          note: null,
          loggedAt,
        });

        const listed = yield* store.listAdherence(alice, experiment.id);
        const forBob = yield* store.listAdherence(bob, experiment.id);

        assert.isFalse(first.adhered);
        assert.strictEqual(first.note, "Serial do 23:30");
        assert.isTrue(replaced.adhered);
        assert.isNull(replaced.note);
        assert.strictEqual(DateTime.formatIso(replaced.createdAt), "2026-11-02T07:00:00.000Z");
        assert.strictEqual(DateTime.formatIso(replaced.updatedAt), "2026-11-02T21:00:00.000Z");
        assert.deepStrictEqual(
          listed.map((entry) => [entry.day, entry.adhered]),
          [
            ["2026-11-01", true],
            ["2026-11-02", true],
          ],
        );
        assert.deepStrictEqual(forBob, []);
      }),
    );

    it.effect("deletes a User's Experiments and their Adherence with the User", () =>
      Effect.gen(function* () {
        const carol = yield* insertUser("cascade-carol");
        const store = yield* ExperimentStore;
        const experiment = yield* store.insert(record(carol));

        yield* store.saveAdherence({
          experimentId: experiment.id,
          day: Day.make("2026-11-03"),
          adhered: true,
          note: null,
          loggedAt,
        });

        const before = yield* countAdherenceDays;

        yield* deleteUser(carol);

        const after = yield* countAdherenceDays;
        const gone = yield* store.find(carol, experiment.id);

        assert.isAbove(before, after);
        assert.strictEqual(before - after, 1);
        assert.isTrue(Option.isNone(gone));
      }),
    );
  });
});
