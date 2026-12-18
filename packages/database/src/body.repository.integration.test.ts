import { BodyStore } from "@body-os/core/body";
import { BodyProfile } from "@body-os/domain/body/body-profile";
import { Circumference } from "@body-os/domain/body/circumference";
import { Day } from "@body-os/domain/body/day";
import { BiomarkerCode, Bounds, LabResult } from "@body-os/domain/body/lab-panel";
import { BiaReading, WeighIn } from "@body-os/domain/body/weigh-in";
import { assert, describe, layer } from "@effect/vitest";
import { DateTime, Effect, Layer, Option } from "effect";

import { BodyRepository } from "./body.repository.ts";
import { PgTestLayer } from "./testing/pg-test.ts";
import { insertUser } from "./testing/users.ts";

const TestLayer = BodyRepository.layer.pipe(Layer.provideMerge(PgTestLayer));

const weighIn = (takenAt: string, weightKg: number, biaReading = Option.none<BiaReading>()) =>
  new WeighIn({
    takenAt: DateTime.makeUnsafe(takenAt),
    weightKg,
    source: "apple-health",
    biaReading,
  });

const circumference = (day: string, site: Circumference["site"], centimetres: number) =>
  new Circumference({ day: Day.make(day), site, centimetres });

const labResult = (
  biomarker: string,
  value: number,
  unit: string,
  labRange = Option.none<Bounds>(),
) => new LabResult({ biomarker: BiomarkerCode.make(biomarker), value, unit, labRange });

