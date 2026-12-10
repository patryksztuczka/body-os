import type { Day } from "@body-os/domain/telemetry/day";
import { View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { useHaptics } from "../../../shared/haptics.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import { longDayLabel, shiftDay } from "../calendar.ts";
import { Chip, IconButton } from "./controls.tsx";

const DAYS_PER_WEEK = 7;

type DayFieldProps = {
  readonly day: Day;
  readonly earliest: Day;
  readonly today?: Day;
  readonly onChange: (day: Day) => void;
  readonly testID: string;
};

export const DayField = ({ day, earliest, today, onChange, testID }: DayFieldProps) => {
  const haptics = useHaptics();

  const step = (days: number) => {
    haptics.selection();
    onChange(shiftDay(day, days));
  };

  const shortcuts =
    today === undefined
      ? []
      : [
          { key: "today", label: m.training_calendar_today(), target: today },
          { key: "tomorrow", label: m.training_day_tomorrow(), target: shiftDay(today, 1) },
        ];

  return (
    <View className="gap-3">
      <View className="flex-row items-center gap-2">
        <IconButton
          icon="back"
          onPress={() => step(-1)}
          disabled={day <= earliest}
          accessibilityLabel={m.training_day_previous()}
          testID={`${testID}-previous`}
        />
        <Typography variant="label" numeric className="flex-1 text-center" testID={testID}>
          {longDayLabel(day)}
        </Typography>
        <IconButton
          icon="forward"
          onPress={() => step(1)}
          accessibilityLabel={m.training_day_next()}
          testID={`${testID}-next`}
        />
      </View>
      <View className="flex-row flex-wrap gap-2">
        {shortcuts.map(({ key, label, target }) => (
          <Chip
            key={key}
            label={label}
            picked={day === target}
            onPress={() => onChange(target)}
            testID={`${testID}-${key}`}
          />
        ))}
        <Chip
          label={m.training_day_week_later()}
          picked={false}
          onPress={() => onChange(shiftDay(day, DAYS_PER_WEEK))}
          role="checkbox"
          testID={`${testID}-week-later`}
        />
      </View>
    </View>
  );
};
