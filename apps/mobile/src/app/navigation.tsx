import { createStaticNavigation } from "@react-navigation/native";
import type { StaticParamList } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";

import {
  AccountScreen,
  SignInScreen,
  useIsSignedIn,
  useIsSignedOut,
} from "../features/auth/index.ts";
import { m } from "../paraglide/messages.js";
import { SessionAtoms } from "./session-atoms.tsx";
import { SignedInTabs } from "./signed-in-tabs.tsx";

const RootStack = createNativeStackNavigator({
  layout: ({ children }) => <SessionAtoms>{children}</SessionAtoms>,
  screens: {
    SignIn: {
      if: useIsSignedOut,
      screen: SignInScreen,
      options: { title: m.auth_sign_in_title() },
    },
    Main: {
      if: useIsSignedIn,
      screen: SignedInTabs,
      options: { headerShown: false },
    },
    Account: {
      if: useIsSignedIn,
      screen: AccountScreen,
      options: { title: m.account_title(), presentation: "modal" },
    },
  },
});

type RootStackParamList = StaticParamList<typeof RootStack>;

declare global {
  namespace ReactNavigation {
    interface RootParamList extends RootStackParamList {}
  }
}

export const Navigation = createStaticNavigation(RootStack);
