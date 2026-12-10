import type { DailyCockpit } from "@body-os/domain/diagnostics/daily-cockpit";
import type { Finding, Severity } from "@body-os/domain/diagnostics/diagnostics";
import { cn } from "@body-os/ui/lib/utils";
import { View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { HeroCard } from "../../../shared/ui/card.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import type { IconName } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { Tile } from "../../../shared/ui/tile.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";

const severityLook: Readonly<
  Record<
    Severity,
    { readonly icon: IconName; readonly color: string; readonly label: () => string }
  >
> = {
  ok: { icon: "check", color: palette.statusOk, label: m.today_status_ok },
  watch: { icon: "eye", color: palette.statusWatch, label: m.today_status_watch },
  alert: { icon: "alert", color: palette.statusAlert, label: m.today_status_alert },
};

const severityText: Readonly<Record<Severity, string>> = {
  ok: "text-status-ok",
  watch: "text-status-watch",
  alert: "text-status-alert",
};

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
  const hasTelemetry = cockpit.dayStrip.at(-1)?.hasTelemetry ?? false;
  const look = severityLook[cockpit.overallSeverity];
  const [first, ...rest] = cockpit.findings;
  const lead = first?.title === cockpit.headline ? first : undefined;
  const otherFindings = lead === undefined ? cockpit.findings : rest;

  return (
    <HeroCard className="gap-3" testID="today-hero">
      <View className="flex-row items-center gap-3.5">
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
        <View className="flex-1 gap-0.5">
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
          <Typography variant="title" accessibilityRole="header" testID="today-hero-headline">
            {cockpit.headline}
          </Typography>
          <Typography variant="caption" className="sr-only" testID="today-hero-date">
            {dayLabel}
          </Typography>
        </View>
      </View>
      <View className="gap-1.5">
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
        <View className="gap-3 border-t border-surface-divider pt-3" testID="today-findings">
          <Typography variant="label">{m.today_findings_title()}</Typography>
          {otherFindings.map((finding) => (
            <FindingRow key={finding.ruleId} finding={finding} />
          ))}
        </View>
      )}
    </HeroCard>
  );
};
