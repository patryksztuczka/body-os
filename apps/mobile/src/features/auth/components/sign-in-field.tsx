import { useState } from "react";
import type { ReactNode } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import type { TextInputProps } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";

import { palette } from "../../../shared/ui/palette.ts";
import { Typography } from "../../../shared/ui/typography.tsx";

const styles = StyleSheet.create({
  quiet: {
    backgroundColor: palette.surfaceQuiet,
    borderColor: "rgba(27, 34, 54, 0.063)",
    borderWidth: 1,
  },
  focused: {
    backgroundColor: "#ffffff",
    borderColor: palette.tintPrimary,
    borderWidth: 1.5,
    boxShadow: "0 0 0 4px rgba(67, 85, 199, 0.11)",
  },
  invalid: {
    backgroundColor: "#ffffff",
    borderColor: palette.statusAlert,
    borderWidth: 1.5,
    boxShadow: "0 0 0 4px rgba(192, 58, 75, 0.1)",
  },
});

const AlarmMark = () => (
  <Svg width={16} height={16} viewBox="0 0 24 24">
    <Circle cx={12} cy={12} r={9} fill={palette.statusAlert} />
    <Path d="M12 7.5v5.5" stroke={palette.inkOnHaze} strokeWidth={2.2} strokeLinecap="round" />
    <Circle cx={12} cy={16.5} r={1.3} fill={palette.inkOnHaze} />
  </Svg>
);

type SignInFieldProps = Omit<TextInputProps, "style" | "className" | "onFocus" | "onBlur"> & {
  readonly label: string;
  readonly testID: string;
  readonly invalid?: boolean;
  readonly message?: string | undefined;
  readonly accessory?: ReactNode;
};

export const SignInField = ({
  label,
  testID,
  invalid = false,
  message,
  accessory,
  ...input
}: SignInFieldProps) => {
  const [focused, setFocused] = useState(false);
  const frame = invalid ? styles.invalid : focused ? styles.focused : styles.quiet;

  return (
    <View className="gap-[7px]">
      <Typography variant="caption" className="pl-1 font-sans-medium">
        {label}
      </Typography>
      <View
        className="h-[52px] flex-row items-center rounded-2xl pl-4"
        style={[frame, { paddingRight: accessory === undefined ? 16 : 8 }]}
      >
        <TextInput
          {...input}
          className="h-full flex-1 font-sans text-[16px] text-ink-primary"
          placeholderTextColor={palette.inkSecondary}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          accessibilityLabel={label}
          testID={testID}
        />
        {accessory}
      </View>
      {message === undefined ? undefined : (
        <View className="flex-row items-start gap-2 px-1 pt-0.5" accessibilityRole="alert">
          <AlarmMark />
          <Typography variant="caption" className="flex-1 leading-[18px] text-status-alert">
            {message}
          </Typography>
        </View>
      )}
    </View>
  );
};
