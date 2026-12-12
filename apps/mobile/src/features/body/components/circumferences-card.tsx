import type { CircumferenceSummary } from "@body-os/domain/body/body-and-labs";
import type { BodyProfile } from "@body-os/domain/body/body-profile";
import type { BodySite } from "@body-os/domain/body/circumference";
import type { Day } from "@body-os/domain/body/day";
import { cn } from "@body-os/ui/lib/utils";
import { Array as Arr, Option } from "effect";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { formatDecimal } from "../../../shared/decimal.ts";
import { Card } from "../../../shared/ui/card.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { Typography } from "../../../shared/ui/typography.tsx";
import { buildCircumferenceCardData, formatFullDay, formatSignedCm } from "../body-history.ts";
import type { CircumferenceSiteRow } from "../body-history.ts";

const styles = StyleSheet.create({
  numeric: { fontVariant: ["lining-nums", "tabular-nums"] },
});

const SiteCell = ({
  row,
  onPress,
}: {
  readonly row: CircumferenceSiteRow;
  readonly onPress: () => void;
}) => (
  <Pressable
    onPress={onPress}
    accessibilityRole="button"
    accessibilityLabel={row.datedLabel}
    testID={`body-site-${row.site}`}
    className="flex-1 gap-0.5 active:opacity-70"
  >
    <Text className="font-sans text-[13px] leading-[17px] text-ink-secondary" numberOfLines={1}>
      {row.datedLabel}
    </Text>
    <View className="flex-row items-baseline justify-between gap-2">
      {row.latest === undefined ? (
        <Text className="font-serif-medium text-[22px] leading-7 text-ink-secondary">—</Text>
      ) : (
        <Text style={styles.numeric} testID={`body-site-${row.site}-value`}>
          <Text className="font-serif-medium text-[22px] leading-7 text-ink-primary">
            {formatDecimal(row.latest.centimetres, 1)}
          </Text>
          <Text className="font-serif-medium text-[15px] leading-5 text-ink-secondary">
            {" cm"}
          </Text>
        </Text>
      )}
      {row.delta === null ? undefined : (
        <Text
          className={cn(
            "text-[14px] leading-5",
            row.delta === 0 ? "font-sans text-ink-secondary" : "font-sans-medium text-ink-primary",
          )}
          style={styles.numeric}
          testID={`body-site-${row.site}-delta`}
        >
          {formatSignedCm(row.delta)}
        </Text>
      )}
    </View>
  </Pressable>
);

type CircumferencesCardProps = {
  readonly circumferences: CircumferenceSummary;
  readonly profile: Option.Option<BodyProfile>;
  readonly onOpenHistory: (site?: BodySite) => void;
  readonly onAddMeasurement: () => void;
  readonly onEditLatest: (day: Day) => void;
  readonly onEditProfile: () => void;
};

