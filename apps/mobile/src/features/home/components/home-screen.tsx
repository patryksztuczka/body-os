import { ScrollView, Text } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { useSessionUser } from "../../auth/index.ts";

export const HomeScreen = () => {
  const user = useSessionUser();

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerClassName="gap-3 p-6"
      contentInsetAdjustmentBehavior="automatic"
      testID="home-screen"
    >
      <Text className="text-[32px] font-black text-brand">{m.app_title()}</Text>
      {user === undefined ? undefined : (
        <Text className="text-base text-foreground">
          {m.home_signed_in_as({ name: user.name })}
        </Text>
      )}
      <Text className="text-base text-muted-foreground">{m.home_coming_soon()}</Text>
    </ScrollView>
  );
};
