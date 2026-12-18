import type { BodyProfile } from "@body-os/domain/body/body-profile";
import type { BodySite, Circumference } from "@body-os/domain/body/circumference";
import type { Day } from "@body-os/domain/body/day";
import type { LabPanel, LabResult, NewLabPanel } from "@body-os/domain/body/lab-panel";
import type { WeighIn } from "@body-os/domain/body/weigh-in";
import type { UserId } from "@body-os/domain/identity/user";
import { Context } from "effect";
import type { DateTime, Effect, Option } from "effect";

import type { BodyStorageError } from "./body.errors.ts";

export interface Measurements {
  readonly weighIns: ReadonlyArray<WeighIn>;
  readonly circumferences: ReadonlyArray<Circumference>;
}

export interface NewLabPanelRecord extends Omit<NewLabPanel, "results"> {
  readonly results: ReadonlyArray<LabResult>;
}

export interface BodyStoreApi {
  readonly saveBodyProfile: (
    userId: UserId,
    profile: BodyProfile,
  ) => Effect.Effect<BodyProfile, BodyStorageError>;
  readonly findBodyProfile: (
    userId: UserId,
  ) => Effect.Effect<Option.Option<BodyProfile>, BodyStorageError>;
  readonly saveMeasurements: (
    userId: UserId,
    measurements: Measurements,
  ) => Effect.Effect<Measurements, BodyStorageError>;
  readonly listWeighIns: (
    userId: UserId,
  ) => Effect.Effect<ReadonlyArray<WeighIn>, BodyStorageError>;
  readonly listCircumferences: (
    userId: UserId,
  ) => Effect.Effect<ReadonlyArray<Circumference>, BodyStorageError>;
  readonly saveLabPanel: (
    userId: UserId,
    panel: NewLabPanelRecord,
  ) => Effect.Effect<LabPanel, BodyStorageError>;
  readonly listLabPanels: (
    userId: UserId,
  ) => Effect.Effect<ReadonlyArray<LabPanel>, BodyStorageError>;
  readonly replaceCircumferencesForDay: (
    userId: UserId,
    day: Day,
    circumferences: ReadonlyArray<Circumference>,
  ) => Effect.Effect<ReadonlyArray<Circumference>, BodyStorageError>;
  readonly deleteCircumference: (
    userId: UserId,
    day: Day,
    site: Option.Option<BodySite>,
  ) => Effect.Effect<void, BodyStorageError>;
  readonly updateWeighIn: (
    userId: UserId,
    originalTakenAt: DateTime.Utc,
    weighIn: WeighIn,
  ) => Effect.Effect<WeighIn, BodyStorageError>;
  readonly correctAppleHealthWeighIn: (
    userId: UserId,
    takenAt: DateTime.Utc,
    weightKg: number,
  ) => Effect.Effect<Option.Option<WeighIn>, BodyStorageError>;
  readonly deleteWeighIn: (
    userId: UserId,
    takenAt: DateTime.Utc,
  ) => Effect.Effect<void, BodyStorageError>;
}

export class BodyStore extends Context.Service<BodyStore, BodyStoreApi>()(
  "body-os/core/body/BodyStore",
) {}
