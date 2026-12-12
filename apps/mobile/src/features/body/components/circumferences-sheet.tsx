import {
  deleteCircumference,
  logBodyMeasurement,
  replaceCircumferencesForDay,
} from "@body-os/client-runtime/body";
import type { CircumferenceSummary } from "@body-os/domain/body/body-and-labs";
import { Centimetres, Circumference } from "@body-os/domain/body/circumference";
import type { BodySite } from "@body-os/domain/body/circumference";
import type { Day } from "@body-os/domain/body/day";
import { cn } from "@body-os/ui/lib/utils";
import { useAtom } from "@effect/atom-react";
import { Array as Arr, Cause, Exit, Option, Schema } from "effect";
import { useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { m } from "../../../paraglide/messages.js";
import { formatDecimal, parseDecimal } from "../../../shared/decimal.ts";
import { useHaptics } from "../../../shared/haptics.tsx";
import { dayOf, localNow } from "../../../shared/local-now.ts";
import { PrimaryButton, QuietButton } from "../../../shared/ui/buttons.tsx";
import { Card } from "../../../shared/ui/card.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { SheetHeader } from "../../../shared/ui/sheet-header.tsx";
import { SheetKeyboardAvoidingView } from "../../../shared/ui/sheet-keyboard-avoiding-view.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import {
  formatCapitalizedRelativeDay,
  formatFullDay,
  pluralSaveSitesLabel,
  shiftBodyDay,
} from "../body-history.ts";
import { BODY_SITES, bodySiteLabel } from "../labels.ts";

const isCentimetres = Schema.is(Centimetres);

type Entries = Readonly<Partial<Record<BodySite, string>>>;

const SITE_ROWS = Arr.chunksOf(BODY_SITES, 2);

const styles = StyleSheet.create({
  numeric: { fontVariant: ["lining-nums", "tabular-nums"] },
});

const initialEntriesForDay = (
  circumferences: CircumferenceSummary,
  editingDay: Day | undefined,
): Entries => {
  if (editingDay === undefined) return {};

  const initial: Partial<Record<BodySite, string>> = {};

  for (const item of circumferences.history) {
    if (item.day === editingDay) {
      initial[item.site] = formatDecimal(item.centimetres, 1);
    }
  }

  for (const item of circumferences.latest) {
    if (item.day === editingDay && initial[item.site] === undefined) {
      initial[item.site] = formatDecimal(item.centimetres, 1);
    }
  }

  return initial;
};

const previousCircumferenceFor = (
  circumferences: CircumferenceSummary,
  site: BodySite,
  editingDay: Day | undefined,
): Circumference | undefined => {
  if (editingDay === undefined) {
    return circumferences.latest.find((item) => item.site === site);
  }

  const earlier = [
    ...circumferences.history.filter((item) => item.site === site && item.day < editingDay),
  ].sort((left, right) => (left.day < right.day ? -1 : left.day > right.day ? 1 : 0));

  return earlier.at(-1);
};

type CircumferencesSheetProps = {
  readonly visible: boolean;
  readonly circumferences: CircumferenceSummary;
  readonly editingDay?: Day | undefined;
  readonly onClose: () => void;
};

