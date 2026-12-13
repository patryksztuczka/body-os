import { deleteRecipe, favourites, recentFoods, recipes } from "@body-os/client-runtime/nutrition";
import { foodReferenceOf } from "@body-os/domain/nutrition/food";
import type { Food } from "@body-os/domain/nutrition/food";
import type { RecentFood } from "@body-os/domain/nutrition/recent-food";
import type { Recipe } from "@body-os/domain/nutrition/recipe";
import { useAtomSet, useAtomValue } from "@effect/atom-react";
import { AsyncResult } from "effect/reactivity";
import { Alert, Pressable, Text } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { formatWhole } from "../../../shared/decimal.ts";
import { useHaptics } from "../../../shared/haptics.tsx";
import { Card } from "../../../shared/ui/card.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { SkeletonLine } from "../../../shared/ui/skeleton-line.tsx";
import { defaultPortionOf, intakeOfPortion, portionDetail, recentOf } from "../food-portion.ts";
import { foodKey, isVerifiedCatalogProduct } from "../food-reference.ts";
import { recipeServingsLabel } from "../labels.ts";
import { EmptyCard, FoodList, FoodRow } from "./food-rows.tsx";
import { failureReason } from "./nutrition-failure.ts";

export type AddFoodTab = "recent" | "favourites" | "recipes";

export type RecipeActions = {
  readonly onAddServing: (recipe: Recipe) => void;
  readonly onNew: () => void;
  readonly onEdit: (recipe: Recipe) => void;
};

type ListProps = {
  readonly recents: ReadonlyArray<RecentFood>;
  readonly onOpen: (food: Food) => void;
  readonly onQuickAdd: (food: Food) => void;
};

const testKey = (food: Food) => foodKey(foodReferenceOf(food)).replace(":", "-");

const FoodRows = ({
  foods,
  recents,
  onOpen,
  onQuickAdd,
  testID,
}: ListProps & { readonly foods: ReadonlyArray<Food>; readonly testID: string }) => (
  <FoodList testID={testID}>
    {foods.map((food, index) => {
      const portion = defaultPortionOf(food, recentOf(recents, foodReferenceOf(food)));

      return (
        <FoodRow
          key={testKey(food)}
          name={food.name}
          query=""
          detail={portionDetail(food, portion)}
          kcal={intakeOfPortion(food, portion).calories}
          verified={isVerifiedCatalogProduct(food)}
          first={index === 0}
          onOpen={() => onOpen(food)}
          onQuickAdd={() => onQuickAdd(food)}
          testID={`${testID}-${testKey(food)}`}
        />
      );
    })}
  </FoodList>
);

export const recipeDetail = (recipe: Recipe): string =>
  [
    recipeServingsLabel(
      recipe.servingCount,
      formatWhole(recipe.cookedWeight / recipe.servingCount),
    ),
    m.food_entry_protein({ protein: formatWhole(recipe.servingIntake.protein) }),
  ].join(" · ");

const NewRecipeButton = ({
  onPress,
  filled,
}: {
  readonly onPress: () => void;
  readonly filled: boolean;
}) => (
  <Pressable
    className={
      filled
        ? "h-11 flex-row items-center justify-center gap-2 rounded-full bg-tint-primary active:opacity-70"
        : "h-11 flex-row items-center justify-center gap-2 rounded-full border border-dashed border-tint-primary/50 active:opacity-70"
    }
    onPress={onPress}
    accessibilityRole="button"
    testID="food-add-recipes-new"
  >
    <Icon name="plus" color={filled ? palette.inkOnHaze : palette.tintPrimary} size={14} />
    <Text
      className={
        filled
          ? "font-sans-semibold text-[15px] leading-5 text-ink-on-haze"
          : "font-sans-semibold text-[15px] leading-5 text-tint-primary"
      }
    >
      {m.food_recipes_new()}
    </Text>
  </Pressable>
);

