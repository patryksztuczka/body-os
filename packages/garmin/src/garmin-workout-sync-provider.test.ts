import { WorkoutSyncProvider } from "@body-os/core/training";
import type { CompiledWatchWorkout, WorkoutSyncProviderApi } from "@body-os/core/training";
import { Day, ExternalActivityId } from "@body-os/domain/telemetry/telemetry";
import {
  ExternalScheduleId,
  ExternalWorkoutId,
  WorkoutTitle,
} from "@body-os/domain/training/planned-workout";
import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer, Option } from "effect";

import { GarminWorkoutSyncProvider } from "./garmin-workout-sync-provider.ts";
import {
  alice,
  emptyReply,
  jsonReply,
  makeGarminConnect,
  testOptions,
} from "./testing/garmin-connect.ts";

const workout: CompiledWatchWorkout = {
  title: WorkoutTitle.make("Push A"),
  note: null,
  exercises: [
    {
      name: "Wyciskanie sztangi",
      garminCategory: "BENCH_PRESS",
      garminExerciseName: "BARBELL_BENCH_PRESS",
      warmUpSets: 0,
      workingSets: 3,
      repsMin: 8,
      repsMax: 12,
      loadKg: 80,
      restSeconds: 120,
    },
  ],
};

const workoutId = ExternalWorkoutId.make("501");

const scheduleId = ExternalScheduleId.make("901");

const activityId = ExternalActivityId.make("77");

const using = <A, E>(
  garmin: Effect.Success<ReturnType<typeof makeGarminConnect>>,
  use: (provider: WorkoutSyncProviderApi) => Effect.Effect<A, E>,
) =>
  Effect.gen(function* () {
    return yield* use(yield* WorkoutSyncProvider);
  }).pipe(
    Effect.provide(GarminWorkoutSyncProvider.layer(testOptions).pipe(Layer.provide(garmin.layer))),
  );

