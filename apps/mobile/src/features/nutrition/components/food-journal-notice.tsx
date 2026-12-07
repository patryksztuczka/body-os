import {
  dismissRejectedWrites,
  foodDaySavedAt,
  foodJournalStatus,
} from "@body-os/client-runtime/nutrition";
import type { FoodJournalStatus } from "@body-os/client-runtime/nutrition";
import type { Day } from "@body-os/domain/telemetry/day";
import { useAtomSet, useAtomValue } from "@effect/atom-react";
import { DateTime } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Text, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { QuietButton } from "../../../shared/ui/buttons.tsx";
import { Card } from "../../../shared/ui/card.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import { timeOf } from "../clock.ts";

const REACHABLE: FoodJournalStatus = { reachable: true, pending: 0, rejected: [] };

export const useFoodJournalStatus = (): FoodJournalStatus =>
  AsyncResult.getOrElse(useAtomValue(foodJournalStatus), () => REACHABLE);

const savedAtText = (savedAt: DateTime.Utc | null) =>
  savedAt === null
    ? m.food_offline()
    : m.food_offline_since({ time: timeOf(DateTime.setZone(savedAt, DateTime.zoneMakeLocal())) });

export const OfflineChip = ({ day }: { readonly day: Day }) => {
  const savedAt = AsyncResult.getOrElse(useAtomValue(foodDaySavedAt(day)), () => null);

  return (
    <View
      className="mt-2 h-7 flex-row items-center gap-1.5 rounded-full bg-black/20 px-3"
      accessible
      testID="food-day-offline"
    >
      <Icon name="wifiOff" color="rgba(255, 255, 255, 0.9)" size={14} />
      <Text className="font-sans-medium text-[13px] leading-[17px] text-white/90">
        {savedAtText(savedAt)}
      </Text>
    </View>
  );
};

export const RejectedWritesCard = ({
  rejected,
}: {
  readonly rejected: FoodJournalStatus["rejected"];
}) => {
  const dismiss = useAtomSet(dismissRejectedWrites);
  const closed = rejected.some((write) => write.reason === "FoodDayClosedError");

  return (
    <Card testID="food-journal-rejected">
      <Typography variant="body">
        {closed ? m.food_rejected_closed() : m.food_rejected_other()}
      </Typography>
      <View className="flex-row">
        <QuietButton
          label={m.food_rejected_dismiss()}
          onPress={() => dismiss()}
          testID="food-journal-rejected-dismiss"
        />
      </View>
    </Card>
  );
};
