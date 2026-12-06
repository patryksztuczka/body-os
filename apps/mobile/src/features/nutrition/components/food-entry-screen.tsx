import {
  catalogProduct,
  deleteFoodEntryAfterUndoWindow,
  favourites,
  foodDay as foodDayAtom,
  foodEntryDeletions,
  setFavourite,
  updateFoodEntry,
} from "@body-os/client-runtime/nutrition";
import { ATTRIBUTION } from "@body-os/domain/nutrition/catalog-product";
import type { Barcode } from "@body-os/domain/nutrition/catalog-product";
import type { FoodDay, FoodDayEntry } from "@body-os/domain/nutrition/food-day";
import type { FoodEntryId } from "@body-os/domain/nutrition/food-entry";
import type { Intake } from "@body-os/domain/nutrition/intake";
import type { Product } from "@body-os/domain/nutrition/product";
import type { Day } from "@body-os/domain/telemetry/day";
import { cn } from "@body-os/ui/lib/utils";
import { useAtom, useAtomSet, useAtomValue } from "@effect/atom-react";
import { useNavigation } from "@react-navigation/native";
import type { StaticScreenProps } from "@react-navigation/native";
import { Exit } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useState } from "react";
import type { ReactNode } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { m } from "../../../paraglide/messages.js";
import { useHaptics } from "../../../shared/haptics.tsx";
import { dayOf, localNow } from "../../../shared/local-now.ts";
import { PrimaryButton } from "../../../shared/ui/buttons.tsx";
import { Card, HeroCard } from "../../../shared/ui/card.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { dayShortLabel } from "../calendar.ts";
import { clockOf, eatenAtOn, timeOf } from "../clock.ts";
import {
  canStepDown,
  canStepUp,
  changeOf,
  changesOf,
  draftOf,
  hasChanges,
  intakeOfDraft,
  isUnit,
  quantityCaption,
  steppedDown,
  steppedUp,
  unitsOf,
  withUnit,
} from "../entry-draft.ts";
import type { EntryDraft, EntryUnit } from "../entry-draft.ts";
import { foodDayWithout, formatTenths, formatWhole } from "../food-day-view.ts";
import { barcodeOf, isFavourite } from "../food-reference.ts";
import { mealName } from "../labels.ts";
import { FoodStackFrame } from "./food-stack-frame.tsx";
import { GlassCircleButton } from "./glass-controls.tsx";
import { MealTimeSheet } from "./meal-time-sheet.tsx";
import { failureReason } from "./nutrition-failure.ts";

const styles = StyleSheet.create({
  numeric: { fontVariant: ["lining-nums", "tabular-nums"] },
  stepper: {
    boxShadow: "inset 0 1px 0 #ffffff, 0 6px 14px -8px rgba(28, 42, 110, 0.45)",
  },
});

const signed = (value: number, text: string) =>
  value > 0 ? `+${text}` : value < 0 ? `−${text}` : text;

const unitLabel = (unit: EntryUnit, entry: FoodDayEntry) => {
  if (unit !== null) return `${unit.name} · ${formatTenths(unit.size)} ${entry.nutritionBasis}`;

  return entry.nutritionBasis === "ml" ? m.food_unit_ml() : m.food_unit_g();
};

const unitTestID = (unit: EntryUnit, index: number) =>
  unit === null ? "food-entry-unit-basis" : `food-entry-unit-serving-${index}`;

const StepButton = ({
  icon,
  label,
  onPress,
  disabled,
  testID,
}: {
  readonly icon: "minus" | "plus";
  readonly label: string;
  readonly onPress: () => void;
  readonly disabled: boolean;
  readonly testID: string;
}) => (
  <Pressable
    className="size-12 items-center justify-center rounded-2xl bg-surface-card active:opacity-70 disabled:opacity-40"
    style={styles.stepper}
    onPress={onPress}
    disabled={disabled}
    accessibilityRole="button"
    accessibilityLabel={label}
    accessibilityState={{ disabled }}
    testID={testID}
  >
    <Icon name={icon} color={palette.inkPrimary} size={20} />
  </Pressable>
);

