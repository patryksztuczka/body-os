import type { CircumferenceSummary, WeightTrendPoint } from "@body-os/domain/body/body-and-labs";
import type { BodySite, Circumference } from "@body-os/domain/body/circumference";
import { Day } from "@body-os/domain/body/day";
import { DateTime, Option } from "effect";

import { m } from "../../paraglide/messages.js";
import type { AreaTrendPoint, AreaTrendTick } from "../../shared/charts/index.ts";
import { formatDecimal, formatSignedDecimal } from "../../shared/decimal.ts";
import { BODY_SITES, bodySiteLabel } from "./labels.ts";

const MS_PER_DAY = 86_400_000;

const WEIGHT_WINDOW_DAYS = 30;

const MONTHS_SHORT = [
  "sty",
  "lut",
  "mar",
  "kwi",
  "maj",
  "cze",
  "lip",
  "sie",
  "wrz",
  "paź",
  "lis",
  "gru",
] as const;

const MONTHS_GENITIVE = [
  "stycznia",
  "lutego",
  "marca",
  "kwietnia",
  "maja",
  "czerwca",
  "lipca",
  "sierpnia",
  "września",
  "października",
  "listopada",
  "grudnia",
] as const;

const parseParts = (day: Day) => {
  const [y, mo, d] = day.split("-").map(Number);

  return { year: y ?? 2026, month: mo ?? 1, date: d ?? 1 };
};

export const dayToMs = (day: Day): number => {
  const { year, month, date } = parseParts(day);

  return Date.UTC(year, month - 1, date);
};

export const shiftBodyDay = (day: Day, deltaDays: number): Day =>
  Day.make(
    DateTime.makeUnsafe(dayToMs(day)).pipe(
      DateTime.add({ days: deltaDays }),
      DateTime.formatIsoDateUtc,
    ),
  );

export const formatFullDay = (day: Day): string => {
  const { month, date } = parseParts(day);

  return `${String(date)} ${MONTHS_GENITIVE[month - 1] ?? ""}`;
};

export const formatMonthGenitive = (day: Day): string => {
  const { month } = parseParts(day);

  return MONTHS_GENITIVE[month - 1] ?? "";
};

export const formatRelativeDay = (day: Day, today: Day): string => {
  if (day === today) return m.body_sheet_today().toLowerCase();

  if (day === shiftBodyDay(today, -1)) return m.body_sheet_yesterday().toLowerCase();

  return formatFullDay(day);
};

export const formatCapitalizedRelativeDay = (day: Day, today: Day): string => {
  if (day === today) return m.body_sheet_today();

  if (day === shiftBodyDay(today, -1)) return m.body_sheet_yesterday();

  return formatFullDay(day);
};

export const localDayOfUtc = (utc: DateTime.Utc): Day => {
  const zoned = DateTime.setZone(utc, DateTime.zoneMakeLocal());

  return Day.make(DateTime.formatIsoDate(zoned));
};

export const localClockOfUtc = (utc: DateTime.Utc): string => {
  const zoned = DateTime.setZone(utc, DateTime.zoneMakeLocal());
  const hours = String(DateTime.getPart(zoned, "hour")).padStart(2, "0");
  const minutes = String(DateTime.getPart(zoned, "minute")).padStart(2, "0");

  return `${hours}:${minutes}`;
};

export const parseClockInput = (
  text: string,
): Option.Option<{ readonly hours: number; readonly minutes: number }> => {
  const match = /^(\d{1,2}):(\d{2})$/.exec(text.trim());

  if (match === null) return Option.none();

  const hours = Number(match[1]);
  const minutes = Number(match[2]);

  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return Option.none();

  return Option.some({ hours, minutes });
};

export const localDayAndClockToUtc = (day: Day, hours: number, minutes: number): DateTime.Utc => {
  const { year, month, date } = parseParts(day);

  return DateTime.makeZonedUnsafe(
    { year, month, day: date, hour: hours, minute: minutes, second: 0, millisecond: 0 },
    { timeZone: DateTime.zoneMakeLocal() },
  ).pipe(DateTime.toUtc);
};

export const formatSignedCm = (delta: number): string => {
  const rounded = Math.round(delta * 10) / 10;

  if (rounded === 0) return m.body_circumferences_no_change();

  return m.body_cm({ value: formatSignedDecimal(rounded, 1) });
};