export const CircumferencesCard = ({
  circumferences,
  profile,
  onOpenHistory,
  onAddMeasurement,
  onEditLatest,
  onEditProfile,
}: CircumferencesCardProps) => {
  const { latestDay, sites } = buildCircumferenceCardData(circumferences);
  const siteRows = Arr.chunksOf(sites, 2);

  const profileSummary = Option.match(profile, {
    onNone: () => m.body_circumferences_profile_missing(),
    onSome: (current) =>
      m.body_circumferences_profile_summary({
        height: formatDecimal(current.heightCm, 0),
        sex:
          current.sex === "male"
            ? m.body_circumferences_sex_male_lower()
            : m.body_circumferences_sex_female_lower(),
      }),
  });

  return (
    <Card className="gap-3.5" testID="body-circumferences">
      <View className="flex-row items-center justify-between gap-3">
        <View className="flex-1 gap-0.5">
          <Typography variant="title">{m.body_circumferences_title()}</Typography>
          <Typography variant="caption" testID="body-circumferences-last">
            {latestDay === undefined
              ? m.body_circumferences_empty()
              : m.body_circumferences_last({ date: formatFullDay(latestDay) })}
          </Typography>
        </View>
        <Pressable
          onPress={() => onOpenHistory()}
          accessibilityRole="button"
          testID="body-circumferences-history"
          className="h-11 flex-row items-center gap-1.5 rounded-full bg-surface-quiet pr-3.5 pl-4.5 active:opacity-70"
        >
          <Text className="font-sans-medium text-[14px] leading-5 text-ink-primary">
            {m.body_circumferences_history()}
          </Text>
          <Icon name="forward" color={palette.inkPrimary} size={14} />
        </Pressable>
      </View>

      <View className="rounded-[20px] bg-surface-quiet px-4 pt-3.5 pb-1">
        <View className="flex-row gap-3 pb-3">
          <View className="w-[80px] gap-0.5">
            <Typography variant="caption" numberOfLines={1}>
              {m.body_whtr()}
            </Typography>
            <Text
              className="font-serif-medium text-[30px] leading-[34px] text-ink-primary"
              style={styles.numeric}
              testID="body-whtr"
            >
              {Option.match(circumferences.whtr, {
                onNone: () => "—",
                onSome: (whtr) => formatDecimal(whtr, 2),
              })}
            </Text>
          </View>
          <View className="flex-1 gap-0.5">
            <Typography variant="caption" numberOfLines={1}>
              {m.body_us_navy()}
            </Typography>
            <Text
              className="font-serif-medium text-[30px] leading-[34px] text-ink-primary"
              style={styles.numeric}
              testID="body-us-navy"
            >
              {Option.match(circumferences.usNavyEstimatePercent, {
                onNone: () => "—",
                onSome: (percent) => m.body_us_navy_value({ value: formatDecimal(percent, 1) }),
              })}
            </Text>
          </View>
        </View>

        <View className="h-11 flex-row items-center justify-between border-t border-surface-divider">
          <Text
            className="flex-1 font-sans text-[13px] leading-[17px] text-ink-secondary"
            style={styles.numeric}
            testID="body-profile-summary"
          >
            {profileSummary}
          </Text>
          <Pressable
            onPress={onEditProfile}
            hitSlop={8}
            accessibilityRole="button"
            testID="body-profile-edit"
            className="min-h-11 justify-center pl-3 active:opacity-70"
          >
            <Text className="font-sans-medium text-[14px] leading-5 text-tint-primary">
              {m.body_circumferences_profile_change()}
            </Text>
          </Pressable>
        </View>
      </View>

      <View>
        {siteRows.map((row, rowIndex) => (
          <View
            key={row.map((entry) => entry.site).join("-")}
            className={cn(
              "flex-row gap-6",
              rowIndex === 0 ? "pb-2.5" : rowIndex === siteRows.length - 1 ? "pt-2.5" : "py-2.5",
              rowIndex > 0 ? "border-t border-surface-divider" : undefined,
            )}
          >
            {row.map((entry) => (
              <SiteCell key={entry.site} row={entry} onPress={() => onOpenHistory(entry.site)} />
            ))}
            {row.length === 1 ? <View className="flex-1" /> : undefined}
          </View>
        ))}
      </View>

      {latestDay === undefined ? (
        <Pressable
          onPress={onAddMeasurement}
          accessibilityRole="button"
          testID="body-circumferences-add"
          className="h-11 flex-row items-center justify-center gap-2 rounded-full bg-tint-primary px-5 active:opacity-80"
        >
          <Icon name="plus" color={palette.inkOnHaze} size={16} />
          <Text className="font-sans-medium text-[14px] leading-5 text-ink-on-haze">
            {m.body_circumferences_add()}
          </Text>
        </Pressable>
      ) : (
        <View className="flex-row gap-2">
          <Pressable
            onPress={() => onEditLatest(latestDay)}
            accessibilityRole="button"
            testID="body-circumferences-edit"
            className="h-11 flex-row items-center justify-center gap-1.5 rounded-full bg-tint-soft px-4 active:opacity-70"
          >
            <Icon name="edit" color={palette.tintPrimary} size={16} />
            <Text className="font-sans-medium text-[14px] leading-5 text-tint-primary">
              {m.body_circumferences_edit()}
            </Text>
          </Pressable>
          <Pressable
            onPress={onAddMeasurement}
            accessibilityRole="button"
            testID="body-circumferences-add"
            className="h-11 flex-1 flex-row items-center justify-center gap-2 rounded-full bg-tint-primary px-5 active:opacity-80"
          >
            <Icon name="plus" color={palette.inkOnHaze} size={16} />
            <Text className="font-sans-medium text-[14px] leading-5 text-ink-on-haze">
              {m.body_circumferences_add()}
            </Text>
          </Pressable>
        </View>
      )}
    </Card>
  );
};