const Value = ({
  label,
  children,
  testID,
}: {
  readonly label: string;
  readonly children: ReactNode;
  readonly testID: string;
}) => (
  <View className="flex-1 basis-0 gap-1" testID={testID}>
    <Text className="font-sans text-[12px] leading-4 text-ink-secondary">{label}</Text>
    {children}
  </View>
);

const PortionCard = ({
  entry,
  draft,
  units,
  editable,
  onDraft,
}: {
  readonly entry: FoodDayEntry;
  readonly draft: EntryDraft;
  readonly units: ReadonlyArray<EntryUnit>;
  readonly editable: boolean;
  readonly onDraft: (draft: EntryDraft) => void;
}) => {
  const haptics = useHaptics();
  const intake = intakeOfDraft(entry, draft);

  const step = (next: EntryDraft) => {
    haptics.selection();
    onDraft(next);
  };

  return (
    <HeroCard className="gap-4" testID="food-entry-portion">
      <View className="flex-row items-center justify-between">
        <StepButton
          icon="minus"
          label={m.food_entry_less()}
          onPress={() => step(steppedDown(draft))}
          disabled={!editable || !canStepDown(draft)}
          testID="food-entry-less"
        />
        <View className="flex-1 items-center">
          <Text
            className="font-serif text-[48px] leading-[52px] tracking-[-1px] text-ink-primary"
            style={styles.numeric}
            testID="food-entry-quantity"
          >
            {formatTenths(draft.quantity)}
          </Text>
          <Text
            className="font-sans text-[13px] leading-[17px] text-ink-secondary"
            testID="food-entry-quantity-caption"
          >
            {quantityCaption(entry, draft)}
          </Text>
        </View>
        <StepButton
          icon="plus"
          label={m.food_entry_more()}
          onPress={() => step(steppedUp(draft))}
          disabled={!editable || !canStepUp(draft)}
          testID="food-entry-more"
        />
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerClassName="gap-2"
      >
        {units.map((unit, index) => {
          const active = isUnit(draft, unit);

          return (
            <Pressable
              key={unitTestID(unit, index)}
              className={cn(
                "h-9 items-center justify-center rounded-full px-4 active:opacity-70",
                active ? "bg-tint-primary" : "bg-surface-quiet",
              )}
              onPress={() => step(withUnit(draft, unit))}
              disabled={!editable}
              accessibilityRole="button"
              accessibilityState={{ selected: active, disabled: !editable }}
              testID={unitTestID(unit, index)}
            >
              <Text
                className={cn(
                  "font-sans-medium text-[13px] leading-[17px]",
                  active ? "text-ink-on-haze" : "text-ink-primary",
                )}
              >
                {unitLabel(unit, entry)}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <View className="flex-row gap-2 border-t border-surface-divider pt-3">
        <Value label={m.food_entry_calories()} testID="food-entry-calories">
          <Text
            className="font-serif text-[26px] leading-[30px] text-ink-primary"
            style={styles.numeric}
          >
            {formatWhole(intake.calories)}
          </Text>
        </Value>
        <Value label={m.food_protein()} testID="food-entry-protein">
          <Text
            className="pt-2 font-sans-semibold text-[15px] leading-5 text-tint-primary"
            style={styles.numeric}
          >
            {`${formatWhole(intake.protein)} g`}
          </Text>
        </Value>
        <Value label={m.food_entry_carbohydrates()} testID="food-entry-carbohydrates">
          <Text
            className="pt-2 font-sans-medium text-[15px] leading-5 text-ink-primary"
            style={styles.numeric}
          >
            {`${formatWhole(intake.carbohydrates)} g`}
          </Text>
        </Value>
        <Value label={m.food_fat()} testID="food-entry-fat">
          <Text
            className="pt-2 font-sans-medium text-[15px] leading-5 text-ink-primary"
            style={styles.numeric}
          >
            {`${formatWhole(intake.fat)} g`}
          </Text>
        </Value>
      </View>
    </HeroCard>
  );
};

const ChangeCard = ({ change }: { readonly change: Intake }) => (
  <Card className="flex-row items-center gap-3 p-3" testID="food-entry-change">
    <View className="size-11 items-center justify-center rounded-[14px] bg-status-ok-bg">
      <Icon name="check" color={palette.statusOk} size={18} />
    </View>
    <View className="flex-1 gap-0.5">
      <Text className="font-sans-medium text-[12px] leading-4 text-status-ok">
        {m.food_change_title()}
      </Text>
      <Text
        className="font-sans-medium text-[15px] leading-5 text-ink-primary"
        style={styles.numeric}
      >
        {m.food_change_value({
          kcal: signed(change.calories, formatWhole(change.calories)),
          protein: signed(Math.round(change.protein), formatWhole(change.protein)),
        })}
      </Text>
    </View>
  </Card>
);

type EntryEditorProps = {
  readonly foodDay: FoodDay;
  readonly entry: FoodDayEntry;
  readonly product: Product | undefined;
};

const EntryEditor = ({ foodDay, entry, product }: EntryEditorProps) => {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const haptics = useHaptics();
  const [draft, setDraft] = useState(() => draftOf(entry));
  const [timing, setTiming] = useState(false);
  const [failure, setFailure] = useState<string | undefined>(undefined);
  const [saving, save] = useAtom(updateFoodEntry, { mode: "promiseExit" });
  const scheduleDeletion = useAtomSet(deleteFoodEntryAfterUndoWindow);

  const starred = AsyncResult.map(useAtomValue(favourites), (products) =>
    isFavourite(products, entry.food),
  );

  const [starOverride, setStarOverride] = useState<boolean | undefined>(undefined);
  const star = useAtomSet(setFavourite, { mode: "promiseExit" });
  const favourite = starOverride ?? AsyncResult.getOrElse(starred, () => false);
  const editable = foodDay.closedAt === null;
  const today = dayOf(localNow());
  const changed = hasChanges(entry, draft);

  const toggleFavourite = () => {
    const next = !favourite;

    haptics.selection();
    setStarOverride(next);
    void star({ food: entry.food, favourite: next }).then((exit) => {
      if (Exit.isFailure(exit)) setStarOverride(undefined);
    });
  };

  const submit = () => {
    setFailure(undefined);
    void save({ id: entry.id, ...changesOf(entry, draft) }).then((exit) => {
      if (Exit.isSuccess(exit)) {
        haptics.success();
        navigation.goBack();

        return;
      }

      haptics.failure();
      setFailure(failureReason(exit.cause));
    });
  };

  const confirmDeletion = () =>
    Alert.alert(m.food_entry_delete_title(), m.food_entry_delete_body({ name: entry.name }), [
      { text: m.food_entry_delete_cancel(), style: "cancel" },
      {
        text: m.food_entry_delete(),
        style: "destructive",
        onPress: () => {
          scheduleDeletion(entry);
          navigation.goBack();
        },
      },
    ]);

  const barcode = barcodeOf(entry.food);

  const details = [entry.brand, barcode === undefined ? undefined : ATTRIBUTION, barcode].filter(
    (part) => part !== null && part !== undefined,
  );

  return (
    <FoodStackFrame
      title={m.food_entry_title({
        meal: mealName[entry.meal]().toLocaleLowerCase("pl"),
        time: timeOf(entry.eatenAt),
      })}
      onBack={() => navigation.goBack()}
      testID="food-entry-screen"
      trailing={
        <GlassCircleButton
          icon="star"
          label={favourite ? m.food_entry_favourite_remove() : m.food_entry_favourite_add()}
          onPress={toggleFavourite}
          filled={favourite}
          testID="food-entry-favourite"
        />
      }
      footer={
        editable ? (
          <View className="absolute right-4 left-4" style={{ bottom: Math.max(insets.bottom, 16) }}>
            <PrimaryButton
              label={saving.waiting ? m.food_entry_saving() : m.food_entry_save()}
              onPress={submit}
              disabled={!changed || saving.waiting}
              testID="food-entry-save"
            />
          </View>
        ) : undefined
      }
    >
      <View className="gap-3">
        <View className="gap-1 pb-2">
          <Text
            className="font-serif text-[36px] leading-[40px] tracking-[-0.7px] text-ink-on-haze"
            testID="food-entry-name"
          >
            {entry.name}
          </Text>
          {details.length === 0 ? undefined : (
            <Text className="font-sans-medium text-[12px] leading-4 text-white/85">
              {details.join(" · ")}
            </Text>
          )}
        </View>
        <PortionCard
          entry={entry}
          draft={draft}
          units={unitsOf(entry, product)}
          editable={editable}
          onDraft={setDraft}
        />
        {changed ? <ChangeCard change={changeOf(entry, draft)} /> : undefined}
        <Card className="gap-0 py-1">
          <Pressable
            className="flex-row items-center justify-between py-3 active:opacity-70"
            onPress={() => setTiming(true)}
            disabled={!editable}
            accessibilityRole="button"
            accessibilityState={{ disabled: !editable }}
            testID="food-entry-when"
          >
            <Text className="font-sans text-[15px] leading-5 text-ink-primary">
              {m.food_entry_when()}
            </Text>
            <View className="flex-row items-center gap-2">
              <Text
                className="font-sans-medium text-[15px] leading-5 text-ink-secondary"
                style={styles.numeric}
                testID="food-entry-when-value"
              >
                {`${mealName[draft.meal]()} · ${timeOf(draft.eatenAt)}`}
              </Text>
              <Icon name="forward" color={palette.inkSecondary} size={14} />
            </View>
          </Pressable>
          {editable ? (
            <Pressable
              className="border-t border-surface-divider py-3 active:opacity-70"
              onPress={confirmDeletion}
              accessibilityRole="button"
              testID="food-entry-delete"
            >
              <Text className="font-sans-medium text-[15px] leading-5 text-status-alert">
                {m.food_entry_delete_entry()}
              </Text>
            </Pressable>
          ) : undefined}
        </Card>
        {editable ? undefined : (
          <Text
            className="px-2 text-center font-sans text-[13px] leading-[19px] text-white/85"
            testID="food-entry-closed"
          >
            {m.food_entry_closed()}
          </Text>
        )}
        {failure === undefined ? undefined : (
          <Text
            className="font-sans text-[15px] leading-5 text-ink-on-haze"
            testID="food-entry-failure"
          >
            {m.food_failed({ reason: failure })}
          </Text>
        )}
      </View>
      <MealTimeSheet
        open={timing}
        dayLabel={dayShortLabel(foodDay.day, today)}
        initial={{ meal: draft.meal, clock: clockOf(draft.eatenAt) }}
        picksMeal
        onClose={() => setTiming(false)}
        onDone={({ meal, clock }) => {
          haptics.selection();
          setDraft((current) => ({ ...current, meal, eatenAt: eatenAtOn(foodDay.day, clock) }));
          setTiming(false);
        }}
      />
    </FoodStackFrame>
  );
};

const WithCatalogProduct = ({
  barcode,
  ...editor
}: Omit<EntryEditorProps, "product"> & { readonly barcode: Barcode }) => (
  <EntryEditor
    {...editor}
    product={AsyncResult.getOrElse(useAtomValue(catalogProduct(barcode)), () => undefined)}
  />
);

const MissingEntry = () => {
  const navigation = useNavigation();

  return (
    <FoodStackFrame
      title={m.food_entry_missing()}
      onBack={() => navigation.goBack()}
      testID="food-entry-screen"
    >
      <View testID="food-entry-missing" />
    </FoodStackFrame>
  );
};

export const FoodEntryScreen = ({
  route,
}: StaticScreenProps<{ readonly day: Day; readonly entryId: FoodEntryId }>) => {
  const { day, entryId } = route.params;
  const result = useAtomValue(foodDayAtom(day));
  const deletions = useAtomValue(foodEntryDeletions);

  if (!AsyncResult.isSuccess(result)) return <MissingEntry />;

  const visible = foodDayWithout(
    result.value,
    deletions.map((deletion) => deletion.entry.id),
  );

  const entry = visible.meals
    .flatMap((meal) => meal.entries)
    .find((candidate) => candidate.id === entryId);

  if (entry === undefined) return <MissingEntry />;

  const barcode = barcodeOf(entry.food);

  return barcode === undefined ? (
    <EntryEditor key={entry.id} foodDay={visible} entry={entry} product={undefined} />
  ) : (
    <WithCatalogProduct key={entry.id} foodDay={visible} entry={entry} barcode={barcode} />
  );
};
