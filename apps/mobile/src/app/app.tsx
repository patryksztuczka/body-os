import { RegistryProvider } from "@effect/atom-react";
import { useFonts } from "expo-font";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import "../../global.css";

import { useSessionLoading } from "../features/auth/index.ts";
import { clientAtoms } from "../runtime.ts";
import { gestaltFonts } from "./fonts.ts";
import { useNavigationTheme } from "./navigation-theme.ts";
import { Navigation } from "./navigation.tsx";

void SplashScreen.preventAutoHideAsync();

const Root = () => {
  const sessionLoading = useSessionLoading();
  const [fontsLoaded, fontError] = useFonts(gestaltFonts);
  const theme = useNavigationTheme();
  const ready = !sessionLoading && (fontsLoaded || fontError !== null);

  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);

  return ready ? <Navigation theme={theme} /> : undefined;
};

export const App = () => (
  <SafeAreaProvider>
    <RegistryProvider initialValues={clientAtoms}>
      <StatusBar style="dark" />
      <Root />
    </RegistryProvider>
  </SafeAreaProvider>
);
