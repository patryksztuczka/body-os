import { View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { Card } from "../../../shared/ui/card.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { Tile } from "../../../shared/ui/tile.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";

export const TrainingScreen = () => (
  <View className="gap-6" testID="training-screen">
    <Typography variant="display" accessibilityRole="header" className="pr-14">
      {m.tab_training()}
    </Typography>
    <Card className="flex-row items-center gap-4" testID="training-empty">
      <Tile>
        <Icon name="training" color={palette.tintPrimary} />
      </Tile>
      <View className="flex-1 gap-1">
        <Typography variant="title" className="text-[19px] leading-6">
          {m.training_empty_title()}
        </Typography>
        <Typography variant="caption" numeric>
          {m.training_empty_body()}
        </Typography>
      </View>
    </Card>
  </View>
);
