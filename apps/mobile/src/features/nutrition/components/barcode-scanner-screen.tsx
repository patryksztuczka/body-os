import { findProductByBarcode } from "@body-os/client-runtime/nutrition";
import type { Barcode } from "@body-os/domain/nutrition/catalog-product";
import { cn } from "@body-os/ui/lib/utils";
import { useAtomSet, useAtomValue } from "@effect/atom-react";
import { StackActions, useNavigation } from "@react-navigation/native";
import { Cause, Data, Exit, Option, Predicate } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useRef, useState } from "react";
import type { ReactNode } from "react";
import type { ScrollViewInstance } from "react-native";
import { Linking, Pressable, ScrollView, StatusBar, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { m } from "../../../paraglide/messages.js";
import { useHaptics } from "../../../shared/haptics.tsx";
import { PrimaryButton, QuietButton } from "../../../shared/ui/buttons.tsx";
import { Glass } from "../../../shared/ui/glass.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { SheetKeyboardAvoidingView } from "../../../shared/ui/sheet-keyboard-avoiding-view.tsx";
import { addFoodSession, productForm } from "../add-food-session.ts";
import { foodScanner, scannerAccess } from "../api/food-scanner.atoms.ts";
import type { ScannerAccess } from "../api/food-scanner.ts";
import { scannedBarcode } from "../barcode.ts";
import type { ScannedBarcode } from "../barcode.ts";
import { useFoodFlows } from "../food-flows.ts";
import { ProductFormStart } from "../product-draft.ts";
import { GlassCircleButton } from "./glass-controls.tsx";
import { ManualBarcodeCard } from "./manual-barcode-card.tsx";
import { failureReason } from "./nutrition-failure.ts";

const styles = StyleSheet.create({
  night: {
    backgroundColor: "#0e1020",
    backgroundImage: "radial-gradient(90% 60% at 50% 38%, #3a3550 0%, #0e1020 100%)",
  },
  card: { boxShadow: "0 -10px 40px -10px rgba(0, 0, 0, 0.5)" },
  line: { boxShadow: "0 0 14px #6e80ff" },
  corner: { borderColor: "#ffffff" },
});

type ScanStep = Data.TaggedEnum<{
  Looking: {};
  Typing: {};
  Searching: { readonly barcode: Barcode };
  Unknown: { readonly barcode: Barcode; readonly scanned: boolean };
  Failed: { readonly barcode: Barcode; readonly scanned: boolean; readonly reason: string };
}>;

const ScanStep = Data.taggedEnum<ScanStep>();

const READ_DOT = "#8fe3b8";

const stateLabel = (access: ScannerAccess | undefined, step: ScanStep): string => {
  if (access === undefined) return m.food_scanner_state_starting();

  if (access === "denied") return m.food_scanner_state_off();

  if (access === "unsupported") return m.food_scanner_state_unsupported();

  return ScanStep.$is("Looking")(step) || ScanStep.$is("Typing")(step)
    ? m.food_scanner_state_looking()
    : m.food_scanner_state_read();
};

const StateChip = ({ label, live }: { readonly label: string; readonly live: boolean }) => (
  <Glass radius={16} tone="ink" className="h-8 flex-row items-center gap-2 px-3.5">
    <View
      className={cn("size-1.5 rounded-full", live ? undefined : "bg-white/40")}
      style={live ? { backgroundColor: READ_DOT } : undefined}
    />
    <Text
      className="font-sans-medium text-[12px] leading-4 text-ink-on-haze"
      testID="food-scanner-state"
    >
      {label}
    </Text>
  </Glass>
);

const Corner = ({ className }: { readonly className: string }) => (
  <View className={cn("absolute size-[34px]", className)} style={styles.corner} />
);

const Viewfinder = () => (
  <View className="absolute inset-0 items-center justify-center pb-24" pointerEvents="none">
    <View className="h-[170px] w-[280px]" testID="food-scanner-viewfinder">
      <Corner className="top-0 left-0 rounded-tl-[18px] border-t-4 border-l-4" />
      <Corner className="top-0 right-0 rounded-tr-[18px] border-t-4 border-r-4" />
      <Corner className="bottom-0 left-0 rounded-bl-[18px] border-b-4 border-l-4" />
      <Corner className="right-0 bottom-0 rounded-br-[18px] border-r-4 border-b-4" />
      <View
        className="absolute inset-x-6 top-[84px] h-0.5 rounded-full bg-[#8fa0ff]"
        style={styles.line}
      />
    </View>
  </View>
);

const ModeSwitch = ({ onLabel }: { readonly onLabel: () => void }) => (
  <Glass radius={999} tone="ink" className="flex-row p-1">
    <View
      className="h-9 items-center justify-center rounded-full bg-surface-card px-4.5"
      accessibilityRole="tab"
      aria-selected
      testID="food-scanner-mode-barcode"
    >
      <Text className="font-sans-semibold text-[14px] leading-[18px] text-ink-primary">
        {m.food_scanner_mode_barcode()}
      </Text>
    </View>
    <Pressable
      className="h-9 items-center justify-center px-4.5 active:opacity-70"
      onPress={onLabel}
      accessibilityRole="tab"
      aria-selected={false}
      testID="food-scanner-mode-label"
    >
      <Text className="font-sans-medium text-[14px] leading-[18px] text-ink-on-haze">
        {m.food_scanner_mode_label()}
      </Text>
    </Pressable>
  </Glass>
);

type ResultCardProps = {
  readonly title: string;
  readonly body: string;
  readonly primary: { readonly label: string; readonly onPress: () => void; readonly id: string };
  readonly secondary: ReadonlyArray<{
    readonly label: string;
    readonly onPress: () => void;
    readonly id: string;
  }>;
  readonly testID: string;
};

const ResultCard = ({ title, body, primary, secondary, testID }: ResultCardProps) => (
  <View
    className="gap-4 rounded-[30px] bg-surface-card px-5 pt-5 pb-3.5"
    style={styles.card}
    testID={testID}
  >
    <View className="flex-row items-start gap-3">
      <View className="size-10 items-center justify-center rounded-xl bg-status-watch-bg">
        <Icon name="notFound" color={palette.statusWatch} size={18} />
      </View>
      <View className="flex-1 gap-0.5">
        <Text
          className="font-serif-medium text-[22px] leading-[26px] text-ink-primary"
          accessibilityRole="header"
        >
          {title}
        </Text>
        <Text
          className="font-sans text-[13px] leading-[18px] text-ink-secondary"
          testID={`${testID}-body`}
        >
          {body}
        </Text>
      </View>
    </View>
    <View className="gap-2">
      <PrimaryButton label={primary.label} onPress={primary.onPress} testID={primary.id} />
      <View className="flex-row gap-2">
        {secondary.map((action) => (
          <View key={action.id} className="flex-1">
            <QuietButton label={action.label} onPress={action.onPress} testID={action.id} />
          </View>
        ))}
      </View>
    </View>
  </View>
);

const NoCamera = ({
  access,
  children,
}: {
  readonly access: "denied" | "unsupported";
  readonly children: ReactNode;
}) => (
  <View className="gap-4" testID={`food-scanner-${access}`}>
    <View className="items-center gap-2 px-3">
      <View className="mb-1.5 size-14 items-center justify-center rounded-full bg-white/12">
        <Icon name="cameraOff" color={palette.inkOnHaze} size={26} />
      </View>
      <Text
        className="text-center font-serif-medium text-[26px] leading-[30px] text-ink-on-haze"
        accessibilityRole="header"
      >
        {access === "denied" ? m.food_scanner_denied_title() : m.food_scanner_unsupported_title()}
      </Text>
      <Text className="text-center font-sans text-[14px] leading-5 text-white/80">
        {access === "denied" ? m.food_scanner_denied_body() : m.food_scanner_unsupported_body()}
      </Text>
    </View>
    {access === "denied" ? (
      <Pressable
        className="h-11 items-center justify-center rounded-full bg-white active:opacity-80"
        onPress={() => void Linking.openSettings()}
        accessibilityRole="button"
        testID="food-scanner-open-settings"
      >
        <Text className="font-sans-semibold text-[15px] leading-5 text-ink-primary">
          {m.food_scanner_open_settings()}
        </Text>
      </Pressable>
    ) : undefined}
    <View className="mt-3">{children}</View>
  </View>
);

export const BarcodeScannerScreen = (): ReactNode => {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const haptics = useHaptics();
  const flows = useFoodFlows();
  const { Camera } = useAtomValue(foodScanner);
  const access = AsyncResult.getOrElse(useAtomValue(scannerAccess), () => undefined);
  const setSession = useAtomSet(addFoodSession);
  const setProductForm = useAtomSet(productForm);
  const find = useAtomSet(findProductByBarcode, { mode: "promiseExit" });
  const [step, setStep] = useState<ScanStep>(ScanStep.Looking());
  const noCameraScroll = useRef<ScrollViewInstance>(null);
  const [torch, setTorch] = useState(false);
  const [round, setRound] = useState(0);
  const camera = access === "ready";

  const lookUp = (barcode: Barcode, scanned: boolean) => {
    setStep(ScanStep.Searching({ barcode }));

    void find(barcode).then((exit) => {
      if (Exit.isSuccess(exit)) {
        haptics.success();
        setSession((current) =>
          current === undefined ? current : { ...current, picked: exit.value },
        );
        navigation.dispatch(StackActions.replace("FoodServing"));

        return;
      }

      haptics.failure();

      const notFound = Option.exists(
        Cause.findErrorOption(exit.cause),
        Predicate.isTagged("ProductNotFoundError"),
      );

      setStep(
        notFound
          ? ScanStep.Unknown({ barcode, scanned })
          : ScanStep.Failed({ barcode, scanned, reason: failureReason(exit.cause) }),
      );
    });
  };

  const read = (scanned: ScannedBarcode) => {
    if (!ScanStep.$is("Looking")(step)) return;

    Option.match(scannedBarcode(scanned), {
      onNone: () => undefined,
      onSome: (barcode) => {
        haptics.selection();
        lookUp(barcode, true);
      },
    });
  };

  const scanAnother = () => {
    setRound(round + 1);
    setStep(ScanStep.Looking());
  };

  const typeProduct = (barcode: Barcode, scanned: boolean) => {
    setProductForm(ProductFormStart.New({ name: "", barcode, scanned, label: null }));
    navigation.dispatch(StackActions.replace("FoodProduct"));
  };

  const manual = (
    <ManualBarcodeCard
      key={round}
      searching={ScanStep.$is("Searching")(step)}
      autoFocus={camera}
      onSearch={(barcode) => lookUp(barcode, false)}
    />
  );

  const resultCard = ScanStep.$match(step, {
    Looking: () => undefined,
    Typing: () => undefined,
    Searching: () => undefined,
    Unknown: ({ barcode, scanned }) => (
      <ResultCard
        title={m.food_scanner_unknown_title()}
        body={m.food_scanner_unknown_body({ barcode })}
        primary={{
          label: m.food_scanner_scan_label(),
          onPress: flows.scanLabel,
          id: "food-scanner-unknown-scan-label",
        }}
        secondary={[
          {
            label: m.food_scanner_type_product(),
            onPress: () => typeProduct(barcode, scanned),
            id: "food-scanner-unknown-type",
          },
          {
            label: m.food_scanner_scan_another(),
            onPress: scanAnother,
            id: "food-scanner-unknown-another",
          },
        ]}
        testID="food-scanner-unknown"
      />
    ),
    Failed: ({ barcode, scanned, reason }) => (
      <ResultCard
        title={m.food_scanner_failed_title()}
        body={m.food_scanner_failed({ barcode, reason })}
        primary={{
          label: m.food_scanner_retry(),
          onPress: () => lookUp(barcode, scanned),
          id: "food-scanner-failed-retry",
        }}
        secondary={[
          {
            label: m.food_scanner_scan_another(),
            onPress: scanAnother,
            id: "food-scanner-failed-another",
          },
        ]}
        testID="food-scanner-failed"
      />
    ),
  });

  return (
    <View className="flex-1" style={styles.night} testID="food-scanner-screen">
      <StatusBar barStyle="light-content" />
      {camera ? (
        <Camera
          mode="barcode"
          scanning={ScanStep.$is("Looking")(step)}
          torch={torch}
          onBarcode={read}
          testID="food-scanner-camera"
        />
      ) : undefined}
      {camera && ScanStep.$is("Looking")(step) ? <Viewfinder /> : undefined}
      <View
        className="flex-row items-center justify-between px-5"
        style={{ paddingTop: insets.top + 4 }}
      >
        <GlassCircleButton
          icon="close"
          label={m.food_scanner_close()}
          onPress={() => navigation.goBack()}
          testID="food-scanner-close"
        />
        <StateChip label={stateLabel(access, step)} live={camera} />
        <GlassCircleButton
          icon="torch"
          label={torch ? m.food_scanner_torch_off() : m.food_scanner_torch_on()}
          onPress={() => {
            haptics.selection();
            setTorch(!torch);
          }}
          disabled={!camera}
          testID="food-scanner-torch"
        />
      </View>
      {access === "denied" || access === "unsupported" ? (
        <SheetKeyboardAvoidingView className="flex-1">
          <ScrollView
            ref={noCameraScroll}
            className="flex-1"
            contentContainerClassName="px-5 pt-14"
            contentContainerStyle={{ paddingBottom: insets.bottom + 120 }}
            keyboardShouldPersistTaps="handled"
            onLayout={() => noCameraScroll.current?.scrollToEnd({ animated: true })}
            testID="food-scanner-no-camera"
          >
            <NoCamera access={access}>{manual}</NoCamera>
          </ScrollView>
        </SheetKeyboardAvoidingView>
      ) : undefined}
      {camera && ScanStep.$is("Looking")(step) ? (
        <View
          className="absolute inset-x-4 items-center gap-4.5"
          style={{ bottom: Math.max(insets.bottom, 16) + 18 }}
        >
          <Text className="text-center font-serif text-[22px] leading-7 text-ink-on-haze">
            {m.food_scanner_aim()}
          </Text>
          <ModeSwitch onLabel={flows.scanLabel} />
          <Pressable
            onPress={() => setStep(ScanStep.Typing())}
            hitSlop={8}
            accessibilityRole="button"
            testID="food-scanner-type-code"
            className="active:opacity-70"
          >
            <Text className="font-sans-medium text-[13px] leading-[17px] text-white/70">
              {m.food_scanner_type_code()}
            </Text>
          </Pressable>
        </View>
      ) : undefined}
      {camera && !ScanStep.$is("Looking")(step) && resultCard === undefined ? (
        <SheetKeyboardAvoidingView className="absolute inset-0 justify-end">
          <View className="gap-3 px-3" style={{ paddingBottom: Math.max(insets.bottom, 16) }}>
            {manual}
            <Pressable
              className="items-center py-2 active:opacity-70"
              onPress={() => setStep(ScanStep.Looking())}
              accessibilityRole="button"
              testID="food-scanner-back-to-camera"
            >
              <Text className="font-sans-medium text-[13px] leading-[17px] text-white/70">
                {m.food_scanner_back_to_camera()}
              </Text>
            </Pressable>
          </View>
        </SheetKeyboardAvoidingView>
      ) : undefined}
      {!camera && access !== undefined && resultCard === undefined ? (
        <View
          className="absolute inset-x-4 items-center"
          style={{ bottom: Math.max(insets.bottom, 16) + 18 }}
          pointerEvents="box-none"
        >
          <ModeSwitch onLabel={flows.scanLabel} />
        </View>
      ) : undefined}
      {resultCard === undefined ? undefined : (
        <View className="absolute inset-x-3" style={{ bottom: Math.max(insets.bottom, 16) + 12 }}>
          {resultCard}
        </View>
      )}
    </View>
  );
};
