import {
  deleteFoodEntryAfterUndoWindow,
  foodDay as foodDayAtom,
  foodEntryDeletions,
  setMealTime,
  undoFoodEntryDeletion,
} from "@body-os/client-runtime/nutrition";
import type { FoodEntryDeletion } from "@body-os/client-runtime/nutrition";
import type { FoodDay, FoodDayEntry, FoodDayMeal } from "@body-os/domain/nutrition/food-day";
import type { Meal } from "@body-os/domain/nutrition/meal";
import type { Day } from "@body-os/domain/telemetry/day";
import { cn } from "@body-os/ui/lib/utils";
import { useAtom, useAtomSet, useAtomValue } from "@effect/atom-react";
import { useNavigation } from "@react-navigation/native";
import type { StaticScreenProps } from "@react-navigation/native";
import { Exit } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { formatWhole } from "../../../shared/decimal.ts";
import { useHaptics } from "../../../shared/haptics.tsx";
import { dayOf, localNow } from "../../../shared/local-now.ts";
import { Card } from "../../../shared/ui/card.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { dayShortLabel } from "../calendar.ts";
import { clockOf, eatenAtOn, timeOf } from "../clock.ts";
import { foodDayWithout, mealOf } from "../food-day-view.ts";
import { useFoodFlows } from "../food-flows.ts";
import { addToMealLabel, mealName } from "../labels.ts";
import { AddRow } from "./add-row.tsx";
import { FoodStackFrame } from "./food-stack-frame.tsx";
import { GlassButton } from "./glass-controls.tsx";
import { MealTimeSheet } from "./meal-time-sheet.tsx";
import { failureReason } from "./nutrition-failure.ts";
import { NutritionSkeleton } from "./nutrition-skeleton.tsx";
import { SwipeToDelete } from "./swipe-to-delete.tsx";
import { UndoBar } from "./undo-bar.tsx";

const styles = StyleSheet.create({
  numeric: { fontVariant: ["lining-nums", "tabular-nums"] },
});

export const entryDetail = (entry: FoodDayEntry): string =>
  [
    entry.brand,
    entry.amountLabel,
    m.food_entry_protein({ protein: formatWhole(entry.intake.protein) }),
  ]
    .filter((part) => part !== null)
    .join(" · ");

const EntryRow = ({
  entry,
  first,
  editable,
  onOpen,
  onDelete,
}: {
  readonly entry: FoodDayEntry;
  readonly first: boolean;
  readonly editable: boolean;
  readonly onOpen: () => void;
  readonly onDelete: () => void;
}) => (
  <View className={cn(first ? undefined : "border-t border-surface-divider")}>
    <SwipeToDelete
      enabled={editable}
      deleteLabel={m.food_entry_delete()}
      deleteA11yLabel={m.food_entry_delete_named({ name: entry.name })}
      deleteTestID={`food-meal-entry-delete-${entry.id}`}
      onDelete={onDelete}
    >
      {({ revealed, hide }) => (
        <Pressable
          className="flex-row items-center gap-3 py-3.5 active:opacity-70"
          onPress={revealed ? hide : onOpen}
          accessibilityRole="button"
          accessibilityLabel={m.food_entry_open({
            name: entry.name,
            kcal: formatWhole(entry.intake.calories),
          })}
          accessibilityActions={editable ? [{ name: "delete", label: m.food_entry_delete() }] : []}
          onAccessibilityAction={(event) => {
            if (event.nativeEvent.actionName === "delete") onDelete();
          }}
          testID={`food-meal-entry-${entry.id}`}
        >
          <View className="flex-1 gap-0.5">
            <Text
              className="font-sans-semibold text-[16px] leading-[21px] text-ink-primary"
              numberOfLines={1}
            >
              {entry.name}
            </Text>
            <Text
              className="font-sans text-[13px] leading-[17px] text-ink-secondary"
              numberOfLines={1}
            >
              {entryDetail(entry)}
            </Text>
          </View>
          <Text
            className="font-sans-medium text-[15px] leading-5 text-ink-primary"
            style={styles.numeric}
          >
            {formatWhole(entry.intake.calories)}
          </Text>
          <Icon name="forward" color={palette.inkSecondary} size={14} />
        </Pressable>
      )}
    </SwipeToDelete>
  </View>
);

type MealContentProps = {
  readonly foodDay: FoodDay;
  readonly meal: Meal;
  readonly shown: FoodDayMeal | undefined;
};

