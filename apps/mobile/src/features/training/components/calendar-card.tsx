import type { Day } from "@body-os/domain/telemetry/day";
import { cn } from "@body-os/ui/lib/utils";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import type { ViewStyle } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { useHaptics } from "../../../shared/haptics.tsx";
import { Card } from "../../../shared/ui/card.tsx";
import { Glass } from "../../../shared/ui/glass.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { Typography } from "../../../shared/ui/typography.tsx";
import {
  dayNumber,
  isSameMonth,
  longDayLabel,
  monthOf,
  monthTitle,
  shiftDay,
  shiftMonth,
  weekdayInitials,
  weekdayShort,
  weekOf,
} from "../calendar.ts";
import type { DayMark } from "../calendar.ts";
import { dayLabel } from "../labels.ts";
import { Chip, IconButton } from "./controls.tsx";

const DAYS_PER_WEEK = 7;

const MARKS: ReadonlyArray<DayMark> = ["confirmed", "draft", "synced", "waiting", "activity"];

const markColor: Record<DayMark, string> = {
  confirmed: "bg-status-ok",
  draft: "bg-status-watch",
  synced: "bg-tint-primary",
  waiting: "bg-ink-secondary",
  activity: "border border-status-ok",
};

const hazeMarkStyle: Record<DayMark, ViewStyle> = {
  confirmed: { backgroundColor: "#6ee7b7" },
  draft: { backgroundColor: "#fbbf24" },
  synced: { backgroundColor: "#93c5fd" },
  waiting: { backgroundColor: "rgba(255, 255, 255, 0.78)" },
  activity: { borderWidth: 1, borderColor: "#6ee7b7" },
};

const markLabel: Record<DayMark, () => string> = {
  confirmed: m.training_mark_confirmed,
  draft: m.training_mark_draft,
  synced: m.training_mark_synced,
  waiting: m.training_mark_waiting,
  activity: m.training_mark_activity,
};

const nothing: ReadonlySet<DayMark> = new Set();

const selectedTileShadow = { boxShadow: "0 12px 24px -14px rgba(28, 42, 110, 0.5)" };

type DayCellProps = {
  readonly day: Day;
  readonly today: Day;
  readonly selected: boolean;
  readonly dimmed: boolean;
  readonly marks: ReadonlySet<DayMark>;
  readonly onSelect: () => void;
};

const DayCell = ({ day, today, selected, dimmed, marks, onSelect }: DayCellProps) => {
  const shown = MARKS.filter((mark) => marks.has(mark));

  return (
    <Pressable
      className={cn(
        "h-[52px] flex-1 items-center justify-center gap-1 active:opacity-70",
        dimmed ? "opacity-40" : undefined,
      )}
      onPress={onSelect}
      accessibilityRole="button"
      accessibilityLabel={[longDayLabel(day), ...shown.map((mark) => markLabel[mark]())].join(", ")}
      aria-selected={selected}
      testID={`training-day-${day}`}
    >
      <View
        className={cn(
          "size-9 items-center justify-center rounded-full",
          selected ? "bg-tint-primary" : day === today ? "bg-tint-soft" : undefined,
        )}
      >
        <Typography
          variant="label"
          numeric
          className={cn(
            selected ? "text-ink-on-haze" : undefined,
            !selected && day === today ? "text-tint-primary" : undefined,
          )}
        >
          {dayNumber(day)}
        </Typography>
      </View>
      <View className="h-1.5 flex-row gap-0.5">
        {shown.map((mark) => (
          <View
            key={mark}
            className={cn("size-1.5 rounded-full", markColor[mark])}
            testID={`training-day-${day}-${mark}`}
          />
        ))}
      </View>
    </Pressable>
  );
};

type WeekTileProps = {
  readonly day: Day;
  readonly today: Day;
  readonly selected: boolean;
  readonly marks: ReadonlySet<DayMark>;
  readonly onSelect: () => void;
};

