import { View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { Card, HeroCard } from "../../../shared/ui/card.tsx";
import { SkeletonLine } from "../../../shared/ui/skeleton-line.tsx";
import { Skeleton } from "../../../shared/ui/skeleton.tsx";

const MACRO_COLUMNS = ["carbohydrates", "fat", "fibre"] as const;

const MEAL_ROWS = ["first", "second"] as const;

export const NutritionSkeleton = () => (
  <View
    accessible
    accessibilityRole="progressbar"
    accessibilityLabel={m.food_loading()}
    testID="food-day-skeleton"
  >
    <View className="items-center gap-4 pt-6.5 pb-5.5">
      <Skeleton tone="haze" height={12} width={96} radius={6} />
      <Skeleton tone="haze" height={46} width={210} radius={14} />
      <Skeleton tone="haze" height={12} width={250} radius={6} />
    </View>
    <View className="gap-3">
      <HeroCard className="gap-3.5">
        <View className="flex-row items-center justify-between">
          <SkeletonLine variant="body" width={54} />
          <SkeletonLine variant="body" width={120} />
        </View>
        <SkeletonLine variant="small" width="100%" />
        <View className="flex-row gap-2 border-t border-surface-divider pt-3">
          {MACRO_COLUMNS.map((column) => (
            <View key={column} className="flex-1 basis-0">
              <SkeletonLine variant="caption" width="70%" />
              <SkeletonLine variant="body" width="55%" />
            </View>
          ))}
        </View>
      </HeroCard>
      <Card className="gap-0 px-5 pt-1.5 pb-2">
        {MEAL_ROWS.map((row, index) => (
          <View
            key={row}
            className={
              index === 0
                ? "flex-row items-center gap-3.5 py-3"
                : "flex-row items-center gap-3.5 border-t border-surface-divider py-3"
            }
          >
            <View className="w-11">
              <SkeletonLine variant="caption" width={34} />
            </View>
            <View className="flex-1">
              <SkeletonLine variant="body" width="45%" />
              <SkeletonLine variant="caption" width="75%" />
            </View>
            <SkeletonLine variant="body" width={34} />
          </View>
        ))}
        <View className="flex-row items-center gap-3.5 border-t border-surface-divider pt-3 pb-2.5">
          <View className="w-11">
            <Skeleton height={32} width={32} radius={16} />
          </View>
          <View className="flex-1">
            <SkeletonLine variant="body" width="50%" />
            <SkeletonLine variant="caption" width="65%" />
          </View>
        </View>
      </Card>
    </View>
  </View>
);
