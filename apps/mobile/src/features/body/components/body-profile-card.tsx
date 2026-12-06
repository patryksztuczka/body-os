import { setBodyProfile } from "@body-os/client-runtime/body";
import { HeightCm } from "@body-os/domain/body/body-profile";
import type { BodyProfile, Sex } from "@body-os/domain/body/body-profile";
import { cn } from "@body-os/ui/lib/utils";
import { Option, Schema } from "effect";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { decimalText, parseDecimal } from "../../../shared/decimal.ts";
import { PrimaryButton } from "../../../shared/ui/buttons.tsx";
import { Card } from "../../../shared/ui/card.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import { NumberField } from "./number-field.tsx";
import { SaveStatus } from "./save-status.tsx";
import { useSave } from "./use-save.ts";

const isHeightCm = Schema.is(HeightCm);

const SEXES: ReadonlyArray<{ readonly sex: Sex; readonly label: () => string }> = [
  { sex: "male", label: m.body_profile_sex_male },
  { sex: "female", label: m.body_profile_sex_female },
];

export const BodyProfileCard = ({ profile }: { readonly profile: Option.Option<BodyProfile> }) => {
  const [height, setHeight] = useState(() =>
    Option.match(profile, { onNone: () => "", onSome: ({ heightCm }) => decimalText(heightCm) }),
  );

  const [sex, setSex] = useState<Sex | undefined>(() =>
    Option.getOrUndefined(Option.map(profile, (current) => current.sex)),
  );

  const { state, saving, run, refuse } = useSave(setBodyProfile);

  const save = async () => {
    const heightCm = Option.filter(parseDecimal(height), isHeightCm);

    if (Option.isNone(heightCm) || sex === undefined) return refuse(m.body_profile_invalid());

    await run({ heightCm: heightCm.value, sex });
  };

  return (
    <Card testID="body-profile">
      <Typography variant="title">{m.body_profile_title()}</Typography>
      <Typography variant="caption">{m.body_profile_body()}</Typography>
      <View className="flex-row items-end gap-3">
        <NumberField
          label={m.body_profile_height()}
          value={height}
          onChangeText={setHeight}
          placeholder="180"
          testID="body-profile-height"
        />
        <View
          className="flex-1 flex-row rounded-full bg-surface-quiet"
          accessibilityRole="radiogroup"
        >
          {SEXES.map((option) => {
            const checked = option.sex === sex;

            return (
              <Pressable
                key={option.sex}
                className={cn(
                  "min-h-11 flex-1 items-center justify-center rounded-full active:opacity-80",
                  checked ? "bg-tint-primary" : undefined,
                )}
                onPress={() => setSex(option.sex)}
                accessibilityRole="radio"
                accessibilityState={{ checked }}
                testID={`body-profile-sex-${option.sex}`}
              >
                <Text
                  className={cn(
                    "font-sans-medium text-[14px] leading-5",
                    checked ? "text-ink-on-haze" : "text-ink-secondary",
                  )}
                >
                  {option.label()}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
      <View className="flex-row items-center justify-between gap-3">
        <View className="flex-1">
          <SaveStatus state={state} testID="body-profile-status" />
        </View>
        <PrimaryButton
          label={m.body_profile_save()}
          onPress={() => void save()}
          disabled={saving}
          testID="body-profile-save"
        />
      </View>
    </Card>
  );
};
