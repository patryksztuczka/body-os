import { useNavigation } from "@react-navigation/native";
import type { ReactNode } from "react";
import { KeyboardAvoidingView, ScrollView, StatusBar, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { m } from "../../../paraglide/messages.js";
import { HazeBackground } from "../../../shared/ui/haze-background.tsx";
import { GlassBackButton } from "./glass-back-button.tsx";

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
      <KeyboardAvoidingView className="flex-1" behavior="padding">
        <ScrollView
          className="flex-1"
          contentContainerClassName="gap-4 px-5"
          contentContainerStyle={{ paddingTop: insets.top + 4, paddingBottom: insets.bottom + 32 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          testID={testID}
        >
          <View className="min-h-11 flex-row items-center justify-between">
            <GlassBackButton
              accessibilityLabel={m.training_back()}
              onPress={() => navigation.goBack()}
              testID={`${testID}-back`}
            />
            {action}
          </View>
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </HazeBackground>
  );
};
