import { KeyboardAvoidingView, ScrollView, StatusBar, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { m } from "../../../paraglide/messages.js";
import { HazeBackground } from "../../../shared/ui/haze-background.tsx";
import type { SignInFailure } from "../sign-in-failure.ts";
import { SignInForm } from "./sign-in-form.tsx";
import type { Credentials } from "./sign-in-form.tsx";
import { SignInHero } from "./sign-in-hero.tsx";

const styles = StyleSheet.create({
  motto: {
    textShadowColor: "rgba(34, 48, 116, 0.35)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 18,
  },
});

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
          <View className="flex-1 items-center justify-end gap-2.5 px-10 pt-8">
            <View className="h-px w-6 bg-white/50" />
            <Text
              className="text-center font-serif-italic text-[17px] leading-6 text-ink-on-haze"
              style={styles.motto}
            >
              {m.auth_sign_in_motto()}
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </HazeBackground>
  );
};
