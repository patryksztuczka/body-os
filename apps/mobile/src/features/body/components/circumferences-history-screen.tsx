import { bodyAndLabs } from "@body-os/client-runtime/body";
import type { BodySite } from "@body-os/domain/body/circumference";
import type { Day } from "@body-os/domain/body/day";
import { cn } from "@body-os/ui/lib/utils";
import { useAtomRefresh, useAtomValue } from "@effect/atom-react";
import { useNavigation } from "@react-navigation/native";
import type { StaticScreenProps } from "@react-navigation/native";
import { AsyncResult } from "effect/reactivity";
import { useState } from "react";
import { Pressable, ScrollView, StatusBar, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { m } from "../../../paraglide/messages.js";
import { AreaTrendChart } from "../../../shared/charts/index.ts";
import { formatDecimal } from "../../../shared/decimal.ts";
import { useHaptics } from "../../../shared/haptics.tsx";
import { QuietButton } from "../../../shared/ui/buttons.tsx";
import { Card, HeroCard } from "../../../shared/ui/card.tsx";
import { Glass } from "../../../shared/ui/glass.tsx";
import { HazeBackground } from "../../../shared/ui/haze-background.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { SkeletonLine } from "../../../shared/ui/skeleton-line.tsx";
import { Skeleton } from "../../../shared/ui/skeleton.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import {
  buildCircumferenceSiteHistory,
  formatFullDay,
  formatMonthGenitive,
  formatSignedCm,
  formatWeightTick,
  pluralOtherSitesLabel,
} from "../body-history.ts";
import { BODY_SITES, bodySiteLabel } from "../labels.ts";
import { CircumferencesSheet } from "./circumferences-sheet.tsx";

const styles = StyleSheet.create({
  numeric: { fontVariant: ["lining-nums", "tabular-nums"] },
  footerFade: {
    backgroundImage: [
      {
        type: "linear-gradient",
        direction: "to bottom",
        colorStops: [
          { color: "rgba(253, 253, 255, 0)", positions: ["0%"] },
          { color: "rgba(253, 253, 255, 1)", positions: ["34%"] },
        ],
      },
    ],
  },
});

type SheetState =
  | { readonly mode: "closed" }
  | { readonly mode: "add" }
  | { readonly mode: "edit"; readonly day: Day };

type CircumferencesHistoryScreenProps = StaticScreenProps<{
  readonly site?: BodySite;
}>;

