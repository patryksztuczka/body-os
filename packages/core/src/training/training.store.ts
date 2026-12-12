import type { UserId } from "@body-os/domain/identity/user";
import type { ActivityId, Day } from "@body-os/domain/telemetry/telemetry";
import type {
  Equipment,
  Exercise,
  ExerciseFilter,
  ExerciseId,
  ExerciseName,
  GarminMapping,
  MuscleGroup,
} from "@body-os/domain/training/exercise";
import type {
  ExternalScheduleId,
  ExternalWorkoutId,
  PlannedWorkoutId,
  PlannedWorkoutStatus,
  Recurrence,
  RecurrenceGroupId,
  RecurrencePattern,
  RecurrenceScope,
  WorkoutNote,
  WorkoutSyncStatus,
  WorkoutTitle,
} from "@body-os/domain/training/planned-workout";
import type { LoggedSet } from "@body-os/domain/training/set";
import type {
  DraftReview,
  PerceivedExertion,
  SessionExercise,
  SessionNote,
  StrengthSession,
  StrengthSessionId,
  StrengthSessionSource,
} from "@body-os/domain/training/strength-session";
import type {
  TrainingSyncPreferences,
  TrainingSyncSettings,
} from "@body-os/domain/training/sync-settings";
import type {
  NewTemplate,
  Template,
  TemplateExercise,
  TemplateId,
} from "@body-os/domain/training/template";
import type {
  ExerciseWatchAlias,
  ExerciseWatchAliasId,
  NewExerciseWatchAlias,
} from "@body-os/domain/training/watch-alias";
import { Context } from "effect";
import type { DateTime, Effect, Option } from "effect";

import type { TrainingStorageError } from "./training.errors.ts";

export interface NewExerciseRecord {
  readonly userId: UserId;
  readonly name: ExerciseName;
  readonly primaryMuscleGroup: MuscleGroup;
  readonly secondaryMuscleGroups: ReadonlyArray<MuscleGroup>;
  readonly equipment: Equipment | null;
  readonly englishName: string | null;
  readonly garminCategory: string | null;
  readonly garminExerciseName: string | null;
}

export interface ExerciseMappingRecord {
  readonly userId: UserId;
  readonly id: ExerciseId;
  readonly mapping: GarminMapping;
  readonly today: Day;
  readonly changedAt: DateTime.Utc;
}

export interface TemplateRecord {
  readonly userId: UserId;
  readonly template: NewTemplate;
  readonly savedAt: DateTime.Utc;
}

export interface StoredPlannedWorkout {
  readonly id: PlannedWorkoutId;
  readonly day: Day;
  readonly title: WorkoutTitle;
  readonly templateId: TemplateId | null;
  readonly recurrenceGroupId: RecurrenceGroupId | null;
  readonly recurrencePattern: RecurrencePattern | null;
  readonly recurrenceUntil: Day | null;
  readonly status: PlannedWorkoutStatus;
  readonly adjustedForRecovery: boolean;
  readonly note: WorkoutNote | null;
  readonly exercises: ReadonlyArray<TemplateExercise>;
  readonly garminWorkoutId: ExternalWorkoutId | null;
  readonly garminScheduleId: ExternalScheduleId | null;
  readonly syncedPayloadHash: string | null;
  readonly syncStatus: WorkoutSyncStatus;
  readonly syncError: string | null;
  readonly lastSyncedAt: DateTime.Utc | null;
  readonly createdAt: DateTime.Utc;
  readonly updatedAt: DateTime.Utc;
}

export interface NewPlannedWorkoutsRecord {
  readonly userId: UserId;
  readonly days: ReadonlyArray<Day>;
  readonly recurrence: Recurrence | null;
  readonly title: WorkoutTitle;
  readonly templateId: TemplateId | null;
  readonly note: WorkoutNote | null;
  readonly exercises: ReadonlyArray<TemplateExercise>;
  readonly syncStatus: WorkoutSyncStatus;
  readonly savedAt: DateTime.Utc;
}

