import { useState } from "react";
import { View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { dayOf, localNow } from "../../../shared/local-now.ts";
import { GlassSegmentedControl } from "../../../shared/ui/glass-segmented-control.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import { ExperimentView } from "./experiment-view.tsx";
import { PatternsView } from "./patterns-view.tsx";

type AnalysisView = "tag-correlations" | "experiment";

export const AnalysisScreen = () => {
  const [view, setView] = useState<AnalysisView>("tag-correlations");
  const [today] = useState(() => dayOf(localNow()));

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
      {view === "tag-correlations" ? <PatternsView /> : <ExperimentView today={today} />}
    </View>
  );
};
