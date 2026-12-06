import { bodyAndLabs } from "@body-os/client-runtime/body";
import type { BodyAndLabs } from "@body-os/domain/body/body-and-labs";
import { useAtomRefresh, useAtomValue } from "@effect/atom-react";
import { Match, Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useState } from "react";
import { View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { QuietButton } from "../../../shared/ui/buttons.tsx";
import { Card } from "../../../shared/ui/card.tsx";
import { GlassSegmentedControl } from "../../../shared/ui/glass-segmented-control.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import { AppleHealthCard } from "./apple-health-card.tsx";
import { BodyProfileCard } from "./body-profile-card.tsx";
import { LabPanelsSkeleton, WeighInsSkeleton } from "./body-skeleton.tsx";
import { CircumferencesCard } from "./circumferences-card.tsx";
import { LabPanelsView } from "./lab-panels-view.tsx";
import { WeighInCard } from "./weigh-in-card.tsx";
import { WeightTrendCard } from "./weight-trend-card.tsx";

type BodyView = "weigh-ins" | "lab-panels";

const WeightView = ({ body }: { readonly body: BodyAndLabs }) => (
  <View className="gap-4" testID="body-weigh-ins">
    <WeightTrendCard weight={body.weight} />
    <AppleHealthCard />
    <WeighInCard />
    <CircumferencesCard
      circumferences={body.circumferences}
      hasProfile={Option.isSome(body.bodyProfile)}
    />
    <BodyProfileCard profile={body.bodyProfile} />
  </View>
);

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
            <WeightView body={value} />
          ) : (
            <LabPanelsView panels={value.labPanels} />
          ),
      })}
    </View>
  );
};
