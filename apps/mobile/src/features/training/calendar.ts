import { Day } from "@body-os/domain/telemetry/day";
import type { Activity } from "@body-os/domain/telemetry/telemetry";
import type { PlannedWorkout } from "@body-os/domain/training/planned-workout";
import type { StrengthSession } from "@body-os/domain/training/strength-session";
import type { TrainingLoad } from "@body-os/domain/training/training-load";
import { Array as Arr, DateTime, Order } from "effect";

const LOCALE = "pl-PL";

const DAYS_PER_WEEK = 7;

const noonOf = (day: Day) => DateTime.makeUnsafe(`${day}T12:00:00.000Z`);

const dayOfMoment = (moment: DateTime.Utc) => Day.make(DateTime.formatIsoDateUtc(moment));

const formatted = (day: Day, options: Intl.DateTimeFormatOptions) =>
  DateTime.format(noonOf(day), { locale: LOCALE, timeZone: "UTC", ...options });

const capitalised = (text: string) => text.charAt(0).toLocaleUpperCase(LOCALE) + text.slice(1);

export const shiftDay = (day: Day, days: number): Day =>
  dayOfMoment(DateTime.add(noonOf(day), { days }));

export const shiftMonth = (day: Day, months: number): Day =>
  dayOfMoment(DateTime.add(noonOf(day), { months }));

export const dayNumber = (day: Day): number => DateTime.getPartUtc(noonOf(day), "day");

export const epochOf = (day: Day): number => DateTime.toEpochMillis(noonOf(day));

export const weekStartOf = (day: Day): Day =>
  shiftDay(day, -((DateTime.getPartUtc(noonOf(day), "weekDay") + 6) % DAYS_PER_WEEK));

export const weekOf = (day: Day): ReadonlyArray<Day> => {
  const start = weekStartOf(day);

  return Arr.makeBy(DAYS_PER_WEEK, (index) => shiftDay(start, index));
};

export const isSameMonth = (left: Day, right: Day) => left.slice(0, 7) === right.slice(0, 7);

export const monthOf = (day: Day): ReadonlyArray<ReadonlyArray<Day>> => {
  const first = Day.make(`${day.slice(0, 7)}-01`);
  const weeks: Array<ReadonlyArray<Day>> = [];
  let start = weekStartOf(first);

  while (start <= first || isSameMonth(start, day)) {
    weeks.push(weekOf(start));
    start = shiftDay(start, DAYS_PER_WEEK);
  }

  return weeks;
};

export const monthRangeOf = (day: Day) => {
  const days = monthOf(day).flat();

  return { from: days[0] ?? day, to: days.at(-1) ?? day };
};

const SHORT_WEEKDAYS = ["nd", "pn", "wt", "śr", "cz", "pt", "so"] as const;

export const weekdayInitials = (day: Day): string => formatted(day, { weekday: "short" });

export const weekdayShort = (day: Day): string =>
  SHORT_WEEKDAYS[DateTime.getPartUtc(noonOf(day), "weekDay")] ?? "";

const byDraftNewestFirst = Order.combineAll<StrengthSession>([
  Order.flip(Order.mapInput(Order.String, ({ day }: StrengthSession) => day)),
  Order.flip(
    Order.mapInput(Order.Number, ({ loggedAt }: StrengthSession) =>
      DateTime.toEpochMillis(loggedAt),
    ),
  ),
  Order.flip(Order.mapInput(Order.String, ({ id }: StrengthSession) => id)),
]);

export const sortDraftsNewestFirst = (
  drafts: ReadonlyArray<StrengthSession>,
): ReadonlyArray<StrengthSession> => Arr.sort(drafts, byDraftNewestFirst);

export const longDayLabel = (day: Day): string =>
  capitalised(formatted(day, { weekday: "long", day: "numeric", month: "long" }));

export const monthTitle = (day: Day): string =>
  capitalised(formatted(day, { month: "long", year: "numeric" }));

export type DayMark = "confirmed" | "draft" | "synced" | "waiting" | "activity";

type Marked = {
  readonly planned: ReadonlyArray<PlannedWorkout>;
  readonly load: TrainingLoad | undefined;
  readonly drafts: ReadonlyArray<StrengthSession>;
  readonly activities: ReadonlyArray<Activity>;
};

const plannedMark = ({ status, syncStatus }: PlannedWorkout): DayMark | undefined => {
  if (status === "skipped") return undefined;

  if (status === "completed") return "confirmed";

  return syncStatus === "synced" ? "synced" : "waiting";
};

export const dayMarksOf = ({
  planned,
  load,
  drafts,
  activities,
}: Marked): ReadonlyMap<Day, ReadonlySet<DayMark>> => {
  const marks = new Map<Day, Set<DayMark>>();

  const add = (day: Day, mark: DayMark | undefined) => {
    if (mark === undefined) return;

    marks.set(day, (marks.get(day) ?? new Set<DayMark>()).add(mark));
  };

  for (const { day } of load?.recentSessions ?? []) add(day, "confirmed");

  for (const { points } of load?.e1rmProgression ?? []) {
    for (const { day } of points) add(day, "confirmed");
  }

  for (const { day } of drafts) add(day, "draft");

  for (const workout of planned) add(workout.day, plannedMark(workout));

  for (const { day } of activities) add(day, "activity");

  return marks;
};
