import type { UserId } from "@body-os/domain/identity/user";
import type { Day, ExternalActivityId } from "@body-os/domain/telemetry/telemetry";
import type {
  ExternalScheduleId,
  ExternalWorkoutId,
  WorkoutNote,
  WorkoutTitle,
} from "@body-os/domain/training/planned-workout";
import type { PerceivedExertion } from "@body-os/domain/training/strength-session";
import { WorkoutSyncUnavailableError } from "@body-os/domain/training/training.errors";
import { Context, Effect, Layer } from "effect";
import type { Option } from "effect";

import type { WorkoutSyncError } from "./training.errors.ts";

export interface CompiledWatchExercise {
  readonly name: string;
  readonly garminCategory: string | null;
  readonly garminExerciseName: string | null;
  readonly warmUpSets: number;
  readonly workingSets: number;
  readonly repsMin: number;
  readonly repsMax: number;
  readonly loadKg: number | null;
  readonly restSeconds: number | null;
}

export interface CompiledWatchWorkout {
  readonly title: WorkoutTitle;
  readonly note: WorkoutNote | null;
  readonly exercises: ReadonlyArray<CompiledWatchExercise>;
}

export interface ExternalScheduledWorkout {
  readonly externalScheduleId: ExternalScheduleId;
  readonly externalWorkoutId: ExternalWorkoutId;
  readonly title: string;
  readonly day: Day;
}

export interface WatchStrengthSet {
  readonly garminCategory: string | null;
  readonly garminExerciseName: string | null;
  readonly reps: number | null;
  readonly loadKg: number | null;
  readonly wktStepIndex: number | null;
}

export interface WatchStrengthActivityData {
  readonly externalWorkoutId: ExternalWorkoutId | null;
  readonly perceivedExertion: PerceivedExertion | null;
  readonly sets: ReadonlyArray<WatchStrengthSet>;
}

export interface ScheduledOnWatch {
  readonly externalScheduleId: ExternalScheduleId;
}

export interface WorkoutSyncProviderApi {
  readonly createWorkout: (
    userId: UserId,
    workout: CompiledWatchWorkout,
  ) => Effect.Effect<{ readonly externalWorkoutId: ExternalWorkoutId }, WorkoutSyncError>;
  readonly updateWorkout: (
    userId: UserId,
    externalWorkoutId: ExternalWorkoutId,
    workout: CompiledWatchWorkout,
  ) => Effect.Effect<"updated" | "notFound", WorkoutSyncError>;
  readonly deleteWorkout: (
    userId: UserId,
    externalWorkoutId: ExternalWorkoutId,
  ) => Effect.Effect<void, WorkoutSyncError>;
  readonly scheduleWorkout: (
    userId: UserId,
    externalWorkoutId: ExternalWorkoutId,
    day: Day,
  ) => Effect.Effect<Option.Option<ScheduledOnWatch>, WorkoutSyncError>;
  readonly unscheduleWorkout: (
    userId: UserId,
    externalScheduleId: ExternalScheduleId,
  ) => Effect.Effect<void, WorkoutSyncError>;
  readonly listCalendarWorkouts: (
    userId: UserId,
    from: Day,
    to: Day,
  ) => Effect.Effect<ReadonlyArray<ExternalScheduledWorkout>, WorkoutSyncError>;
  readonly readActivityStrengthData: (
    userId: UserId,
    externalActivityId: ExternalActivityId,
  ) => Effect.Effect<WatchStrengthActivityData | null, WorkoutSyncError>;
}

const notConfigured = (operation: string) =>
  Effect.fail(
    new WorkoutSyncUnavailableError({
      operation,
      reason: "Garmin workout sync is not configured on this server",
    }),
  );

export class WorkoutSyncProvider extends Context.Service<
  WorkoutSyncProvider,
  WorkoutSyncProviderApi
>()("body-os/core/training/WorkoutSyncProvider") {
  static readonly layerNotConfigured = Layer.succeed(
    this,
    this.of({
      createWorkout: () => notConfigured("createWorkout"),
      updateWorkout: () => notConfigured("updateWorkout"),
      deleteWorkout: () => notConfigured("deleteWorkout"),
      scheduleWorkout: () => notConfigured("scheduleWorkout"),
      unscheduleWorkout: () => notConfigured("unscheduleWorkout"),
      listCalendarWorkouts: () => notConfigured("listCalendarWorkouts"),
      readActivityStrengthData: () => notConfigured("readActivityStrengthData"),
    }),
  );
}