export const pluralSaveSitesLabel = (count: number): string => {
  if (count <= 0) return m.body_circumferences_sheet_save_empty();

  if (count === 1) return m.body_circumferences_sheet_save_one();

  if (count >= 2 && count <= 4) return m.body_circumferences_sheet_save_few({ count });

  return m.body_circumferences_sheet_save_many({ count });
};

export const pluralOtherSitesLabel = (site: BodySite, otherCount: number): string => {
  if (otherCount <= 0) {
    return m.body_history_only_site({ site: bodySiteLabel[site]().toLowerCase() });
  }

  if (otherCount === 1) return m.body_history_and_other_one();

  if (otherCount >= 2 && otherCount <= 4) {
    return m.body_history_and_other_few({ count: otherCount });
  }

  return m.body_history_and_other_many({ count: otherCount });
};

export type WeightChartData = {
  readonly points: ReadonlyArray<AreaTrendPoint>;
  readonly ticks: ReadonlyArray<AreaTrendTick>;
  readonly lowestKg: number;
  readonly highestKg: number;
};

export const buildWeightChartData = (
  weightTrend: ReadonlyArray<WeightTrendPoint>,
): Option.Option<WeightChartData> => {
  if (weightTrend.length < 2) return Option.none();

  const ordered = [...weightTrend].sort(
    (left, right) =>
      DateTime.toEpochMillis(left.weighIn.takenAt) - DateTime.toEpochMillis(right.weighIn.takenAt),
  );

  const last = ordered.at(-1);

  if (last === undefined) return Option.none();

  const lastMs = DateTime.toEpochMillis(last.weighIn.takenAt);
  const cutoffMs = lastMs - WEIGHT_WINDOW_DAYS * MS_PER_DAY;

  const windowed = ordered.filter(
    (point) => DateTime.toEpochMillis(point.weighIn.takenAt) >= cutoffMs,
  );

  const source = windowed.length >= 2 ? windowed : ordered;

  const points: ReadonlyArray<AreaTrendPoint> = source.map((point) => ({
    t: DateTime.toEpochMillis(point.weighIn.takenAt),
    value: point.trendKg,
    rawValue: point.weighIn.weightKg,
  }));

  const rawValues = source.flatMap((point) => [point.trendKg, point.weighIn.weightKg]);
  const lowestKg = Math.min(...rawValues);
  const highestKg = Math.max(...rawValues);

  const lastDay = localDayOfUtc(last.weighIn.takenAt);
  const firstPoint = source[0];
  const firstDay = firstPoint === undefined ? lastDay : localDayOfUtc(firstPoint.weighIn.takenAt);

  const tickDays: Array<Day> = [];

  for (let offset = 0; offset <= WEIGHT_WINDOW_DAYS; offset += 7) {
    const candidate = shiftBodyDay(lastDay, -offset);

    if (offset > 0 && candidate < firstDay) break;

    tickDays.push(candidate);
  }

  tickDays.reverse();

  let previousMonth: number | undefined;

  const ticks: ReadonlyArray<AreaTrendTick> = tickDays.map((day, index) => {
    const isLast = index === tickDays.length - 1;
    const { month, date } = parseParts(day);
    const showMonth = isLast || previousMonth === undefined || previousMonth !== month;

    previousMonth = month;

    return {
      t: isLast ? lastMs : dayToMs(day),
      label: showMonth ? `${String(date)} ${MONTHS_SHORT[month - 1] ?? ""}` : String(date),
      emphasized: isLast,
    };
  });

  return Option.some({ points, ticks, lowestKg, highestKg });
};

export type CircumferenceSiteRow = {
  readonly site: BodySite;
  readonly latest: Circumference | undefined;
  readonly delta: number | null;
  readonly datedLabel: string;
};

export type CircumferenceCardData = {
  readonly latestDay: Day | undefined;
  readonly sites: ReadonlyArray<CircumferenceSiteRow>;
};

