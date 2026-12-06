import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { HeroCard } from "../../../shared/ui/card.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { SignInFailure } from "../sign-in-failure.ts";
import { SignInField } from "./sign-in-field.tsx";

const styles = StyleSheet.create({
  submit: {
    backgroundColor: palette.tintPrimary,
    backgroundImage: [
      {
        type: "linear-gradient",
        direction: "to bottom",
        colorStops: [
          { color: "#5466d6", positions: ["0%"] },
          { color: palette.tintPrimary, positions: ["100%"] },
        ],
      },
    ],
    boxShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.2), 0 12px 22px -12px rgba(42, 58, 158, 0.8)",
  },
});

export type Credentials = {
  readonly email: string;
  readonly password: string;
};

type SignInFormProps = {
  readonly failure: SignInFailure | undefined;
  readonly submitting: boolean;
  readonly onSubmit: (credentials: Credentials) => void;
};

const failureMessage = (failure: SignInFailure | undefined) => {
  if (failure === undefined) return undefined;

  return SignInFailure.$match(failure, {
    InvalidCredentials: () => m.auth_invalid_credentials(),
    SignInFailed: ({ reason }) => m.auth_failed({ reason }),
  });
};

export const SignInForm = ({ failure, submitting, onSubmit }: SignInFormProps) => {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordShown, setPasswordShown] = useState(false);

  const submit = () => {
    if (!submitting) onSubmit({ email, password });
  };

  return (
    <HeroCard className="gap-4 px-[18px] pt-[22px] pb-[18px]">
      <SignInField
        label={m.auth_email()}
        placeholder={m.auth_email_placeholder()}
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        autoCorrect={false}
        keyboardType="email-address"
        textContentType="emailAddress"
        testID="sign-in-email"
      />
      <SignInField
        label={m.auth_password()}
        placeholder={m.auth_password_placeholder()}
        value={password}
        onChangeText={setPassword}
        secureTextEntry={!passwordShown}
        autoCapitalize="none"
        autoComplete="current-password"
        autoCorrect={false}
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={submit}
        invalid={failure !== undefined && SignInFailure.$is("InvalidCredentials")(failure)}
        message={failureMessage(failure)}
        testID="sign-in-password"
        accessory={
          <Pressable
            className="size-9 items-center justify-center rounded-xl active:opacity-60"
            onPress={() => setPasswordShown((shown) => !shown)}
            hitSlop={4}
            accessibilityRole="button"
            accessibilityLabel={passwordShown ? m.auth_password_hide() : m.auth_password_show()}
            testID="sign-in-password-visibility"
          >
            <Icon name={passwordShown ? "eyeOff" : "eye"} color={palette.inkSecondary} size={20} />
          </Pressable>
        }
      />
      <Pressable
        className="h-[54px] flex-row items-center justify-center gap-2 rounded-[18px] active:opacity-80 disabled:opacity-70"
        style={styles.submit}
        onPress={submit}
        disabled={submitting}
        accessibilityRole="button"
        accessibilityState={{ disabled: submitting, busy: submitting }}
        testID="sign-in-submit"
      >
        <Text className="font-sans-semibold text-[16px] leading-5 text-ink-on-haze">
          {submitting ? m.auth_sign_in_submitting() : m.auth_sign_in_submit()}
        </Text>
        {submitting ? (
          <ActivityIndicator size="small" color={palette.inkOnHaze} />
        ) : (
          <Icon name="arrow" color={palette.inkOnHaze} size={18} />
        )}
      </Pressable>
    </HeroCard>
  );
};
