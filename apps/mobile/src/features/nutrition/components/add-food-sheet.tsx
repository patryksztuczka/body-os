import { deleteFoodEntry } from "@body-os/client-runtime/nutrition";
import type { Food } from "@body-os/domain/nutrition/food";
import { SearchQuery } from "@body-os/domain/nutrition/food-search";
import { useAtom, useAtomSet, useAtomValue } from "@effect/atom-react";
import { useNavigation, useRoute } from "@react-navigation/native";
import { Exit, Option, Schema } from "effect";
import { useState } from "react";
import type { ReactNode } from "react";
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { m } from "../../../paraglide/messages.js";
import { useHaptics } from "../../../shared/haptics.tsx";
import { dayOf, localNow } from "../../../shared/local-now.ts";
import { Icon } from "../../../shared/ui/icon.tsx";
import type { IconName } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { SheetKeyboardAvoidingView } from "../../../shared/ui/sheet-keyboard-avoiding-view.tsx";
import { addFoodSession, pausedSearchText, searchText } from "../add-food-session.ts";
import type { AddFoodSession } from "../add-food-session.ts";
import { dayShortLabel } from "../calendar.ts";
import { clockText } from "../clock.ts";
import { useFoodFlows } from "../food-flows.ts";
import { FoodTarget } from "../food-target.ts";
import type { MealFoodTarget } from "../food-target.ts";
import { mealName } from "../labels.ts";
import { draftOfRecipe, newRecipeDraft, recipeDraft } from "../recipe-draft.ts";
import type { RecipeDraft } from "../recipe-draft.ts";
import { AddFoodList } from "./add-food-lists.tsx";
import type { AddFoodTab, RecipeActions } from "./add-food-lists.tsx";
import { AddedBar } from "./added-bar.tsx";
import { CopyYesterdaySheet } from "./copy-yesterday-sheet.tsx";
import { FoodSearchResults } from "./food-search-results.tsx";
import { MealTimeSheet } from "./meal-time-sheet.tsx";
import { SegmentedTabs } from "./segmented-tabs.tsx";
import { useAddPicked } from "./use-add-picked.ts";
import type { AddPicked } from "./use-add-picked.ts";

const styles = StyleSheet.create({
  field: {
    boxShadow: "0 0 0 1px rgba(27, 34, 54, 0.06), 0 6px 16px -10px rgba(28, 42, 110, 0.25)",
  },
  focused: { boxShadow: "0 0 0 2px #4355c7" },
  tile: { boxShadow: "inset 0 -3px 0 rgba(67, 85, 199, 0.09), 0 0 0 1px rgba(27, 34, 54, 0.06)" },
  bar: { boxShadow: "0 -1px 0 rgba(27, 34, 54, 0.06)" },
});

const decodeQuery = Schema.decodeUnknownOption(SearchQuery);

const Tile = ({
  icon,
  label,
  onPress,
  testID,
}: {
  readonly icon: IconName;
  readonly label: string;
  readonly onPress: () => void;
  readonly testID: string;
}) => (
  <Pressable
    className="flex-1 items-center gap-2 rounded-[20px] bg-surface-card pt-3.5 pb-3 active:opacity-70"
    style={styles.tile}
    onPress={onPress}
    accessibilityRole="button"
    testID={testID}
  >
    <Icon name={icon} color={palette.tintPrimary} size={24} />
    <Text className="font-sans-medium text-[13px] leading-[17px] text-ink-primary">{label}</Text>
  </Pressable>
);

const SearchField = ({
  text,
  focused,
  onText,
  onFocus,
}: {
  readonly text: string;
  readonly focused: boolean;
  readonly onText: (text: string) => void;
  readonly onFocus: (focused: boolean) => void;
}) => (
  <View
    className="h-11 flex-row items-center gap-2.5 rounded-[14px] bg-surface-card px-4"
    style={focused ? styles.focused : styles.field}
  >
    <Icon name="search" color={palette.inkSecondary} size={18} />
    <TextInput
      className="h-11 flex-1 font-sans text-[15px] text-ink-primary"
      placeholderTextColorClassName="accent-ink-secondary"
      value={text}
      onChangeText={onText}
      onFocus={() => onFocus(true)}
      onBlur={() => onFocus(false)}
      placeholder={m.food_add_search()}
      accessibilityLabel={m.food_add_search()}
      autoCorrect={false}
      returnKeyType="search"
      testID="food-add-search"
    />
    {text === "" ? (
      <Text className="font-sans-medium text-[12px] leading-4 text-ink-tertiary">
        {m.food_add_search_source()}
      </Text>
    ) : (
      <Pressable
        onPress={() => onText("")}
        hitSlop={8}
        accessibilityRole="button"
        testID="food-add-search-clear"
        className="active:opacity-70"
      >
        <Text className="font-sans-medium text-[12px] leading-4 text-ink-secondary">
          {m.food_add_search_clear()}
        </Text>
      </Pressable>
    )}
  </View>
);

