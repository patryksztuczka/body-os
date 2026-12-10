import type { Day } from "@body-os/domain/telemetry/day";
import type { Equipment, Exercise, MuscleGroup } from "@body-os/domain/training/exercise";
import type { LoggedSet } from "@body-os/domain/training/set";
import type { StrengthSession } from "@body-os/domain/training/strength-session";
import type { Template, TemplateExercise } from "@body-os/domain/training/template";
import { DateTime, Option } from "effect";

import { m } from "../../paraglide/messages.js";
import { decimalText, formatDecimal } from "../../shared/decimal.ts";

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

const equipmentLabels: Record<Equipment, () => string> = {
  barbell: m.training_equipment_barbell,
  dumbbell: m.training_equipment_dumbbell,
  machine: m.training_equipment_machine,
  cable: m.training_equipment_cable,
  bodyweight: m.training_equipment_bodyweight,
  kettlebell: m.training_equipment_kettlebell,
  other: m.training_equipment_other,
};

export const equipmentLabel = (equipment: Equipment): string => equipmentLabels[equipment]();

export const exerciseCaption = ({ englishName, primaryMuscleGroup, equipment }: Exercise): string =>
  [
    ...(englishName === null ? [] : [englishName]),
    muscleGroupLabel(primaryMuscleGroup),
    ...(equipment === null ? [] : [equipmentLabel(equipment)]),
  ].join(" · ");

export const exerciseNameOf = (exercise: Option.Option<Exercise>): string =>
  Option.match(exercise, { onNone: m.training_exercise_unknown, onSome: ({ name }) => name });

const FEW = new Set([2, 3, 4]);

const TEENS = new Set([12, 13, 14]);

export const plural = (
  count: number,
  forms: {
    readonly one: (count: { readonly count: number }) => string;
    readonly few: (count: { readonly count: number }) => string;
    readonly many: (count: { readonly count: number }) => string;
  },
): string => {
  if (count === 1) return forms.one({ count });

  return FEW.has(count % 10) && !TEENS.has(count % 100)
    ? forms.few({ count })
    : forms.many({ count });
};

export const repsText = ({
  targetRepsMin,
  targetRepsMax,
}: Pick<TemplateExercise, "targetRepsMin" | "targetRepsMax">): string =>
  targetRepsMin === targetRepsMax ? String(targetRepsMin) : `${targetRepsMin}–${targetRepsMax}`;

export const setText = ({ load, reps, rir }: LoggedSet): string =>
  rir === null
    ? `${decimalText(load)} × ${reps}`
    : `${decimalText(load)} × ${reps} @ ${decimalText(rir)}`;

export const sessionTitle = (
  { titleSnapshot, templateId }: StrengthSession,
  templates: ReadonlyArray<Template>,
): string =>
  titleSnapshot ??
  templates.find((template) => template.id === templateId)?.name ??
  m.training_session_ad_hoc();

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
