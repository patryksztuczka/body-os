import { logBodyMeasurement } from "@body-os/client-runtime/body";
import { WeighIn, WeightKg } from "@body-os/domain/body/weigh-in";
import { DateTime, Option, Schema } from "effect";
import { useState } from "react";
import { View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { parseDecimal } from "../../../shared/decimal.ts";
import { Card } from "../../../shared/ui/card.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import { NumberField } from "./number-field.tsx";
import { SaveStatus } from "./save-status.tsx";
import { useAutosave } from "./use-autosave.ts";
import { useSave } from "./use-save.ts";

const isWeightKg = Schema.is(WeightKg);

export const WeighInCard = () => {
  const [weight, setWeight] = useState("");
  const [takenAt, setTakenAt] = useState<DateTime.Utc | undefined>(undefined);
  const { state, run, refuse } = useSave(logBodyMeasurement);

  const save = () => {
    if (weight.trim() === "") return;

    const weightKg = Option.filter(parseDecimal(weight), isWeightKg);

    if (Option.isNone(weightKg)) return refuse(m.body_weigh_in_invalid());

    const at = takenAt ?? DateTime.nowUnsafe();

    setTakenAt(at);
    void run({
      weighIns: [
        new WeighIn({
          takenAt: at,
          weightKg: weightKg.value,
          source: "manual",
          biaReading: Option.none(),
        }),
      ],
    });
  };

  const flush = useAutosave(weight, save);

  return (
    <Card testID="body-weigh-in">
      <Typography variant="title">{m.body_weigh_in_title()}</Typography>
      <View className="flex-row">
        <NumberField
          label={m.body_weigh_in_weight()}
          value={weight}
          onChangeText={setWeight}
          onBlur={flush}
          placeholder="82,4"
          testID="body-weigh-in-weight"
        />
        <View className="flex-1" />
      </View>
      <SaveStatus state={state} testID="body-weigh-in-status" />
    </Card>
  );
};
