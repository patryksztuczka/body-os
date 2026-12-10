import { WorkoutSyncProvider } from "@body-os/core/training";
import type {
  CompiledWatchWorkout,
  ExternalScheduledWorkout,
  ScheduledOnWatch,
  WorkoutSyncError,
} from "@body-os/core/training";
import type { UserId } from "@body-os/domain/identity/user";
import { Day } from "@body-os/domain/telemetry/telemetry";
import type { ExternalActivityId } from "@body-os/domain/telemetry/telemetry";
import { ExternalScheduleId, ExternalWorkoutId } from "@body-os/domain/training/planned-workout";
import {
  WorkoutSyncAuthError,
  WorkoutSyncUnavailableError,
  WorkoutSyncValidationError,
} from "@body-os/domain/training/training.errors";
import { Effect, Layer, Match, Option, Schema } from "effect";
import { FetchHttpClient } from "effect/http";

import { GarminClient, garminProviderConfig } from "./garmin-client.ts";
import type { GarminClientError, GarminProviderOptions } from "./garmin-client.ts";
import {
  compileGarminStrengthWorkout,
  GarminActivityDetailPayload,
  GarminExerciseSetsPayload,
  parseGarminActivityDetail,
  parseGarminExerciseSets,
} from "./garmin-workout-payload.ts";

const ACTIVITY_READ_CONCURRENCY = 2;

const CALENDAR_READ_CONCURRENCY = 2;

const MONTHS_PER_YEAR = 12;

const NOT_FOUND = 404;

const CreatedWorkout = Schema.Struct({ workoutId: Schema.Finite });

const StoredWorkout = Schema.Struct({ workoutId: Schema.Finite, ownerId: Schema.Finite });

const CreatedSchedule = Schema.Struct({ workoutScheduleId: Schema.Finite });

const CalendarItem = Schema.Struct({
  id: Schema.optional(Schema.NullOr(Schema.Finite)),
  itemType: Schema.optional(Schema.NullOr(Schema.String)),
  workoutId: Schema.optional(Schema.NullOr(Schema.Finite)),
  title: Schema.optional(Schema.NullOr(Schema.String)),
  date: Schema.optional(Schema.NullOr(Schema.String)),
});

type CalendarItem = typeof CalendarItem.Type;

const CalendarMonth = Schema.Struct({
  calendarItems: Schema.optional(Schema.NullOr(Schema.Array(CalendarItem))),
});

const workoutPath = (externalWorkoutId: ExternalWorkoutId) =>
  `/workout-service/workout/${encodeURIComponent(externalWorkoutId)}`;

const schedulePath = (id: ExternalWorkoutId | ExternalScheduleId) =>
  `/workout-service/schedule/${encodeURIComponent(id)}`;

const toWorkoutSyncError =
  (operation: string) =>
  (error: GarminClientError | WorkoutSyncError): WorkoutSyncError =>
    Match.value(error).pipe(
      Match.tag(
        "TelemetryProviderConnectionNotFoundError",
        () => new WorkoutSyncAuthError({ reason: "Garmin Connect is not connected" }),
      ),
      Match.tag(
        "TelemetryProviderAuthError",
        "TelemetryCredentialError",
        ({ reason }) => new WorkoutSyncAuthError({ reason }),
      ),
      Match.tag(
        "TelemetryProviderRateLimitedError",
        () =>
          new WorkoutSyncUnavailableError({
            operation,
            reason: "Garmin Connect is limiting requests; try again later",
          }),
      ),
      Match.tag(
        "TelemetryProviderUnavailableError",
        ({ reason }) => new WorkoutSyncUnavailableError({ operation, reason }),
      ),
      Match.tag(
        "TelemetryStorageError",
        () =>
          new WorkoutSyncUnavailableError({
            operation,
            reason: "The Garmin connection could not be read or saved",
          }),
      ),
      Match.tag(
        "GarminRequestRejectedError",
        ({ message }) =>
          new WorkoutSyncValidationError({
            operation,
            reason: `Garmin Connect refused the request with ${message}`,
          }),
      ),
      Match.tag(
        "GarminResponseUnreadableError",
        () =>
          new WorkoutSyncValidationError({
            operation,
            reason: "Garmin Connect answered in an unexpected format",
          }),
      ),
      Match.orElse((syncError) => syncError),
    );

