import type { Barcode } from "@body-os/domain/nutrition/catalog-product";
import type { NutritionBasis } from "@body-os/domain/nutrition/nutrition-values";
import { cn } from "@body-os/ui/lib/utils";
import { useAtomSet, useAtomValue } from "@effect/atom-react";
import { StackActions, useNavigation } from "@react-navigation/native";
import type { StaticScreenProps } from "@react-navigation/native";
import { AsyncResult } from "effect/reactivity";
import { useState } from "react";
import type { ReactNode } from "react";
import { ScrollView, StatusBar, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { m } from "../../../paraglide/messages.js";
import { decimalText } from "../../../shared/decimal.ts";
import { useHaptics } from "../../../shared/haptics.tsx";
import { PrimaryButton, QuietButton } from "../../../shared/ui/buttons.tsx";
import { Glass } from "../../../shared/ui/glass.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { productForm } from "../add-food-session.ts";
import { foodScanner, scannerAccess } from "../api/food-scanner.atoms.ts";
import type { ScannerAccess, TextFrame } from "../api/food-scanner.ts";
import { readLabel } from "../label-parser.ts";
import {
  FieldState,
  SCAN_FIELDS,
  confirmedCount,
  confirmedExtras,
  fieldStateOf,
  highlightsOf,
  isComplete,
  isStuck,
  labelReadingOf,
  scannedFrame,
  startLabelScan,
} from "../label-scan.ts";
import type { Highlight, LabelScan, ScanField } from "../label-scan.ts";
import { ProductFormStart } from "../product-draft.ts";
import type { ExtraField } from "../product-draft.ts";
import { GlassCircleButton } from "./glass-controls.tsx";
import { NoCamera, StateChip, scannerStyles } from "./scanner-chrome.tsx";

export type LabelScannerParams = {
  readonly barcode: Barcode | null;
  readonly scanned: boolean;
};

const UNREADABLE = "#b4572e";

const CONFIRMED_GLOW = "#8fa0ff";

const styles = StyleSheet.create({
  confirmed: {
    borderColor: CONFIRMED_GLOW,
    backgroundColor: "rgba(143, 160, 255, 0.18)",
    boxShadow: "0 0 14px #6e80ff",
  },
  reading: { borderColor: "rgba(255, 255, 255, 0.7)" },
  confirming: { boxShadow: "inset 0 0 0 1.5px rgba(67, 85, 199, 0.4)" },
  unreadable: { boxShadow: "inset 0 0 0 1.5px rgba(180, 87, 46, 0.45)" },
  unreadableBadge: { backgroundColor: UNREADABLE },
  unreadableText: { color: UNREADABLE },
  spinner: {
    borderColor: "rgba(67, 85, 199, 0.2)",
    borderTopColor: palette.tintPrimary,
  },
  numeric: { fontVariant: ["tabular-nums"] },
});

const fieldName: Readonly<Record<ScanField, () => string>> = {
  basis: m.food_label_basis,
  calories: m.food_product_calories,
  protein: m.food_product_protein,
  carbohydrates: m.food_product_carbohydrates,
  fat: m.food_product_fat,
};

const extraName: Readonly<Record<ExtraField, () => string>> = {
  sugars: m.food_label_extra_sugars,
  salt: m.food_label_extra_salt,
  fibre: m.food_label_extra_fibre,
  saturatedFat: m.food_label_extra_saturated_fat,
};

const basisText = (basis: NutritionBasis): string =>
  basis === "g" ? m.food_label_basis_g() : m.food_label_basis_ml();

const valueText = (field: ScanField, value: number | NutritionBasis): string => {
  if (value === "g" || value === "ml") return basisText(value);

  return field === "calories"
    ? m.food_label_kcal({ value: decimalText(value) })
    : m.food_label_grams({ value: decimalText(value) });
};

const extrasText = (extras: ReadonlyArray<ExtraField>): string => {
  const [first, second, ...rest] = extras.map((field) => extraName[field]());

  if (first === undefined) return m.food_label_extras_none();

  if (second === undefined) return first;

  return rest.length === 0
    ? m.food_label_extras_two({ first, second })
    : m.food_label_extras_more({ first, second });
};

const stateLabel = (access: ScannerAccess | undefined, scan: LabelScan): string => {
  if (access === undefined) return m.food_scanner_state_starting();

  if (access === "denied") return m.food_scanner_state_off();

  if (access === "unsupported") return m.food_scanner_state_unsupported();

  if (isComplete(scan)) return m.food_label_state_done();

  return isStuck(scan) ? m.food_label_state_stuck() : m.food_label_state_live();
};

const hintOf = (scan: LabelScan): string | undefined => {
  if (isComplete(scan)) return undefined;

  if (isStuck(scan)) return m.food_label_hint_glare();

  return scan.basis.candidate === undefined ? m.food_label_hint_aim() : m.food_label_hint_hold();
};

const Alert = () => (
  <View className="size-5 items-center justify-center rounded-full" style={styles.unreadableBadge}>
    <Text className="font-sans-semibold text-[12px] leading-4 text-ink-on-haze">!</Text>
  </View>
);

const Badge = ({ state }: { readonly state: FieldState }) =>
  FieldState.$match(state, {
    Confirmed: () => (
      <View className="size-5 items-center justify-center rounded-full bg-tint-primary">
        <Icon name="check" color={palette.inkOnHaze} size={11} />
      </View>
    ),
    Confirming: () => (
      <View className="size-5 rounded-full border-[2.5px]" style={styles.spinner} />
    ),
    Searching: () => <View className="size-5 rounded-full border-[2.5px] border-surface-quiet" />,
    Unreadable: Alert,
    Inconsistent: Alert,
  });

const ringOf = (state: FieldState) =>
  FieldState.$match(state, {
    Confirmed: () => undefined,
    Confirming: () => styles.confirming,
    Searching: () => undefined,
    Unreadable: () => styles.unreadable,
    Inconsistent: () => styles.unreadable,
  });

const stateText = (field: ScanField, state: FieldState): string =>
  FieldState.$match(state, {
    Confirmed: ({ value }) => valueText(field, value),
    Confirming: () => m.food_label_confirming(),
    Searching: () => m.food_label_searching(),
    Unreadable: () => m.food_label_unreadable(),
    Inconsistent: () => m.food_label_inconsistent(),
  });

const FieldCell = ({ field, state }: { readonly field: ScanField; readonly state: FieldState }) => {
  const bad = FieldState.$is("Unreadable")(state) || FieldState.$is("Inconsistent")(state);
  const confirmed = FieldState.$is("Confirmed")(state);

  return (
    <View
      className={cn(
        "w-[48.6%] flex-row items-center gap-2.5 rounded-[14px] px-3 py-2.5",
        confirmed ? "bg-[#eef0fb]" : "bg-surface-card",
      )}
      style={ringOf(state)}
      testID={`food-label-field-${field}`}
    >
      <Badge state={state} />
      <View className="flex-1">
        <Text className="font-sans text-[12px] leading-4 text-ink-secondary">
          {fieldName[field]()}
        </Text>
        <Text
          className={cn(
            "text-[15px] leading-5",
            confirmed ? "font-sans-semibold text-ink-primary" : "font-sans-medium",
            !confirmed && !bad ? "text-ink-secondary" : undefined,
          )}
          style={[styles.numeric, bad ? styles.unreadableText : undefined]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.8}
          testID={`food-label-value-${field}`}
        >
          {stateText(field, state)}
        </Text>
      </View>
    </View>
  );
};

const ExtrasCell = ({ extras }: { readonly extras: ReadonlyArray<ExtraField> }) => (
  <View
    className="w-[48.6%] flex-row items-center gap-2.5 rounded-[14px] bg-[#f4f5fb] px-3 py-2.5"
    testID="food-label-field-extras"
  >
    <Text className="w-5 text-center font-sans-semibold text-[12px] leading-4 text-ink-secondary">
      {m.food_label_extras_count({ count: extras.length })}
    </Text>
    <View className="flex-1">
      <Text className="font-sans text-[12px] leading-4 text-ink-secondary">
        {m.food_label_extras()}
      </Text>
      <Text
        className="font-sans-medium text-[15px] leading-5 text-ink-primary"
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.8}
        testID="food-label-value-extras"
      >
        {extrasText(extras)}
      </Text>
    </View>
  </View>
);

