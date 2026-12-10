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

const CalendarCardSkeleton = () => (
  <Card className="gap-2 px-4 pt-4 pb-3">
    <Skeleton height={44} width="100%" radius={PILL} />
    <Skeleton height={16} width="100%" />
    <Skeleton height={52} width="100%" radius={14} />
  </Card>
);

const PlannedWorkoutCardSkeleton = () => (
  <Card>
    <TitleWithCaption />
    <View className="flex-row gap-2">
      <Skeleton height={44} width={148} radius={PILL} />
      <Skeleton height={44} width={148} radius={PILL} />
    </View>
  </Card>
);

const WeeklyVolumeCardSkeleton = () => (
  <View className="gap-4">
    <Card>
      <TitleWithCaption />
      <Skeleton height={17} width="75%" />
    </Card>
    <Card className="gap-2">
      <Skeleton height={26} width="50%" />
      <Skeleton height={17} width="70%" />
    </Card>
  </View>
);

const TemplateCardSkeleton = () => (
  <Card>
    <TitleWithCaption />
    <Skeleton height={20} width={96} radius={PILL} />
    <View className="flex-row gap-2">
      <View className="flex-1">
        <Skeleton height={44} width="100%" radius={PILL} />
      </View>
      <View className="flex-1">
        <Skeleton height={44} width="100%" radius={PILL} />
      </View>
    </View>
  </Card>
);

export const PlannedWorkoutSkeleton = () => (
  <Loading testID="training-planned-skeleton">
    <PlannedWorkoutCardSkeleton />
  </Loading>
);

export const TemplatesSkeleton = () => (
  <Loading testID="training-templates-skeleton">
    <TemplateCardSkeleton />
    <TemplateCardSkeleton />
  </Loading>
);

export const WeeklyVolumeSkeleton = () => (
  <Loading testID="training-volume-skeleton">
    <WeeklyVolumeCardSkeleton />
  </Loading>
);

export const TrainingSkeleton = () => (
  <Loading testID="training-skeleton">
    <Skeleton height={44} width="100%" radius={PILL} tone="haze" />
    <CalendarCardSkeleton />
    <PlannedWorkoutCardSkeleton />
    <WeeklyVolumeCardSkeleton />
  </Loading>
);

export const ExerciseDetailSkeleton = () => (
  <Loading testID="training-exercise-detail-skeleton">
    <Card className="gap-4">
      <View className="gap-0.5">
        <Skeleton height={17} width="50%" />
        <Skeleton height={44} width="40%" />
        <Skeleton height={17} width="60%" />
      </View>
      <Skeleton height={188} width="100%" radius={20} />
    </Card>
    <Card>
      <TitleWithCaption />
      <Skeleton height={44} width={148} radius={PILL} />
    </Card>
  </Loading>
);
