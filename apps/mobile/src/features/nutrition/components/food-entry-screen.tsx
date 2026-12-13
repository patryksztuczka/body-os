import {
  catalogProduct,
  deleteFoodEntryAfterUndoWindow,
  favourites,
  foodDay as foodDayAtom,
  foodEntryDeletions,
  setFavourite,
  updateFoodEntry,
} from "@body-os/client-runtime/nutrition";
import { ATTRIBUTION, isBarcode } from "@body-os/domain/nutrition/catalog-product";
import type { CatalogCode } from "@body-os/domain/nutrition/catalog-product";
import { Food } from "@body-os/domain/nutrition/food";
import type { FoodDay, FoodDayEntry } from "@body-os/domain/nutrition/food-day";
import type { FoodEntryId } from "@body-os/domain/nutrition/food-entry";
import type { Intake } from "@body-os/domain/nutrition/intake";
import type { Product } from "@body-os/domain/nutrition/product";
import type { Day } from "@body-os/domain/telemetry/day";
import { useAtom, useAtomSet, useAtomValue } from "@effect/atom-react";
import { useNavigation } from "@react-navigation/native";
import type { StaticScreenProps } from "@react-navigation/native";
import { Exit } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { m } from "../../../paraglide/messages.js";
import { formatWhole } from "../../../shared/decimal.ts";
import { useHaptics } from "../../../shared/haptics.tsx";
import { dayOf, localNow } from "../../../shared/local-now.ts";
import { PrimaryButton } from "../../../shared/ui/buttons.tsx";
import { Card } from "../../../shared/ui/card.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { SheetKeyboardAvoidingView } from "../../../shared/ui/sheet-keyboard-avoiding-view.tsx";
import { dayShortLabel } from "../calendar.ts";
import { clockOf, eatenAtOn, timeOf } from "../clock.ts";
import {
  changeOf,
  changesOf,
  draftOf,
  hasChanges,
  quantityCaption,
  unitsOf,
} from "../entry-draft.ts";
import { foodDayWithout } from "../food-day-view.ts";
import { barcodeOf, isFavourite, isVerifiedCatalogProduct } from "../food-reference.ts";
import { mealName } from "../labels.ts";
import { FoodStackFrame } from "./food-stack-frame.tsx";
import { GlassCircleButton } from "./glass-controls.tsx";
import { MealTimeSheet } from "./meal-time-sheet.tsx";
import { failureReason } from "./nutrition-failure.ts";
import { PortionCard } from "./portion-card.tsx";
import { VerifiedBadge } from "./verified-badge.tsx";

const styles = StyleSheet.create({
  numeric: { fontVariant: ["lining-nums", "tabular-nums"] },
});

const signed = (value: number, text: string) =>
  value > 0 ? `+${text}` : value < 0 ? `−${text}` : text;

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
  const [typing, setTyping] = useState(false);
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
  const verified = product !== undefined && isVerifiedCatalogProduct(product);

  const attribution =
    product !== undefined && Food.guards.CatalogProduct(product)
      ? product.attribution
      : barcode !== undefined && isBarcode(barcode)
        ? ATTRIBUTION
        : undefined;

  const details = [
    entry.brand,
    attribution,
    barcode !== undefined && isBarcode(barcode) ? barcode : undefined,
  ].filter((part) => part !== null && part !== undefined);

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
          <SheetKeyboardAvoidingView className="absolute inset-0 justify-end">
            <View
              className="px-4"
              style={{ paddingBottom: typing ? 10 : Math.max(insets.bottom, 16) }}
            >
              <PrimaryButton
                label={saving.waiting ? m.food_entry_saving() : m.food_entry_save()}
                onPress={submit}
                disabled={!changed || saving.waiting}
                testID="food-entry-save"
              />
            </View>
          </SheetKeyboardAvoidingView>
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
          {verified || details.length > 0 ? (
            <View className="flex-row flex-wrap items-center gap-2">
              {verified ? <VerifiedBadge testID="food-entry-verified" /> : undefined}
              {details.length === 0 ? undefined : (
                <Text
                  className="font-sans-medium text-[12px] leading-4 text-white/85"
                  testID="food-entry-details"
                >
                  {details.join(" · ")}
                </Text>
              )}
            </View>
          ) : undefined}
        </View>
        <PortionCard
          basis={entry.nutritionBasis}
          values={entry.nutritionValues}
          draft={draft}
          units={unitsOf(entry, product)}
          caption={quantityCaption(entry.nutritionBasis, draft)}
          editable={editable}
          onDraft={(portion) => setDraft((current) => ({ ...current, ...portion }))}
          testID="food-entry"
          onTyping={setTyping}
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
}: Omit<EntryEditorProps, "product"> & { readonly barcode: CatalogCode }) => (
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
