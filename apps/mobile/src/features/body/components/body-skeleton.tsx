import type { ReactNode } from "react";
import { View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { Card, HeroCard } from "../../../shared/ui/card.tsx";
import { Skeleton } from "../../../shared/ui/skeleton.tsx";

const PILL = 999;

const Loading = ({ children }: { readonly children: ReactNode }) => (
  <View className="gap-4" accessible accessibilityLabel={m.body_loading()} testID="body-skeleton">
    {children}
  </View>
);

const FieldSkeleton = () => (
  <View className="flex-1 gap-1">
    <Skeleton height={17} width="45%" />
    <Skeleton height={44} radius={14} />
  </View>
);

const SaveRowSkeleton = () => (
  <View className="flex-row items-center justify-between gap-3">
    <Skeleton height={17} width="30%" />
    <Skeleton height={44} width={112} radius={PILL} />
  </View>
);

const WeightTrendSkeleton = () => (
  <HeroCard>
    <Skeleton height={17} width="35%" />
    <View className="flex-row items-end justify-between gap-4">
      <Skeleton height={44} width={150} />
      <View className="items-end gap-0.5">
        <Skeleton height={17} width={96} />
        <Skeleton height={20} width={80} />
      </View>
    </View>
    <Skeleton height={17} width="45%" />
    <Skeleton height={120} radius={20} />
  </HeroCard>
);

const AppleHealthSkeleton = () => (
  <Card className="flex-row items-center gap-4">
    <View className="flex-1 gap-1">
      <Skeleton height={24} width="70%" />
      <Skeleton height={17} width="90%" />
    </View>
    <Skeleton height={44} width={112} radius={PILL} />
  </Card>
);

const WeighInSkeleton = () => (
  <Card>
    <Skeleton height={26} width="45%" />
    <View className="flex-row items-end gap-3">
      <FieldSkeleton />
      <Skeleton height={44} width={100} radius={PILL} />
    </View>
    <Skeleton height={17} width="30%" />
  </Card>
);

const CircumferencesSkeleton = () => (
  <Card>
    <Skeleton height={26} width="40%" />
    <Skeleton height={97} radius={20} />
    <Skeleton height={34} width="90%" />
    {[0, 1, 2].map((row) => (
      <View key={row} className="flex-row gap-3">
        <FieldSkeleton />
        <FieldSkeleton />
      </View>
    ))}
    <SaveRowSkeleton />
  </Card>
);

const ProfileSkeleton = () => (
  <Card>
    <Skeleton height={26} width="40%" />
    <Skeleton height={34} width="90%" />
    <View className="flex-row items-end gap-3">
      <FieldSkeleton />
      <View className="flex-1">
        <Skeleton height={44} radius={PILL} />
      </View>
    </View>
    <SaveRowSkeleton />
  </Card>
);

const LabResultSkeleton = () => (
  <View className="gap-2 py-3">
    <View className="flex-row justify-between gap-3">
      <Skeleton height={20} width="45%" />
      <Skeleton height={20} width={72} />
    </View>
    <Skeleton height={16} radius={PILL} />
    <Skeleton height={17} width="60%" />
  </View>
);

export const WeighInsSkeleton = () => (
  <Loading>
    <WeightTrendSkeleton />
    <AppleHealthSkeleton />
    <WeighInSkeleton />
    <CircumferencesSkeleton />
    <ProfileSkeleton />
  </Loading>
);

export const LabPanelsSkeleton = () => (
  <Loading>
    <Card>
      <Skeleton height={26} width="65%" />
      <Skeleton height={17} width="30%" />
      <View>
        <LabResultSkeleton />
        <LabResultSkeleton />
        <LabResultSkeleton />
      </View>
    </Card>
  </Loading>
);
