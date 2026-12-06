import { dailyCockpit } from "@body-os/client-runtime/diagnostics";
import type { DailyCockpit } from "@body-os/domain/diagnostics/daily-cockpit";
import { useAtomRefresh, useAtomValue } from "@effect/atom-react";
import { DateTime } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useState } from "react";
import { Linking, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { API_ORIGIN } from "../../../shared/app-config.ts";
import { dayOf, localNow } from "../../../shared/local-now.ts";
import { ActionPromptCard } from "../../../shared/ui/action-prompt-card.tsx";
import { QuietButton } from "../../../shared/ui/buttons.tsx";
import { HeroCard } from "../../../shared/ui/card.tsx";
import { DayStrip } from "../../../shared/ui/day-strip.tsx";
import { useHazeShift } from "../../../shared/ui/haze-shift.tsx";
import { Tile } from "../../../shared/ui/tile.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import { CheckInPrompt } from "../../context/index.ts";
import { AdherencePrompt, resultFailureOf } from "../../diagnostics/index.ts";
import { lastSevenDays } from "../calendar.ts";
import { greetingAt } from "../greeting.ts";
import { HeroStatusCard } from "./hero-status-card.tsx";

const PERCENT = 100;

const completenessByDay = (strip: AsyncResult.AsyncResult<DailyCockpit, unknown>) =>
  new Map(
    AsyncResult.match(strip, {
      onInitial: () => [],
      onFailure: () => [],
      onSuccess: ({ value }) => value.dayStrip.map((status) => [status.day, status.completeness]),
    }),
  );

const recoveryDropped = (cockpit: AsyncResult.AsyncResult<DailyCockpit, unknown>) =>
  AsyncResult.match(cockpit, {
    onInitial: () => false,
    onFailure: () => false,
    onSuccess: ({ value }) =>
      (value.dayStrip.at(-1)?.hasTelemetry ?? false) && value.overallSeverity !== "ok",
  });

const HeroPlaceholder = ({
  dayLabel,
  title,
  body,
  onRetry,
}: {
  readonly dayLabel: string;
  readonly title: string;
  readonly body: string;
  readonly onRetry?: (() => void) | undefined;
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
        <Typography variant="title">{title}</Typography>
      </View>
    </View>
    <Typography variant="body">{body}</Typography>
    {onRetry === undefined ? undefined : (
      <View className="flex-row">
        <QuietButton label={m.today_retry()} onPress={onRetry} testID="today-retry" />
      </View>
    )}
  </HeroCard>
);

export const TodayScreen = () => {
  const [now] = useState(localNow);
  const days = lastSevenDays(now);
  const today = dayOf(now);
  const [selected, setSelected] = useState(today);
  const dayLabel = days.find((day) => day.key === selected)?.longLabel ?? "";
  const strip = useAtomValue(dailyCockpit(today));
  const cockpit = useAtomValue(dailyCockpit(selected));
  const retry = useAtomRefresh(dailyCockpit(selected));
  const completeness = completenessByDay(strip);
  const failure = resultFailureOf(cockpit);

  useHazeShift(recoveryDropped(cockpit) ? "mist" : undefined);

  return (
    <View className="gap-6" testID="today-screen">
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

          if (picked !== undefined) setSelected(picked.key);
        }}
        testID="today-day"
      />
      {AsyncResult.isSuccess(cockpit) ? (
        <HeroStatusCard cockpit={cockpit.value} dayLabel={dayLabel} />
      ) : failure === undefined ? (
        <HeroPlaceholder
          dayLabel={dayLabel}
          title={m.today_loading_title()}
          body={m.today_loading_body()}
        />
      ) : (
        <HeroPlaceholder
          dayLabel={dayLabel}
          title={m.today_unavailable_title()}
          body={m.today_unavailable_body({ reason: failure })}
          onRetry={retry}
        />
      )}
      <CheckInPrompt key={selected} day={selected} dayLabel={dayLabel} />
      {AsyncResult.isSuccess(cockpit)
        ? cockpit.value.experiments.map((entry) => (
            <AdherencePrompt
              key={entry.experiment.id}
              entry={entry}
              day={cockpit.value.day}
              testID={`today-experiment-${entry.experiment.id}`}
            />
          ))
        : undefined}
      <ActionPromptCard
        title={m.today_assistant_title()}
        body={m.today_assistant_body()}
        actionLabel={m.today_assistant_action()}
        onAction={() => void Linking.openURL(`${API_ORIGIN}/mcp`)}
        testID="today-assistant"
      />
    </View>
  );
};
