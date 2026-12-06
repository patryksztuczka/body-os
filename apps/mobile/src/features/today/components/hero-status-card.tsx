import type { DailyCockpit, HeadlineFact } from "@body-os/domain/diagnostics/daily-cockpit";
import type { Finding, Severity } from "@body-os/domain/diagnostics/diagnostics";
import { cn } from "@body-os/ui/lib/utils";
import { useState } from "react";
import { View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { QuietButton } from "../../../shared/ui/buttons.tsx";
import { HeroCard } from "../../../shared/ui/card.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import type { IconName } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { Tile } from "../../../shared/ui/tile.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import { formatSignalValue } from "../../diagnostics/index.ts";
import { EvidenceList } from "./evidence-list.tsx";

const severityLook: Readonly<
  Record<
    Severity,
    { readonly icon: IconName; readonly color: string; readonly label: () => string }
  >
> = {
  ok: { icon: "check", color: palette.statusOk, label: m.today_status_ok },
  watch: { icon: "watch", color: palette.statusWatch, label: m.today_status_watch },
  alert: { icon: "alert", color: palette.statusAlert, label: m.today_status_alert },
};

const severityText: Readonly<Record<Severity, string>> = {
  ok: "text-status-ok",
  watch: "text-status-watch",
  alert: "text-status-alert",
};

const MINIMUM_FONT_SCALE = 0.8;

const Fact = ({ fact }: { readonly fact: HeadlineFact }) => (
  <View className="flex-1 basis-0 gap-0.5" testID={`today-fact-${fact.signal}`}>
    <Typography
      variant="caption"
      numberOfLines={1}
      adjustsFontSizeToFit
      minimumFontScale={MINIMUM_FONT_SCALE}
    >
      {fact.label}
    </Typography>
    <Typography
      variant="label"
      numeric
      numberOfLines={1}
      adjustsFontSizeToFit
      minimumFontScale={MINIMUM_FONT_SCALE}
      testID={`today-fact-${fact.signal}-value`}
    >
      {fact.value === null
        ? m.today_fact_missing()
        : formatSignalValue(fact.signal, fact.value, fact.unit)}
    </Typography>
    <Typography variant="caption" className="text-[12px] leading-4">
      {fact.summary}
    </Typography>
  </View>
);

const FindingRow = ({ finding }: { readonly finding: Finding }) => (
  <View className="flex-row gap-3" testID={`today-finding-${finding.ruleId}`}>
    <View
      className="mt-1.5 size-2 rounded-full"
      style={{ backgroundColor: severityLook[finding.severity].color }}
    />
    <View className="flex-1 gap-0.5">
      <Typography variant="label">{finding.title}</Typography>
      <Typography variant="caption">{finding.verdict}</Typography>
      {finding.recommendation === null ? undefined : (
        <Typography variant="caption" className="text-ink-primary">
          {m.today_finding_recommendation({ recommendation: finding.recommendation })}
        </Typography>
      )}
    </View>
  </View>
);

type HeroStatusCardProps = {
  readonly cockpit: DailyCockpit;
  readonly dayLabel: string;
};

export const HeroStatusCard = ({ cockpit, dayLabel }: HeroStatusCardProps) => {
  const [showNumbers, setShowNumbers] = useState(false);
  const hasTelemetry = cockpit.dayStrip.at(-1)?.hasTelemetry ?? false;
  const look = severityLook[cockpit.overallSeverity];
  const [first, ...rest] = cockpit.findings;
  const lead = first?.title === cockpit.headline ? first : undefined;
  const otherFindings = lead === undefined ? cockpit.findings : rest;

  return (
    <HeroCard testID="today-hero">
      <View className="flex-row items-center gap-4">
        <Tile>
          {hasTelemetry ? (
            <View testID={`today-status-${cockpit.overallSeverity}`}>
              <Icon name={look.icon} color={look.color} size={24} />
            </View>
          ) : (
            <Typography variant="title" numeric testID="today-status-missing">
              {m.today_fact_missing()}
            </Typography>
          )}
        </Tile>
        <View className="flex-1 gap-1">
          <Typography variant="caption" testID="today-hero-date">
            {dayLabel}
          </Typography>
          <Typography
            variant="caption"
            className={cn(
              "font-sans-medium",
              hasTelemetry ? severityText[cockpit.overallSeverity] : undefined,
            )}
            testID="today-hero-status"
          >
            {hasTelemetry ? look.label() : m.today_status_no_data()}
          </Typography>
        </View>
      </View>
      <View className="gap-2">
        <Typography variant="title" accessibilityRole="header" testID="today-hero-headline">
          {cockpit.headline}
        </Typography>
        <Typography variant="body" testID="today-hero-verdict">
          {cockpit.verdict}
        </Typography>
        {lead?.recommendation === undefined || lead.recommendation === null ? undefined : (
          <Typography variant="label" testID="today-hero-recommendation">
            {m.today_finding_recommendation({ recommendation: lead.recommendation })}
          </Typography>
        )}
      </View>
      {otherFindings.length === 0 ? undefined : (
        <View className="gap-3" testID="today-findings">
          <Typography variant="label">{m.today_findings_title()}</Typography>
          {otherFindings.map((finding) => (
            <FindingRow key={finding.ruleId} finding={finding} />
          ))}
        </View>
      )}
      <View className="flex-row gap-3 border-t border-surface-divider pt-4">
        {cockpit.facts.map((fact) => (
          <Fact key={fact.signal} fact={fact} />
        ))}
      </View>
      <View className="flex-row">
        <QuietButton
          label={showNumbers ? m.today_evidence_hide() : m.today_evidence_show()}
          onPress={() => setShowNumbers((shown) => !shown)}
          testID="today-evidence-toggle"
        />
      </View>
      {showNumbers ? <EvidenceList evidence={cockpit.evidence} /> : undefined}
    </HeroCard>
  );
};
