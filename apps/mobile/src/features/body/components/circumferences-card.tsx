import { logBodyMeasurement } from "@body-os/client-runtime/body";
import type { CircumferenceSummary } from "@body-os/domain/body/body-and-labs";
import { Centimetres, Circumference } from "@body-os/domain/body/circumference";
import type { BodySite } from "@body-os/domain/body/circumference";
import { Day } from "@body-os/domain/body/day";
import { cn } from "@body-os/ui/lib/utils";
import { Array as Arr, DateTime, Option, Schema } from "effect";
import { useState } from "react";
import { View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { formatDecimal, parseDecimal } from "../../../shared/decimal.ts";
import { localNow } from "../../../shared/local-now.ts";
import { Card } from "../../../shared/ui/card.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import { BODY_SITES, bodySiteLabel } from "../labels.ts";
import { NumberField } from "./number-field.tsx";
import { SaveStatus } from "./save-status.tsx";
import { useAutosave } from "./use-autosave.ts";
import { useSave } from "./use-save.ts";

const isCentimetres = Schema.is(Centimetres);

type Entries = Readonly<Partial<Record<BodySite, string>>>;

const SITE_ROWS = Arr.chunksOf(BODY_SITES, 2);

const Metric = ({
  label,
  value,
  testID,
  divided,
}: {
  readonly label: string;
  readonly value: Option.Option<string>;
  readonly testID: string;
  readonly divided: boolean;
}) => (
  <View
    className={cn(
      "min-h-11 flex-row items-center justify-between gap-3 py-2",
      divided && "border-t border-surface-divider",
    )}
  >
    <Typography variant="caption" numberOfLines={1} className="flex-1">
      {label}
    </Typography>
    {Option.match(value, {
      onNone: () => (
        <Typography variant="caption" accessibilityLabel={m.body_metric_missing()} testID={testID}>
          —
        </Typography>
      ),
      onSome: (shown) => (
        <Typography variant="title" numeric testID={testID}>
          {shown}
        </Typography>
      ),
    })}
  </View>
);

const parseEntries = (
  entries: Entries,
): Option.Option<ReadonlyArray<readonly [BodySite, number]>> => {
  const filled = BODY_SITES.flatMap((site) => {
    const text = entries[site]?.trim() ?? "";

    return text === "" ? [] : [[site, parseDecimal(text)] as const];
  });

  const parsed = filled.flatMap(([site, centimetres]) =>
    Option.isSome(centimetres) && isCentimetres(centimetres.value)
      ? [[site, centimetres.value] as const]
      : [],
  );

  return filled.length > 0 && parsed.length === filled.length ? Option.some(parsed) : Option.none();
};

export const CircumferencesCard = ({
  circumferences,
  hasProfile,
}: {
  readonly circumferences: CircumferenceSummary;
  readonly hasProfile: boolean;
}) => {
  const [entries, setEntries] = useState<Entries>({});
  const { state, run, refuse } = useSave(logBodyMeasurement);

  const latest = (site: BodySite) =>
    Option.fromNullishOr(
      circumferences.latest.find((circumference) => circumference.site === site),
    );

  const save = () => {
    if (Object.values(entries).every((text) => (text ?? "").trim() === "")) return;

    const parsed = parseEntries(entries);

    if (Option.isNone(parsed)) return refuse(m.body_circumferences_invalid());

    const day = Day.make(DateTime.formatIsoDate(localNow()));

    void run({
      circumferences: parsed.value.map(
        ([site, centimetres]) => new Circumference({ day, site, centimetres }),
      ),
    });
  };

  const flush = useAutosave(JSON.stringify(entries), save);

  const hint = hasProfile ? m.body_needs_waist() : m.body_needs_profile();

  const missing =
    Option.isNone(circumferences.whtr) && Option.isNone(circumferences.usNavyEstimatePercent);

  return (
    <Card testID="body-circumferences">
      <Typography variant="title">{m.body_circumferences_title()}</Typography>
      {missing ? (
        <Typography variant="caption">{hint}</Typography>
      ) : (
        <View className="rounded-[20px] bg-surface-quiet px-4 py-1">
          <Metric
            label={m.body_whtr()}
            value={Option.map(circumferences.whtr, (whtr) => formatDecimal(whtr, 2))}
            testID="body-whtr"
            divided={false}
          />
          <Metric
            label={m.body_us_navy()}
            value={Option.map(circumferences.usNavyEstimatePercent, (percent) =>
              m.body_us_navy_value({ value: formatDecimal(percent, 1) }),
            )}
            testID="body-us-navy"
            divided
          />
        </View>
      )}
      <Typography variant="caption">{m.body_circumferences_body()}</Typography>
      <View className="gap-3">
        {SITE_ROWS.map((row) => (
          <View key={row.join("-")} className="flex-row gap-3">
            {row.map((site) => (
              <NumberField
                key={site}
                label={bodySiteLabel[site]()}
                value={entries[site] ?? ""}
                onChangeText={(text) => setEntries((current) => ({ ...current, [site]: text }))}
                onBlur={flush}
                placeholder={Option.match(latest(site), {
                  onNone: () => m.body_cm_unit(),
                  onSome: (circumference) =>
                    m.body_cm({ value: formatDecimal(circumference.centimetres, 1) }),
                })}
                testID={`body-circumference-${site}`}
              />
            ))}
            {row.length === 1 ? <View className="flex-1" /> : undefined}
          </View>
        ))}
      </View>
      <SaveStatus state={state} testID="body-circumferences-status" />
    </Card>
  );
};