const CreateBar = ({
  onCreate,
  onScan,
}: {
  readonly onCreate: () => void;
  readonly onScan: () => void;
}) => (
  <View
    className="flex-row gap-2 bg-surface-quiet px-4 py-2.5"
    style={styles.bar}
    testID="food-search-create-bar"
  >
    <Pressable
      className="h-11 flex-1 flex-row items-center justify-center gap-2 rounded-[14px] bg-surface-card active:opacity-70"
      style={styles.field}
      onPress={onCreate}
      accessibilityRole="button"
      testID="food-search-create-bar-own"
    >
      <Icon name="plus" color={palette.tintPrimary} size={16} />
      <Text className="font-sans-semibold text-[15px] leading-5 text-tint-primary">
        {m.food_search_add_own()}
      </Text>
    </Pressable>
    <Pressable
      className="size-11 items-center justify-center rounded-[14px] bg-surface-card active:opacity-70"
      style={styles.field}
      onPress={onScan}
      accessibilityRole="button"
      accessibilityLabel={m.food_search_scan()}
      testID="food-search-create-bar-scan"
    >
      <Icon name="barcode" color={palette.inkPrimary} size={20} />
    </Pressable>
  </View>
);

const tabs: ReadonlyArray<{ readonly key: AddFoodTab; readonly label: string }> = [
  { key: "recent", label: m.food_add_tab_recent() },
  { key: "favourites", label: m.food_add_tab_favourites() },
  { key: "recipes", label: m.food_add_tab_recipes() },
];

const MealHeading = ({
  target,
  clock,
  onTime,
}: {
  readonly target: MealFoodTarget;
  readonly clock: AddPicked["clock"];
  readonly onTime: () => void;
}) => {
  const dayLabel = dayShortLabel(target.day, dayOf(localNow()));

  return (
    <View className="gap-0.5">
      <Text
        className="font-serif-medium text-[26px] leading-[30px] tracking-[-0.4px] text-ink-primary"
        accessibilityRole="header"
        testID="food-add-meal"
      >
        {mealName[target.meal]()}
      </Text>
      <Pressable
        onPress={onTime}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={m.food_add_when_label({
          meal: mealName[target.meal](),
          day: dayLabel,
          time: clockText(clock),
        })}
        testID="food-add-when"
        className="active:opacity-70"
      >
        <Text className="font-sans text-[13px] leading-[17px] text-ink-secondary">
          {m.food_add_when({ day: dayLabel, time: clockText(clock) })}
        </Text>
      </Pressable>
    </View>
  );
};

const IngredientHeading = () => (
  <View className="gap-0.5">
    <Text
      className="font-serif-medium text-[26px] leading-[30px] tracking-[-0.4px] text-ink-primary"
      accessibilityRole="header"
      testID="food-add-ingredient"
    >
      {m.food_ingredient_title()}
    </Text>
    <Text className="font-sans text-[13px] leading-[17px] text-ink-secondary">
      {m.food_ingredient_subtitle()}
    </Text>
  </View>
);

