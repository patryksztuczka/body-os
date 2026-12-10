import { setBodyProfile } from "@body-os/client-runtime/body";
import { HeightCm } from "@body-os/domain/body/body-profile";
import type { BodyProfile, Sex } from "@body-os/domain/body/body-profile";
import { cn } from "@body-os/ui/lib/utils";
import { useAtom } from "@effect/atom-react";
import { Cause, Exit, Option, Schema } from "effect";
import { useState } from "react";
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { m } from "../../../paraglide/messages.js";
import { decimalText, parseDecimal } from "../../../shared/decimal.ts";
import { useHaptics } from "../../../shared/haptics.tsx";
import { PrimaryButton } from "../../../shared/ui/buttons.tsx";
import { Card } from "../../../shared/ui/card.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { SheetHeader } from "../../../shared/ui/sheet-header.tsx";
import { SheetKeyboardAvoidingView } from "../../../shared/ui/sheet-keyboard-avoiding-view.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";

const isHeightCm = Schema.is(HeightCm);

const styles = StyleSheet.create({
  numeric: { fontVariant: ["lining-nums", "tabular-nums"] },
});

const SEXES: ReadonlyArray<{
  readonly sex: Sex;
  readonly icon: "male" | "female";
  readonly label: () => string;
}> = [
  { sex: "male", icon: "male", label: m.body_profile_sex_male },
  { sex: "female", icon: "female", label: m.body_profile_sex_female },
];

type BodyProfileSheetProps = {
  readonly visible: boolean;
  readonly profile: Option.Option<BodyProfile>;
  readonly onClose: () => void;
};

const BodyProfileSheetContent = ({
  profile,
  onClose,
}: {
  readonly profile: Option.Option<BodyProfile>;
  readonly onClose: () => void;
}) => {
  const insets = useSafeAreaInsets();
  const haptics = useHaptics();
  const [saving, saveProfile] = useAtom(setBodyProfile, { mode: "promiseExit" });

  const [height, setHeight] = useState(() =>
    Option.match(profile, { onNone: () => "", onSome: ({ heightCm }) => decimalText(heightCm) }),
  );

  const [sex, setSex] = useState<Sex | undefined>(() =>
    Option.getOrUndefined(Option.map(profile, (current) => current.sex)),
  );

  const [error, setError] = useState<string | undefined>(undefined);

  const handleSave = () => {
    const heightCm = Option.filter(parseDecimal(height), isHeightCm);

    if (Option.isNone(heightCm) || sex === undefined) {
      setError(m.body_profile_invalid());
      haptics.failure();

      return;
    }

    setError(undefined);
    void saveProfile({ heightCm: heightCm.value, sex }).then((exit) => {
      if (Exit.isSuccess(exit)) {
        haptics.success();
        onClose();

        return;
      }

      haptics.failure();
      setError(m.body_save_failed({ reason: Cause.pretty(exit.cause) }));
    });
  };

  return (
    <SheetKeyboardAvoidingView className="flex-1 justify-end bg-[#141A4A66]">
      <Pressable
        className="flex-1"
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel={m.body_sheet_close()}
        testID="body-profile-sheet-backdrop"
      />
      <View
        className="gap-3.5 rounded-t-[30px] bg-[#F4F5FB] px-4 pt-2.5"
        style={{ paddingBottom: Math.max(insets.bottom, 14) }}
        testID="body-profile-sheet"
      >
        <SheetHeader
          title={m.body_profile_title()}
          closeLabel={m.body_sheet_close()}
          onClose={onClose}
          closeTestID="body-profile-sheet-close"
        />

        <Card className="gap-4">
          <View className="flex-row items-end gap-3">
            <View className="flex-1 gap-1.5">
              <Text className="font-sans-medium text-[13px] leading-[17px] text-ink-primary">
                {m.body_profile_height()}
              </Text>
              <View className="h-11 flex-row items-center rounded-[14px] bg-surface-quiet px-3">
                <TextInput
                  value={height}
                  onChangeText={(text) => {
                    setHeight(text);

                    if (error !== undefined) setError(undefined);
                  }}
                  placeholder="180"
                  placeholderTextColor={palette.inkSecondary}
                  keyboardType="decimal-pad"
                  accessibilityLabel={m.body_profile_height()}
                  testID="body-profile-height"
                  className="flex-1 font-sans-medium text-[16px] leading-5 text-ink-primary"
                  style={styles.numeric}
                />
                <Text className="font-sans text-[13px] leading-[17px] text-ink-secondary">cm</Text>
              </View>
            </View>
            <View className="flex-row rounded-full bg-surface-quiet" accessibilityRole="radiogroup">
              {SEXES.map((option) => {
                const checked = option.sex === sex;

                return (
                  <Pressable
                    key={option.sex}
                    className={cn(
                      "size-11 items-center justify-center rounded-full active:opacity-80",
                      checked ? "bg-tint-primary" : undefined,
                    )}
                    onPress={() => setSex(option.sex)}
                    accessibilityRole="radio"
                    accessibilityLabel={option.label()}
                    accessibilityState={{ checked }}
                    testID={`body-profile-sex-${option.sex}`}
                  >
                    <Icon
                      name={option.icon}
                      color={checked ? palette.inkOnHaze : palette.inkSecondary}
                      size={20}
                    />
                  </Pressable>
                );
              })}
            </View>
          </View>
        </Card>

        {error === undefined ? undefined : (
          <Typography
            variant="caption"
            className="px-1 text-status-alert"
            testID="body-profile-status"
          >
            {error}
          </Typography>
        )}

        <PrimaryButton
          label={saving.waiting ? m.body_saving() : m.body_profile_sheet_save()}
          onPress={handleSave}
          disabled={saving.waiting || height.trim() === "" || sex === undefined}
          testID="body-profile-sheet-save"
        />
      </View>
    </SheetKeyboardAvoidingView>
  );
};

export const BodyProfileSheet = ({ visible, profile, onClose }: BodyProfileSheetProps) => (
  <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
    {visible ? <BodyProfileSheetContent profile={profile} onClose={onClose} /> : undefined}
  </Modal>
);
