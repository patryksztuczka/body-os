import type { Day } from "@body-os/domain/telemetry/day";
import type { MuscleGroup } from "@body-os/domain/training/exercise";
import { DateTime } from "effect";

import { m } from "../../paraglide/messages.js";
import { formatDecimal } from "../../shared/decimal.ts";

const muscleGroupLabels: Record<MuscleGroup, () => string> = {
  chest: m.training_muscle_chest,
  back: m.training_muscle_back,
  shoulders: m.training_muscle_shoulders,
  biceps: m.training_muscle_biceps,
  triceps: m.training_muscle_triceps,
  forearms: m.training_muscle_forearms,
  core: m.training_muscle_core,
  quadriceps: m.training_muscle_quadriceps,
  hamstrings: m.training_muscle_hamstrings,
  glutes: m.training_muscle_glutes,
  calves: m.training_muscle_calves,
};

export const muscleGroupLabel = (group: MuscleGroup): string => muscleGroupLabels[group]();

export const workingSetsText = (workingSets: number): string =>
  formatDecimal(workingSets, Number.isInteger(workingSets) ? 0 : 1);

const LOCALE = "pl-PL";

export const dayLabel = (day: Day): string =>
  DateTime.format(DateTime.makeUnsafe(`${day}T12:00:00.000Z`), {
    locale: LOCALE,
    day: "numeric",
    month: "short",
  });

export const weekdayLabel = (day: Day): string =>
  DateTime.format(DateTime.makeUnsafe(`${day}T12:00:00.000Z`), {
    locale: LOCALE,
    weekday: "short",
    day: "numeric",
    month: "short",
  });
