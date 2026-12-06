import type { BodyProfile } from "@body-os/domain/body/body-profile";
import type { Circumference } from "@body-os/domain/body/circumference";
import type { LabPanel, LabResult, NewLabPanel } from "@body-os/domain/body/lab-panel";
import type { WeighIn } from "@body-os/domain/body/weigh-in";
import type { UserId } from "@body-os/domain/identity/user";
import { Context } from "effect";
import type { Effect, Option } from "effect";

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
}

export class BodyStore extends Context.Service<BodyStore, BodyStoreApi>()(
  "body-os/core/body/BodyStore",
) {}
