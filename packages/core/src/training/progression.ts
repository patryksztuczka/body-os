import type { Equipment } from "@body-os/domain/training/exercise";
import { MAX_LOAD_KG } from "@body-os/domain/training/set";
import type { LoggedSet } from "@body-os/domain/training/set";
import type { TemplateExercise } from "@body-os/domain/training/template";

const RECOVERY_REDUCTION = 0.275;

const LIGHT_LOAD_KG = 15;

const LIGHT_STEP_KG = 1.25;

const STEP_KG: Readonly<Record<Equipment, number>> = {
  barbell: 2.5,
  machine: 2.5,
  other: 2.5,
  dumbbell: 2,
  kettlebell: 2,
  cable: 2,
  bodyweight: 0,
};

const SMALL_STEP_EQUIPMENT: ReadonlySet<Equipment> = new Set(["dumbbell", "kettlebell", "cable"]);

export type ProgressionTarget = Pick<
  TemplateExercise,
  "targetRepsMin" | "targetRepsMax" | "targetLoadKg" | "loadMode"
>;

export interface ProgressionInput extends ProgressionTarget {
  readonly previousSets: ReadonlyArray<LoggedSet>;
  readonly equipment: Equipment | null;
}

const stepFor = (equipment: Equipment, load: number) =>
  SMALL_STEP_EQUIPMENT.has(equipment) && load < LIGHT_LOAD_KG ? LIGHT_STEP_KG : STEP_KG[equipment];

const roundToHundredth = (value: number) => Math.round(value * 100) / 100;

export const suggestNextLoadKg = ({
  previousSets,
  targetRepsMax,
  equipment,
  targetLoadKg,
  loadMode,
}: ProgressionInput): number | null => {
  const workingSets = previousSets.filter((set) => set.kind === "working");

  if (loadMode === "fixed" || workingSets.length === 0) {
    return targetLoadKg;
  }

  const topLoad = Math.max(...workingSets.map((set) => set.load));

  const toppedOut = workingSets.every((set) => set.load === topLoad && set.reps >= targetRepsMax);

  return toppedOut
    ? Math.min(MAX_LOAD_KG, roundToHundredth(topLoad + stepFor(equipment ?? "other", topLoad)))
    : topLoad;
};

export const reduceSetsForRecovery = (targetSets: number): number =>
  Math.max(1, targetSets - Math.round(targetSets * RECOVERY_REDUCTION));
