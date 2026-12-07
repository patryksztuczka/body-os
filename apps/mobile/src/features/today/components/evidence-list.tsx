import type { EvidenceItem } from "@body-os/domain/diagnostics/diagnostics";
import { BASELINE_WINDOW_DAYS } from "@body-os/domain/diagnostics/diagnostics";
import { cn } from "@body-os/ui/lib/utils";
import { View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { Typography } from "../../../shared/ui/typography.tsx";
import { formatDeviation, formatSignalSpread, formatSignalValue } from "../../diagnostics/index.ts";

const dash = () => m.today_fact_missing();

const unbroken = (text: string) => text.replaceAll(" ", "\u00A0");

const Column = ({
  label,
  value,
  testID,
  wide = false,
}: {
  readonly label: string;
  readonly value: string;
  readonly testID: string;
  readonly wide?: boolean;
}) => (
  <View className={cn("gap-0.5", wide ? "flex-[1.6]" : "flex-1")}>
    <Typography variant="caption" className="text-[12px] leading-4">
      {label}
    </Typography>
    <Typography variant="label" numeric className="text-[14px]" testID={testID}>
      {value}
    </Typography>
  </View>
);

const baselineOf = (item: EvidenceItem) => {
  if (item.baselineMean === null) return dash();

  const mean = unbroken(formatSignalValue(item.signal, item.baselineMean, item.unit));

  return item.baselineStandardDeviation === null
    ? mean
    : m.today_evidence_baseline_value({
        value: mean,
        spread: unbroken(formatSignalSpread(item.baselineStandardDeviation, item.unit)),
      });
};

const EvidenceRow = ({ item }: { readonly item: EvidenceItem }) => {
  const testID = `today-evidence-${item.signal}`;
  const ready = item.sampleCount >= item.minimumSample;

  return (
    <View className="gap-2 border-t border-surface-divider pt-3" testID={testID}>
      <View className="flex-row items-baseline justify-between gap-2">
        <Typography variant="label" className="flex-1">
          {item.label}
        </Typography>
        <Typography variant="caption" numeric testID={`${testID}-sample`}>
          {ready
            ? m.today_evidence_sample({ count: item.sampleCount, days: item.windowDays })
            : m.today_evidence_insufficient({
                count: item.sampleCount,
                minimum: item.minimumSample,
              })}
        </Typography>
      </View>
      <View className="flex-row gap-3">
        <Column
          label={m.today_evidence_today()}
          value={
            item.value === null ? dash() : formatSignalValue(item.signal, item.value, item.unit)
          }
          testID={`${testID}-value`}
        />
        <Column
          label={m.today_evidence_baseline()}
          value={baselineOf(item)}
          testID={`${testID}-baseline`}
          wide
        />
        <Column
          label={m.today_evidence_deviation()}
          value={
            item.deviation === null
              ? dash()
              : m.today_evidence_deviation_value({ value: formatDeviation(item.deviation) })
          }
          testID={`${testID}-deviation`}
        />
      </View>
    </View>
  );
};

export const EvidenceList = ({ evidence }: { readonly evidence: ReadonlyArray<EvidenceItem> }) => (
  <View className="gap-3" testID="today-evidence">
    <Typography variant="caption">
      {m.today_evidence_title({ days: evidence[0]?.windowDays ?? BASELINE_WINDOW_DAYS })}
    </Typography>
    {evidence.length === 0 ? (
      <Typography variant="body">{m.today_evidence_empty()}</Typography>
    ) : (
      evidence.map((item) => <EvidenceRow key={item.signal} item={item} />)
    )}
  </View>
);
