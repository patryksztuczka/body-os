import type { TagCorrelation } from "@body-os/domain/diagnostics/tag-correlation";
import { View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { Tile } from "../../../shared/ui/tile.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import { formatPercentChange, signalLabel } from "../../diagnostics/index.ts";

export const CorrelationRow = ({ correlation }: { readonly correlation: TagCorrelation }) => {
  const effect =
    correlation.percentDelta === null
      ? m.today_fact_missing()
      : m.patterns_effect({ value: formatPercentChange(correlation.percentDelta) });

  const signal = signalLabel[correlation.signal]();

  return (
    <View
      className="flex-row items-start gap-3 border-t border-surface-divider pt-3"
      testID={`patterns-row-${correlation.tag}-${correlation.signal}`}
    >
      <View className="w-16">
        <Tile>
          <Typography variant="label" numeric className="text-[14px]">
            {effect}
          </Typography>
        </Tile>
      </View>
      <View className="flex-1 gap-0.5">
        <View className="flex-row items-baseline justify-between gap-2">
          <Typography variant="label">{correlation.tag}</Typography>
          <Typography variant="caption" className="text-ink-primary">
            {signal}
          </Typography>
        </View>
        <Typography variant="caption" numeric>
          {m.patterns_sample({ with: correlation.nWith, without: correlation.nWithout })}
        </Typography>
        <Typography variant="caption">{correlation.summary}</Typography>
      </View>
    </View>
  );
};
