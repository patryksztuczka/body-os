import type { MuscleGroupVolume, TrainingLoad } from "@body-os/domain/training/training-load";
import { Array as Arr, Order } from "effect";
import { View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { Card } from "../../../shared/ui/card.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import { dayLabel, muscleGroupLabel, workingSetsText } from "../labels.ts";

const byWorkingSetsDescending = Order.flip(
  Order.mapInput(Order.Number, (entry: MuscleGroupVolume) => entry.workingSets),
);

const MIN_SCALE_SETS = 10;

export const WeeklyVolumeCard = ({ load }: { readonly load: TrainingLoad }) => {
  const volume = Arr.sort(
    load.weeklyVolume.filter((entry) => entry.workingSets > 0),
    byWorkingSetsDescending,
  );

  const scale = Math.max(MIN_SCALE_SETS, ...volume.map((entry) => entry.workingSets));

  return (
    <Card testID="training-volume">
      <View className="gap-0.5">
        <Typography variant="title">{m.training_volume_title()}</Typography>
        <Typography variant="caption" numeric testID="training-volume-week">
          {m.training_volume_week({ from: dayLabel(load.weekStart), to: dayLabel(load.weekEnd) })}
        </Typography>
      </View>
      {volume.length === 0 ? (
        <Typography variant="caption" testID="training-volume-empty">
          {m.training_volume_empty()}
        </Typography>
      ) : (
        volume.map((entry) => (
          <View
            key={entry.muscleGroup}
            className="gap-1"
            testID={`training-volume-${entry.muscleGroup}`}
          >
            <View className="flex-row items-baseline justify-between">
              <Typography variant="body">{muscleGroupLabel(entry.muscleGroup)}</Typography>
              <Typography
                variant="label"
                numeric
                testID={`training-volume-${entry.muscleGroup}-sets`}
              >
                {workingSetsText(entry.workingSets)}
              </Typography>
            </View>
            <View className="h-1.5 overflow-hidden rounded-full bg-surface-quiet">
              <View
                className="h-full rounded-full bg-tint-primary"
                style={{ width: `${Math.min(100, (entry.workingSets / scale) * 100)}%` }}
              />
            </View>
          </View>
        ))
      )}
    </Card>
  );
};
