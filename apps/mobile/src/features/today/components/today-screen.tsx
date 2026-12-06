import { DateTime } from "effect";
import { useState } from "react";
import { Linking, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { API_ORIGIN } from "../../../shared/app-config.ts";
import { localNow } from "../../../shared/local-now.ts";
import { ActionPromptCard } from "../../../shared/ui/action-prompt-card.tsx";
import { HeroCard } from "../../../shared/ui/card.tsx";
import { DayStrip } from "../../../shared/ui/day-strip.tsx";
import { Tile } from "../../../shared/ui/tile.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import { CheckInPrompt } from "../../context/index.ts";
import { lastSevenDays } from "../calendar.ts";
import { greetingAt } from "../greeting.ts";

const Fact = ({ label }: { readonly label: string }) => (
  <View className="flex-1 gap-0.5">
    <Typography variant="caption">{label}</Typography>
    <Typography variant="label" numeric>
      {m.today_fact_missing()}
    </Typography>
  </View>
);

export const TodayScreen = () => {
  const [now] = useState(localNow);
  const days = lastSevenDays(now);
  const [selected, setSelected] = useState(days[days.length - 1]?.key ?? "");
  const selectedDay = days.find((day) => day.key === selected);

  return (
    <View className="gap-6" testID="today-screen">
      <Typography variant="display" accessibilityRole="header" className="pr-14">
        {greetingAt(DateTime.getPart(now, "hour"))}
      </Typography>
      <DayStrip
        days={days.map((day) => ({
          key: day.key,
          weekday: day.weekday,
          dayOfMonth: day.dayOfMonth,
          label: m.today_day_label({ date: day.longLabel, percent: 0 }),
          completeness: 0,
        }))}
        selected={selected}
        onSelect={setSelected}
        testID="today-day"
      />
      <HeroCard testID="today-hero">
        <View className="flex-row items-center gap-4">
          <Tile>
            <Typography variant="title" numeric>
              {m.today_fact_missing()}
            </Typography>
          </Tile>
          <View className="flex-1 gap-1">
            <Typography variant="caption" testID="today-hero-date">
              {selectedDay?.longLabel}
            </Typography>
            <Typography variant="title">{m.today_hero_title()}</Typography>
          </View>
        </View>
        <Typography variant="body">{m.today_hero_body()}</Typography>
        <View className="flex-row gap-3 border-t border-surface-divider pt-4">
          <Fact label={m.today_fact_sleep()} />
          <Fact label={m.today_fact_night_stress()} />
          <Fact label={m.today_fact_heart_rate()} />
        </View>
      </HeroCard>
      {selectedDay === undefined ? undefined : (
        <CheckInPrompt
          key={selectedDay.key}
          day={selectedDay.key}
          dayLabel={selectedDay.longLabel}
        />
      )}
      <ActionPromptCard
        title={m.today_assistant_title()}
        body={m.today_assistant_body()}
        actionLabel={m.today_assistant_action()}
        onAction={() => void Linking.openURL(`${API_ORIGIN}/mcp`)}
        testID="today-assistant"
      />
      <Typography variant="reflective">{m.today_reflection()}</Typography>
    </View>
  );
};
