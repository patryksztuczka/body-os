import type {
  Baseline,
  BaselineSignal,
  DailyAssessment,
} from "@body-os/domain/diagnostics/diagnostics";
import type { UserId } from "@body-os/domain/identity/user";
import type { Day } from "@body-os/domain/telemetry/day";
import { Context } from "effect";
import type { DateTime, Effect, Option } from "effect";

import type { BaselineRecord } from "./baseline.ts";
import type { DiagnosticsStorageError } from "./diagnostics.errors.ts";
import type { DailyAssessmentRecord } from "./rules.ts";

export interface DiagnosticsStoreApi {
  readonly upsertBaselines: (
    records: ReadonlyArray<BaselineRecord>,
  ) => Effect.Effect<ReadonlyArray<Baseline>, DiagnosticsStorageError>;
  readonly upsertDailyAssessment: (
    record: DailyAssessmentRecord,
  ) => Effect.Effect<DailyAssessment, DiagnosticsStorageError>;
  readonly listBaselinesForDay: (
    userId: UserId,
    day: Day,
  ) => Effect.Effect<ReadonlyArray<Baseline>, DiagnosticsStorageError>;
  readonly listBaselinesForSignal: (
    userId: UserId,
    signal: BaselineSignal,
    from: Day,
    to: Day,
  ) => Effect.Effect<ReadonlyArray<Baseline>, DiagnosticsStorageError>;
  readonly findDailyAssessment: (
    userId: UserId,
    day: Day,
  ) => Effect.Effect<Option.Option<DailyAssessment>, DiagnosticsStorageError>;
  readonly listDailyAssessments: (
    userId: UserId,
    from: Day,
    to: Day,
  ) => Effect.Effect<ReadonlyArray<DailyAssessment>, DiagnosticsStorageError>;
  readonly listActiveUserIds: (
    sinceDay: Day,
  ) => Effect.Effect<ReadonlyArray<UserId>, DiagnosticsStorageError>;
  readonly claimJobRun: (
    jobKey: string,
    startedAt: DateTime.Utc,
    staleBefore: DateTime.Utc,
  ) => Effect.Effect<boolean, DiagnosticsStorageError>;
  readonly completeJobRun: (
    jobKey: string,
    finishedAt: DateTime.Utc,
    processedUsers: number,
  ) => Effect.Effect<void, DiagnosticsStorageError>;
  readonly failJobRun: (
    jobKey: string,
    finishedAt: DateTime.Utc,
    errorMessage: string,
  ) => Effect.Effect<void, DiagnosticsStorageError>;
}

export class DiagnosticsStore extends Context.Service<DiagnosticsStore, DiagnosticsStoreApi>()(
  "body-os/core/diagnostics/DiagnosticsStore",
) {}