export const buildCircumferenceCardData = (
  summary: CircumferenceSummary,
): CircumferenceCardData => {
  const bySite = new Map<BodySite, Array<Circumference>>();

  for (const item of summary.history) {
    const bucket = bySite.get(item.site);

    if (bucket === undefined) {
      bySite.set(item.site, [item]);
    } else {
      bucket.push(item);
    }
  }

  for (const latest of summary.latest) {
    const bucket = bySite.get(latest.site);

    if (bucket === undefined) {
      bySite.set(latest.site, [latest]);
    } else if (!bucket.some((item) => item.day === latest.day)) {
      bucket.push(latest);
    }
  }

  let latestDay: Day | undefined;

  for (const [, list] of bySite) {
    list.sort((left, right) => (left.day < right.day ? -1 : left.day > right.day ? 1 : 0));
    const newest = list.at(-1);

    if (newest !== undefined && (latestDay === undefined || newest.day > latestDay)) {
      latestDay = newest.day;
    }
  }

  const sites: ReadonlyArray<CircumferenceSiteRow> = BODY_SITES.map((site) => {
    const list = bySite.get(site) ?? [];
    const latest = list.at(-1);
    const previous = list.length >= 2 ? list.at(-2) : undefined;

    const delta =
      latest !== undefined && previous !== undefined
        ? Math.round((latest.centimetres - previous.centimetres) * 10) / 10
        : null;

    const baseName = bodySiteLabel[site]();

    const datedLabel =
      latest !== undefined && latestDay !== undefined && latest.day !== latestDay
        ? m.body_circumferences_site_dated({ site: baseName, date: formatFullDay(latest.day) })
        : baseName;

    return { site, latest, delta, datedLabel };
  });

  return { latestDay, sites };
};

export type CircumferenceLogEntry = {
  readonly day: Day;
  readonly centimetres: number;
  readonly delta: number | null;
  readonly otherSitesCount: number;
};

export type CircumferenceSiteHistory = {
  readonly entries: ReadonlyArray<CircumferenceLogEntry>;
  readonly chartPoints: ReadonlyArray<AreaTrendPoint>;
  readonly chartTicks: ReadonlyArray<AreaTrendTick>;
  readonly latest: Circumference | undefined;
  readonly first: Circumference | undefined;
  readonly totalChange: number | null;
};

export const buildCircumferenceSiteHistory = (
  history: ReadonlyArray<Circumference>,
  site: BodySite,
): CircumferenceSiteHistory => {
  const sitesByDay = new Map<Day, Set<BodySite>>();

  for (const item of history) {
    const set = sitesByDay.get(item.day);

    if (set === undefined) {
      sitesByDay.set(item.day, new Set([item.site]));
    } else {
      set.add(item.site);
    }
  }

  const forSite = [...history.filter((item) => item.site === site)].sort((left, right) =>
    left.day < right.day ? -1 : left.day > right.day ? 1 : 0,
  );

  const ascendingEntries: Array<CircumferenceLogEntry> = forSite.map((item, index) => {
    const previous = index > 0 ? forSite[index - 1] : undefined;

    const delta =
      previous === undefined
        ? null
        : Math.round((item.centimetres - previous.centimetres) * 10) / 10;

    const daySites = sitesByDay.get(item.day);
    const otherSitesCount = daySites === undefined ? 0 : Math.max(0, daySites.size - 1);

    return {
      day: item.day,
      centimetres: item.centimetres,
      delta,
      otherSitesCount,
    };
  });

  const chartPoints: ReadonlyArray<AreaTrendPoint> = forSite.map((item) => ({
    t: dayToMs(item.day),
    value: item.centimetres,
  }));

  const first = forSite[0];
  const latest = forSite.at(-1);

  const chartTicks: Array<AreaTrendTick> = [];

  if (first !== undefined && latest !== undefined) {
    const startParts = parseParts(first.day);
    const endParts = parseParts(latest.day);
    let year = startParts.year;
    let month = startParts.month;

    while (year < endParts.year || (year === endParts.year && month <= endParts.month)) {
      const monthStartMs = Date.UTC(year, month - 1, 1);
      const isLast = year === endParts.year && month === endParts.month;

      chartTicks.push({
        t: Math.max(dayToMs(first.day), monthStartMs),
        label: MONTHS_SHORT[month - 1] ?? "",
        emphasized: isLast,
      });

      month += 1;

      if (month > 12) {
        month = 1;
        year += 1;
      }
    }
  }

  const totalChange =
    first !== undefined && latest !== undefined && forSite.length >= 2
      ? Math.round((latest.centimetres - first.centimetres) * 10) / 10
      : null;

  return {
    entries: [...ascendingEntries].reverse(),
    chartPoints,
    chartTicks,
    latest,
    first,
    totalChange,
  };
};

export const formatWeightTick = (value: number): string =>
  Number.isInteger(value) ? String(value) : formatDecimal(value, 1);