describe("BodyRepository", () => {
  layer(TestLayer)((it) => {
    it.effect("saves a Body Profile and replaces it when set again", () =>
      Effect.gen(function* () {
        const store = yield* BodyStore;
        const userId = yield* insertUser("profile-owner");

        assert.isTrue(Option.isNone(yield* store.findBodyProfile(userId)));

        yield* store.saveBodyProfile(userId, new BodyProfile({ heightCm: 180, sex: "male" }));
        yield* store.saveBodyProfile(userId, new BodyProfile({ heightCm: 181.5, sex: "male" }));

        assert.deepStrictEqual(
          yield* store.findBodyProfile(userId),
          Option.some(new BodyProfile({ heightCm: 181.5, sex: "male" })),
        );
      }),
    );

    it.effect("keeps one Weigh-in per time taken however often it is synced", () =>
      Effect.gen(function* () {
        const store = yield* BodyStore;
        const userId = yield* insertUser("weigh-in-owner");

        const bia = Option.some(
          new BiaReading({
            bodyFatPercent: Option.some(18.2),
            muscleMassKg: Option.some(62.1),
            waterPercent: Option.none(),
          }),
        );

        yield* store.saveMeasurements(userId, {
          weighIns: [
            weighIn("2026-11-21T06:10:00.000Z", 82.1),
            weighIn("2026-11-20T06:05:00.000Z", 82.4),
          ],
          circumferences: [],
        });

        const saved = yield* store.saveMeasurements(userId, {
          weighIns: [weighIn("2026-11-21T06:10:00.000Z", 82, bia)],
          circumferences: [],
        });

        const listed = yield* store.listWeighIns(userId);

        assert.deepStrictEqual(saved.weighIns, [weighIn("2026-11-21T06:10:00.000Z", 82, bia)]);
        assert.deepStrictEqual(listed, [
          weighIn("2026-11-20T06:05:00.000Z", 82.4),
          weighIn("2026-11-21T06:10:00.000Z", 82, bia),
        ]);
      }),
    );

    it.effect("keeps one Circumference per day and site, ordered by day", () =>
      Effect.gen(function* () {
        const store = yield* BodyStore;
        const userId = yield* insertUser("tape-owner");

        yield* store.saveMeasurements(userId, {
          weighIns: [],
          circumferences: [
            circumference("2026-11-20", "waist", 88),
            circumference("2026-11-13", "waist", 89),
          ],
        });
        yield* store.saveMeasurements(userId, {
          weighIns: [],
          circumferences: [circumference("2026-11-20", "waist", 87.5)],
        });

        assert.deepStrictEqual(yield* store.listCircumferences(userId), [
          circumference("2026-11-13", "waist", 89),
          circumference("2026-11-20", "waist", 87.5),
        ]);
      }),
    );

    it.effect("adds to the Lab Panel of the same day and replaces a Biomarker logged again", () =>
      Effect.gen(function* () {
        const store = yield* BodyStore;
        const userId = yield* insertUser("lab-owner");
        const day = Day.make("2026-11-18");
        const range = Option.some(new Bounds({ min: Option.some(70), max: Option.some(99) }));

        const first = yield* store.saveLabPanel(userId, {
          day,
          lab: Option.some("Diagnostyka"),
          note: Option.none(),
          pdfObjectKey: Option.some("labs/2026-11-18.pdf"),
          results: [labResult("glucose", 92, "mg/dL", range), labResult("insulin", 7, "µIU/mL")],
        });

        const second = yield* store.saveLabPanel(userId, {
          day,
          lab: Option.none(),
          note: Option.some("na czczo"),
          pdfObjectKey: Option.none(),
          results: [labResult("glucose", 88, "mg/dL", range), labResult("ferritin", 120, "ng/mL")],
        });

        assert.strictEqual(second.id, first.id);
        assert.deepStrictEqual(second.lab, Option.some("Diagnostyka"));
        assert.deepStrictEqual(second.note, Option.some("na czczo"));
        assert.deepStrictEqual(second.pdfObjectKey, Option.some("labs/2026-11-18.pdf"));
        assert.deepStrictEqual(second.results, [
          labResult("ferritin", 120, "ng/mL"),
          labResult("glucose", 88, "mg/dL", range),
          labResult("insulin", 7, "µIU/mL"),
        ]);
      }),
    );

    it.effect("lists Lab Panels newest first, each with only its own results", () =>
      Effect.gen(function* () {
        const store = yield* BodyStore;
        const userId = yield* insertUser("panels-owner");

        const panel = (day: string, value: number) =>
          store.saveLabPanel(userId, {
            day: Day.make(day),
            lab: Option.none(),
            note: Option.none(),
            pdfObjectKey: Option.none(),
            results: [labResult("tsh", value, "µIU/mL")],
          });

        yield* panel("2025-11-01", 2.4);
        yield* panel("2026-05-01", 1.9);

        const panels = yield* store.listLabPanels(userId);

        assert.deepStrictEqual(
          panels.map((each) => [each.day, each.results.map((result) => result.value)]),
          [
            ["2026-05-01", [1.9]],
            ["2025-11-01", [2.4]],
          ],
        );
      }),
    );

    it.effect("shows a User none of another User's measurements", () =>
      Effect.gen(function* () {
        const store = yield* BodyStore;
        const owner = yield* insertUser("private-owner");
        const stranger = yield* insertUser("private-stranger");

        yield* store.saveMeasurements(owner, {
          weighIns: [weighIn("2026-11-21T06:10:00.000Z", 70)],
          circumferences: [circumference("2026-11-21", "waist", 75)],
        });
        yield* store.saveLabPanel(owner, {
          day: Day.make("2026-11-21"),
          lab: Option.none(),
          note: Option.none(),
          pdfObjectKey: Option.none(),
          results: [labResult("ferritin", 80, "ng/mL")],
        });

        assert.deepStrictEqual(yield* store.listWeighIns(stranger), []);
        assert.deepStrictEqual(yield* store.listCircumferences(stranger), []);
        assert.deepStrictEqual(yield* store.listLabPanels(stranger), []);
      }),
    );

    it.effect(
      "replaces a day's Circumferences, removes omitted sites, and clears the day when empty",
      () =>
        Effect.gen(function* () {
          const store = yield* BodyStore;
          const userId = yield* insertUser("replace-tape-owner");

          yield* store.saveMeasurements(userId, {
            weighIns: [],
            circumferences: [
              circumference("2026-11-20", "waist", 90),
              circumference("2026-11-20", "neck", 40),
              circumference("2026-11-20", "chest", 104),
              circumference("2026-11-21", "waist", 89.5),
            ],
          });

          const replaced = yield* store.replaceCircumferencesForDay(
            userId,
            Day.make("2026-11-20"),
            [circumference("2026-11-20", "waist", 88), circumference("2026-11-20", "hips", 96)],
          );

          assert.deepStrictEqual(replaced, [
            circumference("2026-11-20", "waist", 88),
            circumference("2026-11-20", "hips", 96),
          ]);
          assert.deepStrictEqual(yield* store.listCircumferences(userId), [
            circumference("2026-11-20", "hips", 96),
            circumference("2026-11-20", "waist", 88),
            circumference("2026-11-21", "waist", 89.5),
          ]);

          const cleared = yield* store.replaceCircumferencesForDay(
            userId,
            Day.make("2026-11-20"),
            [],
          );

          assert.deepStrictEqual(cleared, []);
          assert.deepStrictEqual(yield* store.listCircumferences(userId), [
            circumference("2026-11-21", "waist", 89.5),
          ]);
        }),
    );

    it.effect("moves a day's Circumferences to another day in one transaction", () =>
      Effect.gen(function* () {
        const store = yield* BodyStore;
        const userId = yield* insertUser("move-tape-owner");

        yield* store.saveMeasurements(userId, {
          weighIns: [],
          circumferences: [
            circumference("2026-11-20", "waist", 90),
            circumference("2026-11-20", "neck", 40),
          ],
        });

        const moved = yield* store.replaceCircumferencesForDay(userId, Day.make("2026-11-20"), [
          circumference("2026-11-22", "waist", 88.5),
        ]);

        assert.deepStrictEqual(moved, [circumference("2026-11-22", "waist", 88.5)]);
        assert.deepStrictEqual(yield* store.listCircumferences(userId), [
          circumference("2026-11-22", "waist", 88.5),
        ]);
      }),
    );

    it.effect("deletes one Circumference site or an entire day idempotently", () =>
      Effect.gen(function* () {
        const store = yield* BodyStore;
        const userId = yield* insertUser("delete-tape-owner");

        yield* store.saveMeasurements(userId, {
          weighIns: [],
          circumferences: [
            circumference("2026-11-20", "waist", 90),
            circumference("2026-11-20", "neck", 40),
            circumference("2026-11-20", "chest", 104),
            circumference("2026-11-21", "waist", 89.5),
          ],
        });

        yield* store.deleteCircumference(userId, Day.make("2026-11-20"), Option.some("neck"));
        yield* store.deleteCircumference(userId, Day.make("2026-11-20"), Option.some("neck"));

        assert.deepStrictEqual(yield* store.listCircumferences(userId), [
          circumference("2026-11-20", "chest", 104),
          circumference("2026-11-20", "waist", 90),
          circumference("2026-11-21", "waist", 89.5),
        ]);

        yield* store.deleteCircumference(userId, Day.make("2026-11-20"), Option.none());
        yield* store.deleteCircumference(userId, Day.make("2026-11-20"), Option.none());

        assert.deepStrictEqual(yield* store.listCircumferences(userId), [
          circumference("2026-11-21", "waist", 89.5),
        ]);
      }),
    );

    it.effect("updates a Weigh-in in place and moves it to a new timestamp atomically", () =>
      Effect.gen(function* () {
        const store = yield* BodyStore;
        const userId = yield* insertUser("update-weigh-in-owner");

        yield* store.saveMeasurements(userId, {
          weighIns: [
            weighIn("2026-11-20T06:00:00.000Z", 82.4),
            weighIn("2026-11-21T06:00:00.000Z", 82.1),
          ],
          circumferences: [],
        });

        const bia = Option.some(
          new BiaReading({
            bodyFatPercent: Option.some(18.5),
            muscleMassKg: Option.none(),
            waterPercent: Option.none(),
          }),
        );

        const updatedInPlace = yield* store.updateWeighIn(
          userId,
          DateTime.makeUnsafe("2026-11-20T06:00:00.000Z"),
          weighIn("2026-11-20T06:00:00.000Z", 82.0, bia),
        );

        assert.deepStrictEqual(updatedInPlace, weighIn("2026-11-20T06:00:00.000Z", 82.0, bia));

        const moved = yield* store.updateWeighIn(
          userId,
          DateTime.makeUnsafe("2026-11-20T06:00:00.000Z"),
          weighIn("2026-11-19T07:30:00.000Z", 81.9),
        );

        assert.deepStrictEqual(moved, weighIn("2026-11-19T07:30:00.000Z", 81.9));
        assert.deepStrictEqual(yield* store.listWeighIns(userId), [
          weighIn("2026-11-19T07:30:00.000Z", 81.9),
          weighIn("2026-11-21T06:00:00.000Z", 82.1),
        ]);
      }),
    );

    it.effect(
      "keeps a corrected Apple Health Weigh-in through later syncs of the scale value",
      () =>
        Effect.gen(function* () {
          const store = yield* BodyStore;
          const userId = yield* insertUser("correct-weigh-in-owner");
          const takenAt = DateTime.makeUnsafe("2026-11-20T06:22:41.318Z");

          yield* store.saveMeasurements(userId, {
            weighIns: [weighIn("2026-11-20T06:22:41.318Z", 86.4)],
            circumferences: [],
          });

          const corrected = yield* store.correctAppleHealthWeighIn(userId, takenAt, 85.9);

          const resynced = yield* store.saveMeasurements(userId, {
            weighIns: [weighIn("2026-11-20T06:22:41.318Z", 86.4)],
            circumferences: [],
          });

          assert.deepStrictEqual(corrected, Option.some(weighIn("2026-11-20T06:22:41.318Z", 85.9)));
          assert.deepStrictEqual(resynced.weighIns, [weighIn("2026-11-20T06:22:41.318Z", 85.9)]);
          assert.deepStrictEqual(yield* store.listWeighIns(userId), [
            weighIn("2026-11-20T06:22:41.318Z", 85.9),
          ]);
        }),
    );

    it.effect("corrects only an Apple Health Weigh-in", () =>
      Effect.gen(function* () {
        const store = yield* BodyStore;
        const userId = yield* insertUser("correct-manual-owner");

        const manual = new WeighIn({
          takenAt: DateTime.makeUnsafe("2026-11-20T06:22:00.000Z"),
          weightKg: 86,
          source: "manual",
          biaReading: Option.none(),
        });

        yield* store.saveMeasurements(userId, { weighIns: [manual], circumferences: [] });

        const corrected = yield* store.correctAppleHealthWeighIn(userId, manual.takenAt, 85.9);

        assert.isTrue(Option.isNone(corrected));
        assert.deepStrictEqual(yield* store.listWeighIns(userId), [manual]);
      }),
    );

    it.effect("deletes a Weigh-in idempotently", () =>
      Effect.gen(function* () {
        const store = yield* BodyStore;
        const userId = yield* insertUser("delete-weigh-in-owner");

        yield* store.saveMeasurements(userId, {
          weighIns: [
            weighIn("2026-11-20T06:00:00.000Z", 82.4),
            weighIn("2026-11-21T06:00:00.000Z", 82.1),
          ],
          circumferences: [],
        });

        yield* store.deleteWeighIn(userId, DateTime.makeUnsafe("2026-11-20T06:00:00.000Z"));
        yield* store.deleteWeighIn(userId, DateTime.makeUnsafe("2026-11-20T06:00:00.000Z"));

        assert.deepStrictEqual(yield* store.listWeighIns(userId), [
          weighIn("2026-11-21T06:00:00.000Z", 82.1),
        ]);
      }),
    );

    it.effect("does not let another User edit or delete a User's measurements", () =>
      Effect.gen(function* () {
        const store = yield* BodyStore;
        const owner = yield* insertUser("isolated-owner");
        const stranger = yield* insertUser("isolated-stranger");

        yield* store.saveMeasurements(owner, {
          weighIns: [weighIn("2026-11-20T06:00:00.000Z", 80)],
          circumferences: [circumference("2026-11-20", "waist", 85)],
        });

        yield* store.replaceCircumferencesForDay(stranger, Day.make("2026-11-20"), []);
        yield* store.deleteCircumference(stranger, Day.make("2026-11-20"), Option.none());
        yield* store.updateWeighIn(
          stranger,
          DateTime.makeUnsafe("2026-11-20T06:00:00.000Z"),
          weighIn("2026-11-20T06:00:00.000Z", 99),
        );
        yield* store.deleteWeighIn(stranger, DateTime.makeUnsafe("2026-11-20T06:00:00.000Z"));

        assert.deepStrictEqual(yield* store.listWeighIns(owner), [
          weighIn("2026-11-20T06:00:00.000Z", 80),
        ]);
        assert.deepStrictEqual(yield* store.listCircumferences(owner), [
          circumference("2026-11-20", "waist", 85),
        ]);
      }),
    );
  });
});
