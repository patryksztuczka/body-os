import type { Activity } from "@body-os/domain/telemetry/telemetry";
import { DateTime } from "effect";
import { View } from "react-native";

import { Card } from "../../../shared/ui/card.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import { activityCaption, activityFacts, activityTimeText, activityTitle } from "../activities.ts";
import { Badge } from "./controls.tsx";

export const DayActivityCard = ({ activity }: { readonly activity: Activity }) => {
  const testID = `training-day-activity-${activity.id}`;
  const caption = activityCaption(activity);
  const facts = activityFacts(activity);

  return (
    <Card className="gap-1.5" testID={testID}>
      <Typography variant="caption" numeric testID={`${testID}-time`}>
        {activityTimeText(activity, DateTime.zoneMakeLocal())}
      </Typography>
      <Typography variant="title" testID={`${testID}-title`}>
        {activityTitle(activity)}
      </Typography>
      {caption === undefined ? undefined : (
        <Typography variant="caption" testID={`${testID}-name`}>
          {caption}
        </Typography>
      )}
      {facts.length === 0 ? undefined : (
        <View className="flex-row flex-wrap gap-1.5 pt-1">
          {facts.map(({ key, text }) => (
            <Badge key={key} tone="quiet" label={text} testID={`${testID}-${key}`} />
          ))}
        </View>
      )}
    </Card>
  );
};
