import { useNavigation } from "@react-navigation/native";
import type { NavigationProp } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { ScrollView } from "react-native";

import { AccountProfileCard } from "../features/auth/index.ts";
import { NutritionGoalAccountCard, ReviseGoalScreen } from "../features/nutrition/index.ts";
import { m } from "../paraglide/messages.js";
import { SheetHeader } from "../shared/ui/sheet-header.tsx";

type AccountStackParamList = {
  readonly AccountHome: undefined;
  readonly AccountReviseGoal: undefined;
};

const AccountHomeScreen = () => {
  const navigation = useNavigation<NavigationProp<AccountStackParamList>>();

  return (
    <ScrollView
      className="flex-1 bg-surface-quiet"
      contentContainerClassName="gap-4 p-5 pb-12"
      contentInsetAdjustmentBehavior="automatic"
      testID="account-screen"
    >
      <SheetHeader
        title={m.account_title()}
        closeLabel={m.account_close()}
        onClose={() => navigation.getParent()?.goBack()}
        closeTestID="account-close"
      />
      <AccountProfileCard />
      <NutritionGoalAccountCard onRevise={() => navigation.navigate("AccountReviseGoal")} />
    </ScrollView>
  );
};

export const AccountStack = createNativeStackNavigator({
  screenOptions: { headerShown: false },
  screens: {
    AccountHome: AccountHomeScreen,
    AccountReviseGoal: ReviseGoalScreen,
  },
});
