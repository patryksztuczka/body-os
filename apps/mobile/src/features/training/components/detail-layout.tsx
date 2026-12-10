import { useNavigation } from "@react-navigation/native";
import type { ReactNode } from "react";
import { Pressable, ScrollView, StatusBar, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { m } from "../../../paraglide/messages.js";
import { Glass } from "../../../shared/ui/glass.tsx";
import { HazeBackground } from "../../../shared/ui/haze-background.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";

type DetailLayoutProps = {
  readonly action?: ReactNode;
  readonly children: ReactNode;
  readonly testID: string;
};

export const DetailLayout = ({ action, children, testID }: DetailLayoutProps) => {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();

  return (
    <HazeBackground variant="dusk">
      <StatusBar barStyle="light-content" />
      <ScrollView
        className="flex-1"
        contentContainerClassName="gap-4 px-5"
        contentContainerStyle={{ paddingTop: insets.top + 4, paddingBottom: insets.bottom + 32 }}
        showsVerticalScrollIndicator={false}
        testID={testID}
      >
        <View className="min-h-11 flex-row items-center justify-between">
          <Pressable
            onPress={() => navigation.goBack()}
            hitSlop={4}
            className="active:opacity-70"
            accessibilityRole="button"
            accessibilityLabel={m.training_back()}
            testID={`${testID}-back`}
          >
            <Glass radius={22} className="size-11 items-center justify-center">
              <Icon name="back" color={palette.inkOnHaze} size={18} />
            </Glass>
          </Pressable>
          {action}
        </View>
        {children}
      </ScrollView>
    </HazeBackground>
  );
};
