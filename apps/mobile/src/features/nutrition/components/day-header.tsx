import { Text, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { GlassCircleButton } from "./glass-controls.tsx";

type DayHeaderProps = {
  readonly title: string;
  readonly subtitle: string;
  readonly onPrevious: () => void;
  readonly onNext: () => void;
  readonly hasNext: boolean;
};

export const DayHeader = ({ title, subtitle, onPrevious, onNext, hasNext }: DayHeaderProps) => (
  <View className="-mt-4 flex-row items-center justify-between pt-1">
    <GlassCircleButton
      icon="back"
      label={m.food_day_previous()}
      onPress={onPrevious}
      testID="food-day-previous"
    />
    <View className="flex-1 items-center gap-px px-2">
      <Text
        className="font-serif text-[24px] leading-7 tracking-[-0.36px] text-ink-on-haze"
        accessibilityRole="header"
        numberOfLines={1}
        testID="food-day-title"
      >
        {title}
      </Text>
      <Text
        className="font-sans-medium text-[12px] leading-4 text-white/85"
        numberOfLines={1}
        testID="food-day-subtitle"
      >
        {subtitle}
      </Text>
    </View>
    <GlassCircleButton
      icon="forward"
      label={m.food_day_next()}
      onPress={onNext}
      disabled={!hasNext}
      testID="food-day-next"
    />
  </View>
);