const percent = (fraction: number): `${number}%` => `${fraction * 100}%`;

const Highlights = ({ highlights }: { readonly highlights: ReadonlyArray<Highlight> }) => (
  <View className="absolute inset-0" pointerEvents="none">
    {highlights.map(({ field, box, confirmed }) => (
      <View
        key={field}
        className="absolute"
        style={{
          left: percent(box.x),
          top: percent(box.y),
          width: percent(box.width),
          height: percent(box.height),
        }}
        testID={`food-label-highlight-${field}`}
      >
        <View
          className="absolute -inset-x-1 -inset-y-[3px] rounded-md border-[1.5px]"
          style={confirmed ? styles.confirmed : styles.reading}
        />
      </View>
    ))}
  </View>
);

const ReadCard = ({
  scan,
  onType,
  onSave,
  onAgain,
}: {
  readonly scan: LabelScan;
  readonly onType: () => void;
  readonly onSave: () => void;
  readonly onAgain: () => void;
}) => {
  const stuck = isStuck(scan);

  return (
    <View
      className="gap-3.5 rounded-[30px] bg-surface-card px-5 pt-5 pb-3.5"
      style={scannerStyles.card}
      testID="food-label-card"
    >
      <View className="flex-row items-baseline justify-between">
        <Text
          className="font-serif-medium text-[22px] leading-[26px] text-ink-primary"
          accessibilityRole="header"
        >
          {m.food_label_read_title()}
        </Text>
        <Text
          className="font-sans-semibold text-[13px] leading-[17px] text-tint-primary"
          style={styles.numeric}
          testID="food-label-count"
        >
          {m.food_label_read_count({ count: confirmedCount(scan), total: SCAN_FIELDS.length })}
        </Text>
      </View>
      <View className="flex-row flex-wrap justify-between gap-y-2">
        {SCAN_FIELDS.map((field) => (
          <FieldCell key={field} field={field} state={fieldStateOf(scan, field)} />
        ))}
        <ExtrasCell extras={confirmedExtras(scan)} />
      </View>
      <View className="flex-row gap-2 pt-0.5">
        {stuck ? (
          <>
            <QuietButton label={m.food_label_again()} onPress={onAgain} testID="food-label-again" />
            <View className="flex-1">
              <PrimaryButton
                label={m.food_label_fill_missing()}
                onPress={onType}
                testID="food-label-fill-missing"
              />
            </View>
          </>
        ) : (
          <>
            <QuietButton label={m.food_label_type()} onPress={onType} testID="food-label-type" />
            <View className="flex-1">
              <PrimaryButton
                label={m.food_label_check_save()}
                onPress={onSave}
                disabled={!isComplete(scan)}
                testID="food-label-save"
              />
            </View>
          </>
        )}
      </View>
    </View>
  );
};

