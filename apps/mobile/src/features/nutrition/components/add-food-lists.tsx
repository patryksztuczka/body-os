import { favourites, recentFoods, recipes } from "@body-os/client-runtime/nutrition";
import { foodReferenceOf } from "@body-os/domain/nutrition/food";
import type { Food } from "@body-os/domain/nutrition/food";
import type { RecentFood } from "@body-os/domain/nutrition/recent-food";
import { useAtomValue } from "@effect/atom-react";
import { AsyncResult } from "effect/reactivity";
import { Text } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { Card } from "../../../shared/ui/card.tsx";
import { SkeletonLine } from "../../../shared/ui/skeleton-line.tsx";
import { defaultPortionOf, intakeOfPortion, portionDetail, recentOf } from "../food-portion.ts";
import { foodKey } from "../food-reference.ts";
import { EmptyCard, FoodList, FoodRow } from "./food-rows.tsx";
import { failureReason } from "./nutrition-failure.ts";

export type AddFoodTab = "recent" | "favourites" | "recipes";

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
          first={index === 0}
          onOpen={() => onOpen(food)}
          onQuickAdd={() => onQuickAdd(food)}
          testID={`${testID}-${testKey(food)}`}
        />
      );
    })}
  </FoodList>
);

const Loading = ({ testID }: { readonly testID: string }) => (
  <Card className="gap-4" testID={testID}>
    <SkeletonLine variant="body" width="55%" />
    <SkeletonLine variant="caption" width="75%" />
    <SkeletonLine variant="body" width="40%" />
    <SkeletonLine variant="caption" width="65%" />
  </Card>
);

export const AddFoodList = ({ tab, ...props }: ListProps & { readonly tab: AddFoodTab }) => {
  const recent = useAtomValue(recentFoods);
  const starred = useAtomValue(favourites);
  const cooked = useAtomValue(recipes);

  const shown = {
    recent: AsyncResult.map(recent, (foods) => foods.map((food) => food.food)),
    favourites: starred,
    recipes: cooked,
  }[tab];

  return AsyncResult.match(shown, {
    onInitial: () => <Loading testID="food-add-loading" />,
    onFailure: ({ cause }) => (
      <Card testID="food-add-list-failure">
        <Text className="font-sans text-[15px] leading-5 text-ink-primary">
          {m.food_failed({ reason: failureReason(cause) })}
        </Text>
      </Card>
    ),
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
        <Card testID={`food-add-${tab}-empty`}>
          <Text className="font-sans text-[15px] leading-5 text-ink-secondary">
            {tab === "recent" ? m.food_add_recent_empty() : m.food_add_recipes_empty()}
          </Text>
        </Card>
      );
    },
  });
};
