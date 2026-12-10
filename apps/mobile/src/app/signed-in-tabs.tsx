import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { createContext, useCallback, useContext, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { ScrollViewInstance } from "react-native";
import { Pressable, ScrollView, StatusBar, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AnalysisScreen } from "../features/analysis/index.ts";
import { BodyScreen } from "../features/body/index.ts";
import { DrinkLoggedBar } from "../features/context/index.ts";
import { NutritionScreen } from "../features/nutrition/index.ts";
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
import { ScrollToTopProvider } from "../shared/ui/tab-scroll.tsx";

type SignedInTab = IslandTab<string> & {
  readonly haze: HazeVariant;
  readonly account: boolean;
};

const signedInTabs: ReadonlyArray<SignedInTab> = [
  {
    key: "Today",
    label: m.tab_today(),
    icon: "today",
    testID: "tab-today",
    haze: "dawn",
    account: true,
  },
  {
    key: "Analysis",
    label: m.tab_analysis(),
    icon: "analysis",
    testID: "tab-analysis",
    haze: "mist",
    account: true,
  },
  {
    key: "Food",
    label: m.tab_food(),
    icon: "food",
    testID: "tab-food",
    haze: "glow",
    account: false,
  },
  {
    key: "Body",
    label: m.tab_body(),
    icon: "body",
    testID: "tab-body",
    haze: "mist",
    account: true,
  },
  {
    key: "Training",
    label: m.tab_training(),
    icon: "training",
    testID: "tab-training",
    haze: "dusk",
    account: true,
  },
];

const hazeOf = (routeName: string) =>
  signedInTabs.find((tab) => tab.key === routeName)?.haze ?? "mist";

const hasAccountOrb = (routeName: string) =>
  signedInTabs.find((tab) => tab.key === routeName)?.account ?? true;

const styles = StyleSheet.create({
  edge: { position: "absolute", left: 0, right: 0, pointerEvents: "none" },
  topEdge: {
    top: 0,
    backgroundImage: [
      {
        type: "linear-gradient",
        direction: "to bottom",
        colorStops: [
          { color: "rgba(30, 40, 102, 0.62)", positions: ["0%"] },
          { color: "rgba(30, 40, 102, 0.34)", positions: ["55%"] },
          { color: "rgba(30, 40, 102, 0)", positions: ["100%"] },
        ],
      },
    ],
  },
  bottomEdge: {
    bottom: 0,
    backgroundImage: [
      {
        type: "linear-gradient",
        direction: "to bottom",
        colorStops: [
          { color: "rgba(30, 40, 102, 0)", positions: ["0%"] },
          { color: "rgba(30, 40, 102, 0.42)", positions: ["100%"] },
        ],
      },
    ],
  },
});

const TAB_FADE_MS = 180;

const ISLAND_HEIGHT = 64;

const BAR_GAP = 12;

type HazeShifts = Readonly<Record<string, HazeVariant | undefined>>;

const HazeShiftsContext = createContext<
  (routeName: string, toward: HazeVariant | undefined) => void
>(() => undefined);

const AccountOrb = ({ onPress }: { readonly onPress: () => void }) => (
  <View className="absolute -top-1 right-0">
    <Pressable
      onPress={onPress}
      hitSlop={4}
      accessibilityRole="button"
      accessibilityLabel={m.account_open()}
      testID="account-open"
    >
      <Glass radius={22} tone="ink" className="size-11 items-center justify-center">
        <Icon name="account" color={palette.inkOnHaze} />
      </Glass>
    </Pressable>
  </View>
);

const TabsLayout = ({
  routeName,
  children,
}: {
  readonly routeName: string;
  readonly children: ReactNode;
}) => {
  const insets = useSafeAreaInsets();
  const [shifts, setShifts] = useState<HazeShifts>({});

  const shift = useCallback((name: string, toward: HazeVariant | undefined) => {
    setShifts((current) => (current[name] === toward ? current : { ...current, [name]: toward }));
  }, []);

  return (
    <HazeBackground variant={hazeOf(routeName)} toward={shifts[routeName]}>
      <StatusBar barStyle="light-content" />
      <HazeShiftsContext.Provider value={shift}>{children}</HazeShiftsContext.Provider>
      <View style={[styles.edge, styles.topEdge, { height: insets.top + 24 }]} />
      <View style={[styles.edge, styles.bottomEdge, { height: insets.bottom + 96 }]} />
      {routeName === "Food" ? (
        <DrinkLoggedBar bottom={Math.max(insets.bottom, 16) + ISLAND_HEIGHT + BAR_GAP} />
      ) : undefined}
    </HazeBackground>
  );
};

const TabScroll = ({
  routeName,
  onAccount,
  children,
}: {
  readonly routeName: string;
  readonly onAccount: () => void;
  readonly children: ReactNode;
}) => {
  const insets = useSafeAreaInsets();
  const shift = useContext(HazeShiftsContext);
  const scroll = useRef<ScrollViewInstance>(null);
  const scrollToTop = useCallback(() => scroll.current?.scrollTo({ y: 0, animated: true }), []);

  const shiftThisTab = useCallback(
    (toward: HazeVariant | undefined) => shift(routeName, toward),
    [shift, routeName],
  );

  return (
    <ScrollView
      ref={scroll}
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
      <View>
        <ScrollToTopProvider value={scrollToTop}>
          <HazeShiftProvider value={shiftThisTab}>{children}</HazeShiftProvider>
        </ScrollToTopProvider>
        {hasAccountOrb(routeName) ? <AccountOrb onPress={onAccount} /> : undefined}
      </View>
    </ScrollView>
  );
};

export const SignedInTabs = createBottomTabNavigator({
  layout: ({ state, children }) => (
    <TabsLayout routeName={state.routes[state.index]?.name ?? "Today"}>{children}</TabsLayout>
  ),
  screenOptions: {
    headerShown: false,
    sceneStyle: { backgroundColor: "transparent" },
    animation: "fade",
    transitionSpec: { animation: "timing", config: { duration: TAB_FADE_MS } },
  },
  screenLayout: ({ route, navigation, children }) => (
    <TabScroll routeName={route.name} onAccount={() => navigation.navigate("Account")}>
      {children}
    </TabScroll>
  ),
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
    Food: NutritionScreen,
    Body: BodyScreen,
    Training: TrainingScreen,
  },
});