const AddFoodContent = ({ session }: { readonly session: AddFoodSession }) => {
  const navigation = useNavigation();
  const flows = useFoodFlows();
  const insets = useSafeAreaInsets();
  const haptics = useHaptics();
  const setSession = useAtomSet(addFoodSession);
  const setRecipeDraft = useAtomSet(recipeDraft);
  const [text, setText] = useAtom(searchText);
  const paused = useAtomValue(pausedSearchText);
  const [tab, setTab] = useState<AddFoodTab>("recent");
  const [focused, setFocused] = useState(false);
  const [timing, setTiming] = useState(false);
  const [copying, setCopying] = useState(false);
  const [undoing, undo] = useAtom(deleteFoodEntry, { mode: "promiseExit" });
  const picked = useAddPicked(session);
  const mealTarget = FoodTarget.$is("Meal")(session.target) ? session.target : undefined;
  const query = text.trim() === "" ? Option.none() : decodeQuery(paused.trim());

  const openRecipe = (draft: RecipeDraft) => {
    Keyboard.dismiss();
    setRecipeDraft(draft);
    navigation.navigate("FoodAdd", { screen: "FoodRecipe" });
  };

  const recipeActions: RecipeActions | undefined =
    mealTarget === undefined
      ? undefined
      : {
          onAddServing: picked.addOneServing,
          onNew: () => openRecipe(newRecipeDraft),
          onEdit: (recipe) => openRecipe(draftOfRecipe(recipe)),
        };

  const open = (food: Food) => {
    Keyboard.dismiss();
    setSession({ ...session, picked: food });
    navigation.navigate("FoodAdd", { screen: "FoodServing" });
  };

  const undoLast = () => {
    const last = session.added.at(-1);

    if (last === undefined) return;

    void undo(last.id).then((exit) => {
      if (Exit.isFailure(exit)) {
        haptics.failure();

        return;
      }

      haptics.selection();
      setSession((current) =>
        current === undefined
          ? current
          : { ...current, added: current.added.filter((entry) => entry.id !== last.id) },
      );
    });
  };

  return (
    <SheetKeyboardAvoidingView className="flex-1 bg-surface-quiet">
      <ScrollView
        className="flex-1"
        contentContainerClassName="gap-4 px-5 pt-2.5"
        contentContainerStyle={{ paddingBottom: insets.bottom + 120 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        testID="food-add-sheet"
      >
        <View className="h-[5px] w-[38px] self-center rounded-full bg-ink-primary opacity-15" />
        <View className="flex-row items-center justify-between px-1">
          {mealTarget === undefined ? (
            <IngredientHeading />
          ) : (
            <MealHeading
              target={mealTarget}
              clock={picked.clock}
              onTime={() => {
                Keyboard.dismiss();
                setTiming(true);
              }}
            />
          )}
          <Pressable
            className="size-9 items-center justify-center rounded-full bg-surface-divider active:opacity-70"
            onPress={() => navigation.goBack()}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={m.food_add_close()}
            testID="food-add-close"
          >
            <Icon name="close" color={palette.inkPrimary} size={14} />
          </Pressable>
        </View>
        <SearchField text={text} focused={focused} onText={setText} onFocus={setFocused} />
        {Option.match(query, {
          onNone: () => (
            <>
              <View className="flex-row gap-2">
                <Tile
                  icon="barcode"
                  label={m.food_add_barcode()}
                  onPress={flows.scanBarcode}
                  testID="food-add-barcode"
                />
                <Tile
                  icon="label"
                  label={m.food_add_label()}
                  onPress={() => flows.scanLabel()}
                  testID="food-add-label"
                />
                {mealTarget === undefined ? undefined : (
                  <Tile
                    icon="history"
                    label={m.food_add_yesterday()}
                    onPress={() => {
                      Keyboard.dismiss();
                      setCopying(true);
                    }}
                    testID="food-add-yesterday"
                  />
                )}
              </View>
              <SegmentedTabs
                segments={tabs}
                selected={tab}
                onSelect={setTab}
                testID="food-add-tab"
              />
              <AddFoodList
                tab={tab}
                recents={picked.recents}
                onOpen={open}
                onQuickAdd={picked.quickAdd}
                recipeActions={recipeActions}
              />
            </>
          ),
          onSome: (searched) => (
            <FoodSearchResults
              query={searched}
              recents={picked.recents}
              onOpen={open}
              onQuickAdd={picked.quickAdd}
              onScan={flows.scanBarcode}
              onCreate={flows.createProduct}
            />
          ),
        })}
        {picked.failure === undefined ? undefined : (
          <Text
            className="font-sans text-[15px] leading-5 text-status-alert"
            testID="food-add-failure"
          >
            {m.food_failed({ reason: picked.failure })}
          </Text>
        )}
      </ScrollView>
      {focused && Option.isSome(query) ? (
        <CreateBar onCreate={flows.createProduct} onScan={flows.scanBarcode} />
      ) : undefined}
      {focused ? undefined : (
        <AddedBar
          added={session.added}
          undoing={undoing.waiting}
          bottom={Math.max(insets.bottom, 16) + 18}
          onUndo={undoLast}
          onDone={() => navigation.goBack()}
        />
      )}
      {mealTarget === undefined ? undefined : (
        <>
          <MealTimeSheet
            open={timing}
            dayLabel={dayShortLabel(mealTarget.day, dayOf(localNow()))}
            initial={{ meal: mealTarget.meal, clock: picked.clock }}
            picksMeal
            onClose={() => setTiming(false)}
            onDone={({ meal, clock }) => {
              haptics.selection();
              setSession({
                ...session,
                target: FoodTarget.Meal({ day: mealTarget.day, meal, clock }),
              });
              setTiming(false);
            }}
          />
          <CopyYesterdaySheet
            open={copying}
            target={mealTarget}
            picked={picked}
            onClose={() => setCopying(false)}
          />
        </>
      )}
    </SheetKeyboardAvoidingView>
  );
};

const useOwnSession = (): AddFoodSession | undefined => {
  const forIngredient = useRoute().name === "FoodIngredient";
  const session = useAtomValue(addFoodSession);
  const [last, setLast] = useState(session);

  const own =
    session !== undefined && FoodTarget.$is("Ingredient")(session.target) === forIngredient
      ? session
      : undefined;

  if (own !== undefined && own !== last) setLast(own);

  return own ?? last;
};

export const AddFoodSheet = (): ReactNode => {
  const session = useOwnSession();

  return session === undefined ? (
    <View className="flex-1 bg-surface-quiet" testID="food-add-sheet" />
  ) : (
    <AddFoodContent session={session} />
  );
};