const WeekTileFace = ({
  day,
  isToday,
  selected,
  shown,
}: {
  readonly day: Day;
  readonly isToday: boolean;
  readonly selected: boolean;
  readonly shown: ReadonlyArray<DayMark>;
}) => (
  <View className="flex-1 items-center justify-between pt-2 pb-2.5">
    <Typography
      variant="caption"
      numberOfLines={1}
      className={cn(
        "text-[12px] leading-4",
        selected ? "text-ink-secondary" : "text-ink-on-haze opacity-85",
      )}
    >
      {weekdayShort(day)}
    </Typography>
    <Typography
      variant="title"
      numeric
      className={
        selected
          ? "text-[20px] leading-6"
          : cn("text-[18px] leading-6 text-ink-on-haze", isToday ? "font-serif-medium" : undefined)
      }
    >
      {dayNumber(day)}
    </Typography>
    <View className="h-1.5 flex-row items-center justify-center gap-1">
      {shown.map((mark) => (
        <View
          key={mark}
          className={cn("size-1.5 rounded-full", selected ? markColor[mark] : undefined)}
          style={selected ? undefined : hazeMarkStyle[mark]}
          testID={`training-day-${day}-${mark}`}
        />
      ))}
    </View>
  </View>
);

const WeekTile = ({ day, today, selected, marks, onSelect }: WeekTileProps) => {
  const shown = MARKS.filter((mark) => marks.has(mark));
  const isToday = day === today;
  const face = <WeekTileFace day={day} isToday={isToday} selected={selected} shown={shown} />;

  return (
    <Pressable
      className="active:opacity-80"
      onPress={onSelect}
      accessibilityRole="button"
      accessibilityLabel={[longDayLabel(day), ...shown.map((mark) => markLabel[mark]())].join(", ")}
      aria-selected={selected}
      testID={`training-day-${day}`}
    >
      {selected ? (
        <View
          className="h-[72px] w-[58px] rounded-[20px] bg-surface-card"
          style={selectedTileShadow}
        >
          {face}
        </View>
      ) : (
        <Glass radius={14} className="h-[72px] w-11">
          {face}
        </Glass>
      )}
    </Pressable>
  );
};

type PlanAction = {
  readonly label: string;
  readonly onPress: () => void;
};

type CalendarCardProps = {
  readonly today: Day;
  readonly selected: Day;
  readonly marks: ReadonlyMap<Day, ReadonlySet<DayMark>>;
  readonly onSelect: (day: Day) => void;
  readonly planAction?: PlanAction | undefined;
};

