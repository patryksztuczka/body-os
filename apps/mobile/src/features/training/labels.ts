import type { Day } from "@body-os/domain/telemetry/day";
import type { Equipment, Exercise, MuscleGroup } from "@body-os/domain/training/exercise";
import type { LoggedSet } from "@body-os/domain/training/set";
import type { StrengthSession } from "@body-os/domain/training/strength-session";
import type { Template, TemplateExercise } from "@body-os/domain/training/template";
import type { NewExerciseWatchAlias } from "@body-os/domain/training/watch-alias";
import { DateTime, Duration, Option } from "effect";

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

const folded = (name: string) => name.trim().toLowerCase();

export const exerciseCaption = ({
  name,
  englishName,
  primaryMuscleGroup,
  equipment,
}: Exercise): string =>
  [
    ...(englishName === null || folded(englishName) === folded(name) ? [] : [englishName]),
    muscleGroupLabel(primaryMuscleGroup),
    ...(equipment === null ? [] : [equipmentLabel(equipment)]),
  ].join(" · ");

export const exerciseNameOf = (exercise: Option.Option<Exercise>): string =>
  Option.match(exercise, { onNone: m.training_exercise_unknown, onSome: ({ name }) => name });

export type WatchName = Pick<NewExerciseWatchAlias, "garminCategory" | "garminExerciseName">;

const readableCode = (code: string) =>
  code
    .split("_")
    .filter((word) => word !== "")
    .map((word) => `${word.slice(0, 1).toUpperCase()}${word.slice(1).toLowerCase()}`)
    .join(" ");

export const watchNameText = (
  { garminCategory, garminExerciseName }: WatchName,
  catalog: ReadonlyArray<Exercise>,
): string => {
  if (garminExerciseName === null) return readableCode(garminCategory);

  const known = catalog.find(
    (exercise) =>
      exercise.builtIn &&
      exercise.garminCategory === garminCategory &&
      exercise.garminExerciseName === garminExerciseName,
  );

  return known?.name ?? readableCode(garminExerciseName);
};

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

export const performedText = ({ kind, load, reps }: LoggedSet): string => {
  const set = `${decimalText(load)} × ${reps}`;

  return kind === "warmUp" ? m.training_set_warm_up_text({ set }) : set;
};

export const setText = (set: LoggedSet): string =>
  set.rir === null ? performedText(set) : `${performedText(set)} @ ${decimalText(set.rir)}`;

export const plannedLoadText = (loadKg: number, bodyweight: boolean): string => {
  const load = decimalText(loadKg);

  if (!bodyweight) return m.training_kg({ load });

  return loadKg === 0 ? m.training_equipment_bodyweight() : m.training_load_added({ load });
};

export const sessionTitle = (
  { titleSnapshot, templateId }: StrengthSession,
  templates: ReadonlyArray<Template>,
): string =>
  titleSnapshot ??
  templates.find((template) => template.id === templateId)?.name ??
  m.training_session_untitled();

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

export const setCountText = (count: number): string =>
  plural(count, {
    one: m.training_sets_one,
    few: m.training_sets_few,
    many: m.training_sets_many,
  });

export const draftIssuesLabel = (count: number): string =>
  plural(count, {
    one: m.training_draft_to_check_one,
    few: m.training_draft_to_check_many,
    many: m.training_draft_to_check_many,
  });

export const workingSetsOf = (session: StrengthSession): number =>
  session.exercises.reduce(
    (sum, exercise) => sum + exercise.sets.filter((set) => set.kind === "working").length,
    0,
  );

const SECONDS_PER_MINUTE = 60;

const MINUTES_PER_HOUR = 60;

const twoDigits = (value: number) => String(value).padStart(2, "0");

export const clockText = (totalSeconds: number): string => {
  const minutes = Math.floor(totalSeconds / SECONDS_PER_MINUTE);
  const hours = Math.floor(minutes / MINUTES_PER_HOUR);

  return [
    ...(hours === 0 ? [] : [hours]),
    minutes % MINUTES_PER_HOUR,
    totalSeconds % SECONDS_PER_MINUTE,
  ]
    .map(twoDigits)
    .join(":");
};

export const durationText = (duration: Duration.Duration): string => {
  const total = Math.round(Duration.toMinutes(duration));
  const hours = Math.floor(total / MINUTES_PER_HOUR);
  const minutes = total % MINUTES_PER_HOUR;

  return hours === 0
    ? m.training_minutes({ minutes })
    : m.training_hours_minutes({ hours, minutes });
};

export const setsSummary = (
  sets: ReadonlyArray<{
    readonly load: string;
    readonly reps: string;
    readonly warmUp: boolean;
  }>,
): string => {
  const working = sets.filter(({ warmUp }) => !warmUp);
  const shown = working.length === 0 ? sets : working;
  const loads = new Set(shown.map(({ load }) => load.trim()));
  const orDash = (text: string) => text.trim() || "–";
  const reps = shown.map((set) => orDash(set.reps));

  const performed =
    loads.size === 1
      ? `${m.training_kg({ load: orDash(shown[0]?.load ?? "") })} × ${reps.join(", ")}`
      : shown.map((set) => `${orDash(set.load)} × ${orDash(set.reps)}`).join(", ");

  return `${setCountText(shown.length)} · ${performed}`;
};
