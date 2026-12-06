import { useState } from "react";
import { View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { Card } from "../../../shared/ui/card.tsx";
import { GlassSegmentedControl } from "../../../shared/ui/glass-segmented-control.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";

type BodyView = "weigh-ins" | "lab-panels";

export const BodyScreen = () => {
  const [view, setView] = useState<BodyView>("weigh-ins");

  return (
    <View className="gap-6" testID="body-screen">
      <Typography variant="display" accessibilityRole="header" className="pr-14">
        {m.tab_body()}
      </Typography>
      <GlassSegmentedControl
        segments={[
          { key: "weigh-ins", label: m.body_weigh_ins() },
          { key: "lab-panels", label: m.body_lab_panels() },
        ]}
        selected={view}
        onSelect={setView}
        testID="body-view"
      />
      {view === "weigh-ins" ? (
        <Card testID="body-weigh-ins">
          <Typography variant="title">{m.body_weigh_ins_title()}</Typography>
          <Typography variant="body">{m.body_weigh_ins_body()}</Typography>
        </Card>
      ) : (
        <Card testID="body-lab-panels">
          <Typography variant="title">{m.body_lab_panels_title()}</Typography>
          <Typography variant="body">{m.body_lab_panels_body()}</Typography>
        </Card>
      )}
    </View>
  );
};