const requireAnswer =
  (operation: string) =>
  <A>(answer: A | null): Effect.Effect<A, WorkoutSyncValidationError> =>
    answer === null
      ? Effect.fail(
          new WorkoutSyncValidationError({
            operation,
            reason: "Garmin Connect answered without the expected data",
          }),
        )
      : Effect.succeed(answer);

const whenGone =
  <B>(answer: B) =>
  <A>(request: Effect.Effect<A, GarminClientError | WorkoutSyncError>) =>
    request.pipe(
      Effect.catchTag("GarminRequestRejectedError", (error) =>
        error.status === NOT_FOUND ? Effect.succeed(answer) : Effect.fail(error),
      ),
    );

const monthIndexOf = (day: Day) =>
  Number(day.slice(0, 4)) * MONTHS_PER_YEAR + Number(day.slice(5, 7)) - 1;

const monthPathsBetween = (from: Day, to: Day): ReadonlyArray<string> => {
  const first = monthIndexOf(from);

  return Array.from({ length: Math.max(0, monthIndexOf(to) - first + 1) }, (_, offset) => {
    const month = first + offset;

    return `/calendar-service/year/${Math.floor(month / MONTHS_PER_YEAR)}/month/${month % MONTHS_PER_YEAR}`;
  });
};

const scheduledWorkoutFrom = (item: CalendarItem): ReadonlyArray<ExternalScheduledWorkout> => {
  const { date, id, itemType, title, workoutId } = item;

  return itemType === "workout" &&
    id !== undefined &&
    id !== null &&
    workoutId !== undefined &&
    workoutId !== null &&
    Schema.is(Day)(date)
    ? [
        {
          externalScheduleId: ExternalScheduleId.make(String(id)),
          externalWorkoutId: ExternalWorkoutId.make(String(workoutId)),
          title: title ?? "",
          day: date,
        },
      ]
    : [];
};

