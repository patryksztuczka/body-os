import { useState } from "react";
import { View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { Card } from "../../../shared/ui/card.tsx";
import { GlassSegmentedControl } from "../../../shared/ui/glass-segmented-control.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";

type AnalysisView = "tag-correlations" | "experiment";

export const AnalysisScreen = () => {
  const [view, setView] = useState<AnalysisView>("tag-correlations");

  return (
    <View className="gap-6" testID="analysis-screen">
      <Typography variant="display" accessibilityRole="header" className="pr-14">
        {m.tab_analysis()}
      </Typography>
      <GlassSegmentedControl
        segments={[
          { key: "tag-correlations", label: m.analysis_tag_correlations() },
          { key: "experiment", label: m.analysis_experiment() },
        ]}
        selected={view}
        onSelect={setView}
        testID="analysis-view"
      />
      {view === "tag-correlations" ? (
        <Card testID="analysis-tag-correlations">
          <Typography variant="title">{m.analysis_tag_correlations_title()}</Typography>
          <Typography variant="body">{m.analysis_tag_correlations_body()}</Typography>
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
