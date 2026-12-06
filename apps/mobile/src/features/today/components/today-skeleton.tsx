import { View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { Card, HeroCard } from "../../../shared/ui/card.tsx";
import { SkeletonButton, SkeletonLine, SkeletonTile } from "../../../shared/ui/skeleton-line.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";

const FACT_COLUMNS = ["sleep", "stress", "heart"] as const;

export const HeroSkeleton = ({ dayLabel }: { readonly dayLabel: string }) => (
  <View
    accessible
    accessibilityRole="progressbar"
    accessibilityLabel={m.today_loading_title()}
    accessibilityHint={m.today_loading_body()}
    testID="today-skeleton"
  >
    <HeroCard>
      <View className="flex-row items-center gap-4">
        <SkeletonTile />
        <View className="flex-1 gap-1">
          <Typography variant="caption" testID="today-hero-date">
            {dayLabel}
          </Typography>
          <SkeletonLine variant="caption" width="30%" />
        </View>
      </View>
      <View className="gap-2">
        <SkeletonLine variant="title" width="80%" />
        <View>
          <SkeletonLine variant="body" width="100%" />
          <SkeletonLine variant="body" width="65%" />
        </View>
      </View>
      <View className="flex-row gap-3 border-t border-surface-divider pt-4">
        {FACT_COLUMNS.map((column) => (
          <View key={column} className="flex-1 basis-0 gap-0.5">
            <SkeletonLine variant="caption" width="70%" />
            <SkeletonLine variant="body" width="80%" />
            <SkeletonLine variant="small" width="90%" />
          </View>
        ))}
      </View>
      <View className="flex-row">
        <SkeletonButton width={140} />
      </View>
    </HeroCard>
  </View>
);

export const ExperimentSkeleton = () => (
  <View testID="today-experiments-skeleton">
    <Card className="gap-4">
      <View className="gap-1">
        <SkeletonLine variant="prompt" width="60%" />
        <SkeletonLine variant="caption" width="85%" />
      </View>
      <View className="flex-row justify-end gap-2">
        <SkeletonButton width={96} />
        <SkeletonButton width={64} />
      </View>
    </Card>
  </View>
);