export const CalendarCard = ({
  today,
  selected,
  marks,
  onSelect,
  planAction,
}: CalendarCardProps) => {
  const haptics = useHaptics();
  const [expanded, setExpanded] = useState(false);
  const week = weekOf(selected);

  const select = (day: Day) => {
    haptics.selection();
    onSelect(day);
  };

  const shift = (direction: -1 | 1) =>
    select(
      expanded ? shiftMonth(selected, direction) : shiftDay(selected, direction * DAYS_PER_WEEK),
    );

  const toggleExpanded = () => {
    haptics.selection();
    setExpanded((current) => !current);
  };

  if (!expanded) {
    const title = m.training_volume_week({
      from: dayLabel(week[0] ?? selected),
      to: dayLabel(week.at(-1) ?? selected),
    });

    return (
      <View className="gap-2.5" testID="training-calendar">
        <View className="flex-row items-center gap-1">
          <Pressable
            className="-ml-2 size-9 items-center justify-center active:opacity-70"
            hitSlop={4}
            onPress={() => shift(-1)}
            accessibilityRole="button"
            accessibilityLabel={m.training_calendar_previous_week()}
            testID="training-calendar-previous"
          >
            <Icon name="back" color={palette.inkOnHaze} size={16} />
          </Pressable>
          <Typography
            variant="label"
            numeric
            className="text-ink-on-haze"
            testID="training-calendar-title"
          >
            {title}
          </Typography>
          <Pressable
            className="size-9 items-center justify-center active:opacity-70"
            hitSlop={4}
            onPress={() => shift(1)}
            accessibilityRole="button"
            accessibilityLabel={m.training_calendar_next_week()}
            testID="training-calendar-next"
          >
            <Icon name="forward" color={palette.inkOnHaze} size={16} />
          </Pressable>
          <View className="flex-1" />
          {selected === today ? undefined : (
            <Pressable
              className="min-h-11 justify-center active:opacity-75"
              onPress={() => select(today)}
              accessibilityRole="button"
              accessibilityLabel={m.training_calendar_today()}
              testID="training-calendar-today"
            >
              <Glass radius={999} className="h-8 items-center justify-center px-3">
                <Text className="font-sans-medium text-[13px] leading-4 text-ink-on-haze">
                  {m.training_calendar_today()}
                </Text>
              </Glass>
            </Pressable>
          )}
          <Pressable
            className="min-h-11 justify-center active:opacity-75"
            onPress={toggleExpanded}
            accessibilityRole="checkbox"
            aria-checked={false}
            accessibilityLabel={m.training_calendar_month()}
            testID="training-calendar-month"
          >
            <Glass radius={999} className="h-8 flex-row items-center justify-center gap-1 px-3">
              <Text className="font-sans-medium text-[13px] leading-4 text-ink-on-haze">
                {m.training_calendar_month()}
              </Text>
              <Icon name="down" color={palette.inkOnHaze} size={12} />
            </Glass>
          </Pressable>
          {planAction === undefined ? undefined : (
            <Pressable
              className="min-h-11 justify-center active:opacity-75"
              hitSlop={4}
              onPress={planAction.onPress}
              accessibilityRole="button"
              accessibilityLabel={planAction.label}
              testID="training-day-plan"
            >
              <Glass radius={999} className="size-8 items-center justify-center">
                <Icon name="plus" color={palette.inkOnHaze} size={15} />
              </Glass>
            </Pressable>
          )}
        </View>
        <View className="flex-row items-center justify-between">
          {week.map((day) => (
            <WeekTile
              key={day}
              day={day}
              today={today}
              selected={day === selected}
              marks={marks.get(day) ?? nothing}
              onSelect={() => select(day)}
            />
          ))}
        </View>
      </View>
    );
  }

  const weeks = monthOf(selected);

  return (
    <Card className="gap-2 px-4 pt-4 pb-3" testID="training-calendar">
      <View className="flex-row items-center">
        <View className="-ml-3">
          <IconButton
            icon="back"
            onPress={() => shift(-1)}
            accessibilityLabel={m.training_calendar_previous_month()}
            tone="plain"
            testID="training-calendar-previous"
          />
        </View>
        <Typography
          variant="label"
          numeric
          className="flex-1 text-center"
          testID="training-calendar-title"
        >
          {monthTitle(selected)}
        </Typography>
        <IconButton
          icon="forward"
          onPress={() => shift(1)}
          accessibilityLabel={m.training_calendar_next_month()}
          tone="plain"
          testID="training-calendar-next"
        />
        {selected === today ? undefined : (
          <View className="mr-1">
            <Chip
              label={m.training_calendar_today()}
              picked={false}
              onPress={() => select(today)}
              role="button"
              compact
              testID="training-calendar-today"
            />
          </View>
        )}
        <Chip
          label={m.training_calendar_month()}
          picked
          onPress={() => setExpanded(false)}
          role="checkbox"
          compact
          testID="training-calendar-month"
        />
        {planAction === undefined ? undefined : (
          <Pressable
            className="ml-1 size-9 items-center justify-center rounded-full bg-surface-quiet active:opacity-70"
            hitSlop={4}
            onPress={planAction.onPress}
            accessibilityRole="button"
            accessibilityLabel={planAction.label}
            testID="training-day-plan"
          >
            <Icon name="plus" color={palette.inkPrimary} size={16} />
          </Pressable>
        )}
      </View>
      <View className="flex-row" aria-hidden>
        {week.map((day) => (
          <Text
            key={day}
            className="flex-1 text-center font-sans text-[12px] leading-4 text-ink-secondary"
          >
            {weekdayInitials(day)}
          </Text>
        ))}
      </View>
      <View>
        {weeks.map((days) => (
          <View key={days[0]} className="flex-row">
            {days.map((day) => (
              <DayCell
                key={day}
                day={day}
                today={today}
                selected={day === selected}
                dimmed={!isSameMonth(day, selected)}
                marks={marks.get(day) ?? nothing}
                onSelect={() => select(day)}
              />
            ))}
          </View>
        ))}
      </View>
      <View
        className="flex-row flex-wrap gap-x-4 gap-y-1 px-1 pt-1"
        testID="training-calendar-legend"
      >
        {MARKS.map((mark) => (
          <View key={mark} className="flex-row items-center gap-1.5">
            <View className={cn("size-1.5 rounded-full", markColor[mark])} />
            <Typography variant="caption">{markLabel[mark]()}</Typography>
          </View>
        ))}
      </View>
    </Card>
  );
};
