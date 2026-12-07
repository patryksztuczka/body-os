import { setBodyProfile } from "@body-os/client-runtime/body";
import { HeightCm } from "@body-os/domain/body/body-profile";
import type { BodyProfile, Sex } from "@body-os/domain/body/body-profile";
import { cn } from "@body-os/ui/lib/utils";
import { Option, Schema } from "effect";
import { useState } from "react";
import { Pressable, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { decimalText, parseDecimal } from "../../../shared/decimal.ts";
import { Card } from "../../../shared/ui/card.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { Typography } from "../../../shared/ui/typography.tsx";
import { NumberField } from "./number-field.tsx";
import { SaveStatus } from "./save-status.tsx";
import { useAutosave } from "./use-autosave.ts";
import { useSave } from "./use-save.ts";

const isHeightCm = Schema.is(HeightCm);

const SEXES: ReadonlyArray<{
  readonly sex: Sex;
  readonly icon: "male" | "female";
  readonly label: () => string;
}> = [
  { sex: "male", icon: "male", label: m.body_profile_sex_male },
  { sex: "female", icon: "female", label: m.body_profile_sex_female },
];

export const BodyProfileCard = ({ profile }: { readonly profile: Option.Option<BodyProfile> }) => {
  const [height, setHeight] = useState(() =>
    Option.match(profile, { onNone: () => "", onSome: ({ heightCm }) => decimalText(heightCm) }),
  );

  const [sex, setSex] = useState<Sex | undefined>(() =>
    Option.getOrUndefined(Option.map(profile, (current) => current.sex)),
  );

  const { state, run, refuse } = useSave(setBodyProfile);

  const save = () => {
    if (height.trim() === "" || sex === undefined) return;

    const heightCm = Option.filter(parseDecimal(height), isHeightCm);

    if (Option.isNone(heightCm)) return refuse(m.body_profile_invalid());

    void run({ heightCm: heightCm.value, sex });
  };

  const flush = useAutosave(`${height}|${sex ?? ""}`, save);

  return (
    <Card testID="body-profile">
      <Typography variant="title">{m.body_profile_title()}</Typography>
      <Typography variant="caption">{m.body_profile_body()}</Typography>
      <View className="flex-row items-end gap-3">
        <NumberField
          label={m.body_profile_height()}
          value={height}
          onChangeText={setHeight}
          onBlur={flush}
          placeholder="180"
          testID="body-profile-height"
        />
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
      <SaveStatus state={state} testID="body-profile-status" />
    </Card>
  );
};