const RecipeRows = ({
  cooked,
  onOpen,
  onQuickAdd,
  actions,
}: Omit<ListProps, "recents"> & {
  readonly cooked: ReadonlyArray<Recipe>;
  readonly actions: RecipeActions | undefined;
}) => {
  const haptics = useHaptics();
  const remove = useAtomSet(deleteRecipe);

  const menuOf = (recipe: Recipe) =>
    actions === undefined
      ? []
      : [
          { name: "edit", label: m.food_recipes_edit(), run: () => actions.onEdit(recipe) },
          {
            name: "delete",
            label: m.food_recipes_delete(),
            run: () => {
              haptics.selection();
              remove(recipe.id);
            },
          },
        ];

  const openMenu = (recipe: Recipe) => {
    if (actions === undefined) return;

    haptics.selection();
    Alert.alert(recipe.name, m.food_recipes_menu_body(), [
      { text: m.food_recipes_edit(), onPress: () => actions.onEdit(recipe) },
      { text: m.food_recipes_delete(), style: "destructive", onPress: () => remove(recipe.id) },
      { text: m.food_recipes_cancel(), style: "cancel" },
    ]);
  };

  return (
    <FoodList testID="food-add-recipes">
      {cooked.map((recipe, index) => (
        <FoodRow
          key={recipe.id}
          name={recipe.name}
          query=""
          detail={recipeDetail(recipe)}
          kcal={recipe.servingIntake.calories}
          first={index === 0}
          onOpen={() => onOpen(recipe)}
          onQuickAdd={() =>
            actions === undefined ? onQuickAdd(recipe) : actions.onAddServing(recipe)
          }
          quickAddLabel={m.food_recipes_add_serving({ name: recipe.name })}
          onLongPress={actions === undefined ? undefined : () => openMenu(recipe)}
          actions={menuOf(recipe)}
          testID={`food-add-recipes-${testKey(recipe)}`}
        />
      ))}
    </FoodList>
  );
};

const Loading = ({ testID }: { readonly testID: string }) => (
  <Card className="gap-4" testID={testID}>
    <SkeletonLine variant="body" width="55%" />
    <SkeletonLine variant="caption" width="75%" />
    <SkeletonLine variant="body" width="40%" />
    <SkeletonLine variant="caption" width="65%" />
  </Card>
);

const Failed = ({ reason }: { readonly reason: string }) => (
  <Card testID="food-add-list-failure">
    <Text className="font-sans text-[15px] leading-5 text-ink-primary">
      {m.food_failed({ reason })}
    </Text>
  </Card>
);

const RecipesList = ({
  actions,
  ...props
}: ListProps & { readonly actions: RecipeActions | undefined }) =>
  AsyncResult.match(useAtomValue(recipes), {
    onInitial: () => <Loading testID="food-add-loading" />,
    onFailure: ({ cause }) => <Failed reason={failureReason(cause)} />,
    onSuccess: ({ value }) =>
      value.length === 0 ? (
        <>
          <EmptyCard
            icon="label"
            title={m.food_recipes_empty_title()}
            body={m.food_recipes_empty_body()}
            testID="food-add-recipes-empty"
          />
          {actions === undefined ? undefined : <NewRecipeButton onPress={actions.onNew} filled />}
        </>
      ) : (
        <>
          <RecipeRows cooked={value} actions={actions} {...props} />
          {actions === undefined ? undefined : (
            <NewRecipeButton onPress={actions.onNew} filled={false} />
          )}
        </>
      ),
  });

const ProductsList = ({
  tab,
  ...props
}: ListProps & { readonly tab: Exclude<AddFoodTab, "recipes"> }) => {
  const recent = useAtomValue(recentFoods);
  const starred = useAtomValue(favourites);

  const shown =
    tab === "recent" ? AsyncResult.map(recent, (foods) => foods.map((food) => food.food)) : starred;

  return AsyncResult.match(shown, {
    onInitial: () => <Loading testID="food-add-loading" />,
    onFailure: ({ cause }) => <Failed reason={failureReason(cause)} />,
    onSuccess: ({ value }) => {
      if (value.length > 0) {
        return <FoodRows foods={value} testID={`food-add-${tab}`} {...props} />;
      }

      if (tab === "favourites") {
        return (
          <EmptyCard
            icon="star"
            title={m.food_add_favourites_empty_title()}
            body={m.food_add_favourites_empty_body()}
            testID="food-add-favourites-empty"
          />
        );
      }

      return (
        <Card testID="food-add-recent-empty">
          <Text className="font-sans text-[15px] leading-5 text-ink-secondary">
            {m.food_add_recent_empty()}
          </Text>
        </Card>
      );
    },
  });
};

export const AddFoodList = ({
  tab,
  recipeActions,
  ...props
}: ListProps & { readonly tab: AddFoodTab; readonly recipeActions: RecipeActions | undefined }) =>
  tab === "recipes" ? (
    <RecipesList actions={recipeActions} {...props} />
  ) : (
    <ProductsList tab={tab} {...props} />
  );
