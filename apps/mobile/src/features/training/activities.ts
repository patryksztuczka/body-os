import type { Day } from "@body-os/domain/telemetry/day";
import type { Activity } from "@body-os/domain/telemetry/telemetry";
import { Array as Arr, DateTime, Duration, Order } from "effect";

import { m } from "../../paraglide/messages.js";
import { formatDecimal, formatWhole } from "../../shared/decimal.ts";
import type { IconName } from "../../shared/ui/icon.tsx";
import { palette } from "../../shared/ui/palette.ts";
import { durationText, plural } from "./labels.ts";

const STRENGTH_TRAINING = "strength_training";

const METRES_PER_KILOMETRE = 1000;

const SECONDS_PER_MINUTE = 60;

const SECONDS_PER_HOUR = 3600;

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

type ActivityKind = "run" | "walk" | "ride" | "swim" | "other";

const kindsByType: ReadonlyMap<string, ActivityKind> = new Map([
  ["running", "run"],
  ["treadmill_running", "run"],
  ["trail_running", "run"],
  ["walking", "walk"],
  ["hiking", "walk"],
  ["cycling", "ride"],
  ["indoor_cycling", "ride"],
  ["mountain_biking", "ride"],
  ["road_biking", "ride"],
  ["swimming", "swim"],
  ["lap_swimming", "swim"],
  ["open_water_swimming", "swim"],
]);

export const activityKind = ({ activityType }: Pick<Activity, "activityType">): ActivityKind =>
  kindsByType.get(activityType) ?? "other";

type ActivityLook = {
  readonly glyph: IconName;
  readonly colour: string;
};

const looks: Record<ActivityKind, ActivityLook> = {
  run: { glyph: "run", colour: palette.activityRun },
  walk: { glyph: "walk", colour: palette.activityWalk },
  ride: { glyph: "ride", colour: palette.activityRide },
  swim: { glyph: "swim", colour: palette.activitySwim },
  other: { glyph: "activity", colour: palette.activityOther },
};

export const activityLook = (activity: Pick<Activity, "activityType">): ActivityLook =>
  looks[activityKind(activity)];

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

const secondsText = (seconds: number) => durationText(Duration.seconds(seconds));

export const activityTimeText = (activity: Activity, zone: DateTime.TimeZone): string => {
  const start = clockOf(activity.startedAt, zone);

  return activity.durationSeconds === null
    ? start
    : `${start} · ${secondsText(activity.durationSeconds)}`;
};

export const distanceText = (metres: number): string =>
  metres < METRES_PER_KILOMETRE
    ? m.training_activity_m({ distance: String(Math.round(metres)) })
    : m.training_activity_km({ distance: formatDecimal(metres / METRES_PER_KILOMETRE, 1) });

export const paceText = (seconds: number, metres: number): string => {
  const perKilometre = Math.round(seconds / (metres / METRES_PER_KILOMETRE));
  const minutes = Math.floor(perKilometre / SECONDS_PER_MINUTE);

  return m.training_activity_pace({
    pace: `${minutes}:${twoDigits(perKilometre % SECONDS_PER_MINUTE)}`,
  });
};

export const speedText = (seconds: number, metres: number): string =>
  m.training_activity_speed({
    speed: formatDecimal(metres / METRES_PER_KILOMETRE / (seconds / SECONDS_PER_HOUR), 1),
  });

const bpmText = (bpm: number) => m.training_activity_bpm({ bpm: String(Math.round(bpm)) });

const positive = (value: number | null): number | null =>
  value !== null && value > 0 ? value : null;

const sumOf = (values: ReadonlyArray<number | null>): number | null => {
  const known = values.filter((value) => value !== null);

  return known.length === 0 ? null : known.reduce((sum, value) => sum + value, 0);
};

type DaySummary = {
  readonly count: number;
  readonly totalSeconds: number | null;
  readonly distanceMeters: number | null;
  readonly trainingLoad: number | null;
  readonly calories: number | null;
};

export const daySummaryOf = (activities: ReadonlyArray<Activity>): DaySummary => ({
  count: activities.length,
  totalSeconds: sumOf(activities.map(({ durationSeconds }) => durationSeconds)),
  distanceMeters: positive(sumOf(activities.map(({ distanceMeters }) => positive(distanceMeters)))),
  trainingLoad: sumOf(activities.map(({ trainingLoad }) => trainingLoad)),
  calories: sumOf(activities.map(({ calories }) => calories)),
});