export const LabelScannerScreen = ({ route }: StaticScreenProps<LabelScannerParams>): ReactNode => {
  const { barcode, scanned } = route.params;
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const haptics = useHaptics();
  const { Camera } = useAtomValue(foodScanner);
  const access = AsyncResult.getOrElse(useAtomValue(scannerAccess), () => undefined);
  const setProductForm = useAtomSet(productForm);
  const [scan, setScan] = useState<LabelScan>(startLabelScan);
  const [torch, setTorch] = useState(false);
  const camera = access === "ready";
  const hint = hintOf(scan);

  const read = (frame: TextFrame) => {
    const next = scannedFrame(scan, readLabel(frame.lines), frame.at);

    if (confirmedCount(next) > confirmedCount(scan)) haptics.selection();

    if (!isComplete(scan) && isComplete(next)) haptics.success();

    setScan(next);
  };

  const openForm = () => {
    setProductForm(
      ProductFormStart.New({ name: "", barcode, scanned, label: labelReadingOf(scan) ?? null }),
    );
    navigation.dispatch(StackActions.replace("FoodProduct"));
  };

  return (
    <View className="flex-1" style={scannerStyles.night} testID="food-label-screen">
      <StatusBar barStyle="light-content" />
      {camera ? (
        <Camera
          mode="label"
          scanning={!isComplete(scan)}
          torch={torch}
          onText={read}
          testID="food-label-camera"
        />
      ) : undefined}
      {camera ? <Highlights highlights={highlightsOf(scan)} /> : undefined}
      <View
        className="flex-row items-center justify-between px-5"
        style={{ paddingTop: insets.top + 4 }}
      >
        <GlassCircleButton
          icon="close"
          label={m.food_scanner_close()}
          onPress={() => navigation.goBack()}
          testID="food-label-close"
        />
        <StateChip label={stateLabel(access, scan)} live={camera} testID="food-label-state" />
        <GlassCircleButton
          icon="torch"
          label={torch ? m.food_scanner_torch_off() : m.food_scanner_torch_on()}
          onPress={() => {
            haptics.selection();
            setTorch(!torch);
          }}
          disabled={!camera}
          filled={torch}
          testID="food-label-torch"
        />
      </View>
      {access === "denied" || access === "unsupported" ? (
        <ScrollView
          className="flex-1"
          contentContainerClassName="px-5 pt-14"
          contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}
          testID="food-label-no-camera"
        >
          <NoCamera
            access={access}
            title={
              access === "denied" ? m.food_scanner_denied_title() : m.food_label_unsupported_title()
            }
            body={
              access === "denied" ? m.food_label_denied_body() : m.food_label_unsupported_body()
            }
            testID="food-label"
          >
            <PrimaryButton
              label={m.food_label_type()}
              onPress={openForm}
              testID="food-label-no-camera-type"
            />
          </NoCamera>
        </ScrollView>
      ) : undefined}
      {camera ? (
        <View
          className="absolute inset-x-3 gap-4"
          style={{ bottom: Math.max(insets.bottom, 16) + 12 }}
          pointerEvents="box-none"
        >
          {hint === undefined ? undefined : (
            <View className="items-center" pointerEvents="none">
              <Glass radius={999} tone="ink" className="min-h-[34px] justify-center px-4 py-2">
                <Text
                  className="text-center font-sans-medium text-[13px] leading-[17px] text-ink-on-haze"
                  testID="food-label-hint"
                >
                  {hint}
                </Text>
              </Glass>
            </View>
          )}
          <ReadCard
            scan={scan}
            onType={openForm}
            onSave={openForm}
            onAgain={() => setScan(startLabelScan())}
          />
        </View>
      ) : undefined}
    </View>
  );
};
