import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { useNavigation } from "@react-navigation/native";
import { useState } from "react";
import type { ReactNode } from "react";
import { Pressable, ScrollView, StatusBar, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AnalysisScreen } from "../features/analysis/index.ts";
import { BodyScreen } from "../features/body/index.ts";
import { TodayScreen } from "../features/today/index.ts";
import { TrainingScreen } from "../features/training/index.ts";
import { m } from "../paraglide/messages.js";
import { FloatingIslandTabBar } from "../shared/ui/floating-island-tab-bar.tsx";
import type { IslandTab } from "../shared/ui/floating-island-tab-bar.tsx";
import { Glass } from "../shared/ui/glass.tsx";
import { HazeBackground } from "../shared/ui/haze-background.tsx";
import type { HazeVariant } from "../shared/ui/haze-background.tsx";
import { HazeShiftProvider } from "../shared/ui/haze-shift.tsx";
import { Icon } from "../shared/ui/icon.tsx";
import { palette } from "../shared/ui/palette.ts";

type SignedInTab = IslandTab<string> & { readonly haze: HazeVariant };

const signedInTabs: ReadonlyArray<SignedInTab> = [
  { key: "Today", label: m.tab_today(), icon: "today", testID: "tab-today", haze: "dawn" },
  {
    key: "Analysis",
    label: m.tab_analysis(),
    icon: "analysis",
    testID: "tab-analysis",
    haze: "mist",
  },
  { key: "Body", label: m.tab_body(), icon: "body", testID: "tab-body", haze: "mist" },
  {
    key: "Training",
    label: m.tab_training(),
    icon: "training",
    testID: "tab-training",
    haze: "dusk",
  },
];

const hazeOf = (routeName: string) =>
  signedInTabs.find((tab) => tab.key === routeName)?.haze ?? "mist";

const AccountOrb = ({ top }: { readonly top: number }) => {
  const navigation = useNavigation();

  return (
    <View className="absolute right-5" style={{ top }}>
      <Pressable
        onPress={() => navigation.navigate("Account")}
        hitSlop={4}
        accessibilityRole="button"
        accessibilityLabel={m.account_open()}
        testID="account-open"
      >
        <Glass radius={22} className="size-11 items-center justify-center">
          <Icon name="account" color={palette.inkOnHaze} />
        </Glass>
      </Pressable>
    </View>
  );
};

const TabFrame = ({
  routeName,
  children,
}: {
  readonly routeName: string;
  readonly children: ReactNode;
}) => {
  const insets = useSafeAreaInsets();
  const [toward, setToward] = useState<HazeVariant | undefined>(undefined);

  return (
    <HazeBackground variant={hazeOf(routeName)} toward={toward}>
      <StatusBar barStyle="light-content" />
      <ScrollView
        className="flex-1"
        contentContainerStyle={{
          paddingTop: insets.top + 20,
          paddingBottom: insets.bottom + 120,
          paddingHorizontal: 20,
        }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        <HazeShiftProvider value={setToward}>{children}</HazeShiftProvider>
      </ScrollView>
      <AccountOrb top={insets.top + 16} />
    </HazeBackground>
  );
};

export const SignedInTabs = createBottomTabNavigator({
  screenOptions: { headerShown: false },
  screenLayout: ({ route, children }) => <TabFrame routeName={route.name}>{children}</TabFrame>,
  tabBar: ({ state, navigation }) => (
    <FloatingIslandTabBar
      tabs={signedInTabs}
      selected={state.routes[state.index]?.name ?? "Today"}
      onSelect={(name) => navigation.navigate(name)}
    />
  ),
  screens: {
    Today: TodayScreen,
    Analysis: AnalysisScreen,
    Body: BodyScreen,
    Training: TrainingScreen,
  },
});
