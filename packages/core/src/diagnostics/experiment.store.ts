import type { BaselineSignal } from "@body-os/domain/diagnostics/diagnostics";
import type {
  AdherenceNote,
  Experiment,
  ExperimentAdherence,
  ExperimentId,
  ExperimentNotes,
  ExperimentStatus,
  FoodIntervention,
  Hypothesis,
  Intervention,
} from "@body-os/domain/diagnostics/experiment";
import type { UserId } from "@body-os/domain/identity/user";
import type { Day } from "@body-os/domain/telemetry/day";
import { Context } from "effect";
import type { DateTime, Effect, Option } from "effect";

import type { DiagnosticsStorageError } from "./diagnostics.errors.ts";

export interface ExperimentRecord {
  readonly userId: UserId;
  readonly intervention: Intervention;
  readonly hypothesis: Hypothesis;
  readonly startDay: Day;
  readonly endDay: Day;
  readonly targetSignals: ReadonlyArray<BaselineSignal>;
  readonly foodIntervention: FoodIntervention | null;
  readonly notes: ExperimentNotes | null;
  readonly createdAt: DateTime.Utc;
}

export interface AdherenceRecord {
  readonly experimentId: ExperimentId;
  readonly day: Day;
  readonly adhered: boolean;
  readonly note: AdherenceNote | null;
  readonly loggedAt: DateTime.Utc;
}

export interface ExperimentStoreApi {
  readonly insert: (record: ExperimentRecord) => Effect.Effect<Experiment, DiagnosticsStorageError>;
  readonly find: (
    userId: UserId,
    id: ExperimentId,
  ) => Effect.Effect<Option.Option<Experiment>, DiagnosticsStorageError>;
  readonly list: (
    userId: UserId,
    status: Option.Option<ExperimentStatus>,
  ) => Effect.Effect<ReadonlyArray<Experiment>, DiagnosticsStorageError>;
  readonly updateStatus: (
    userId: UserId,
    id: ExperimentId,
    status: ExperimentStatus,
    updatedAt: DateTime.Utc,
  ) => Effect.Effect<Option.Option<Experiment>, DiagnosticsStorageError>;
  readonly saveAdherence: (
    record: AdherenceRecord,
  ) => Effect.Effect<ExperimentAdherence, DiagnosticsStorageError>;
  readonly listAdherence: (
    userId: UserId,
    id: ExperimentId,
  ) => Effect.Effect<ReadonlyArray<ExperimentAdherence>, DiagnosticsStorageError>;
}

export class ExperimentStore extends Context.Service<ExperimentStore, ExperimentStoreApi>()(
  "body-os/core/diagnostics/ExperimentStore",
) {}
