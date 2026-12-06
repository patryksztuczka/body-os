import { useState } from "react";
import { View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { Card } from "../../../shared/ui/card.tsx";
import { GlassSegmentedControl } from "../../../shared/ui/glass-segmented-control.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";

type AnalysisView = "patterns" | "experiment";

export const AnalysisScreen = () => {
  const [view, setView] = useState<AnalysisView>("patterns");

  return (
    <View className="gap-6" testID="analysis-screen">
      <Typography variant="display" accessibilityRole="header" className="pr-14">
        {m.tab_analysis()}
      </Typography>
      <GlassSegmentedControl
        segments={[
          { key: "patterns", label: m.analysis_patterns() },
          { key: "experiment", label: m.analysis_experiment() },
        ]}
        selected={view}
        onSelect={setView}
        testID="analysis-view"
      />
      {view === "patterns" ? (
        <Card testID="analysis-patterns">
          <Typography variant="title">{m.analysis_patterns_title()}</Typography>
          <Typography variant="body">{m.analysis_patterns_body()}</Typography>
        </Card>
      ) : (
        <Card testID="analysis-experiment">
          <Typography variant="title">{m.analysis_experiment_title()}</Typography>
          <Typography variant="body">{m.analysis_experiment_body()}</Typography>
        </Card>
      )}
    </View>
  );
};
