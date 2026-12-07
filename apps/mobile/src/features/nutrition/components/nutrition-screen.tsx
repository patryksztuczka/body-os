import { foodDayGuidance as foodDayGuidanceAtom } from "@body-os/client-runtime/diagnostics";
import type { FoodJournalStatus } from "@body-os/client-runtime/nutrition";
import {
  closeFoodDay,
  foodDay as foodDayAtom,
  foodEntryDeletions,
  reopenFoodDay,
} from "@body-os/client-runtime/nutrition";
import { weekTrainingLoad } from "@body-os/client-runtime/training";
import type { FoodDayGuidance } from "@body-os/domain/diagnostics/food-day-guidance";
import type { FoodDay } from "@body-os/domain/nutrition/food-day";
import type { Day } from "@body-os/domain/telemetry/day";
import { useAtom, useAtomRefresh, useAtomValue } from "@effect/atom-react";
import { useNavigation } from "@react-navigation/native";
import { Exit } from "effect";
import type { DateTime } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useState } from "react";
import { View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { useHaptics } from "../../../shared/haptics.tsx";
import { dayOf, localNow } from "../../../shared/local-now.ts";
import { QuietButton } from "../../../shared/ui/buttons.tsx";
import { Card } from "../../../shared/ui/card.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import { dayTitle, nextDay, previousDay, weekdayOf } from "../calendar.ts";
import { clockText } from "../clock.ts";
import {
  asksToClose,
  foodDayWithout,
  hasEntries,
  MEAL_HOURS,
  mealToAdd,
  standingOf,
} from "../food-day-view.ts";
import { useFoodFlows } from "../food-flows.ts";
import { DayCardsFor } from "./day-content.tsx";
import type { DayNoteContent } from "./day-content.tsx";
import { DayHeader } from "./day-header.tsx";
import { DayHero } from "./day-hero.tsx";
import { RejectedWritesCard, useFoodJournalStatus } from "./food-journal-notice.tsx";
import { failureReason } from "./nutrition-failure.ts";
import type { NutritionFailure } from "./nutrition-failure.ts";
import { NutritionSkeleton } from "./nutrition-skeleton.tsx";

const trainingSubtitle = (day: Day, trained: boolean | undefined) => {
  const weekday = weekdayOf(day);

  if (trained === undefined) return weekday;

  return trained ? m.food_day_training({ weekday }) : m.food_day_rest({ weekday });
};

const useTrainedOn = (day: Day): boolean | undefined =>
  AsyncResult.match(useAtomValue(weekTrainingLoad(day)), {
    onInitial: () => undefined,
    onFailure: () => undefined,
    onSuccess: ({ value }) => value.recentSessions.some((session) => session.day === day),
  });

const useGuidanceOf = (day: Day): FoodDayGuidance | undefined =>
  AsyncResult.match(useAtomValue(foodDayGuidanceAtom(day)), {
    onInitial: () => undefined,
    onFailure: () => undefined,
    onSuccess: ({ value }) => value,
  });

const addHintOf = (
  foodDay: FoodDay,
  meal: keyof typeof MEAL_HOURS,
  guidance: FoodDayGuidance | undefined,
) => {
  if (!hasEntries(foodDay)) return m.food_add_hint_first();

  const cutoff = guidance?.mealCutoff ?? null;

  return meal === "dinner" && cutoff !== null
    ? cutoff.label
    : m.food_add_hint({
        from: clockText({ hours: MEAL_HOURS[meal].from, minutes: 0 }),
        to: clockText({ hours: MEAL_HOURS[meal].to, minutes: 0 }),
      });
};

const noteOf = (
  guidance: FoodDayGuidance | undefined,
  offline: boolean,
): DayNoteContent | undefined => {
  if (offline) return { text: m.food_offline_note(), testID: "food-day-offline-note" };

  const hint = guidance?.hint ?? null;

  return hint === null ? undefined : { text: hint.text, testID: `food-day-hint-${hint._tag}` };
};

type DayContentProps = {
  readonly foodDay: FoodDay;
  readonly now: DateTime.Zoned;
  readonly today: Day;
  readonly journal: FoodJournalStatus;
};

const DayContent = ({ foodDay, now, today, journal }: DayContentProps) => {
  const offline = !journal.reachable;
  const navigation = useNavigation();
  const flows = useFoodFlows();
  const haptics = useHaptics();
  const [closing, close] = useAtom(closeFoodDay, { mode: "promiseExit" });
  const [reopening, reopen] = useAtom(reopenFoodDay, { mode: "promiseExit" });
  const [failure, setFailure] = useState<string | undefined>(undefined);
  const isToday = foodDay.day === today;
  const toAdd = mealToAdd(foodDay, now, today);
  const guidance = useGuidanceOf(foodDay.day);

  const settle = (exit: Exit.Exit<unknown, NutritionFailure>) => {
    if (Exit.isSuccess(exit)) {
      haptics.success();
      setFailure(undefined);

      return;
    }

    haptics.failure();
    setFailure(failureReason(exit.cause));
  };

  return (
    <View>
      <DayHero
        foodDay={foodDay}
        isToday={isToday}
        onOpenExpenditure={() => flows.openExpenditure(foodDay.day)}
        onReopen={() => void reopen(foodDay.day).then(settle)}
        reopening={reopening.waiting}
        offline={offline}
      />
      {journal.rejected.length === 0 ? undefined : (
        <View className="pb-3">
          <RejectedWritesCard rejected={journal.rejected} />
        </View>
      )}
      <DayCardsFor
        foodDay={foodDay}
        standing={standingOf(foodDay)}
        isToday={isToday}
        asksToClose={asksToClose(foodDay, now, today)}
        closing={closing.waiting}
        mealToAdd={toAdd}
        addHint={toAdd === undefined ? "" : addHintOf(foodDay, toAdd, guidance)}
        failure={failure}
        note={isToday || offline ? noteOf(guidance, offline) : undefined}
        onClose={() => void close(foodDay.day).then(settle)}
        onMore={() =>
          toAdd === undefined ? undefined : flows.addFood({ day: foodDay.day, meal: toAdd })
        }
        onAdd={(meal) => flows.addFood({ day: foodDay.day, meal })}
        onSetGoal={flows.setGoal}
        onOpenMeal={(meal) => navigation.navigate("FoodMeal", { day: foodDay.day, meal })}
      />
    </View>
  );
};

const DayUnavailable = ({
  reason,
  onRetry,
}: {
  readonly reason: string;
  readonly onRetry: () => void;
}) => (
  <Card testID="food-day-unavailable">
    <Typography variant="body">{m.food_unavailable({ reason })}</Typography>
    <View className="flex-row">
      <QuietButton label={m.food_retry()} onPress={onRetry} testID="food-day-retry" />
    </View>
  </Card>
);

export const NutritionScreen = () => {
  const [now] = useState(localNow);
  const today = dayOf(now);
  const [day, setDay] = useState(today);
  const result = useAtomValue(foodDayAtom(day));
  const retry = useAtomRefresh(foodDayAtom(day));
  const deletions = useAtomValue(foodEntryDeletions);
  const trained = useTrainedOn(day);
  const haptics = useHaptics();
  const journal = useFoodJournalStatus();

  const move = (to: Day) => {
    haptics.selection();
    setDay(to);
  };

  return (
    <View testID="food-screen">
      <DayHeader
        title={dayTitle(day, today)}
        subtitle={trainingSubtitle(day, trained)}
        onPrevious={() => move(previousDay(day))}
        onNext={() => move(nextDay(day))}
        hasNext={day < today}
      />
      {AsyncResult.match(result, {
        onInitial: () => <NutritionSkeleton />,
        onFailure: ({ cause }) => (
          <View className="pt-6">
            <DayUnavailable reason={failureReason(cause)} onRetry={retry} />
          </View>
        ),
        onSuccess: ({ value }) => (
          <DayContent
            key={value.day}
            foodDay={foodDayWithout(
              value,
              deletions.map((deletion) => deletion.entry.id),
            )}
            now={now}
            today={today}
            journal={journal}
          />
        ),
      })}
    </View>
  );
};
