import { Pressable, View } from "react-native";

import { CompletenessRing } from "./completeness-ring.tsx";
import { Glass } from "./glass.tsx";
import { palette } from "./palette.ts";
import { Typography } from "./typography.tsx";

export type StripDay = {
  readonly key: string;
  readonly weekday: string;
  readonly dayOfMonth: number;
  readonly label: string;
  readonly completeness: number;
};

type DayStripProps = {
  readonly days: ReadonlyArray<StripDay>;
  readonly selected: string;
  readonly onSelect: (key: string) => void;
  readonly testID: string;
};

const DayFace = ({ day, active }: { readonly day: StripDay; readonly active: boolean }) => (
  <View className="flex-1 items-center justify-between pt-2 pb-2.5">
    <Typography
      variant="caption"
      className={active ? "text-[12px]" : "text-[12px] text-ink-on-haze"}
    >
      {day.weekday}
    </Typography>
    <Typography
      variant="title"
      numeric
      className={active ? "text-[20px] leading-6" : "text-[18px] leading-6 text-ink-on-haze"}
    >
      {day.dayOfMonth}
    </Typography>
    <CompletenessRing
      completeness={day.completeness}
      track={active ? palette.surfaceDivider : "rgba(255, 255, 255, 0.24)"}
      fill={active ? palette.tintPrimary : palette.inkOnHaze}
    />
  </View>
);

export const DayStrip = ({ days, selected, onSelect, testID }: DayStripProps) => (
  <View className="flex-row items-center justify-between" testID={testID}>
    {days.map((day) => {
      const active = day.key === selected;

      return (
        <Pressable
          key={day.key}
          onPress={() => onSelect(day.key)}
          accessibilityRole="button"
          accessibilityLabel={day.label}
          aria-selected={active}
          testID={`${testID}-${day.key}`}
        >
          {active ? (
            <View
              className="h-[72px] w-[58px] rounded-[20px] bg-surface-card"
              style={{ boxShadow: "0 12px 24px -14px rgba(28, 42, 110, 0.5)" }}
            >
              <DayFace day={day} active />
            </View>
          ) : (
            <Glass radius={20} className="h-[72px] w-11">
              <DayFace day={day} active={false} />
            </Glass>
          )}
        </Pressable>
      );
    })}
  </View>
);
