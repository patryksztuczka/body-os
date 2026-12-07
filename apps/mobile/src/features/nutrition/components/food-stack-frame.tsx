import type { ReactNode } from "react";
import { Pressable, ScrollView, StatusBar, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { m } from "../../../paraglide/messages.js";
import { HazeBackground } from "../../../shared/ui/haze-background.tsx";
import { GlassCircleButton } from "./glass-controls.tsx";

type FoodStackFrameProps = {
  readonly title: string;
  readonly subtitle?: string | undefined;
  readonly onTitle?: (() => void) | undefined;
  readonly onBack: () => void;
  readonly trailing?: ReactNode;
  readonly footer?: ReactNode | undefined;
  readonly testID: string;
  readonly children: ReactNode;
};

const TRAILING_SLOT = 40;

export const FoodStackFrame = ({
  title,
  subtitle,
  onTitle,
  onBack,
  trailing,
  footer,
  testID,
  children,
}: FoodStackFrameProps) => {
  const insets = useSafeAreaInsets();

  return (
    <HazeBackground variant="glow">
      <StatusBar barStyle="light-content" />
      <ScrollView
        className="flex-1"
        contentContainerStyle={{
          paddingTop: insets.top + 4,
          paddingBottom: insets.bottom + 120,
          paddingHorizontal: 20,
        }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        testID={testID}
      >
        <View className="flex-row items-center justify-between pb-5">
          <GlassCircleButton
            icon="back"
            label={m.food_back()}
            onPress={onBack}
            testID={`${testID}-back`}
          />
          <View className="flex-1 items-center gap-0.5 px-2">
            {onTitle === undefined ? (
              <Text
                className="text-center font-serif text-[26px] leading-[30px] tracking-[-0.4px] text-ink-on-haze"
                accessibilityRole="header"
                numberOfLines={1}
              >
                {title}
              </Text>
            ) : (
              <Pressable
                onPress={onTitle}
                hitSlop={8}
                accessibilityRole="button"
                testID={`${testID}-title`}
                className="active:opacity-70"
              >
                <Text
                  className="text-center font-sans-medium text-[13px] leading-[17px] text-ink-on-haze"
                  numberOfLines={1}
                >
                  {title}
                </Text>
              </Pressable>
            )}
            {subtitle === undefined ? undefined : (
              <Text
                className="text-center font-sans-medium text-[12px] leading-4 text-white/85"
                numberOfLines={1}
                testID={`${testID}-subtitle`}
              >
                {subtitle}
              </Text>
            )}
          </View>
          <View style={{ width: TRAILING_SLOT }}>{trailing}</View>
        </View>
        {children}
      </ScrollView>
      {footer}
    </HazeBackground>
  );
};