export interface PlannedWorkoutTarget {
  readonly userId: UserId;
  readonly id: PlannedWorkoutId;
  readonly scope: RecurrenceScope;
}

export interface PlannedWorkoutChange extends PlannedWorkoutTarget {
  readonly title: WorkoutTitle;
  readonly note: WorkoutNote | null;
  readonly exercises: ReadonlyArray<TemplateExercise>;
  readonly status: PlannedWorkoutStatus | null;
  readonly savedAt: DateTime.Utc;
}

export interface PlannedWorkoutMove extends PlannedWorkoutTarget {
  readonly day: Day;
  readonly savedAt: DateTime.Utc;
}

export interface RecoveryAdjustmentRecord {
  readonly userId: UserId;
  readonly id: PlannedWorkoutId;
  readonly exercises: ReadonlyArray<TemplateExercise>;
  readonly savedAt: DateTime.Utc;
}

export interface WorkoutSyncRecord {
  readonly userId: UserId;
  readonly id: PlannedWorkoutId;
  readonly sentVersion: DateTime.Utc;
  readonly garminWorkoutId: ExternalWorkoutId;
  readonly garminScheduleId: ExternalScheduleId | null;
  readonly syncedPayloadHash: string;
  readonly syncStatus: "synced" | "dirty";
  readonly syncedAt: DateTime.Utc;
}

export interface WorkoutSyncFailureRecord {
  readonly userId: UserId;
  readonly id: PlannedWorkoutId;
  readonly sentVersion: DateTime.Utc;
  readonly syncError: string;
}

export interface WorkoutOffWatchRecord {
  readonly userId: UserId;
  readonly id: PlannedWorkoutId;
  readonly garminWorkoutId: ExternalWorkoutId | null;
}

export interface WatchWindow {
  readonly from: Day;
  readonly to: Day;
}

export interface StrengthSessionRecord {
  readonly userId: UserId;
  readonly day: Day;
  readonly startedAt: DateTime.Utc | null;
  readonly endedAt: DateTime.Utc | null;
  readonly note: SessionNote | null;
  readonly perceivedExertion: PerceivedExertion | null;
  readonly exercises: ReadonlyArray<SessionExercise>;
  readonly loggedAt: DateTime.Utc;
}

export interface NewStrengthSessionRecord extends StrengthSessionRecord {
  readonly templateId: TemplateId | null;
  readonly plannedWorkoutId: PlannedWorkoutId | null;
  readonly titleSnapshot: WorkoutTitle | null;
  readonly source: StrengthSessionSource;
}

export interface NewWorkoutDraftRecord extends NewStrengthSessionRecord {
  readonly telemetryActivityId: ActivityId;
  readonly draftReview: DraftReview;
}

export interface StrengthSessionChange extends Omit<StrengthSessionRecord, "loggedAt"> {
  readonly savedAt: DateTime.Utc;
}

export interface WorkoutDraftChangeRecord {
  readonly userId: UserId;
  readonly exercises: ReadonlyArray<SessionExercise>;
  readonly perceivedExertion: PerceivedExertion | null;
  readonly note: SessionNote | null;
  readonly draftReview: DraftReview;
}

export interface DraftConfirmationRecord {
  readonly userId: UserId;
  readonly exercises: ReadonlyArray<SessionExercise>;
  readonly perceivedExertion: PerceivedExertion | null;
  readonly note: SessionNote | null;
  readonly aliases: ReadonlyArray<NewExerciseWatchAlias>;
  readonly confirmedAt: DateTime.Utc;
}

export interface ConfirmedDraft {
  readonly strengthSession: StrengthSession;
  readonly stalePlannedWorkouts: number;
}

export interface LatestSets {
  readonly exerciseId: ExerciseId;
  readonly strengthSessionId: StrengthSessionId;
  readonly day: Day;
  readonly sets: ReadonlyArray<LoggedSet>;
}

