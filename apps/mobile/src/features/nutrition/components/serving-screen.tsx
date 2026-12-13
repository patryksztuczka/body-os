import { addServing, favourites, setFavourite } from "@body-os/client-runtime/nutrition";
import { isBarcode } from "@body-os/domain/nutrition/catalog-product";
import { Food, foodReferenceOf } from "@body-os/domain/nutrition/food";
import type { FoodDay } from "@body-os/domain/nutrition/food-day";
import type { Intake } from "@body-os/domain/nutrition/intake";
import { referenceOf } from "@body-os/domain/nutrition/product";
import type { Product } from "@body-os/domain/nutrition/product";
import type { Serving } from "@body-os/domain/nutrition/serving";
import { useAtomSet, useAtomValue } from "@effect/atom-react";
import { useNavigation } from "@react-navigation/native";
import { Exit, Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useState } from "react";
import type { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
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
import { addFoodSession } from "../add-food-session.ts";
import type { AddFoodSession } from "../add-food-session.ts";
import { dayShortLabel } from "../calendar.ts";
import { clockText } from "../clock.ts";
import { amountOf, quantityCaption } from "../entry-draft.ts";
import type { Portion } from "../entry-draft.ts";
import { formatTenths } from "../food-day-view.ts";
import { useFoodFlows } from "../food-flows.ts";
import {
  afterAdding,
  defaultPortionOf,
  equivalentCaption,
  foodUnitsOf,
  intakeOfPortion,
  per100Line,
  pickOf,
  recentOf,
} from "../food-portion.ts";
import { foodKey, isFavourite, isVerifiedCatalogProduct } from "../food-reference.ts";
import { FoodTarget } from "../food-target.ts";
import { addToMealLabel, mealName } from "../labels.ts";
import { FoodStackFrame } from "./food-stack-frame.tsx";
import { GlassCircleButton } from "./glass-controls.tsx";
import { MealTimeSheet } from "./meal-time-sheet.tsx";
import { NewServingSheet } from "./new-serving-sheet.tsx";
import { failureReason } from "./nutrition-failure.ts";
import { PortionCard } from "./portion-card.tsx";
import { useAddPicked } from "./use-add-picked.ts";
import { VerifiedBadge } from "./verified-badge.tsx";

const detailsOf = (food: Food): string =>
  Food.match(food, {
    CatalogProduct: ({ brand, attribution, barcode }) => [
      brand,
      attribution,
      isBarcode(barcode) ? barcode : null,
    ],
    PersonalProduct: ({ brand, barcode }) => [brand, barcode],
    Recipe: () => [m.food_add_recipe_source()],
  })
    .filter((part) => part !== null)
    .join(" · ");

const productOf = (food: Food): Product | undefined =>
  Food.guards.Recipe(food) ? undefined : food;

const canCorrect = (product: Product): boolean =>
  Food.guards.PersonalProduct(product) || isBarcode(product.barcode);

const AfterCard = ({ foodDay, adding }: { readonly foodDay: FoodDay; readonly adding: Intake }) => (
  <Card className="flex-row items-center gap-3 p-3" testID="food-serving-after">
    <View className="size-11 items-center justify-center rounded-[14px] bg-status-ok-bg">
      <Icon name="check" color={palette.statusOk} size={18} />
    </View>
    <View className="flex-1 gap-0.5">
      <Text className="font-sans-medium text-[12px] leading-4 text-status-ok">
        {m.food_serving_after_title()}
      </Text>
      <Text
        className="font-sans-medium text-[15px] leading-5 text-ink-primary"
        testID="food-serving-after-value"
      >
        {afterAdding(foodDay, adding)}
      </Text>
    </View>
  </Card>
);

const useStar = (food: Food) => {
  const haptics = useHaptics();
  const reference = foodReferenceOf(food);

  const starred = AsyncResult.map(useAtomValue(favourites), (foods) =>
    isFavourite(foods, reference),
  );

  const [override, setOverride] = useState<boolean | undefined>(undefined);
  const star = useAtomSet(setFavourite, { mode: "promiseExit" });
  const favourite = override ?? AsyncResult.getOrElse(starred, () => false);

  const toggle = () => {
    const next = !favourite;

    haptics.selection();
    setOverride(next);
    void star({ food: reference, favourite: next }).then((exit) => {
      if (Exit.isFailure(exit)) setOverride(undefined);
    });
  };

  return { favourite, toggle };
};

const ServingEditor = ({
  session,
  food,
}: {
  readonly session: AddFoodSession;
  readonly food: Food;
}) => {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const haptics = useHaptics();
  const flows = useFoodFlows();
  const setSession = useAtomSet(addFoodSession);
  const picked = useAddPicked(session);
  const saveServing = useAtomSet(addServing, { mode: "promiseExit" });

  const [draft, setDraft] = useState<Portion>(() =>
    defaultPortionOf(food, recentOf(picked.recents, foodReferenceOf(food))),
  );

  const [typing, setTyping] = useState(false);
  const [timing, setTiming] = useState(false);
  const [naming, setNaming] = useState(false);
  const { favourite, toggle } = useStar(food);
  const mealTarget = FoodTarget.$is("Meal")(session.target) ? session.target : undefined;
  const product = productOf(food);
  const intake = intakeOfPortion(food, draft);

  const pickServing = (saved: Product, serving: Serving) => {
    const added = saved.servings.find((candidate) => candidate.name === serving.name);

    setSession({ ...session, picked: saved });
    setDraft(
      added === undefined ? draft : { unit: { name: added.name, size: added.amount }, quantity: 1 },
    );
    setNaming(false);
  };

  const add = () =>
    void picked.add([pickOf(food, draft)]).then((added) => {
      if (added && mealTarget !== undefined) navigation.goBack();
    });

  const label = typing
    ? m.food_serving_add_amount({
        amount: formatTenths(amountOf(draft)),
        basis: food.nutritionBasis,
        kcal: formatWhole(intake.calories),
      })
    : mealTarget === undefined
      ? m.food_ingredient_add()
      : addToMealLabel[mealTarget.meal]();

  return (
    <FoodStackFrame
      title={
        mealTarget === undefined
          ? m.food_ingredient_serving_title()
          : m.food_serving_title({
              meal: mealName[mealTarget.meal](),
              time: clockText(picked.clock),
            })
      }
      onTitle={mealTarget === undefined ? undefined : () => setTiming(true)}
      onBack={() => navigation.goBack()}
      testID="food-serving-screen"
      trailing={
        <GlassCircleButton
          icon="star"
          label={favourite ? m.food_entry_favourite_remove() : m.food_entry_favourite_add()}
          onPress={toggle}
          filled={favourite}
          testID="food-serving-favourite"
        />
      }
      footer={
        <SheetKeyboardAvoidingView className="absolute inset-0 justify-end">
          <View
            className="px-4"
            style={{ paddingBottom: typing ? 10 : Math.max(insets.bottom, 16) }}
          >
            <PrimaryButton
              label={picked.adding ? m.food_serving_adding() : label}
              onPress={add}
              disabled={picked.adding}
              testID="food-serving-add"
            />
          </View>
        </SheetKeyboardAvoidingView>
      }
    >
      <View className="gap-3">
        <View className="gap-1 pb-2">
          <Text
            className="font-serif text-[36px] leading-[40px] tracking-[-0.7px] text-ink-on-haze"
            testID="food-serving-name"
          >
            {food.name}
          </Text>
          <View className="flex-row flex-wrap items-center gap-2">
            {isVerifiedCatalogProduct(food) ? (
              <VerifiedBadge testID="food-serving-verified" />
            ) : undefined}
            <Text
              className="font-sans-medium text-[12px] leading-4 text-white/85"
              testID="food-serving-details"
            >
              {detailsOf(food)}
            </Text>
          </View>
        </View>
        <PortionCard
          basis={food.nutritionBasis}
          values={food.nutritionValues}
          draft={draft}
          units={foodUnitsOf(food, draft)}
          caption={
            draft.unit === null
              ? equivalentCaption(food, draft)
              : quantityCaption(food.nutritionBasis, draft)
          }
          editable
          onDraft={setDraft}
          testID="food-serving"
          onNewServing={product === undefined ? undefined : () => setNaming(true)}
          onTyping={setTyping}
          footnote={per100Line(food)}
        />
        {picked.foodDay === undefined || mealTarget === undefined ? undefined : (
          <AfterCard foodDay={picked.foodDay} adding={intake} />
        )}
        {product === undefined || !canCorrect(product) ? undefined : (
          <Pressable
            className="items-center py-2 active:opacity-70"
            onPress={() => flows.correctProduct(product)}
            accessibilityRole="button"
            testID="food-serving-correct"
          >
            <Text className="font-sans-medium text-[13px] leading-[17px] text-white/85">
              {m.food_serving_correct()}
            </Text>
          </Pressable>
        )}
        {picked.failure === undefined ? undefined : (
          <Text
            className="font-sans text-[15px] leading-5 text-ink-on-haze"
            testID="food-serving-failure"
          >
            {m.food_failed({ reason: picked.failure })}
          </Text>
        )}
      </View>
      {mealTarget === undefined ? undefined : (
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
      )}
      {product === undefined ? undefined : (
        <NewServingSheet
          open={naming}
          basis={product.nutritionBasis}
          values={product.nutritionValues}
          onClose={() => setNaming(false)}
          onSave={(serving) =>
            saveServing({
              product: referenceOf(product),
              name: serving.name,
              amount: serving.amount,
            }).then((exit) => {
              if (Exit.isFailure(exit)) return Option.some(failureReason(exit.cause));

              pickServing(exit.value, serving);

              return Option.none();
            })
          }
        />
      )}
    </FoodStackFrame>
  );
};

export const ServingScreen = (): ReactNode => {
  const navigation = useNavigation();
  const session = useAtomValue(addFoodSession);
  const picked = session?.picked;

  return session === undefined || picked === undefined ? (
    <FoodStackFrame
      title={m.food_serving_missing()}
      onBack={() => navigation.goBack()}
      testID="food-serving-screen"
    >
      <View testID="food-serving-missing" />
    </FoodStackFrame>
  ) : (
    <ServingEditor key={foodKey(foodReferenceOf(picked))} session={session} food={picked} />
  );
};
