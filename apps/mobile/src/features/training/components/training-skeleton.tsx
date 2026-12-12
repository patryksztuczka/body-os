import { Array as Arr } from "effect";
import type { ReactNode } from "react";
import { View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { Card } from "../../../shared/ui/card.tsx";
import { Skeleton } from "../../../shared/ui/skeleton.tsx";

const PILL = 999;

const DAYS_PER_WEEK = 7;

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
  <View className="gap-2.5">
    <View className="h-11 flex-row items-center justify-between">
      <Skeleton height={20} width={140} tone="haze" />
      <Skeleton height={32} width={88} radius={PILL} tone="haze" />
    </View>
    <View className="flex-row items-center justify-between">
      {Arr.makeBy(DAYS_PER_WEEK, (index) => (
        <Skeleton
          key={index}
          height={72}
          width={index === 3 ? 58 : 44}
          radius={index === 3 ? 20 : 14}
          tone="haze"
        />
      ))}
    </View>
  </View>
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
  <Skeleton height={48} width="100%" radius={20} tone="haze" />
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
