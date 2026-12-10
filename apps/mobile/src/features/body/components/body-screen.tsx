import { bodyAndLabs } from "@body-os/client-runtime/body";
import type { BodyAndLabs } from "@body-os/domain/body/body-and-labs";
import type { BodySite } from "@body-os/domain/body/circumference";
import { useAtomRefresh, useAtomValue } from "@effect/atom-react";
import { useNavigation } from "@react-navigation/native";
import { Match } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useState } from "react";
import { View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { QuietButton } from "../../../shared/ui/buttons.tsx";
import { Card } from "../../../shared/ui/card.tsx";
import { GlassSegmentedControl } from "../../../shared/ui/glass-segmented-control.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import { BodyProfileSheet } from "./body-profile-sheet.tsx";
import { LabPanelsSkeleton, WeighInsSkeleton } from "./body-skeleton.tsx";
import { CircumferencesCard } from "./circumferences-card.tsx";
import { CircumferencesSheet } from "./circumferences-sheet.tsx";
import { LabPanelsView } from "./lab-panels-view.tsx";
import { WeighInSheet } from "./weigh-in-sheet.tsx";
import { WeightTrendCard } from "./weight-trend-card.tsx";

type BodyView = "weigh-ins" | "lab-panels";

type ActiveSheet = "none" | "weigh-in" | "circumferences" | "profile";

const WeightView = ({
  body,
  onOpenHistory,
}: {
  readonly body: BodyAndLabs;
  readonly onOpenHistory: (site?: BodySite) => void;
}) => {
  const [sheet, setSheet] = useState<ActiveSheet>("none");
  const latestWeighIn = body.weight.weightTrend.at(-1)?.weighIn;

  return (
    <View className="gap-3" testID="body-weigh-ins">
      <WeightTrendCard weight={body.weight} onAddWeighIn={() => setSheet("weigh-in")} />
      <CircumferencesCard
        circumferences={body.circumferences}
        profile={body.bodyProfile}
        onOpenHistory={onOpenHistory}
        onAddMeasurement={() => setSheet("circumferences")}
        onEditProfile={() => setSheet("profile")}
      />
      <WeighInSheet
        visible={sheet === "weigh-in"}
        latest={latestWeighIn}
        onClose={() => setSheet("none")}
      />
      <CircumferencesSheet
        visible={sheet === "circumferences"}
        circumferences={body.circumferences}
        onClose={() => setSheet("none")}
      />
      <BodyProfileSheet
        visible={sheet === "profile"}
        profile={body.bodyProfile}
        onClose={() => setSheet("none")}
      />
    </View>
  );
};

const BodyUnavailable = ({
  reason,
  onRetry,
}: {
  readonly reason: string;
  readonly onRetry: () => void;
}) => (
  <Card testID="body-unavailable">
    <Typography variant="body">{m.body_unavailable({ reason })}</Typography>
    <View className="flex-row">
      <QuietButton label={m.body_retry()} onPress={onRetry} testID="body-retry" />
    </View>
  </Card>
);

export const BodyScreen = () => {
  const navigation = useNavigation();
  const [view, setView] = useState<BodyView>("weigh-ins");
  const result = useAtomValue(bodyAndLabs);
  const retry = useAtomRefresh(bodyAndLabs);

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
      {AsyncResult.matchWithError(result, {
        onInitial: () => (view === "weigh-ins" ? <WeighInsSkeleton /> : <LabPanelsSkeleton />),
        onError: Match.valueTags({
          UnauthorizedError: () => undefined,
          BodyUnavailableError: ({ reason }) => <BodyUnavailable reason={reason} onRetry={retry} />,
        }),
        onDefect: (defect) => <BodyUnavailable reason={String(defect)} onRetry={retry} />,
        onSuccess: ({ value }) =>
          view === "weigh-ins" ? (
            <WeightView
              body={value}
              onOpenHistory={(site) =>
                navigation.navigate("CircumferencesHistory", { site: site ?? "waist" })
              }
            />
          ) : (
            <LabPanelsView panels={value.labPanels} />
          ),
      })}
    </View>
  );
};