const layer = (options: GarminProviderOptions) =>
  Layer.effect(
    WorkoutSyncProvider,
    Effect.gen(function* () {
      const garmin = yield* GarminClient;
      const openSession = (userId: UserId) => garmin.openSession(userId, "reject");

      const createWorkout = Effect.fn("GarminWorkoutSyncProvider.createWorkout")(
        function* (userId: UserId, workout: CompiledWatchWorkout) {
          const body = yield* Effect.fromResult(compileGarminStrengthWorkout(workout));
          const session = yield* openSession(userId);

          const { workoutId } = yield* session
            .readJson(
              {
                operation: "createWorkout",
                method: "POST",
                path: "/workout-service/workout",
                body,
              },
              CreatedWorkout,
            )
            .pipe(Effect.flatMap(requireAnswer("createWorkout")));

          return { externalWorkoutId: ExternalWorkoutId.make(String(workoutId)) };
        },
        Effect.mapError(toWorkoutSyncError("createWorkout")),
      );

      const updateWorkout = Effect.fn("GarminWorkoutSyncProvider.updateWorkout")(
        function* (
          userId: UserId,
          externalWorkoutId: ExternalWorkoutId,
          workout: CompiledWatchWorkout,
        ) {
          const payload = yield* Effect.fromResult(compileGarminStrengthWorkout(workout));
          const session = yield* openSession(userId);
          const path = workoutPath(externalWorkoutId);

          const stored = yield* session.readJson(
            { operation: "updateWorkout", method: "GET", path },
            StoredWorkout,
          );

          if (stored === null) {
            return "notFound" as const;
          }

          return yield* session
            .send({
              operation: "updateWorkout",
              method: "PUT",
              path,
              body: { workoutId: stored.workoutId, ownerId: stored.ownerId, ...payload },
            })
            .pipe(Effect.as("updated" as const), whenGone("notFound" as const));
        },
        Effect.mapError(toWorkoutSyncError("updateWorkout")),
      );

      const deleteWorkout = Effect.fn("GarminWorkoutSyncProvider.deleteWorkout")(
        function* (userId: UserId, externalWorkoutId: ExternalWorkoutId) {
          const session = yield* openSession(userId);

          yield* session.send({
            operation: "deleteWorkout",
            method: "DELETE",
            path: workoutPath(externalWorkoutId),
          });
        },
        Effect.mapError(toWorkoutSyncError("deleteWorkout")),
      );

      const scheduleWorkout = Effect.fn("GarminWorkoutSyncProvider.scheduleWorkout")(
        function* (userId: UserId, externalWorkoutId: ExternalWorkoutId, day: Day) {
          const session = yield* openSession(userId);

          return yield* session
            .readJson(
              {
                operation: "scheduleWorkout",
                method: "POST",
                path: schedulePath(externalWorkoutId),
                body: { date: day },
              },
              CreatedSchedule,
            )
            .pipe(
              Effect.flatMap(requireAnswer("scheduleWorkout")),
              Effect.map(({ workoutScheduleId }) =>
                Option.some({
                  externalScheduleId: ExternalScheduleId.make(String(workoutScheduleId)),
                }),
              ),
              whenGone(Option.none<ScheduledOnWatch>()),
            );
        },
        Effect.mapError(toWorkoutSyncError("scheduleWorkout")),
      );

      const unscheduleWorkout = Effect.fn("GarminWorkoutSyncProvider.unscheduleWorkout")(
        function* (userId: UserId, externalScheduleId: ExternalScheduleId) {
          const session = yield* openSession(userId);

          yield* session.send({
            operation: "unscheduleWorkout",
            method: "DELETE",
            path: schedulePath(externalScheduleId),
          });
        },
        Effect.mapError(toWorkoutSyncError("unscheduleWorkout")),
      );

      const listCalendarWorkouts = Effect.fn("GarminWorkoutSyncProvider.listCalendarWorkouts")(
        function* (userId: UserId, from: Day, to: Day) {
          const session = yield* openSession(userId);

          const months = yield* Effect.forEach(
            monthPathsBetween(from, to),
            (path) =>
              session.readJson(
                { operation: "listCalendarWorkouts", method: "GET", path },
                CalendarMonth,
              ),
            { concurrency: CALENDAR_READ_CONCURRENCY },
          );

          const scheduled = months
            .flatMap((month) => month?.calendarItems ?? [])
            .flatMap(scheduledWorkoutFrom)
            .filter(({ day }) => day >= from && day <= to);

          return [
            ...new Map(
              scheduled.map((workout) => [workout.externalScheduleId, workout] as const),
            ).values(),
          ];
        },
        Effect.mapError(toWorkoutSyncError("listCalendarWorkouts")),
      );

      const readActivityStrengthData = Effect.fn(
        "GarminWorkoutSyncProvider.readActivityStrengthData",
      )(
        function* (userId: UserId, externalActivityId: ExternalActivityId) {
          const session = yield* openSession(userId);
          const path = `/activity-service/activity/${encodeURIComponent(externalActivityId)}`;

          const [sets, detail] = yield* Effect.all(
            [
              session.readJson(
                { operation: "readExerciseSets", method: "GET", path: `${path}/exerciseSets` },
                GarminExerciseSetsPayload,
              ),
              session.readJson(
                { operation: "readActivityDetail", method: "GET", path },
                GarminActivityDetailPayload,
              ),
            ],
            { concurrency: ACTIVITY_READ_CONCURRENCY },
          );

          return sets === null || detail === null
            ? null
            : { ...parseGarminActivityDetail(detail), sets: parseGarminExerciseSets(sets) };
        },
        Effect.mapError(toWorkoutSyncError("readActivityStrengthData")),
      );

      return WorkoutSyncProvider.of({
        createWorkout,
        updateWorkout,
        deleteWorkout,
        scheduleWorkout,
        unscheduleWorkout,
        listCalendarWorkouts,
        readActivityStrengthData,
      });
    }),
  ).pipe(Layer.provide(GarminClient.layer(options)));

const layerConfig = Layer.unwrap(
  Effect.map(
    garminProviderConfig,
    Option.match({
      onNone: () => WorkoutSyncProvider.layerNotConfigured,
      onSome: (options) => layer(options).pipe(Layer.provide(FetchHttpClient.layer)),
    }),
  ),
);

export const GarminWorkoutSyncProvider = { layer, layerConfig };
