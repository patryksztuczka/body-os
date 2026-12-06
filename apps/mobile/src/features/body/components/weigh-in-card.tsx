import { logBodyMeasurement } from "@body-os/client-runtime/body";
import { WeighIn, WeightKg } from "@body-os/domain/body/weigh-in";
import { DateTime, Option, Schema } from "effect";
import { useState } from "react";
import { View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { parseDecimal } from "../../../shared/decimal.ts";
import { PrimaryButton } from "../../../shared/ui/buttons.tsx";
import { Card } from "../../../shared/ui/card.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import { NumberField } from "./number-field.tsx";
import { SaveStatus } from "./save-status.tsx";
import { useSave } from "./use-save.ts";

const isWeightKg = Schema.is(WeightKg);

export const WeighInCard = () => {
  const [weight, setWeight] = useState("");
  const { state, saving, run, refuse } = useSave(logBodyMeasurement);

  const save = async () => {
    const weightKg = Option.filter(parseDecimal(weight), isWeightKg);

    if (Option.isNone(weightKg)) return refuse(m.body_weigh_in_invalid());

    const saved = await run({
      weighIns: [
        new WeighIn({
          takenAt: DateTime.nowUnsafe(),
          weightKg: weightKg.value,
          source: "manual",
          biaReading: Option.none(),
        }),
      ],
    });

    if (saved) setWeight("");
  };

  return (
    <Card testID="body-weigh-in">
      <Typography variant="title">{m.body_weigh_in_title()}</Typography>
      <View className="flex-row items-end gap-3">
        <NumberField
          label={m.body_weigh_in_weight()}
          value={weight}
          onChangeText={setWeight}
          placeholder="82,4"
          testID="body-weigh-in-weight"
        />
        <PrimaryButton
          label={m.body_weigh_in_save()}
          onPress={() => void save()}
          disabled={saving}
          testID="body-weigh-in-save"
        />
      </View>
      <SaveStatus state={state} testID="body-weigh-in-status" />
    </Card>
  );
};
