import type { Activity, ActivityId } from "@body-os/domain/telemetry/telemetry";
import { cn } from "@body-os/ui/lib/utils";
import { DateTime } from "effect";
import { useState } from "react";
import { Pressable, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { useHaptics } from "../../../shared/haptics.tsx";
import { Card } from "../../../shared/ui/card.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { Typography } from "../../../shared/ui/typography.tsx";
import {
  activityCaption,
  activityDetails,
  activityFigures,
  activityLook,
  activityTimeText,
  activityTitle,
  daySummaryFacts,
  daySummaryOf,
  heartRateZones,
  heartRateZonesLabel,
  movementTitle,
} from "../activities.ts";

const ActivityDetails = ({
  activity,
  testID,
}: {
  readonly activity: Activity;
  readonly testID: string;
}) => {
  const caption = activityCaption(activity);
  const details = activityDetails(activity);
  const zones = heartRateZones(activity);

  return (
    <View className="mb-2 gap-2 rounded-[14px] bg-surface-quiet px-3 py-2.5" testID={testID}>
      {caption === undefined ? undefined : (
        <Typography variant="caption" testID={`${testID}-name`}>
          {caption}
        </Typography>
      )}
      {details.length === 0 ? undefined : (
        <View className="flex-row flex-wrap gap-y-1.5">
          {details.map(({ key, value, label }) => (
            <View key={key} className="w-1/3" testID={`${testID}-${key}`}>
              <Typography variant="label" numeric>
                {value}
              </Typography>
              <Typography variant="caption">{label}</Typography>
            </View>
          ))}
        </View>
      )}
      {zones.length === 0 ? undefined : (
        <View
          className="h-1.5 flex-row overflow-hidden rounded-full"
          accessible
          accessibilityRole="image"
          accessibilityLabel={heartRateZonesLabel(zones)}
          testID={`${testID}-zones`}
        >
          {zones.map(({ zone, share, colour }) => (
            <View key={zone} style={{ flex: share, backgroundColor: colour }} />
          ))}
        </View>
      )}
    </View>
  );
};

type ActivityRowProps = {
  readonly activity: Activity;
  readonly first: boolean;
  readonly expanded: boolean;
  readonly onToggle: () => void;
  readonly zone: DateTime.TimeZone;
};

const ActivityRow = ({ activity, first, expanded, onToggle, zone }: ActivityRowProps) => {
  const testID = `training-day-activity-${activity.id}`;
  const { glyph, colour } = activityLook(activity);
  const { primary, secondary } = activityFigures(activity);

  return (
    <View className={cn(first ? undefined : "border-t border-surface-divider")}>
      <Pressable
        className="min-h-14 flex-row items-center gap-3 py-2.5 active:opacity-70"
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        testID={testID}
      >
        <View
          className="h-[34px] w-[34px] items-center justify-center rounded-[11px]"
          style={{ backgroundColor: colour }}
        >
          <Icon name={glyph} color={palette.inkOnHaze} size={19} />
        </View>
        <View className="flex-1 gap-0.5">
          <Typography variant="label" testID={`${testID}-title`}>
            {activityTitle(activity)}
          </Typography>
          <Typography variant="caption" numeric testID={`${testID}-time`}>
            {activityTimeText(activity, zone)}
          </Typography>
        </View>
        {primary === undefined ? undefined : (
          <View className="items-end gap-0.5">
            <Typography variant="label" numeric className="text-right" testID={`${testID}-primary`}>
              {primary}
            </Typography>
            {secondary === undefined ? undefined : (
              <Typography
                variant="caption"
                numeric
                className="text-right"
                testID={`${testID}-secondary`}
              >
                {secondary}
              </Typography>
            )}
          </View>
        )}
      </Pressable>
      {expanded ? <ActivityDetails activity={activity} testID={`${testID}-details`} /> : undefined}
    </View>
  );
};

export const DayMovementCard = ({
  activities,
}: {
  readonly activities: ReadonlyArray<Activity>;
}) => {
  const haptics = useHaptics();
  const [expanded, setExpanded] = useState<ActivityId | undefined>(undefined);
  const summary = daySummaryOf(activities);
  const facts = daySummaryFacts(summary);
  const zone = DateTime.zoneMakeLocal();

  return (
    <Card className="gap-1" testID="training-day-movement">
      <Typography variant="caption">{m.training_movement_caption()}</Typography>
      <Typography variant="title" numeric testID="training-day-movement-title">
        {movementTitle(summary)}
      </Typography>
      {facts.length === 0 ? undefined : (
        <View
          className="mt-2 flex-row border-t border-surface-divider pt-2.5"
          testID="training-day-movement-summary"
        >
          {facts.map(({ key, value, label }) => (
            <View key={key} className="flex-1" testID={`training-day-movement-${key}`}>
              <Typography variant="title" numeric>
                {value}
              </Typography>
              <Typography variant="caption">{label}</Typography>
            </View>
          ))}
        </View>
      )}
      <View className="mt-1">
        {activities.map((activity, index) => (
          <ActivityRow
            key={activity.id}
            activity={activity}
            first={index === 0}
            expanded={expanded === activity.id}
            onToggle={() => {
              haptics.selection();
              setExpanded((current) => (current === activity.id ? undefined : activity.id));
            }}
            zone={zone}
          />
        ))}
      </View>
    </Card>
  );
};
