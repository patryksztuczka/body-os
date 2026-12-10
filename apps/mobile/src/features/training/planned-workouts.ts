import type { Day } from "@body-os/domain/telemetry/day";
import type { ExerciseId } from "@body-os/domain/training/exercise";
import type { PlannedWorkout } from "@body-os/domain/training/planned-workout";
import type { StrengthSession } from "@body-os/domain/training/strength-session";
import { Option } from "effect";

import { m } from "../../paraglide/messages.js";

export type BadgeTone = "ok" | "tint" | "quiet" | "watch" | "alert";

export type WorkoutBadge = { readonly tone: BadgeTone; readonly label: string };

const syncBadges: Record<PlannedWorkout["syncStatus"], () => WorkoutBadge> = {
  synced: () => ({ tone: "tint", label: m.training_sync_synced() }),
  pending: () => ({ tone: "quiet", label: m.training_sync_pending() }),
  dirty: () => ({ tone: "watch", label: m.training_sync_dirty() }),
  failed: () => ({ tone: "alert", label: m.training_sync_failed() }),
  not_synced: () => ({ tone: "quiet", label: m.training_sync_not_synced() }),
};

const statusBadge = ({ status, syncStatus }: PlannedWorkout): WorkoutBadge => {
  if (status === "completed") return { tone: "ok", label: m.training_planned_completed() };

  if (status === "skipped") return { tone: "quiet", label: m.training_planned_skipped() };

  return syncBadges[syncStatus]();
};

export const workoutBadges = (workout: PlannedWorkout): ReadonlyArray<WorkoutBadge> =>
  workout.adjustedForRecovery
    ? [statusBadge(workout), { tone: "watch", label: m.training_planned_adjusted() }]
    : [statusBadge(workout)];

export const canBeSent = ({ status, syncStatus, day }: PlannedWorkout, today: Day): boolean =>
  status === "planned" && syncStatus !== "synced" && day >= today;

const lastTopLoad = (
  recentSessions: ReadonlyArray<StrengthSession>,
  exerciseId: ExerciseId,
): Option.Option<number> => {
  for (const { exercises } of recentSessions) {
    const loads = exercises.flatMap((logged) =>
      logged.exerciseId === exerciseId
        ? logged.sets.flatMap((set) => (set.kind === "working" ? [set.load] : []))
        : [],
    );

    if (loads.length > 0) return Option.some(Math.max(...loads));
  }

  return Option.none();
};

export const isHeavierThanLast = (
  { exerciseId, suggestedLoadKg }: PlannedWorkout["exercises"][number],
  recentSessions: ReadonlyArray<StrengthSession>,
): boolean =>
  suggestedLoadKg !== null &&
  Option.exists(lastTopLoad(recentSessions, exerciseId), (load) => suggestedLoadKg > load);