const MealContent = ({ foodDay, meal, shown }: MealContentProps) => {
  const navigation = useNavigation();
  const flows = useFoodFlows();
  const haptics = useHaptics();
  const scheduleDeletion = useAtomSet(deleteFoodEntryAfterUndoWindow);
  const [moving, move] = useAtom(setMealTime, { mode: "promiseExit" });
  const [timing, setTiming] = useState(false);
  const [failure, setFailure] = useState<string | undefined>(undefined);
  const editable = foodDay.closedAt === null;
  const entries = shown?.entries ?? [];
  const target = { day: foodDay.day, meal };

  return (
    <View className="gap-3">
      <Card className="gap-0 px-5 pt-1.5 pb-2" testID="food-meal-entries">
        {entries.map((entry, index) => (
          <EntryRow
            key={entry.id}
            entry={entry}
            first={index === 0}
            editable={editable}
            onOpen={() => navigation.navigate("FoodEntry", { day: foodDay.day, entryId: entry.id })}
            onDelete={() => {
              haptics.selection();
              scheduleDeletion(entry);
            }}
          />
        ))}
        {entries.length === 0 ? (
          <Text
            className="py-3.5 font-sans text-[15px] leading-5 text-ink-secondary"
            testID="food-meal-empty"
          >
            {m.food_meal_empty()}
          </Text>
        ) : undefined}
        {editable ? (
          <AddRow
            label={addToMealLabel[meal]()}
            onPress={() => flows.addFood(target)}
            testID="food-meal-add"
            className="border-t border-surface-divider pt-3 pb-2.5"
          />
        ) : undefined}
      </Card>
      <View className="flex-row gap-2">
        <GlassButton
          label={m.food_meal_save_recipe()}
          onPress={() => flows.saveMealAsRecipe(target, entries)}
          disabled={entries.length === 0}
          testID="food-meal-save-recipe"
        />
        <GlassButton
          label={m.food_meal_change_time()}
          onPress={() => {
            setFailure(undefined);
            setTiming(true);
          }}
          disabled={!editable || shown === undefined}
          testID="food-meal-change-time"
        />
      </View>
      {editable ? undefined : (
        <Text
          className="px-4 pt-2 text-center font-sans text-[13px] leading-[19px] text-white/80"
          testID="food-meal-closed"
        >
          {m.food_closed_hint()}
        </Text>
      )}
      {shown === undefined ? undefined : (
        <MealTimeSheet
          open={timing}
          dayLabel={dayShortLabel(foodDay.day, dayOf(localNow()))}
          initial={{ meal, clock: clockOf(shown.eatenAt) }}
          picksMeal={false}
          busy={moving.waiting}
          failure={failure}
          onClose={() => setTiming(false)}
          onDone={({ clock }) =>
            void move({ day: foodDay.day, meal, eatenAt: eatenAtOn(foodDay.day, clock) }).then(
              (exit) => {
                if (Exit.isSuccess(exit)) {
                  haptics.success();
                  setTiming(false);

                  return;
                }

                haptics.failure();
                setFailure(failureReason(exit.cause));
              },
            )
          }
        />
      )}
    </View>
  );
};

const latestAwaiting = (deletions: ReadonlyArray<FoodEntryDeletion>, day: Day) =>
  deletions.filter((deletion) => !deletion.sent && deletion.entry.day === day).at(-1);

export const MealScreen = ({
  route,
}: StaticScreenProps<{ readonly day: Day; readonly meal: Meal }>) => {
  const { day, meal } = route.params;
  const navigation = useNavigation();
  const result = useAtomValue(foodDayAtom(day));
  const [deletions, setDeletions] = useAtom(foodEntryDeletions);
  const haptics = useHaptics();

  const visible = AsyncResult.map(result, (value) =>
    foodDayWithout(
      value,
      deletions.map((deletion) => deletion.entry.id),
    ),
  );

  const shown = AsyncResult.isSuccess(visible) ? mealOf(visible.value, meal) : undefined;

  const subtitle =
    shown === undefined
      ? undefined
      : m.food_meal_subtitle({
          day: dayShortLabel(day, dayOf(localNow())),
          time: timeOf(shown.eatenAt),
          kcal: formatWhole(shown.intake.calories),
          protein: formatWhole(shown.intake.protein),
        });

  return (
    <FoodStackFrame
      title={mealName[meal]()}
      subtitle={subtitle}
      onBack={() => navigation.goBack()}
      testID="food-meal-screen"
      footer={
        <UndoBar
          deletion={latestAwaiting(deletions, day)}
          onUndo={(deletion) => {
            haptics.selection();
            setDeletions((current) => undoFoodEntryDeletion(current, deletion.entry.id));
          }}
        />
      }
    >
      {AsyncResult.match(visible, {
        onInitial: () => <NutritionSkeleton />,
        onFailure: ({ cause }) => (
          <Text
            className="font-sans text-[15px] leading-5 text-ink-on-haze"
            testID="food-meal-unavailable"
          >
            {m.food_unavailable({ reason: failureReason(cause) })}
          </Text>
        ),
        onSuccess: ({ value }) => <MealContent foodDay={value} meal={meal} shown={shown} />,
      })}
    </FoodStackFrame>
  );
};
