import { KeyboardAvoidingView, ScrollView, StatusBar, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { HazeBackground } from "../../../shared/ui/haze-background.tsx";
import type { SignInFailure } from "../sign-in-failure.ts";
import { SignInForm } from "./sign-in-form.tsx";
import type { Credentials } from "./sign-in-form.tsx";
import { SignInHero } from "./sign-in-hero.tsx";

type SignInViewProps = {
  readonly expired: boolean;
  readonly failure: SignInFailure | undefined;
  readonly submitting: boolean;
  readonly onSubmit: (credentials: Credentials) => void;
};

export const SignInView = ({ expired, failure, submitting, onSubmit }: SignInViewProps) => {
  const insets = useSafeAreaInsets();

  return (
    <HazeBackground variant="dawn">
      <StatusBar barStyle="light-content" />
      <KeyboardAvoidingView className="flex-1" behavior="padding">
        <ScrollView
          className="flex-1"
          contentContainerStyle={{
            flexGrow: 1,
            paddingTop: insets.top + 56,
            paddingBottom: Math.max(insets.bottom + 18, 52),
          }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        >
          <SignInHero expired={expired} />
          <View className="px-4">
            <SignInForm failure={failure} submitting={submitting} onSubmit={onSubmit} />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </HazeBackground>
  );
};