export interface TrainingStoreApi {
  readonly listExercises: (
    userId: UserId,
    filter?: ExerciseFilter,
  ) => Effect.Effect<ReadonlyArray<Exercise>, TrainingStorageError>;
  readonly insertExercise: (
    record: NewExerciseRecord,
  ) => Effect.Effect<Option.Option<Exercise>, TrainingStorageError>;
  readonly findExercisesByIds: (
    userId: UserId,
    ids: ReadonlyArray<ExerciseId>,
  ) => Effect.Effect<ReadonlyArray<Exercise>, TrainingStorageError>;
  readonly updateExerciseMapping: (
    record: ExerciseMappingRecord,
  ) => Effect.Effect<Option.Option<Exercise>, TrainingStorageError>;
  readonly setExerciseFavourite: (
    userId: UserId,
    id: ExerciseId,
    favourite: boolean,
  ) => Effect.Effect<Option.Option<Exercise>, TrainingStorageError>;
  readonly listWatchAliases: (
    userId: UserId,
  ) => Effect.Effect<ReadonlyArray<ExerciseWatchAlias>, TrainingStorageError>;
  readonly saveWatchAlias: (
    userId: UserId,
    alias: NewExerciseWatchAlias,
  ) => Effect.Effect<ExerciseWatchAlias, TrainingStorageError>;
  readonly removeWatchAlias: (
    userId: UserId,
    id: ExerciseWatchAliasId,
  ) => Effect.Effect<boolean, TrainingStorageError>;
  readonly listTemplates: (
    userId: UserId,
  ) => Effect.Effect<ReadonlyArray<Template>, TrainingStorageError>;
  readonly findTemplate: (
    userId: UserId,
    id: TemplateId,
  ) => Effect.Effect<Option.Option<Template>, TrainingStorageError>;
  readonly insertTemplate: (
    record: TemplateRecord,
  ) => Effect.Effect<Template, TrainingStorageError>;
  readonly replaceTemplate: (
    id: TemplateId,
    record: TemplateRecord,
  ) => Effect.Effect<Option.Option<Template>, TrainingStorageError>;
  readonly removeTemplate: (
    userId: UserId,
    id: TemplateId,
  ) => Effect.Effect<boolean, TrainingStorageError>;
  readonly listPlannedWorkouts: (
    userId: UserId,
    from: Day,
    to: Day,
  ) => Effect.Effect<ReadonlyArray<StoredPlannedWorkout>, TrainingStorageError>;
  readonly listWorkoutsToTakeOffWatch: (
    userId: UserId,
    kept: WatchWindow,
  ) => Effect.Effect<ReadonlyArray<StoredPlannedWorkout>, TrainingStorageError>;
  readonly findPlannedWorkout: (
    userId: UserId,
    id: PlannedWorkoutId,
  ) => Effect.Effect<Option.Option<StoredPlannedWorkout>, TrainingStorageError>;
  readonly findPlannedWorkoutOnWatch: (
    userId: UserId,
    garminWorkoutId: ExternalWorkoutId,
  ) => Effect.Effect<Option.Option<StoredPlannedWorkout>, TrainingStorageError>;
  readonly insertPlannedWorkouts: (
    record: NewPlannedWorkoutsRecord,
  ) => Effect.Effect<ReadonlyArray<StoredPlannedWorkout>, TrainingStorageError>;
  readonly updatePlannedWorkouts: (
    change: PlannedWorkoutChange,
  ) => Effect.Effect<ReadonlyArray<StoredPlannedWorkout>, TrainingStorageError>;
  readonly reschedulePlannedWorkouts: (
    move: PlannedWorkoutMove,
  ) => Effect.Effect<ReadonlyArray<StoredPlannedWorkout>, TrainingStorageError>;
  readonly removePlannedWorkouts: (
    target: PlannedWorkoutTarget,
  ) => Effect.Effect<ReadonlyArray<StoredPlannedWorkout>, TrainingStorageError>;
  readonly adjustPlannedWorkoutForRecovery: (
    record: RecoveryAdjustmentRecord,
  ) => Effect.Effect<Option.Option<StoredPlannedWorkout>, TrainingStorageError>;
  readonly recordWorkoutSync: (
    record: WorkoutSyncRecord,
  ) => Effect.Effect<Option.Option<StoredPlannedWorkout>, TrainingStorageError>;
  readonly recordWorkoutSyncFailure: (
    record: WorkoutSyncFailureRecord,
  ) => Effect.Effect<Option.Option<StoredPlannedWorkout>, TrainingStorageError>;
  readonly recordWorkoutOffWatch: (
    record: WorkoutOffWatchRecord,
  ) => Effect.Effect<Option.Option<StoredPlannedWorkout>, TrainingStorageError>;
  readonly insertStrengthSession: (
    record: NewStrengthSessionRecord,
  ) => Effect.Effect<StrengthSession, TrainingStorageError>;
  readonly findStrengthSession: (
    userId: UserId,
    id: StrengthSessionId,
  ) => Effect.Effect<Option.Option<StrengthSession>, TrainingStorageError>;
  readonly replaceStrengthSession: (
    id: StrengthSessionId,
    change: StrengthSessionChange,
  ) => Effect.Effect<Option.Option<StrengthSession>, TrainingStorageError>;
  readonly removeStrengthSession: (
    userId: UserId,
    id: StrengthSessionId,
    removedAt: DateTime.Utc,
  ) => Effect.Effect<boolean, TrainingStorageError>;
  readonly listStrengthSessions: (
    userId: UserId,
    from: Day,
    to: Day,
  ) => Effect.Effect<ReadonlyArray<StrengthSession>, TrainingStorageError>;
  readonly findLatestSets: (
    userId: UserId,
    exerciseIds: ReadonlyArray<ExerciseId>,
  ) => Effect.Effect<ReadonlyArray<LatestSets>, TrainingStorageError>;
  readonly findLatestSetsBefore: (
    userId: UserId,
    exerciseIds: ReadonlyArray<ExerciseId>,
    day: Day,
  ) => Effect.Effect<ReadonlyArray<LatestSets>, TrainingStorageError>;
  readonly listImportedActivityIds: (
    userId: UserId,
    activityIds: ReadonlyArray<ActivityId>,
  ) => Effect.Effect<ReadonlyArray<ActivityId>, TrainingStorageError>;
  readonly listWorkoutDrafts: (
    userId: UserId,
  ) => Effect.Effect<ReadonlyArray<StrengthSession>, TrainingStorageError>;
  readonly insertWorkoutDraft: (
    record: NewWorkoutDraftRecord,
  ) => Effect.Effect<Option.Option<StrengthSession>, TrainingStorageError>;
  readonly replaceWorkoutDraft: (
    id: StrengthSessionId,
    record: WorkoutDraftChangeRecord,
  ) => Effect.Effect<Option.Option<StrengthSession>, TrainingStorageError>;
  readonly confirmWorkoutDraft: (
    id: StrengthSessionId,
    record: DraftConfirmationRecord,
  ) => Effect.Effect<Option.Option<ConfirmedDraft>, TrainingStorageError>;
  readonly findSyncSettings: (
    userId: UserId,
  ) => Effect.Effect<Option.Option<TrainingSyncSettings>, TrainingStorageError>;
  readonly acquirePushLease: (
    userId: UserId,
    leaseMs: number,
  ) => Effect.Effect<Option.Option<DateTime.Utc>, TrainingStorageError>;
  readonly releasePushLease: (
    userId: UserId,
    lockedUntil: DateTime.Utc,
  ) => Effect.Effect<void, TrainingStorageError>;
  readonly saveSyncSettings: (
    userId: UserId,
    preferences: TrainingSyncPreferences,
    savedAt: DateTime.Utc,
  ) => Effect.Effect<TrainingSyncSettings, TrainingStorageError>;
}

export class TrainingStore extends Context.Service<TrainingStore, TrainingStoreApi>()(
  "body-os/core/training/TrainingStore",
) {}
