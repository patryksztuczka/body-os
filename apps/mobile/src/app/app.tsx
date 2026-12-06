import { RegistryProvider } from "@effect/atom-react";
import { useFonts } from "expo-font";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import "../../global.css";

import { useSessionLoading } from "../features/auth/index.ts";
import { clientAtoms } from "../runtime.ts";
import { HapticsProvider } from "../shared/haptics.tsx";
import { gestaltFonts } from "./fonts.ts";
import { deviceHaptics } from "./haptics.ts";
import { useNavigationTheme } from "./navigation-theme.ts";
import { Navigation } from "./navigation.tsx";

void SplashScreen.preventAutoHideAsync();

SplashScreen.setOptions({ fade: true, duration: 350 });

const Root = () => {
  const sessionLoading = useSessionLoading();
  const [fontsLoaded, fontError] = useFonts(gestaltFonts);
  const theme = useNavigationTheme();
  const ready = !sessionLoading && (fontsLoaded || fontError !== null);

  return ready ? (
    <View className="flex-1" onLayout={() => SplashScreen.hide()}>
      <Navigation theme={theme} />
    </View>
  ) : undefined;
};

export const App = () => (
  <SafeAreaProvider>
    <RegistryProvider initialValues={clientAtoms}>
      <HapticsProvider value={deviceHaptics}>
        <StatusBar style="light" />
        <Root />
      </HapticsProvider>
    </RegistryProvider>
  </SafeAreaProvider>
);
