import { dailyCockpit } from "@body-os/client-runtime/diagnostics";
import { biomarkerSeries } from "@body-os/client-runtime/telemetry";
import type { DailyCockpit } from "@body-os/domain/diagnostics/daily-cockpit";
import type { Day } from "@body-os/domain/telemetry/day";
import { useAtomRefresh, useAtomValue } from "@effect/atom-react";
import { useNavigation } from "@react-navigation/native";
import { DateTime } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import { View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { dayOf, localNow } from "../../../shared/local-now.ts";
import { QuietButton } from "../../../shared/ui/buttons.tsx";
import { HeroCard } from "../../../shared/ui/card.tsx";
import { DayStrip } from "../../../shared/ui/day-strip.tsx";
import { useHazeShift } from "../../../shared/ui/haze-shift.tsx";
import { Tile } from "../../../shared/ui/tile.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import { AdherencePrompt, resultFailureOf } from "../../diagnostics/index.ts";
import type { DiagnosticsFailure } from "../../diagnostics/index.ts";
import { lastSevenDays } from "../calendar.ts";
import { greetingAt } from "../greeting.ts";
import { SERIES_LOOKBACK_DAYS, shiftCalendarDay } from "../metric-series.ts";
import { HeroStatusCard } from "./hero-status-card.tsx";
import { MetricsNormCard } from "./metrics-norm-card.tsx";
import { ExperimentSkeleton, HeroSkeleton } from "./today-skeleton.tsx";

const PERCENT = 100;

const completenessByDay = (strip: AsyncResult.AsyncResult<DailyCockpit, unknown>) =>
  new Map(
    AsyncResult.match(strip, {
      onInitial: () => [],
      onFailure: () => [],
      onSuccess: ({ value }) => value.dayStrip.map((status) => [status.day, status.completeness]),
    }),
  );

const recoveryDropped = (cockpit: DailyCockpit) =>
  (cockpit.dayStrip.at(-1)?.hasTelemetry ?? false) && cockpit.overallSeverity !== "ok";

const STALE_OPACITY = 0.6;

const HeroUnavailable = ({
  dayLabel,
  reason,
  onRetry,
}: {
  readonly dayLabel: string;
  readonly reason: string;
  readonly onRetry: () => void;
}) => (
  <HeroCard testID="today-hero">
    <View className="flex-row items-center gap-4">
      <Tile>
        <Typography variant="title" numeric>
          {m.today_fact_missing()}
        </Typography>
      </Tile>
      <View className="flex-1 gap-1">
        <Typography variant="caption" testID="today-hero-date">
          {dayLabel}
        </Typography>
        <Typography variant="title">{m.today_unavailable_title()}</Typography>
      </View>
    </View>
    <Typography variant="body">{m.today_unavailable_body({ reason })}</Typography>
    <View className="flex-row">
      <QuietButton label={m.today_retry()} onPress={onRetry} testID="today-retry" />
    </View>
  </HeroCard>
);

type ShownCockpit = {
  readonly cockpit: DailyCockpit | undefined;
  readonly stale: boolean;
};

const shownOf = (
  picked: AsyncResult.AsyncResult<DailyCockpit, DiagnosticsFailure>,
  previous: AsyncResult.AsyncResult<DailyCockpit, DiagnosticsFailure>,
): ShownCockpit => {
  if (AsyncResult.isSuccess(picked)) return { cockpit: picked.value, stale: false };

  return AsyncResult.isInitial(picked) && AsyncResult.isSuccess(previous)
    ? { cockpit: previous.value, stale: true }
    : { cockpit: undefined, stale: false };
};

const Stale = ({
  stale,
  testID,
  children,
}: {
  readonly stale: boolean;
  readonly testID: string;
  readonly children: ReactNode;
}) => (
  <View
    className="gap-3"
    style={{ opacity: stale ? STALE_OPACITY : 1 }}
    pointerEvents={stale ? "none" : "auto"}
    aria-busy={stale}
    testID={testID}
  >
    {children}
  </View>
);

export const TodayScreen = () => {
  const navigation = useNavigation();
  const [now] = useState(localNow);
  const days = lastSevenDays(now);
  const today = dayOf(now);
  const [selected, setSelected] = useState(today);
  const [previous, setPrevious] = useState(today);
  const labelOf = (key: Day) => days.find((day) => day.key === key)?.longLabel ?? "";
  const dayLabel = labelOf(selected);
  const strip = useAtomValue(dailyCockpit(today));
  const cockpit = useAtomValue(dailyCockpit(selected));
  const before = useAtomValue(dailyCockpit(previous));
  const retry = useAtomRefresh(dailyCockpit(selected));

  const seriesRange = useMemo(
    () => ({ from: shiftCalendarDay(selected, -SERIES_LOOKBACK_DAYS), to: selected }),
    [selected],
  );

  const seriesResult = useAtomValue(biomarkerSeries(seriesRange));
  const series = AsyncResult.isSuccess(seriesResult) ? seriesResult.value : undefined;
  const completeness = completenessByDay(strip);
  const { cockpit: visible, stale } = shownOf(cockpit, before);
  const failure = resultFailureOf(cockpit);
  const loading = visible === undefined && failure === undefined;

  useHazeShift(visible !== undefined && recoveryDropped(visible) ? "mist" : undefined);

  return (
    <View className="gap-4" testID="today-screen">
      <Typography variant="display" accessibilityRole="header" className="pr-14">
        {greetingAt(DateTime.getPart(now, "hour"))}
      </Typography>
      <DayStrip
        days={days.map((day) => {
          const share = completeness.get(day.key) ?? 0;

          return {
            key: day.key,
            weekday: day.weekday,
            dayOfMonth: day.dayOfMonth,
            label: m.today_day_label({
              date: day.longLabel,
              percent: Math.round(share * PERCENT),
            }),
            completeness: share,
          };
        })}
        selected={selected}
        onSelect={(key) => {
          const picked = days.find((day) => day.key === key);

          if (picked === undefined) return;

          if (AsyncResult.isSuccess(cockpit)) setPrevious(selected);

          setSelected(picked.key);
        }}
        testID="today-day"
      />
      {visible === undefined ? undefined : (
        <Stale stale={stale} testID="today-hero-frame">
          <HeroStatusCard cockpit={visible} dayLabel={labelOf(visible.day)} />
          <MetricsNormCard
            evidence={visible.evidence}
            series={series}
            selectedDay={visible.day}
            onOpenMetric={(signal) =>
              navigation.navigate("MetricHistory", { signal, day: visible.day })
            }
          />
        </Stale>
      )}
      {loading ? <HeroSkeleton dayLabel={dayLabel} /> : undefined}
      {visible === undefined && failure !== undefined ? (
        <HeroUnavailable dayLabel={dayLabel} reason={failure} onRetry={retry} />
      ) : undefined}
      {loading ? <ExperimentSkeleton /> : undefined}
      {visible === undefined || visible.experiments.length === 0 ? undefined : (
        <Stale stale={stale} testID="today-experiments">
          {visible.experiments.map((entry) => (
            <AdherencePrompt
              key={entry.experiment.id}
              entry={entry}
              day={visible.day}
              testID={`today-experiment-${entry.experiment.id}`}
            />
          ))}
        </Stale>
      )}
    </View>
  );
};
