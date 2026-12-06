import { Text, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { PrimaryButton, QuietButton } from "../../../shared/ui/buttons.tsx";
import { HeroCard } from "../../../shared/ui/card.tsx";

type EveningCardProps = {
  readonly isToday: boolean;
  readonly closing: boolean;
  readonly onMore: () => void;
  readonly onClose: () => void;
};

export const EveningCard = ({ isToday, closing, onMore, onClose }: EveningCardProps) => (
  <HeroCard testID="food-day-evening">
    <View className="gap-1">
      <Text className="font-serif text-[24px] leading-7 tracking-[-0.36px] text-ink-primary">
        {isToday ? m.food_evening_title() : m.food_evening_title_day()}
      </Text>
      <Text className="font-sans text-[13px] leading-[17px] text-ink-secondary">
        {m.food_evening_body()}
      </Text>
    </View>
    <View className="flex-row gap-2">
      <View className="shrink-0">
        <QuietButton
          label={m.food_evening_more()}
          onPress={onMore}
          testID="food-day-evening-more"
        />
      </View>
      <View className="flex-1">
        <PrimaryButton
          label={m.food_evening_close()}
          onPress={onClose}
          disabled={closing}
          testID="food-day-close"
        />
      </View>
    </View>
  </HeroCard>
);

export const GoalPromptCard = ({ onSetGoal }: { readonly onSetGoal: () => void }) => (
  <HeroCard testID="food-day-goal-prompt">
    <View className="gap-1.5">
      <Text className="font-serif text-[24px] leading-7 tracking-[-0.36px] text-ink-primary">
        {m.food_goal_title()}
      </Text>
      <Text className="font-sans text-[14px] leading-5 text-ink-secondary">
        {m.food_goal_body()}
      </Text>
    </View>
    <PrimaryButton label={m.food_goal_set()} onPress={onSetGoal} testID="food-day-set-goal" />
  </HeroCard>
);

export const DayNote = ({ text, testID }: { readonly text: string; readonly testID: string }) => (
  <View className="items-center gap-3.5 px-4 pt-7">
    <View className="h-px w-6 bg-white/55" />
    <Text
      className="text-center font-serif-italic text-[19px] leading-[26px] text-ink-on-haze"
      testID={testID}
    >
      {text}
    </Text>
  </View>
);