export const movementTitle = ({ count, totalSeconds }: DaySummary): string => {
  const counted = plural(count, {
    one: m.training_movement_count_one,
    few: m.training_movement_count_few,
    many: m.training_movement_count_many,
  });

  return totalSeconds === null ? counted : `${counted} · ${secondsText(totalSeconds)}`;
};

type Fact<Key extends string> = {
  readonly key: Key;
  readonly value: string;
  readonly label: string;
};

const factOf = <Key extends string>(
  key: Key,
  value: number | null,
  text: (value: number) => string,
  label: () => string,
): ReadonlyArray<Fact<Key>> =>
  value === null ? [] : [{ key, value: text(value), label: label() }];

export const daySummaryFacts = (
  summary: DaySummary,
): ReadonlyArray<Fact<"distance" | "load" | "calories">> =>
  summary.count < 2
    ? []
    : [
        ...factOf(
          "distance",
          summary.distanceMeters,
          (metres) => formatDecimal(metres / METRES_PER_KILOMETRE, 1),
          m.training_activity_fact_km,
        ),
        ...factOf("load", summary.trainingLoad, formatWhole, m.training_activity_fact_load),
        ...factOf("calories", summary.calories, formatWhole, m.training_activity_fact_kcal),
      ];

type ActivityFigures = {
  readonly primary: string | undefined;
  readonly secondary: string | undefined;
};

const movementRate = (activity: Activity, metres: number): string | undefined => {
  const seconds = positive(activity.durationSeconds);

  if (seconds === null) return undefined;

  const kind = activityKind(activity);

  if (kind === "run" || kind === "walk") return paceText(seconds, metres);

  return kind === "ride" ? speedText(seconds, metres) : undefined;
};

export const activityFigures = (activity: Activity): ActivityFigures => {
  const metres = positive(activity.distanceMeters);

  const heartRate =
    activity.averageHeartRate === null ? undefined : bpmText(activity.averageHeartRate);

  if (metres === null) return { primary: heartRate, secondary: undefined };

  return { primary: distanceText(metres), secondary: movementRate(activity, metres) ?? heartRate };
};

const roundedText = (value: number) => String(Math.round(value));

export const activityDetails = (
  activity: Activity,
): ReadonlyArray<Fact<"heart-rate" | "load" | "calories" | "max-heart-rate" | "elevation">> => [
  ...factOf(
    "heart-rate",
    activity.averageHeartRate,
    roundedText,
    m.training_activity_fact_heart_rate,
  ),
  ...factOf("load", activity.trainingLoad, formatWhole, m.training_activity_fact_load),
  ...factOf("calories", activity.calories, formatWhole, m.training_activity_fact_kcal),
  ...factOf(
    "max-heart-rate",
    activity.maxHeartRate,
    roundedText,
    m.training_activity_fact_max_heart_rate,
  ),
  ...factOf(
    "elevation",
    activity.elevationGainMeters,
    (metres) => m.training_activity_m({ distance: roundedText(metres) }),
    m.training_activity_fact_elevation,
  ),
];

type HeartRateZone = {
  readonly zone: number;
  readonly seconds: number;
  readonly share: number;
  readonly colour: string;
};

export const heartRateZones = (activity: Activity): ReadonlyArray<HeartRateZone> => {
  const zones = [
    { zone: 1, seconds: activity.hrZone1Seconds ?? 0, colour: "#c5cbe6" },
    { zone: 2, seconds: activity.hrZone2Seconds ?? 0, colour: "#8a98dc" },
    { zone: 3, seconds: activity.hrZone3Seconds ?? 0, colour: palette.tintPrimary },
    { zone: 4, seconds: activity.hrZone4Seconds ?? 0, colour: palette.statusWatch },
    { zone: 5, seconds: activity.hrZone5Seconds ?? 0, colour: palette.statusAlert },
  ];

  const total = zones.reduce((sum, { seconds }) => sum + seconds, 0);

  return total <= 0 ? [] : zones.map((zone) => ({ ...zone, share: zone.seconds / total }));
};

export const heartRateZonesLabel = (zones: ReadonlyArray<HeartRateZone>): string =>
  m.training_activity_zones_label({
    zones: zones
      .map(({ zone, seconds }) =>
        m.training_activity_zone({ zone, duration: secondsText(seconds) }),
      )
      .join(", "),
  });
