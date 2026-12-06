import type { UserId } from "@body-os/domain/identity/user";
import type { Day } from "@body-os/domain/telemetry/day";
import type {
  Equipment,
  Exercise,
  ExerciseId,
  ExerciseName,
  MuscleGroup,
} from "@body-os/domain/training/exercise";
import type { LoggedSet } from "@body-os/domain/training/set";
import type {
  SessionNote,
  StrengthSession,
  StrengthSessionId,
} from "@body-os/domain/training/strength-session";
import type { NewTemplate, Template, TemplateId } from "@body-os/domain/training/template";
import { Context } from "effect";
import type { DateTime, Effect, Option } from "effect";

import type { TrainingStorageError } from "./training.errors.ts";

export interface NewExerciseRecord {
  readonly userId: UserId;
  readonly name: ExerciseName;
  readonly primaryMuscleGroup: MuscleGroup;
  readonly secondaryMuscleGroups: ReadonlyArray<MuscleGroup>;
  readonly equipment: Equipment | null;
}

export interface TemplateRecord {
  readonly userId: UserId;
  readonly template: NewTemplate;
  readonly savedAt: DateTime.Utc;
}

export interface NewStrengthSessionRecord {
  readonly userId: UserId;
  readonly day: Day;
  readonly startedAt: DateTime.Utc | null;
  readonly endedAt: DateTime.Utc | null;
  readonly templateId: TemplateId | null;
  readonly note: SessionNote | null;
  readonly exercises: ReadonlyArray<{
    readonly exerciseId: ExerciseId;
    readonly sets: ReadonlyArray<LoggedSet>;
  }>;
  readonly loggedAt: DateTime.Utc;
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
  ) => Effect.Effect<ReadonlyArray<Exercise>, TrainingStorageError>;
  readonly insertExercise: (
    record: NewExerciseRecord,
  ) => Effect.Effect<Option.Option<Exercise>, TrainingStorageError>;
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
  readonly insertStrengthSession: (
    record: NewStrengthSessionRecord,
  ) => Effect.Effect<StrengthSession, TrainingStorageError>;
  readonly listStrengthSessions: (
    userId: UserId,
    from: Day,
    to: Day,
  ) => Effect.Effect<ReadonlyArray<StrengthSession>, TrainingStorageError>;
  readonly findLatestSets: (
    userId: UserId,
    exerciseIds: ReadonlyArray<ExerciseId>,
  ) => Effect.Effect<ReadonlyArray<LatestSets>, TrainingStorageError>;
}

export class TrainingStore extends Context.Service<TrainingStore, TrainingStoreApi>()(
  "body-os/core/training/TrainingStore",
) {}
