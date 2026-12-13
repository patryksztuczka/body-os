import type { Day } from "@body-os/domain/telemetry/day";
import type { Activity } from "@body-os/domain/telemetry/telemetry";
import { Array as Arr, DateTime, Duration, Order } from "effect";

import { m } from "../../paraglide/messages.js";
import { formatDecimal } from "../../shared/decimal.ts";
import { durationText } from "./labels.ts";

const STRENGTH_TRAINING = "strength_training";

const METRES_PER_KILOMETRE = 1000;

const typeLabels: ReadonlyMap<string, () => string> = new Map([
  ["running", m.training_activity_type_running],
  ["treadmill_running", m.training_activity_type_treadmill_running],
  ["trail_running", m.training_activity_type_trail_running],
  ["walking", m.training_activity_type_walking],
  ["hiking", m.training_activity_type_hiking],
  ["cycling", m.training_activity_type_cycling],
  ["indoor_cycling", m.training_activity_type_indoor_cycling],
  ["mountain_biking", m.training_activity_type_mountain_biking],
  ["road_biking", m.training_activity_type_road_biking],
  ["swimming", m.training_activity_type_swimming],
  ["lap_swimming", m.training_activity_type_lap_swimming],
  ["open_water_swimming", m.training_activity_type_open_water_swimming],
  ["yoga", m.training_activity_type_yoga],
  ["pilates", m.training_activity_type_pilates],
  ["elliptical", m.training_activity_type_elliptical],
  ["indoor_rowing", m.training_activity_type_indoor_rowing],
  ["rowing", m.training_activity_type_rowing],
  ["stair_climbing", m.training_activity_type_stair_climbing],
  ["cardio", m.training_activity_type_cardio],
  ["indoor_cardio", m.training_activity_type_cardio],
  ["hiit", m.training_activity_type_hiit],
  ["tennis", m.training_activity_type_tennis],
  ["padel", m.training_activity_type_padel],
  ["other", m.training_activity_type_other],
]);

const byStart = Order.mapInput(DateTime.Order, ({ startedAt }: Activity) => startedAt);

const isStrengthActivity = ({ activityType }: Activity): boolean =>
  activityType === STRENGTH_TRAINING;

export const nonStrengthActivities = (
  activities: ReadonlyArray<Activity>,
): ReadonlyArray<Activity> => activities.filter((activity) => !isStrengthActivity(activity));

export const activitiesOfDay = (
  activities: ReadonlyArray<Activity>,
  day: Day,
): ReadonlyArray<Activity> =>
  Arr.sort(
    activities.filter((activity) => activity.day === day),
    byStart,
  );

const folded = (text: string) => text.trim().toLocaleLowerCase("pl-PL");

const blankToNull = (text: string | null) => (text === null || text.trim() === "" ? null : text);

export const activityTitle = ({ activityType, name }: Activity): string =>
  typeLabels.get(activityType)?.() ?? blankToNull(name)?.trim() ?? m.training_activity_generic();

export const activityCaption = (activity: Activity): string | undefined => {
  const name = blankToNull(activity.name);

  if (name === null) return undefined;

  return folded(name) === folded(activityTitle(activity)) ? undefined : name.trim();
};

const twoDigits = (value: number) => String(value).padStart(2, "0");

const clockOf = (moment: DateTime.Utc, zone: DateTime.TimeZone): string => {
  const zoned = DateTime.setZone(moment, zone);

  return `${twoDigits(DateTime.getPart(zoned, "hour"))}:${twoDigits(DateTime.getPart(zoned, "minute"))}`;
};

export const activityTimeText = (activity: Activity, zone: DateTime.TimeZone): string => {
  const start = clockOf(activity.startedAt, zone);

  return activity.durationSeconds === null
    ? start
    : `${start} · ${durationText(Duration.seconds(activity.durationSeconds))}`;
};

export const distanceText = (metres: number): string =>
  metres < METRES_PER_KILOMETRE
    ? m.training_activity_m({ distance: String(Math.round(metres)) })
    : m.training_activity_km({ distance: formatDecimal(metres / METRES_PER_KILOMETRE, 1) });

type ActivityFact = {
  readonly key: "distance" | "heart-rate" | "load" | "calories";
  readonly text: string;
};

export const activityFacts = ({
  distanceMeters,
  averageHeartRate,
  trainingLoad,
  calories,
}: Activity): ReadonlyArray<ActivityFact> => [
  ...(distanceMeters === null || distanceMeters <= 0
    ? []
    : [{ key: "distance" as const, text: distanceText(distanceMeters) }]),
  ...(averageHeartRate === null
    ? []
    : [
        {
          key: "heart-rate" as const,
          text: m.training_activity_heart_rate({ bpm: String(Math.round(averageHeartRate)) }),
        },
      ]),
  ...(trainingLoad === null
    ? []
    : [
        {
          key: "load" as const,
          text: m.training_activity_load({ load: String(Math.round(trainingLoad)) }),
        },
      ]),
  ...(calories === null
    ? []
    : [
        {
          key: "calories" as const,
          text: m.training_activity_calories({ kcal: String(Math.round(calories)) }),
        },
      ]),
];
