import type { AssessedLabPanel } from "@body-os/domain/body/lab-panel";
import { DateTime, Option } from "effect";
import { View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { Card } from "../../../shared/ui/card.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import { LabRangeRow } from "./lab-range-row.tsx";

const dayLabel = (day: string) =>
  DateTime.format(DateTime.makeUnsafe(`${day}T12:00:00.000Z`), {
    locale: "pl-PL",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

export const LabPanelsView = ({ panels }: { readonly panels: ReadonlyArray<AssessedLabPanel> }) => {
  if (panels.length === 0) {
    return (
      <Card testID="body-lab-panels">
        <Typography variant="title">{m.body_lab_panels_title()}</Typography>
        <Typography variant="body">{m.body_lab_panels_body()}</Typography>
      </Card>
    );
  }

  const newestFirst = [...panels].sort((left, right) => right.day.localeCompare(left.day));

  return (
    <View className="gap-4" testID="body-lab-panels">
      {newestFirst.map((panel) => (
        <Card key={panel.id} testID={`body-lab-panel-${panel.day}`}>
          <Typography variant="title">
            {m.body_lab_panel_title({ date: dayLabel(panel.day) })}
          </Typography>
          {Option.match(panel.lab, {
            onNone: () => undefined,
            onSome: (lab) => <Typography variant="caption">{lab}</Typography>,
          })}
          <View className="divide-y divide-surface-divider">
            {panel.results.map((result) => (
              <LabRangeRow
                key={result.biomarker}
                result={result}
                testID={`lab-result-${panel.day}-${result.biomarker}`}
              />
            ))}
          </View>
        </Card>
      ))}
    </View>
  );
};
