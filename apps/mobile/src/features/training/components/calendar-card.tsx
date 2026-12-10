import type { Day } from "@body-os/domain/telemetry/day";
import { cn } from "@body-os/ui/lib/utils";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { useHaptics } from "../../../shared/haptics.tsx";
import { Card } from "../../../shared/ui/card.tsx";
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
  weekOf,
} from "../calendar.ts";
import type { DayMark } from "../calendar.ts";
import { dayLabel } from "../labels.ts";
import { Chip, IconButton } from "./controls.tsx";

const DAYS_PER_WEEK = 7;

const MARKS: ReadonlyArray<DayMark> = ["confirmed", "draft", "synced", "waiting"];

const markColor: Record<DayMark, string> = {
  confirmed: "bg-status-ok",
  draft: "bg-status-watch",
  synced: "bg-tint-primary",
  waiting: "bg-ink-secondary",
};

const markLabel: Record<DayMark, () => string> = {
  confirmed: m.training_mark_confirmed,
  draft: m.training_mark_draft,
  synced: m.training_mark_synced,
  waiting: m.training_mark_waiting,
};

const nothing: ReadonlySet<DayMark> = new Set();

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

type CalendarCardProps = {
  readonly today: Day;
  readonly selected: Day;
  readonly marks: ReadonlyMap<Day, ReadonlySet<DayMark>>;
  readonly onSelect: (day: Day) => void;
};

export const CalendarCard = ({ today, selected, marks, onSelect }: CalendarCardProps) => {
  const haptics = useHaptics();
  const [expanded, setExpanded] = useState(false);
  const week = weekOf(selected);
  const weeks = expanded ? monthOf(selected) : [week];

  const select = (day: Day) => {
    haptics.selection();
    onSelect(day);
  };

  const shift = (direction: -1 | 1) =>
    select(
      expanded ? shiftMonth(selected, direction) : shiftDay(selected, direction * DAYS_PER_WEEK),
    );

  const title = expanded
    ? monthTitle(selected)
    : m.training_volume_week({
        from: dayLabel(week[0] ?? selected),
        to: dayLabel(week.at(-1) ?? selected),
      });

  return (
    <Card className="gap-2 px-4 pt-4 pb-3" testID="training-calendar">
      <View className="flex-row items-center">
        <View className="-ml-3">
          <IconButton
            icon="back"
            onPress={() => shift(-1)}
            accessibilityLabel={
              expanded ? m.training_calendar_previous_month() : m.training_calendar_previous_week()
            }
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
          {title}
        </Typography>
        <IconButton
          icon="forward"
          onPress={() => shift(1)}
          accessibilityLabel={
            expanded ? m.training_calendar_next_month() : m.training_calendar_next_week()
          }
          tone="plain"
          testID="training-calendar-next"
        />
        {selected === today ? undefined : (
          <View className="mr-1">
            <Chip
              label={m.training_calendar_today()}
              picked={false}
              onPress={() => onSelect(today)}
              role="button"
              compact
              testID="training-calendar-today"
            />
          </View>
        )}
        <Chip
          label={m.training_calendar_month()}
          picked={expanded}
          onPress={() => setExpanded(!expanded)}
          role="checkbox"
          compact
          testID="training-calendar-month"
        />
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
                dimmed={expanded && !isSameMonth(day, selected)}
                marks={marks.get(day) ?? nothing}
                onSelect={() => select(day)}
              />
            ))}
          </View>
        ))}
      </View>
      {expanded ? (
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
      ) : undefined}
    </Card>
  );
};