export const CircumferencesHistoryScreen = ({ route }: CircumferencesHistoryScreenProps) => {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const haptics = useHaptics();
  const [site, setSite] = useState<BodySite>(route.params?.site ?? "waist");
  const [sheet, setSheet] = useState<SheetState>({ mode: "closed" });

  const result = useAtomValue(bodyAndLabs);
  const retry = useAtomRefresh(bodyAndLabs);

  return (
    <HazeBackground variant="mist">
      <StatusBar barStyle="light-content" />
      <View className="flex-1" testID="circumferences-history-screen">
        <ScrollView
          className="flex-1"
          contentContainerStyle={{
            paddingTop: insets.top + 4,
            paddingBottom: insets.bottom + 120,
            gap: 12,
          }}
          showsVerticalScrollIndicator={false}
        >
          <View className="flex-row items-center justify-between px-4 pb-1">
            <Pressable
              onPress={() => navigation.goBack()}
              hitSlop={4}
              accessibilityRole="button"
              accessibilityLabel={m.today_history_back()}
              testID="circumferences-history-back"
              className="active:opacity-70"
            >
              <Glass radius={22} className="size-11 items-center justify-center">
                <Icon name="back" color={palette.inkOnHaze} size={18} />
              </Glass>
            </Pressable>
            <Text
              className="font-serif-medium text-[22px] leading-[26px] text-ink-on-haze"
              accessibilityRole="header"
            >
              {m.body_history_title()}
            </Text>
            <View className="size-11" />
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 4, gap: 8 }}
          >
            {BODY_SITES.map((candidate) => {
              const active = candidate === site;

              return (
                <Pressable
                  key={candidate}
                  onPress={() => {
                    haptics.selection();
                    setSite(candidate);
                  }}
                  accessibilityRole="tab"
                  aria-selected={active}
                  testID={`circumferences-history-site-${candidate}`}
                  className={cn(
                    "h-11 items-center justify-center rounded-full px-4.5 active:opacity-80",
                    active
                      ? "bg-surface-card"
                      : "border border-surface-glass-border bg-surface-glass",
                  )}
                >
                  <Text
                    className={cn(
                      "font-sans-medium text-[14px] leading-5",
                      active ? "text-ink-primary" : "text-ink-on-haze",
                    )}
                  >
                    {bodySiteLabel[candidate]()}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <View className="gap-3 px-4">
            {AsyncResult.match(result, {
              onInitial: () => (
                <HeroCard testID="circumferences-history-skeleton">
                  <SkeletonLine variant="caption" width={110} />
                  <SkeletonLine variant="title" width={130} />
                  <Skeleton height={160} radius={20} />
                </HeroCard>
              ),
              onFailure: ({ cause }) => (
                <Card testID="circumferences-history-unavailable">
                  <Typography variant="body">
                    {m.body_unavailable({ reason: String(cause) })}
                  </Typography>
                  <View className="flex-row">
                    <QuietButton
                      label={m.body_retry()}
                      onPress={retry}
                      testID="circumferences-history-retry"
                    />
                  </View>
                </Card>
              ),
              onSuccess: ({ value }) => {
                const history = buildCircumferenceSiteHistory(value.circumferences.history, site);

                return (
                  <>
                    <HeroCard className="gap-3.5" testID="circumferences-history-chart-card">
                      {history.latest === undefined ? (
                        <Typography variant="body">{m.body_history_empty()}</Typography>
                      ) : (
                        <>
                          <View className="flex-row items-end justify-between gap-3">
                            <View className="gap-0.5">
                              <Typography variant="caption">
                                {m.body_history_site_date({
                                  site: bodySiteLabel[site](),
                                  date: formatFullDay(history.latest.day),
                                })}
                              </Typography>
                              <Text
                                style={styles.numeric}
                                testID="circumferences-history-hero-value"
                              >
                                <Text className="font-serif-medium text-[40px] leading-[44px] tracking-[-0.4px] text-ink-primary">
                                  {formatDecimal(history.latest.centimetres, 1)}
                                </Text>
                                <Text className="font-serif-medium text-[22px] leading-[26px] text-ink-secondary">
                                  {" cm"}
                                </Text>
                              </Text>
                            </View>
                            {history.first !== undefined && history.totalChange !== null ? (
                              <View className="items-end gap-0.5 pb-1">
                                <Typography variant="caption">
                                  {m.body_history_since({
                                    date: formatFullDay(history.first.day),
                                  })}
                                </Typography>
                                <Typography
                                  variant="label"
                                  numeric
                                  testID="circumferences-history-total-change"
                                >
                                  {formatSignedCm(history.totalChange)}
                                </Typography>
                              </View>
                            ) : undefined}
                          </View>

                          {history.chartPoints.length < 2 ? (
                            <Typography variant="caption">{m.body_history_needs_two()}</Typography>
                          ) : (
                            <View className="-mx-5">
                              <AreaTrendChart
                                points={history.chartPoints}
                                ticks={history.chartTicks}
                                svgHeight={164}
                                showDots
                                fadeLeftEdge
                                formatTick={formatWeightTick}
                                accessibilityLabel={bodySiteLabel[site]()}
                                testID="circumferences-history-chart"
                              />
                            </View>
                          )}
                        </>
                      )}
                    </HeroCard>

                    {history.entries.length === 0 ? undefined : (
                      <Card className="gap-0 px-5 pt-5 pb-4" testID="circumferences-history-log">
                        <View className="mb-1 flex-row items-baseline justify-between gap-2">
                          <Typography variant="title">{m.body_history_log_title()}</Typography>
                          {history.first === undefined ? undefined : (
                            <Typography variant="caption">
                              {m.body_history_log_since({
                                count: history.entries.length,
                                month: formatMonthGenitive(history.first.day),
                              })}
                            </Typography>
                          )}
                        </View>
                        {history.entries.map((entry, index) => (
                          <Pressable
                            key={entry.day}
                            onPress={() => {
                              haptics.selection();
                              setSheet({ mode: "edit", day: entry.day });
                            }}
                            accessibilityRole="button"
                            className={cn(
                              "flex-row items-center py-2.5 active:opacity-70",
                              index > 0 ? "border-t border-surface-divider" : undefined,
                            )}
                            testID={`circumferences-history-row-${entry.day}`}
                          >
                            <View className="flex-1 gap-0.5">
                              <Typography variant="label">{formatFullDay(entry.day)}</Typography>
                              <Typography variant="caption">
                                {pluralOtherSitesLabel(site, entry.otherSitesCount)}
                              </Typography>
                            </View>
                            <Text
                              className="w-[76px] text-right font-sans-medium text-[15px] leading-5 text-ink-primary"
                              style={styles.numeric}
                            >
                              {m.body_cm({ value: formatDecimal(entry.centimetres, 1) })}
                            </Text>
                            {history.entries.length > 1 ? (
                              <Text
                                className={cn(
                                  "w-[84px] text-right text-[14px] leading-5",
                                  entry.delta === null || entry.delta === 0
                                    ? "font-sans text-ink-secondary"
                                    : "font-sans-medium text-ink-primary",
                                )}
                                style={styles.numeric}
                              >
                                {entry.delta === null ? "" : formatSignedCm(entry.delta)}
                              </Text>
                            ) : undefined}
                            <View className="pl-2">
                              <Icon name="forward" color={palette.inkSecondary} size={14} />
                            </View>
                          </Pressable>
                        ))}
                      </Card>
                    )}

                    <CircumferencesSheet
                      visible={sheet.mode !== "closed"}
                      circumferences={value.circumferences}
                      editingDay={sheet.mode === "edit" ? sheet.day : undefined}
                      onClose={() => setSheet({ mode: "closed" })}
                    />
                  </>
                );
              },
            })}
          </View>
        </ScrollView>

        <View
          className="absolute right-0 bottom-0 left-0 px-4 pt-7"
          style={[styles.footerFade, { paddingBottom: Math.max(insets.bottom, 20) }]}
        >
          <Pressable
            onPress={() => setSheet({ mode: "add" })}
            accessibilityRole="button"
            testID="circumferences-history-add"
            className="h-11 flex-row items-center justify-center gap-2 rounded-full bg-tint-primary px-5 active:opacity-80"
          >
            <Icon name="plus" color={palette.inkOnHaze} size={16} />
            <Text className="font-sans-medium text-[14px] leading-5 text-ink-on-haze">
              {m.body_circumferences_add()}
            </Text>
          </Pressable>
        </View>
      </View>
    </HazeBackground>
  );
};
