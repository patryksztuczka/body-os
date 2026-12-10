import { cn } from "@body-os/ui/lib/utils";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { useHaptics } from "../../../shared/haptics.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import type { IconName } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { Typography } from "../../../shared/ui/typography.tsx";
import type { BadgeTone } from "../planned-workouts.ts";

const styles = StyleSheet.create({
  numeric: { fontVariant: ["lining-nums", "tabular-nums"] },
});

const chipSurfaces = {
  card: "bg-surface-card",
  quiet: "bg-surface-quiet",
} as const;

const chipStates = {
  radio: (picked: boolean) => ({ "aria-checked": picked }),
  checkbox: (picked: boolean) => ({ "aria-checked": picked }),
  tab: (picked: boolean) => ({ "aria-selected": picked }),
  button: () => ({}),
} as const;

type ChipProps = {
  readonly label: string;
  readonly picked: boolean;
  readonly onPress: () => void;
  readonly role?: keyof typeof chipStates;
  readonly surface?: keyof typeof chipSurfaces;
  readonly compact?: boolean;
  readonly disabled?: boolean;
  readonly accessibilityLabel?: string;
  readonly testID: string;
};

export const Chip = ({
  label,
  picked,
  onPress,
  role = "radio",
  surface = "quiet",
  compact = false,
  disabled = false,
  accessibilityLabel = label,
  testID,
}: ChipProps) => {
  const haptics = useHaptics();
  const state = chipStates[role](picked);

  return (
    <Pressable
      {...state}
      className={cn(
        "h-11 min-w-11 items-center justify-center rounded-full active:opacity-80 disabled:opacity-50",
        compact ? "px-2.5" : "px-4",
        picked ? "bg-tint-primary" : chipSurfaces[surface],
      )}
      onPress={() => {
        haptics.selection();
        onPress();
      }}
      disabled={disabled}
      accessibilityRole={role}
      accessibilityState={{ disabled }}
      accessibilityLabel={accessibilityLabel}
      testID={testID}
    >
      <Text
        className={cn(
          "font-sans-medium text-[14px] leading-5",
          picked ? "text-ink-on-haze" : "text-ink-primary",
        )}
        style={styles.numeric}
      >
        {label}
      </Text>
    </Pressable>
  );
};

const iconTones = {
  quiet: { surface: "bg-surface-quiet", color: palette.inkPrimary },
  plain: { surface: "", color: palette.inkSecondary },
} as const;

type IconButtonProps = {
  readonly icon: IconName;
  readonly onPress: () => void;
  readonly accessibilityLabel: string;
  readonly testID: string;
  readonly disabled?: boolean;
  readonly tone?: keyof typeof iconTones;
};

export const IconButton = ({
  icon,
  onPress,
  accessibilityLabel,
  testID,
  disabled = false,
  tone = "quiet",
}: IconButtonProps) => (
  <Pressable
    className={cn(
      "size-11 items-center justify-center rounded-full active:opacity-70 disabled:opacity-40",
      iconTones[tone].surface,
    )}
    onPress={onPress}
    disabled={disabled}
    accessibilityRole="button"
    accessibilityLabel={accessibilityLabel}
    accessibilityState={{ disabled }}
    testID={testID}
  >
    <Icon name={icon} color={iconTones[tone].color} size={18} />
  </Pressable>
);

type StepperProps = {
  readonly label: string;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly onChange: (value: number) => void;
  readonly testID: string;
};

export const Stepper = ({ label, value, min, max, onChange, testID }: StepperProps) => {
  const haptics = useHaptics();

  const step = (next: number) => {
    haptics.selection();
    onChange(next);
  };

  return (
    <View className="flex-row items-center">
      <IconButton
        icon="minus"
        onPress={() => step(value - 1)}
        disabled={value <= min}
        accessibilityLabel={m.training_stepper_less({ label })}
        testID={`${testID}-less`}
      />
      <Typography variant="label" numeric className="w-9 text-center" testID={testID}>
        {value}
      </Typography>
      <IconButton
        icon="plus"
        onPress={() => step(value + 1)}
        disabled={value >= max}
        accessibilityLabel={m.training_stepper_more({ label })}
        testID={`${testID}-more`}
      />
    </View>
  );
};

const badgeTones: Record<BadgeTone, { readonly surface: string; readonly text: string }> = {
  ok: { surface: "bg-status-ok-bg", text: "text-status-ok" },
  tint: { surface: "bg-tint-soft", text: "text-tint-primary" },
  quiet: { surface: "bg-surface-quiet", text: "text-ink-secondary" },
  watch: { surface: "bg-status-watch-bg", text: "text-status-watch" },
  alert: { surface: "bg-status-alert-bg", text: "text-status-alert" },
};

export const Badge = ({
  tone,
  label,
  testID,
}: {
  readonly tone: BadgeTone;
  readonly label: string;
  readonly testID?: string;
}) => (
  <View className={cn("self-start rounded-full px-2 py-0.5", badgeTones[tone].surface)}>
    <Text
      className={cn("font-sans-medium text-[12px] leading-4", badgeTones[tone].text)}
      style={styles.numeric}
      numberOfLines={1}
      testID={testID}
    >
      {label}
    </Text>
  </View>
);

const statusTones = {
  ok: "text-status-ok",
  alert: "text-status-alert",
} as const;

export type Status = { readonly tone: keyof typeof statusTones; readonly text: string };

export const StatusLine = ({
  status,
  testID,
}: {
  readonly status: Status | undefined;
  readonly testID: string;
}) => (
  <View className="min-h-[17px]" accessibilityLiveRegion="polite">
    {status === undefined ? undefined : (
      <Typography variant="caption" className={statusTones[status.tone]} testID={testID}>
        {status.text}
      </Typography>
    )}
  </View>
);

type FieldProps = {
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly placeholder: string;
  readonly keyboard?: "default" | "decimal-pad";
  readonly className?: string;
  readonly testID: string;
};

export const Field = ({
  label,
  value,
  onChange,
  placeholder,
  keyboard = "default",
  className,
  testID,
}: FieldProps) => (
  <TextInput
    className={cn(
      "h-11 rounded-[14px] bg-surface-quiet px-4 font-sans text-[15px] text-ink-primary",
      className,
    )}
    style={styles.numeric}
    placeholderTextColorClassName="accent-ink-secondary"
    value={value}
    onChangeText={onChange}
    placeholder={placeholder}
    keyboardType={keyboard}
    accessibilityLabel={label}
    returnKeyType="done"
    testID={testID}
  />
);
