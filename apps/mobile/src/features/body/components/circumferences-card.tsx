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
import { PrimaryButton } from "../../../shared/ui/buttons.tsx";
import { Card } from "../../../shared/ui/card.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import { BODY_SITES, bodySiteLabel } from "../labels.ts";
import { NumberField } from "./number-field.tsx";
import { SaveStatus } from "./save-status.tsx";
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
  readonly value: string;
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
    <Typography variant="title" numeric testID={testID}>
      {value}
    </Typography>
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
  const { state, saving, run, refuse } = useSave(logBodyMeasurement);

  const latest = (site: BodySite) =>
    Option.fromNullishOr(
      circumferences.latest.find((circumference) => circumference.site === site),
    );

  const save = async () => {
    const parsed = parseEntries(entries);

    if (Option.isNone(parsed)) return refuse(m.body_circumferences_invalid());

    const day = Day.make(DateTime.formatIsoDate(localNow()));

    const saved = await run({
      circumferences: parsed.value.map(
        ([site, centimetres]) => new Circumference({ day, site, centimetres }),
      ),
    });

    if (saved) setEntries({});
  };

  const hint = hasProfile ? m.body_needs_waist() : m.body_needs_profile();

  const missing =
    Option.isNone(circumferences.whtr) && Option.isNone(circumferences.usNavyEstimatePercent);

  return (
    <Card testID="body-circumferences">
      <Typography variant="title">{m.body_circumferences_title()}</Typography>
      <View className="rounded-[20px] bg-surface-quiet px-4 py-1">
        <Metric
          label={m.body_whtr()}
          value={Option.match(circumferences.whtr, {
            onNone: () => m.body_metric_missing(),
            onSome: (whtr) => formatDecimal(whtr, 2),
          })}
          testID="body-whtr"
          divided={false}
        />
        <Metric
          label={m.body_us_navy()}
          value={Option.match(circumferences.usNavyEstimatePercent, {
            onNone: () => m.body_metric_missing(),
            onSome: (percent) => m.body_us_navy_value({ value: formatDecimal(percent, 1) }),
          })}
          testID="body-us-navy"
          divided
        />
      </View>
      {missing ? <Typography variant="caption">{hint}</Typography> : undefined}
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
      <View className="flex-row items-center justify-between gap-3">
        <View className="flex-1">
          <SaveStatus state={state} testID="body-circumferences-status" />
        </View>
        <PrimaryButton
          label={m.body_circumferences_save()}
          onPress={() => void save()}
          disabled={saving}
          testID="body-circumferences-save"
        />
      </View>
    </Card>
  );
};
