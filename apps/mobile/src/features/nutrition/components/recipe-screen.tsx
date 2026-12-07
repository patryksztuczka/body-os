import {
  createRecipe,
  createRecipeFromMeal,
  updateRecipe,
} from "@body-os/client-runtime/nutrition";
import { amountLabel } from "@body-os/domain/nutrition/amount-label";
import type { Ingredient, Recipe, RecipeDetails } from "@body-os/domain/nutrition/recipe";
import { RECIPE_SERVING_COUNT_MAX } from "@body-os/domain/nutrition/recipe";
import { AMOUNT_MAX } from "@body-os/domain/nutrition/serving";
import { cn } from "@body-os/ui/lib/utils";
import { useAtom, useAtomSet } from "@effect/atom-react";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { Cause, Exit, Option, Predicate, Result } from "effect";
import { useCallback, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { m } from "../../../paraglide/messages.js";
import { parseDecimal } from "../../../shared/decimal.ts";
import { useHaptics } from "../../../shared/haptics.tsx";
import { PrimaryButton } from "../../../shared/ui/buttons.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { SheetKeyboardAvoidingView } from "../../../shared/ui/sheet-keyboard-avoiding-view.tsx";
import { addFoodSession, searchText, sessionFor } from "../add-food-session.ts";
import type { AddFoodSession } from "../add-food-session.ts";
import { formatWhole } from "../food-day-view.ts";
import { FoodTarget } from "../food-target.ts";
import {
  checkDraft,
  cookedWeightOf,
  detailsOf,
  ingredientIntake,
  recipeDraft,
  servingPreview,
  totalIntake,
  withoutIngredient,
} from "../recipe-draft.ts";
import type { RecipeDraft } from "../recipe-draft.ts";
import { failureReason } from "./nutrition-failure.ts";
import type { NutritionFailure } from "./nutrition-failure.ts";
import { SwipeToDelete } from "./swipe-to-delete.tsx";

const styles = StyleSheet.create({
  card: { boxShadow: "0 0 0 1px rgba(27, 34, 54, 0.06)" },
  numeric: { fontVariant: ["tabular-nums"] },
});

const WHOLE = /^\d+$/;

const isCookedWeight = (value: number) => value > 0 && value <= AMOUNT_MAX;

const parseServingCount = (text: string): Option.Option<number> => {
  const trimmed = text.trim();
  const count = Number(trimmed);

  return WHOLE.test(trimmed) && count >= 1 && count <= RECIPE_SERVING_COUNT_MAX
    ? Option.some(count)
    : Option.none();
};

const SheetCard = ({
  children,
  className,
  testID,
}: {
  readonly children: ReactNode;
  readonly className?: string;
  readonly testID: string;
}) => (
  <View
    className={cn("rounded-[30px] bg-surface-card px-5", className)}
    style={styles.card}
    testID={testID}
  >
    {children}
  </View>
);

const NumberPill = ({
  value,
  shown,
  parse,
  onValue,
  keyboardType,
  label,
  onTyping,
  testID,
}: {
  readonly value: string;
  readonly shown: string;
  readonly parse: (text: string) => Option.Option<number>;
  readonly onValue: (value: number) => void;
  readonly keyboardType: "decimal-pad" | "number-pad";
  readonly label: string;
  readonly onTyping: (typing: boolean) => void;
  readonly testID: string;
}) => {
  const [text, setText] = useState<string | undefined>(undefined);

  return (
    <View
      className={cn(
        "h-8 flex-row items-center rounded-[10px] px-3",
        text === undefined ? "bg-surface-quiet" : "bg-surface-quiet border border-tint-primary",
      )}
    >
      <TextInput
        className="min-w-6 text-right font-sans-semibold text-[14px] text-ink-primary"
        style={styles.numeric}
        value={text ?? shown}
        onFocus={() => {
          setText(value);
          onTyping(true);
        }}
        onBlur={() => {
          setText(undefined);
          onTyping(false);
        }}
        onChangeText={(next) => {
          setText(next);
          Option.map(parse(next), onValue);
        }}
        keyboardType={keyboardType}
        selectTextOnFocus
        maxLength={6}
        accessibilityLabel={label}
        testID={testID}
      />
    </View>
  );
};

const IngredientRow = ({
  ingredient,
  index,
  onRemove,
}: {
  readonly ingredient: Ingredient;
  readonly index: number;
  readonly onRemove: () => void;
}) => (
  <View className="border-t border-surface-divider">
    <SwipeToDelete
      enabled
      deleteLabel={m.food_entry_delete()}
      deleteA11yLabel={m.food_recipe_remove_ingredient({ name: ingredient.name })}
      deleteTestID={`food-recipe-ingredient-delete-${index}`}
      onDelete={onRemove}
    >
      {() => (
        <View
          className="flex-row items-center gap-3 py-[9px]"
          accessible
          accessibilityLabel={`${ingredient.name}, ${amountLabel(ingredient.amount, ingredient.serving, ingredient.nutritionBasis)}, ${formatWhole(ingredientIntake(ingredient).calories)} kcal`}
          accessibilityActions={[{ name: "delete", label: m.food_entry_delete() }]}
          onAccessibilityAction={(event) => {
            if (event.nativeEvent.actionName === "delete") onRemove();
          }}
          testID={`food-recipe-ingredient-${index}`}
        >
          <Text
            className="flex-1 font-sans-medium text-[14px] leading-[19px] text-ink-primary"
            numberOfLines={1}
          >
            {ingredient.name}
            <Text className="font-sans text-ink-secondary">
              {` · ${amountLabel(ingredient.amount, ingredient.serving, ingredient.nutritionBasis)}`}
            </Text>
          </Text>
          <Text
            className="w-11 shrink-0 text-right font-sans text-[14px] leading-[19px] text-ink-primary"
            style={styles.numeric}
          >
            {formatWhole(ingredientIntake(ingredient).calories)}
          </Text>
        </View>
      )}
    </SwipeToDelete>
  </View>
);

const ServingLine = ({ draft }: { readonly draft: RecipeDraft }) =>
  Option.match(servingPreview(draft), {
    onNone: () => undefined,
    onSome: ({ amount, intake }) => (
      <Text
        className="font-sans text-[13px] leading-[17px] text-ink-secondary"
        style={styles.numeric}
        testID="food-recipe-serving"
      >
        {m.food_recipe_serving({ amount: formatWhole(amount) })}
        <Text className="font-sans-semibold text-ink-primary">
          {m.food_recipe_serving_values({
            kcal: formatWhole(intake.calories),
            protein: formatWhole(intake.protein),
          })}
        </Text>
        {m.food_recipe_serving_rest()}
      </Text>
    ),
  });

type Saving = Promise<Exit.Exit<Recipe, NutritionFailure>>;

const useSaveRecipe = () => {
  const create = useAtomSet(createRecipe, { mode: "promiseExit" });
  const fromMeal = useAtomSet(createRecipeFromMeal, { mode: "promiseExit" });
  const update = useAtomSet(updateRecipe, { mode: "promiseExit" });

  return (draft: RecipeDraft, details: RecipeDetails): Saving => {
    if (draft.recipe !== undefined) return update({ id: draft.recipe, ...details });

    if (draft.fromMeal !== undefined) {
      return fromMeal({
        ...draft.fromMeal,
        name: details.name,
        cookedWeight: details.cookedWeight,
        servingCount: details.servingCount,
      });
    }

    return create(details);
  };
};

export const RecipeScreen = () => {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const haptics = useHaptics();
  const [draft, setDraft] = useAtom(recipeDraft);
  const [session, setSession] = useAtom(addFoodSession);
  const setSearch = useAtomSet(searchText);
  const outer = useRef<AddFoodSession | undefined>(undefined);
  const save = useSaveRecipe();
  const [saving, setSaving] = useState(false);
  const [typing, setTyping] = useState(false);
  const [failure, setFailure] = useState<string | undefined>(undefined);
  const [weightFailure, setWeightFailure] = useState<string | undefined>(undefined);

  useFocusEffect(
    useCallback(() => {
      setSession((current) => {
        if (current === undefined || !FoodTarget.$is("Ingredient")(current.target)) return current;

        setSearch("");

        return outer.current;
      });
    }, [setSession, setSearch]),
  );

  const cookedWeight = cookedWeightOf(draft);
  const details = detailsOf(draft);
  const checked = checkDraft(draft);
  const tooLight = Result.isFailure(checked) && draft.ingredients.length > 0;

  const tooLightReason = tooLight
    ? Result.match(checked, {
        onSuccess: () => undefined,
        onFailure: ({ minimum }) => m.food_recipe_too_light({ minimum: formatWhole(minimum) }),
      })
    : weightFailure;

  const change = (next: RecipeDraft) => {
    setFailure(undefined);
    setWeightFailure(undefined);
    setDraft(next);
  };

  const addIngredient = () => {
    Keyboard.dismiss();
    outer.current = session;
    setSession(sessionFor(FoodTarget.Ingredient()));
    setSearch("");
    navigation.navigate("FoodAdd", { screen: "FoodIngredient" });
  };

  const submit = () => {
    if (Option.isNone(details) || tooLight || saving) return;

    Keyboard.dismiss();
    setSaving(true);
    setFailure(undefined);
    setWeightFailure(undefined);
    void save(draft, details.value).then((exit) => {
      setSaving(false);

      if (Exit.isSuccess(exit)) {
        haptics.success();
        navigation.goBack();

        return;
      }

      haptics.failure();

      const reason = failureReason(exit.cause);

      const tooLightOnServer = Option.exists(
        Cause.findErrorOption(exit.cause),
        Predicate.isTagged("CookedWeightTooLowError"),
      );

      (tooLightOnServer ? setWeightFailure : setFailure)(reason);
    });
  };

  return (
    <SheetKeyboardAvoidingView className="flex-1 bg-surface-quiet">
      <ScrollView
        className="flex-1"
        contentContainerClassName="gap-4 px-5 pt-2.5 pb-4"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        testID="food-recipe-screen"
      >
        <View className="h-[5px] w-[38px] self-center rounded-full bg-ink-primary opacity-15" />
        <View className="flex-row items-center justify-between px-1">
          <View className="flex-1 gap-0.5">
            <Text
              className="font-serif-medium text-[26px] leading-[30px] tracking-[-0.4px] text-ink-primary"
              accessibilityRole="header"
              testID="food-recipe-title"
            >
              {draft.recipe === undefined ? m.food_recipe_new_title() : m.food_recipe_edit_title()}
            </Text>
            <Text className="font-sans text-[13px] leading-[17px] text-ink-secondary">
              {m.food_recipe_subtitle()}
            </Text>
          </View>
          <Pressable
            className="size-9 items-center justify-center rounded-full bg-surface-divider active:opacity-70"
            onPress={() => navigation.goBack()}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={m.food_add_close()}
            testID="food-recipe-close"
          >
            <Icon name="close" color={palette.inkPrimary} size={14} />
          </Pressable>
        </View>
        <SheetCard className="py-1" testID="food-recipe-name-card">
          <View className="flex-row items-center gap-3">
            <Text className="w-[62px] shrink-0 font-sans text-[13px] leading-[17px] text-ink-secondary">
              {m.food_recipe_name()}
            </Text>
            <TextInput
              className="h-11 flex-1 font-sans-medium text-[15px] text-ink-primary"
              placeholderTextColorClassName="accent-ink-tertiary"
              value={draft.name}
              onChangeText={(name) => change({ ...draft, name })}
              placeholder={m.food_recipe_name_placeholder()}
              accessibilityLabel={m.food_recipe_name()}
              maxLength={200}
              returnKeyType="done"
              onFocus={() => setTyping(true)}
              onBlur={() => setTyping(false)}
              testID="food-recipe-name"
            />
          </View>
        </SheetCard>
        <SheetCard className="pt-3 pb-1" testID="food-recipe-ingredients">
          <View className="flex-row items-baseline justify-between pb-1.5">
            <Text className="font-sans-medium text-[15px] leading-5 text-ink-primary">
              {m.food_recipe_ingredients()}
            </Text>
            <Text
              className="font-sans text-[13px] leading-[17px] text-ink-secondary"
              style={styles.numeric}
              testID="food-recipe-total"
            >
              {m.food_recipe_total({ kcal: formatWhole(totalIntake(draft).calories) })}
            </Text>
          </View>
          {draft.ingredients.length === 0 ? (
            <Text
              className="border-t border-surface-divider py-[9px] font-sans text-[14px] leading-[19px] text-ink-secondary"
              testID="food-recipe-no-ingredients"
            >
              {m.food_recipe_no_ingredients()}
            </Text>
          ) : undefined}
          {draft.ingredients.map((ingredient, index) => (
            <IngredientRow
              key={`${index}-${ingredient.name}`}
              ingredient={ingredient}
              index={index}
              onRemove={() => {
                haptics.selection();
                change(withoutIngredient(draft, index));
              }}
            />
          ))}
          <Pressable
            className="flex-row items-center gap-2 border-t border-surface-divider py-[11px] active:opacity-70"
            onPress={addIngredient}
            accessibilityRole="button"
            testID="food-recipe-add-ingredient"
          >
            <Icon name="plus" color={palette.tintPrimary} size={14} />
            <Text className="font-sans-semibold text-[14px] leading-[19px] text-tint-primary">
              {m.food_recipe_add_ingredient()}
            </Text>
          </Pressable>
        </SheetCard>
        <SheetCard className="py-1" testID="food-recipe-dish">
          <View className="flex-row items-center gap-3 py-[7px]">
            <Text className="flex-1 font-sans text-[14px] leading-[19px] text-ink-primary">
              {m.food_recipe_cooked_weight()}
            </Text>
            <NumberPill
              value={String(Math.round(cookedWeight))}
              shown={`${formatWhole(cookedWeight)} g`}
              parse={(text) => Option.filter(parseDecimal(text), isCookedWeight)}
              onValue={(value) => change({ ...draft, cookedWeight: value })}
              keyboardType="decimal-pad"
              label={m.food_recipe_cooked_weight()}
              onTyping={setTyping}
              testID="food-recipe-cooked-weight"
            />
          </View>
          {tooLightReason === undefined ? undefined : (
            <Text
              className="pb-2 font-sans text-[13px] leading-[17px] text-status-alert"
              testID="food-recipe-too-light"
            >
              {tooLightReason}
            </Text>
          )}
          <View className="flex-row items-center gap-3 border-t border-surface-divider py-[7px]">
            <Text className="flex-1 font-sans text-[14px] leading-[19px] text-ink-primary">
              {m.food_recipe_serving_count()}
            </Text>
            <NumberPill
              value={String(draft.servingCount)}
              shown={String(draft.servingCount)}
              parse={parseServingCount}
              onValue={(servingCount) => change({ ...draft, servingCount })}
              keyboardType="number-pad"
              label={m.food_recipe_serving_count()}
              onTyping={setTyping}
              testID="food-recipe-serving-count"
            />
          </View>
          {Option.isSome(servingPreview(draft)) ? (
            <View className="border-t border-surface-divider pt-2.5 pb-3">
              <ServingLine draft={draft} />
            </View>
          ) : undefined}
        </SheetCard>
        {failure === undefined ? undefined : (
          <Text
            className="font-sans text-[15px] leading-5 text-status-alert"
            testID="food-recipe-failure"
          >
            {m.food_failed({ reason: failure })}
          </Text>
        )}
      </ScrollView>
      <View
        className="px-4 pt-2"
        style={{ paddingBottom: typing ? 10 : Math.max(insets.bottom, 16) + 18 }}
      >
        <PrimaryButton
          label={saving ? m.food_recipe_saving() : m.food_recipe_save()}
          onPress={submit}
          disabled={Option.isNone(details) || tooLight || saving}
          testID="food-recipe-save"
        />
      </View>
    </SheetKeyboardAvoidingView>
  );
};
