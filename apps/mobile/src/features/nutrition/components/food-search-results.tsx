import { foodSearch, ownFoodSearch } from "@body-os/client-runtime/nutrition";
import { Food, foodReferenceOf } from "@body-os/domain/nutrition/food";
import { FoodSearchSection } from "@body-os/domain/nutrition/food-search";
import type { SearchQuery } from "@body-os/domain/nutrition/food-search";
import type { RecentFood } from "@body-os/domain/nutrition/recent-food";
import { useAtomRefresh, useAtomValue } from "@effect/atom-react";
import { AsyncResult } from "effect/reactivity";
import { ActivityIndicator, Pressable, Text, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { Card } from "../../../shared/ui/card.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { Skeleton } from "../../../shared/ui/skeleton.tsx";
import {
  defaultPortionOf,
  intakeOfPortion,
  per100Detail,
  portionDetail,
  recentOf,
} from "../food-portion.ts";
import { foodKey, isVerifiedCatalogProduct } from "../food-reference.ts";
import { recentMatches } from "../food-search-view.ts";
import { EmptyCard, FoodList, FoodRow, SectionTitle } from "./food-rows.tsx";

type ResultsProps = {
  readonly query: SearchQuery;
  readonly recents: ReadonlyArray<RecentFood>;
  readonly onOpen: (food: Food) => void;
  readonly onQuickAdd: (food: Food) => void;
  readonly onScan: () => void;
  readonly onCreate: () => void;
};

type RowsProps = Pick<ResultsProps, "query" | "recents" | "onOpen" | "onQuickAdd">;

const testKey = (food: Food) => foodKey(foodReferenceOf(food)).replace(":", "-");

const EatenRows = ({
  foods,
  query,
  onOpen,
  onQuickAdd,
}: Omit<RowsProps, "recents"> & { readonly foods: ReadonlyArray<RecentFood> }) => (
  <FoodList testID="food-search-eaten">
    {foods.map((recent, index) => {
      const portion = defaultPortionOf(recent.food, recent);

      return (
        <FoodRow
          key={testKey(recent.food)}
          name={recent.food.name}
          query={query}
          detail={portionDetail(recent.food, portion)}
          kcal={intakeOfPortion(recent.food, portion).calories}
          verified={isVerifiedCatalogProduct(recent.food)}
          first={index === 0}
          onOpen={() => onOpen(recent.food)}
          onQuickAdd={() => onQuickAdd(recent.food)}
          testID={`food-search-eaten-${testKey(recent.food)}`}
        />
      );
    })}
  </FoodList>
);

const PerHundredRows = ({
  foods,
  query,
  recents,
  onOpen,
  onQuickAdd,
  testID,
}: RowsProps & { readonly foods: ReadonlyArray<Food>; readonly testID: string }) => (
  <FoodList testID={testID}>
    {foods.map((food, index) => {
      const portion = defaultPortionOf(food, recentOf(recents, foodReferenceOf(food)));

      return (
        <FoodRow
          key={testKey(food)}
          name={food.name}
          query={query}
          detail={Food.guards.Recipe(food) ? portionDetail(food, portion) : per100Detail(food)}
          kcal={
            Food.guards.Recipe(food)
              ? intakeOfPortion(food, portion).calories
              : food.nutritionValues.calories
          }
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

const Section = ({ section, ...rows }: RowsProps & { readonly section: FoodSearchSection }) =>
  FoodSearchSection.match(section, {
    RecipesSection: ({ recipes }) => (
      <View className="gap-2">
        <SectionTitle testID="food-search-recipes-title">{m.food_search_recipes()}</SectionTitle>
        <PerHundredRows foods={recipes} testID="food-search-recipes" {...rows} />
      </View>
    ),
    PersonalProductsSection: ({ products }) => (
      <View className="gap-2">
        <SectionTitle testID="food-search-personal-title">{m.food_search_personal()}</SectionTitle>
        <PerHundredRows foods={products} testID="food-search-personal" {...rows} />
      </View>
    ),
    EatenBeforeSection: ({ foods }) => (
      <View className="gap-2">
        <SectionTitle testID="food-search-eaten-title">{m.food_search_eaten_before()}</SectionTitle>
        <EatenRows foods={foods} {...rows} />
      </View>
    ),
    CatalogSection: ({ count, products }) => (
      <View className="gap-2">
        <SectionTitle testID="food-search-catalog-title">
          {m.food_search_catalog({ count })}
        </SectionTitle>
        <PerHundredRows foods={products} testID="food-search-catalog" {...rows} />
      </View>
    ),
  });

const LocalMatches = ({
  foods,
  ...rows
}: RowsProps & { readonly foods: ReadonlyArray<RecentFood> }) =>
  foods.length === 0 ? undefined : (
    <View className="gap-2">
      <SectionTitle testID="food-search-eaten-title">{m.food_search_eaten_before()}</SectionTitle>
      <EatenRows foods={foods} {...rows} />
    </View>
  );

const OwnMatches = ({
  local,
  onScan,
  onCreate,
  ...rows
}: RowsProps &
  Pick<ResultsProps, "onScan" | "onCreate"> & { readonly local: ReadonlyArray<RecentFood> }) => {
  const own = AsyncResult.getOrElse(useAtomValue(ownFoodSearch(rows.query)), () => undefined);
  const found = own?.sections.filter((section) => section.count > 0) ?? [];

  if (found.length > 0)
    return found.map((section) => <Section key={section._tag} section={section} {...rows} />);

  return local.length === 0 ? (
    <NothingFound onScan={onScan} onCreate={onCreate} />
  ) : (
    <LocalMatches foods={local} {...rows} />
  );
};

const CatalogLoading = () => (
  <View className="gap-2" testID="food-search-catalog-loading">
    <SectionTitle
      testID="food-search-catalog-loading-title"
      trailing={<ActivityIndicator size="small" color={palette.tintPrimary} />}
    >
      {m.food_search_catalog_loading()}
    </SectionTitle>
    <Card className="gap-5">
      {[0, 1, 2].map((row) => (
        <View key={row} className="flex-row items-center gap-3">
          <View className="flex-1 gap-2">
            <Skeleton height={12} width="65%" radius={6} />
            <Skeleton height={10} width="85%" radius={5} />
          </View>
          <Skeleton height={32} width={32} radius={16} />
        </View>
      ))}
    </Card>
  </View>
);

const NothingFound = ({ onScan, onCreate }: Pick<ResultsProps, "onScan" | "onCreate">) => (
  <EmptyCard
    icon="search"
    title={m.food_search_empty_title()}
    body={m.food_search_empty_body()}
    testID="food-search-empty"
  >
    <View className="flex-row gap-2 self-stretch pt-2">
      <Pressable
        className="h-11 flex-1 items-center justify-center rounded-full bg-tint-soft active:opacity-70"
        onPress={onScan}
        accessibilityRole="button"
        testID="food-search-empty-scan"
      >
        <Text className="font-sans-semibold text-[15px] leading-5 text-tint-primary">
          {m.food_search_scan()}
        </Text>
      </Pressable>
      <Pressable
        className="h-11 flex-1 items-center justify-center rounded-full bg-tint-primary active:opacity-70"
        onPress={onCreate}
        accessibilityRole="button"
        testID="food-search-empty-create"
      >
        <Text className="font-sans-semibold text-[15px] leading-5 text-ink-on-haze">
          {m.food_search_empty_own()}
        </Text>
      </Pressable>
    </View>
  </EmptyCard>
);

const CatalogDown = ({ onRetry }: { readonly onRetry: () => void }) => (
  <View className="gap-2">
    <SectionTitle testID="food-search-catalog-title">{m.food_search_catalog_plain()}</SectionTitle>
    <Card className="flex-row items-center gap-3 py-4" testID="food-search-failed">
      <Icon name="alert" color={palette.statusWatch} size={18} />
      <View className="flex-1 gap-0.5">
        <Text className="font-sans-semibold text-[15px] leading-5 text-ink-primary">
          {m.food_search_failed_title()}
        </Text>
        <Text className="font-sans text-[13px] leading-[17px] text-ink-secondary">
          {m.food_search_failed_body()}
        </Text>
      </View>
      <Pressable
        className="h-11 items-center justify-center rounded-full bg-surface-quiet px-4 active:opacity-70"
        onPress={onRetry}
        accessibilityRole="button"
        testID="food-search-retry"
      >
        <Text className="font-sans-semibold text-[15px] leading-5 text-ink-primary">
          {m.food_search_retry()}
        </Text>
      </Pressable>
    </Card>
  </View>
);

const MissingSomething = ({ onCreate }: Pick<ResultsProps, "onCreate">) => (
  <View className="flex-row flex-wrap items-center justify-center gap-1 pt-1">
    <Text className="font-sans text-[13px] leading-[17px] text-ink-secondary">
      {m.food_search_missing()}
    </Text>
    <Pressable
      onPress={onCreate}
      hitSlop={8}
      accessibilityRole="button"
      testID="food-search-create"
      className="active:opacity-70"
    >
      <Text className="font-sans-semibold text-[13px] leading-[17px] text-tint-primary">
        {m.food_search_add_own()}
      </Text>
    </Pressable>
  </View>
);

export const FoodSearchResults = ({ onScan, onCreate, ...rows }: ResultsProps) => {
  const result = useAtomValue(foodSearch(rows.query));
  const retry = useAtomRefresh(foodSearch(rows.query));
  const local = recentMatches(rows.recents, rows.query);

  return (
    <View className="gap-4" testID="food-search-results">
      {AsyncResult.match(result, {
        onInitial: () => (
          <>
            <LocalMatches foods={local} {...rows} />
            <CatalogLoading />
          </>
        ),
        onFailure: () => (
          <>
            <OwnMatches local={local} onScan={onScan} onCreate={onCreate} {...rows} />
            <CatalogDown onRetry={retry} />
          </>
        ),
        onSuccess: ({ value }) => {
          const found = value.sections.filter((section) => section.count > 0);

          return found.length === 0 ? (
            <NothingFound onScan={onScan} onCreate={onCreate} />
          ) : (
            <>
              {found.map((section) => (
                <Section key={section._tag} section={section} {...rows} />
              ))}
              <MissingSomething onCreate={onCreate} />
            </>
          );
        },
      })}
    </View>
  );
};
