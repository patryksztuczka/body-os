import type { ReactNode } from "react";
import { View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { Card } from "../../../shared/ui/card.tsx";
import { Skeleton } from "../../../shared/ui/skeleton.tsx";

const PILL = 999;

const Loading = ({
  testID,
  children,
}: {
  readonly testID: string;
  readonly children: ReactNode;
}) => (
  <View className="gap-4" accessible accessibilityLabel={m.training_loading()} testID={testID}>
    {children}
  </View>
);

const TitleWithCaption = () => (
  <View className="gap-0.5">
    <Skeleton height={26} width="55%" />
    <Skeleton height={17} width="40%" />
  </View>
);

const TemplatesCardSkeleton = () => (
  <Card>
    <View className="flex-row items-center gap-3">
      <View className="flex-1">
        <Skeleton height={26} width="60%" />
      </View>
      <Skeleton height={44} width={128} radius={PILL} />
    </View>
    <Skeleton height={17} width="85%" />
    <View className="flex-row border-t border-surface-divider pt-3">
      <Skeleton height={44} width={168} radius={PILL} />
    </View>
  </Card>
);

const WeeklyVolumeCardSkeleton = () => (
  <View className="gap-4">
    <Card>
      <TitleWithCaption />
      <Skeleton height={17} width="75%" />
    </Card>
    <Card>
      <Skeleton height={26} width="50%" />
      <Skeleton height={17} width="70%" />
    </Card>
  </View>
);

export const TemplatesSkeleton = () => (
  <Loading testID="training-templates-skeleton">
    <TemplatesCardSkeleton />
  </Loading>
);

export const WeeklyVolumeSkeleton = () => (
  <Loading testID="training-volume-skeleton">
    <WeeklyVolumeCardSkeleton />
  </Loading>
);

export const TrainingSkeleton = () => (
  <Loading testID="training-skeleton">
    <TemplatesCardSkeleton />
    <WeeklyVolumeCardSkeleton />
  </Loading>
);
