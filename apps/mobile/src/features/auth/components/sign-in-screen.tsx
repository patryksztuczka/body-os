import { useRef, useState } from "react";
import type { ComponentRef, ReactNode } from "react";
import {
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { m } from "../../../paraglide/messages.js";
import { BrandMark } from "../../../shared/ui/brand-mark.tsx";
import { PrimaryButton } from "../../../shared/ui/buttons.tsx";
import { HeroCard } from "../../../shared/ui/card.tsx";
import { Glass } from "../../../shared/ui/glass.tsx";
import { HazeBackground } from "../../../shared/ui/haze-background.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { Typography } from "../../../shared/ui/typography.tsx";
import { authClient } from "../api/auth-client.ts";
import { clearSessionExpired, useSessionExpired } from "../api/session.ts";
import { PasswordVisibilityIcon } from "./password-visibility-icon.tsx";

const styles = StyleSheet.create({
  appIconFrame: {
    borderRadius: 14,
    boxShadow: "0 18px 30px -14px rgba(20, 30, 90, 0.55), 0 0 0 1px rgba(255, 255, 255, 0.25)",
  },
  onHaze: {
    textShadowColor: "rgba(34, 48, 116, 0.3)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 14,
  },
  idle: {},
  focused: { boxShadow: "0 0 0 4px rgba(67, 85, 199, 0.11)" },
  invalid: { boxShadow: "0 0 0 4px rgba(192, 58, 75, 0.1)" },
});

const fieldClassName =
  "h-11 rounded-[14px] border-[1.5px] px-4 py-0 font-sans text-[16px] text-ink-primary";

const fieldTones = {
  idle: "border-surface-divider bg-surface-quiet",
  focused: "border-tint-primary bg-surface-card",
  invalid: "border-status-alert bg-surface-card",
} as const;

type FieldTone = keyof typeof fieldTones;

const toneOf = (focused: boolean, invalid: boolean): FieldTone => {
  if (invalid) return "invalid";

  if (focused) return "focused";

  return "idle";
};

type SignInError = {
  readonly code?: string | undefined;
  readonly message?: string | undefined;
  readonly statusText: string;
};

type SignIn = (credentials: {
  readonly email: string;
  readonly password: string;
}) => Promise<{ readonly error: SignInError | null }>;

const failureOf = (error: SignInError) =>
  error.code === "INVALID_EMAIL_OR_PASSWORD"
    ? m.auth_wrong_credentials()
    : m.auth_failed({ reason: error.message ?? error.statusText });

const Field = ({ label, children }: { readonly label: string; readonly children: ReactNode }) => (
  <View className="gap-[7px]">
    <Typography variant="label" className="px-1 text-[13px] leading-[17px] text-ink-secondary">
      {label}
    </Typography>
    {children}
  </View>
);

const SessionExpiredNotice = () => (
  <View accessibilityRole="alert" testID="sign-in-session-expired">
    <Glass radius={999} className="flex-row items-center gap-2.5 py-2.5 pl-3 pr-4">
      <Icon name="watch" color={palette.inkOnHaze} size={18} />
      <Typography variant="label" className="text-[13px] leading-[17px] text-ink-on-haze">
        {m.auth_session_expired()}
      </Typography>
    </Glass>
  </View>
);

const FailureLine = ({ failure }: { readonly failure: string | undefined }) => (
  <View
    className="min-h-[18px] flex-row items-start gap-2 px-1 pt-0.5"
    accessibilityLiveRegion="polite"
  >
    {failure === undefined ? undefined : (
      <>
        <Icon name="watch" color={palette.statusAlert} size={16} />
        <Typography
          variant="caption"
          className="flex-1 leading-[18px] text-status-alert"
          testID="sign-in-failure"
        >
          {failure}
        </Typography>
      </>
    )}
  </View>
);

type SignInFormProps = {
  readonly expired: boolean;
  readonly signIn: SignIn;
};

export const SignInForm = ({ expired, signIn }: SignInFormProps) => {
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordShown, setPasswordShown] = useState(false);
  const [focusedField, setFocusedField] = useState<"email" | "password" | undefined>(undefined);
  const [failure, setFailure] = useState<string | undefined>(undefined);
  const [submitting, setSubmitting] = useState(false);
  const passwordInput = useRef<ComponentRef<typeof TextInput>>(null);

  const submit = async () => {
    if (submitting) return;

    setSubmitting(true);
    setFailure(undefined);

    const { error } = await signIn({ email: email.trim(), password });

    setSubmitting(false);

    if (error !== null) setFailure(failureOf(error));
  };

  const edit = (set: (value: string) => void) => (value: string) => {
    set(value);
    setFailure(undefined);
  };

  const emailTone = toneOf(focusedField === "email", false);
  const passwordTone = toneOf(focusedField === "password", failure !== undefined);

  return (
    <HazeBackground variant="dawn">
      <StatusBar barStyle="light-content" />
      <KeyboardAvoidingView className="flex-1" behavior="padding">
        <ScrollView
          className="flex-1"
          contentContainerClassName="grow px-4"
          contentContainerStyle={{ paddingTop: insets.top + 56, paddingBottom: insets.bottom + 20 }}
          contentInsetAdjustmentBehavior="never"
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          showsVerticalScrollIndicator={false}
          testID="sign-in-screen"
        >
          <View className="items-center gap-[22px] px-4 pb-9">
            <View style={styles.appIconFrame}>
              <BrandMark size={60} />
            </View>
            <View className="items-center gap-2.5">
              <Typography variant="display" className="text-center" accessibilityRole="header">
                {m.auth_sign_in_headline()}
              </Typography>
              {expired ? undefined : (
                <Typography
                  variant="body"
                  className="text-center leading-[21px] text-ink-on-haze"
                  style={styles.onHaze}
                >
                  {m.auth_sign_in_description()}
                </Typography>
              )}
            </View>
            {expired ? <SessionExpiredNotice /> : undefined}
          </View>
          <HeroCard className="gap-4 px-[18px] pb-[18px] pt-[22px]">
            <Field label={m.auth_email()}>
              <TextInput
                className={`${fieldClassName} ${fieldTones[emailTone]}`}
                style={styles[emailTone]}
                value={email}
                onChangeText={edit(setEmail)}
                onFocus={() => setFocusedField("email")}
                onBlur={() => setFocusedField(undefined)}
                autoCapitalize="none"
                autoComplete="email"
                autoCorrect={false}
                keyboardType="email-address"
                textContentType="emailAddress"
                returnKeyType="next"
                submitBehavior="submit"
                onSubmitEditing={() => passwordInput.current?.focus()}
                placeholder={m.auth_email_placeholder()}
                placeholderTextColor={palette.inkSecondary}
                accessibilityLabel={m.auth_email()}
                testID="sign-in-email"
              />
            </Field>
            <Field label={m.auth_password()}>
              <View>
                <TextInput
                  ref={passwordInput}
                  className={`${fieldClassName} pr-12 ${fieldTones[passwordTone]}`}
                  style={styles[passwordTone]}
                  value={password}
                  onChangeText={edit(setPassword)}
                  onFocus={() => setFocusedField("password")}
                  onBlur={() => setFocusedField(undefined)}
                  secureTextEntry={!passwordShown}
                  autoCapitalize="none"
                  autoComplete="current-password"
                  autoCorrect={false}
                  textContentType="password"
                  returnKeyType="go"
                  onSubmitEditing={() => void submit()}
                  placeholder={m.auth_password_placeholder()}
                  placeholderTextColor={palette.inkSecondary}
                  accessibilityLabel={m.auth_password()}
                  testID="sign-in-password"
                />
                <Pressable
                  className="absolute right-0 top-0 size-11 items-center justify-center rounded-full active:opacity-60"
                  onPress={() => setPasswordShown((shown) => !shown)}
                  accessibilityRole="button"
                  accessibilityLabel={
                    passwordShown ? m.auth_password_hide() : m.auth_password_show()
                  }
                  testID="sign-in-password-visibility"
                >
                  <PasswordVisibilityIcon shown={passwordShown} />
                </Pressable>
              </View>
              <FailureLine failure={failure} />
            </Field>
            <PrimaryButton
              label={submitting ? m.auth_signing_in() : m.auth_sign_in_submit()}
              onPress={() => void submit()}
              disabled={submitting}
              testID="sign-in-submit"
            />
          </HeroCard>
          <View className="flex-1 items-center justify-end gap-2.5 px-6 pt-10">
            <View className="h-px w-6 bg-ink-on-haze opacity-50" />
            <Typography variant="reflective" className="text-[17px] leading-6">
              {m.auth_sign_in_tagline()}
            </Typography>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </HazeBackground>
  );
};

const signInWithEmail: SignIn = async (credentials) => {
  const result = await authClient.signIn.email(credentials);

  if (result.error === null) clearSessionExpired();

  return result;
};

export const SignInScreen = () => (
  <SignInForm expired={useSessionExpired()} signIn={signInWithEmail} />
);