describe("GarminWorkoutSyncProvider", () => {
  it.effect("creates a workout and returns its Garmin id", () =>
    Effect.gen(function* () {
      const garmin = yield* makeGarminConnect(() => jsonReply({ workoutId: 501, ownerId: 9 }));
      const created = yield* using(garmin, (provider) => provider.createWorkout(alice, workout));

      assert.deepStrictEqual(created, { externalWorkoutId: workoutId });
      assert.deepStrictEqual(garmin.routes(), ["POST /workout-service/workout"]);
      assert.include(garmin.calls[0]?.body ?? "", '"workoutName":"Push A"');
    }),
  );

  it.effect("refuses an unlinked exercise before it calls Garmin", () =>
    Effect.gen(function* () {
      const garmin = yield* makeGarminConnect(() => emptyReply(500));

      const error = yield* using(garmin, (provider) =>
        provider.createWorkout(alice, {
          ...workout,
          exercises: workout.exercises.map((exercise) => ({ ...exercise, garminCategory: null })),
        }),
      ).pipe(Effect.flip);

      assert.strictEqual(error._tag, "WorkoutSyncValidationError");
      assert.include(error.reason, "Wyciskanie sztangi");
      assert.deepStrictEqual(garmin.calls, []);
    }),
  );

  it.effect("sends a workout once when Garmin fails", () =>
    Effect.gen(function* () {
      const garmin = yield* makeGarminConnect(() => emptyReply(502));

      const error = yield* using(garmin, (provider) => provider.createWorkout(alice, workout)).pipe(
        Effect.flip,
      );

      assert.strictEqual(error._tag, "WorkoutSyncUnavailableError");
      assert.strictEqual(garmin.calls.length, 1);
    }),
  );

  it.effect("updates a workout in place with the owner Garmin stored", () =>
    Effect.gen(function* () {
      const garmin = yield* makeGarminConnect(({ route }) =>
        route.startsWith("GET") ? jsonReply({ workoutId: 501, ownerId: 9 }) : emptyReply(204),
      );

      const answer = yield* using(garmin, (provider) =>
        provider.updateWorkout(alice, workoutId, workout),
      );

      assert.strictEqual(answer, "updated");
      assert.deepStrictEqual(garmin.routes(), [
        "GET /workout-service/workout/501",
        "PUT /workout-service/workout/501",
      ]);
      assert.isTrue(garmin.calls[1]?.body.startsWith('{"workoutId":501,"ownerId":9,'));
    }),
  );

  it.effect("says so when the workout to update is gone", () =>
    Effect.gen(function* () {
      const garmin = yield* makeGarminConnect(() => emptyReply(404));

      const answer = yield* using(garmin, (provider) =>
        provider.updateWorkout(alice, workoutId, workout),
      );

      assert.strictEqual(answer, "notFound");
      assert.deepStrictEqual(garmin.routes(), ["GET /workout-service/workout/501"]);
    }),
  );

  it.effect("says so when the workout is deleted between the read and the update", () =>
    Effect.gen(function* () {
      const garmin = yield* makeGarminConnect(({ route }) =>
        route.startsWith("GET") ? jsonReply({ workoutId: 501, ownerId: 9 }) : emptyReply(404),
      );

      const answer = yield* using(garmin, (provider) =>
        provider.updateWorkout(alice, workoutId, workout),
      );

      assert.strictEqual(answer, "notFound");
    }),
  );

  it.effect("schedules nothing when the workout is gone, and still fails on another refusal", () =>
    Effect.gen(function* () {
      const schedule = (status: number) =>
        Effect.gen(function* () {
          const garmin = yield* makeGarminConnect(() => emptyReply(status));

          return yield* using(garmin, (provider) =>
            provider.scheduleWorkout(alice, workoutId, Day.make("2026-12-11")),
          );
        });

      assert.isTrue(Option.isNone(yield* schedule(404)));
      assert.strictEqual((yield* Effect.flip(schedule(400)))._tag, "WorkoutSyncValidationError");
    }),
  );

  it.effect("schedules a workout on its day", () =>
    Effect.gen(function* () {
      const garmin = yield* makeGarminConnect(() => jsonReply({ workoutScheduleId: 901 }));

      const scheduled = yield* using(garmin, (provider) =>
        provider.scheduleWorkout(alice, workoutId, Day.make("2026-12-11")),
      );

      assert.deepStrictEqual(scheduled, Option.some({ externalScheduleId: scheduleId }));
      assert.deepStrictEqual(garmin.routes(), ["POST /workout-service/schedule/501"]);
      assert.strictEqual(garmin.calls[0]?.body, '{"date":"2026-12-11"}');
    }),
  );

  for (const status of [204, 404]) {
    it.effect(`takes a workout and its schedule off when Garmin answers ${status}`, () =>
      Effect.gen(function* () {
        const garmin = yield* makeGarminConnect(() => emptyReply(status));

        yield* using(garmin, (provider) =>
          Effect.andThen(
            provider.unscheduleWorkout(alice, scheduleId),
            provider.deleteWorkout(alice, workoutId),
          ),
        );

        assert.deepStrictEqual(garmin.routes(), [
          "DELETE /workout-service/schedule/901",
          "DELETE /workout-service/workout/501",
        ]);
      }),
    );
  }

  it.effect("reads each calendar month once and keeps workouts inside the range", () =>
    Effect.gen(function* () {
      const item = (id: number, date: string, itemType: string = "workout") => ({
        id,
        itemType,
        workoutId: id + 1000,
        title: "Push A",
        date,
        sportTypeKey: "strength_training",
      });

      const garmin = yield* makeGarminConnect(({ route }) =>
        jsonReply({
          calendarItems: route.includes("/2026/")
            ? [
                item(1, "2026-12-27"),
                item(2, "2026-12-28"),
                item(3, "2026-12-29", "activity"),
                item(4, "2027-01-01"),
              ]
            : [item(4, "2027-01-01"), item(5, "2027-01-04")],
        }),
      );

      const workouts = yield* using(garmin, (provider) =>
        provider.listCalendarWorkouts(alice, Day.make("2026-12-28"), Day.make("2027-01-03")),
      );

      assert.sameMembers(
        [...garmin.routes()],
        ["GET /calendar-service/year/2026/month/11", "GET /calendar-service/year/2027/month/0"],
      );
      assert.deepStrictEqual(workouts, [
        {
          externalScheduleId: ExternalScheduleId.make("2"),
          externalWorkoutId: ExternalWorkoutId.make("1002"),
          title: "Push A",
          day: Day.make("2026-12-28"),
        },
        {
          externalScheduleId: ExternalScheduleId.make("4"),
          externalWorkoutId: ExternalWorkoutId.make("1004"),
          title: "Push A",
          day: Day.make("2027-01-01"),
        },
      ]);
    }),
  );

  it.effect("reads the sets, the linked workout and the exertion of an activity", () =>
    Effect.gen(function* () {
      const garmin = yield* makeGarminConnect(({ route }) =>
        route.endsWith("/exerciseSets")
          ? jsonReply({
              activityId: 77,
              exerciseSets: [
                {
                  setType: "ACTIVE",
                  repetitionCount: 8,
                  weight: 80_000,
                  wktStepIndex: 1,
                  exercises: [
                    { category: "BENCH_PRESS", name: "BARBELL_BENCH_PRESS", probability: 100 },
                  ],
                },
              ],
            })
          : jsonReply({
              metadataDTO: { associatedWorkoutId: 501 },
              summaryDTO: { directWorkoutRpe: 80 },
            }),
      );

      const data = yield* using(garmin, (provider) =>
        provider.readActivityStrengthData(alice, activityId),
      );

      assert.deepStrictEqual(data, {
        externalWorkoutId: workoutId,
        perceivedExertion: 8,
        sets: [
          {
            garminCategory: "BENCH_PRESS",
            garminExerciseName: "BARBELL_BENCH_PRESS",
            reps: 8,
            loadKg: 80,
            wktStepIndex: 1,
          },
        ],
      });
    }),
  );

  for (const status of [204, 404]) {
    it.effect(`reads an activity answered with ${status} as null`, () =>
      Effect.gen(function* () {
        const garmin = yield* makeGarminConnect(() => emptyReply(status));

        assert.isNull(
          yield* using(garmin, (provider) => provider.readActivityStrengthData(alice, activityId)),
        );
      }),
    );
  }

  it.effect("keeps the Garmin connection active when one workout is forbidden", () =>
    Effect.gen(function* () {
      const garmin = yield* makeGarminConnect(() => emptyReply(403));

      const error = yield* using(garmin, (provider) =>
        provider.deleteWorkout(alice, workoutId),
      ).pipe(Effect.flip);

      assert.strictEqual(error._tag, "WorkoutSyncValidationError");
      assert.deepStrictEqual(garmin.statuses, []);
    }),
  );

  it.effect("asks to reconnect when Garmin refuses the refreshed token", () =>
    Effect.gen(function* () {
      const garmin = yield* makeGarminConnect(() => emptyReply(401));

      const error = yield* using(garmin, (provider) =>
        provider.deleteWorkout(alice, workoutId),
      ).pipe(Effect.flip);

      assert.strictEqual(error._tag, "WorkoutSyncAuthError");
    }),
  );
});
