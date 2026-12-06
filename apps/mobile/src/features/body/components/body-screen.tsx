import { useState } from "react";
import { View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { Card } from "../../../shared/ui/card.tsx";
import { GlassSegmentedControl } from "../../../shared/ui/glass-segmented-control.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";

type BodyView = "measurements" | "labs";

export const BodyScreen = () => {
  const [view, setView] = useState<BodyView>("measurements");

  return (
    <View className="gap-6" testID="body-screen">
      <Typography variant="display" accessibilityRole="header" className="pr-14">
        {m.tab_body()}
      </Typography>
      <GlassSegmentedControl
        segments={[
          { key: "measurements", label: m.body_measurements() },
          { key: "labs", label: m.body_labs() },
        ]}
        selected={view}
        onSelect={setView}
        testID="body-view"
      />
      {view === "measurements" ? (
        <Card testID="body-measurements">
          <Typography variant="title">{m.body_measurements_title()}</Typography>
          <Typography variant="body">{m.body_measurements_body()}</Typography>
        </Card>
      ) : (
        <Card testID="body-labs">
          <Typography variant="title">{m.body_labs_title()}</Typography>
          <Typography variant="body">{m.body_labs_body()}</Typography>
        </Card>
      )}
    </View>
  );
};