const CircumferencesSheetContent = ({
  circumferences,
  editingDay,
  onClose,
}: {
  readonly circumferences: CircumferenceSummary;
  readonly editingDay: Day | undefined;
  readonly onClose: () => void;
}) => {
  const insets = useSafeAreaInsets();
  const haptics = useHaptics();
  const [logging, saveMeasurement] = useAtom(logBodyMeasurement, { mode: "promiseExit" });
  const [replacing, replaceDay] = useAtom(replaceCircumferencesForDay, { mode: "promiseExit" });
  const [deleting, removeDay] = useAtom(deleteCircumference, { mode: "promiseExit" });
  const today = dayOf(localNow());

  const [pickedDay, setPickedDay] = useState(editingDay ?? today);
  const [pickingDay, setPickingDay] = useState(false);

  const [entries, setEntries] = useState<Entries>(() =>
    initialEntriesForDay(circumferences, editingDay),
  );

  const [focusedSite, setFocusedSite] = useState<BodySite | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);

  const saving = logging.waiting || replacing.waiting;
  const busy = saving || deleting.waiting;
  const filledSites = BODY_SITES.filter((site) => (entries[site] ?? "").trim() !== "");

  const handleSave = () => {
    if (filledSites.length === 0) return;

    const parsed: Array<readonly [BodySite, number]> = [];

    for (const site of filledSites) {
      const value = Option.filter(parseDecimal(entries[site] ?? ""), isCentimetres);

      if (Option.isNone(value)) {
        setError(m.body_circumferences_invalid());
        haptics.failure();

        return;
      }

      parsed.push([site, value.value]);
    }

    setError(undefined);

    const settleSave = <A, E>(exit: Exit.Exit<A, E>) => {
      if (Exit.isSuccess(exit)) {
        haptics.success();
        onClose();

        return;
      }

      haptics.failure();
      setError(m.body_save_failed({ reason: Cause.pretty(exit.cause) }));
    };

    if (editingDay === undefined) {
      void saveMeasurement({
        circumferences: parsed.map(
          ([site, centimetres]) => new Circumference({ day: pickedDay, site, centimetres }),
        ),
      }).then(settleSave);
    } else {
      void replaceDay({
        day: editingDay,
        targetDay: pickedDay === editingDay ? Option.none() : Option.some(pickedDay),
        circumferences: parsed.map(([site, centimetres]) => ({ site, centimetres })),
      }).then(settleSave);
    }
  };

  const handleDelete = () => {
    if (editingDay === undefined) return;

    setError(undefined);
    void removeDay({ day: editingDay, site: Option.none() }).then((exit) => {
      if (Exit.isSuccess(exit)) {
        haptics.success();
        onClose();

        return;
      }

      haptics.failure();
      setError(m.body_delete_failed({ reason: Cause.pretty(exit.cause) }));
      setConfirmingDelete(false);
    });
  };

  return (
    <SheetKeyboardAvoidingView className="flex-1 justify-end bg-[#141A4A66]">
      <Pressable
        className="flex-1"
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel={m.body_sheet_close()}
        testID="circumferences-sheet-backdrop"
      />
      <View
        className="max-h-[88%] gap-3.5 rounded-t-[30px] bg-[#F4F5FB] px-4 pt-2.5"
        style={{ paddingBottom: Math.max(insets.bottom, 14) }}
        testID="circumferences-sheet"
      >
        <SheetHeader
          title={
            editingDay === undefined
              ? m.body_circumferences_sheet_title()
              : m.body_circumferences_sheet_edit_title()
          }
          closeLabel={m.body_sheet_close()}
          onClose={onClose}
          closeTestID="circumferences-sheet-close"
        />

        <ScrollView
          className="-mx-4 -mt-1 -mb-5"
          contentContainerClassName="px-4 pt-1 pb-5"
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <Card className="gap-3.5 px-5 pt-1.5 pb-5">
            <View className="border-b border-surface-divider">
              <Pressable
                onPress={() => setPickingDay((open) => !open)}
                accessibilityRole="button"
                testID="circumferences-sheet-day"
                className="h-12 flex-row items-center justify-between active:opacity-70"
              >
                <Text className="font-sans text-[15px] leading-5 text-ink-secondary">
                  {m.body_sheet_day()}
                </Text>
                <Text className="font-sans-medium text-[15px] leading-5 text-tint-primary">
                  {formatCapitalizedRelativeDay(pickedDay, today)}
                </Text>
              </Pressable>
              {pickingDay ? (
                <View className="flex-row items-center justify-between gap-2 pb-3">
                  <Pressable
                    onPress={() => setPickedDay((current) => shiftBodyDay(current, -1))}
                    accessibilityRole="button"
                    accessibilityLabel={m.body_sheet_day_previous()}
                    testID="circumferences-day-prev"
                    className="size-11 items-center justify-center rounded-full bg-surface-quiet active:opacity-70"
                  >
                    <Icon name="back" color={palette.inkPrimary} size={16} />
                  </Pressable>
                  <Text className="font-sans-medium text-[14px] leading-5 text-ink-primary">
                    {formatCapitalizedRelativeDay(pickedDay, today)}
                  </Text>
                  <Pressable
                    onPress={() =>
                      setPickedDay((current) =>
                        current < today ? shiftBodyDay(current, 1) : current,
                      )
                    }
                    disabled={pickedDay >= today}
                    accessibilityRole="button"
                    accessibilityLabel={m.body_sheet_day_next()}
                    accessibilityState={{ disabled: pickedDay >= today }}
                    testID="circumferences-day-next"
                    className="size-11 items-center justify-center rounded-full bg-surface-quiet active:opacity-70 disabled:opacity-40"
                  >
                    <Icon name="forward" color={palette.inkPrimary} size={16} />
                  </Pressable>
                </View>
              ) : undefined}
            </View>

            <View className="gap-3.5">
              {SITE_ROWS.map((row) => (
                <View key={row.join("-")} className="flex-row gap-6">
                  {row.map((site) => {
                    const prev = previousCircumferenceFor(circumferences, site, editingDay);
                    const isFocused = focusedSite === site;

                    return (
                      <View key={site} className="flex-1 gap-1.5">
                        <View className="flex-row items-baseline justify-between gap-1">
                          <Text className="font-sans-medium text-[13px] leading-[17px] text-ink-primary">
                            {bodySiteLabel[site]()}
                          </Text>
                          {prev === undefined ? undefined : (
                            <Text
                              className="font-sans text-[12px] leading-4 text-ink-secondary"
                              style={styles.numeric}
                            >
                              {m.body_circumferences_sheet_previous({
                                value: formatDecimal(prev.centimetres, 1),
                              })}
                            </Text>
                          )}
                        </View>
                        <View
                          className={cn(
                            "h-11 flex-row items-center rounded-[14px] bg-surface-quiet px-2.5",
                            isFocused
                              ? "border-2 border-tint-primary"
                              : "border-2 border-transparent",
                          )}
                        >
                          <TextInput
                            value={entries[site] ?? ""}
                            onChangeText={(text) => {
                              setEntries((current) => ({ ...current, [site]: text }));

                              if (error !== undefined) setError(undefined);
                            }}
                            onFocus={() => setFocusedSite(site)}
                            onBlur={() =>
                              setFocusedSite((current) => (current === site ? null : current))
                            }
                            keyboardType="decimal-pad"
                            accessibilityLabel={bodySiteLabel[site]()}
                            testID={`body-circumference-${site}`}
                            className="flex-1 font-sans-medium text-[16px] leading-5 text-ink-primary"
                            style={styles.numeric}
                          />
                          <Text className="font-sans text-[13px] leading-[17px] text-ink-secondary">
                            cm
                          </Text>
                        </View>
                      </View>
                    );
                  })}
                  {row.length === 1 ? <View className="flex-1" /> : undefined}
                </View>
              ))}
            </View>
          </Card>
        </ScrollView>

        {error === undefined ? undefined : (
          <Typography
            variant="caption"
            className="px-1 text-status-alert"
            testID="body-circumferences-status"
          >
            {error}
          </Typography>
        )}

        {editingDay !== undefined && confirmingDelete ? (
          <View className="gap-2.5" testID="circumferences-sheet-delete-confirm-box">
            <Typography variant="body" className="text-center">
              {m.body_circumferences_sheet_delete_confirm({ date: formatFullDay(editingDay) })}
            </Typography>
            <View className="flex-row gap-2">
              <View className="flex-1">
                <QuietButton
                  label={m.body_circumferences_sheet_delete_cancel()}
                  surface="card"
                  onPress={() => setConfirmingDelete(false)}
                  disabled={deleting.waiting}
                  testID="circumferences-sheet-delete-cancel"
                />
              </View>
              <Pressable
                onPress={handleDelete}
                disabled={deleting.waiting}
                accessibilityRole="button"
                accessibilityState={{ disabled: deleting.waiting }}
                testID="circumferences-sheet-delete-confirm"
                className="h-11 flex-1 items-center justify-center rounded-full bg-status-alert px-5 active:opacity-80 disabled:opacity-40"
              >
                <Text className="font-sans-medium text-[15px] leading-5 text-ink-on-haze">
                  {deleting.waiting ? m.body_deleting() : m.body_circumferences_sheet_delete_yes()}
                </Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <View className="gap-1.5">
            <PrimaryButton
              label={
                saving
                  ? m.body_saving()
                  : editingDay === undefined
                    ? pluralSaveSitesLabel(filledSites.length)
                    : m.body_circumferences_sheet_save_changes()
              }
              onPress={handleSave}
              disabled={busy || filledSites.length === 0}
              testID="circumferences-sheet-save"
            />
            {editingDay === undefined ? undefined : (
              <Pressable
                onPress={() => {
                  haptics.selection();
                  setConfirmingDelete(true);
                }}
                disabled={busy}
                accessibilityRole="button"
                accessibilityState={{ disabled: busy }}
                testID="circumferences-sheet-delete"
                className="h-11 items-center justify-center rounded-full active:opacity-70"
              >
                <Text className="font-sans-medium text-[15px] leading-5 text-status-alert">
                  {m.body_circumferences_sheet_delete()}
                </Text>
              </Pressable>
            )}
          </View>
        )}
      </View>
    </SheetKeyboardAvoidingView>
  );
};

export const CircumferencesSheet = ({
  visible,
  circumferences,
  editingDay,
  onClose,
}: CircumferencesSheetProps) => (
  <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
    {visible ? (
      <CircumferencesSheetContent
        key={editingDay ?? "new"}
        circumferences={circumferences}
        editingDay={editingDay}
        onClose={onClose}
      />
    ) : undefined}
  </Modal>
);
