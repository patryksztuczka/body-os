import {
  addServing,
  createPersonalProduct,
  deletePersonalProduct,
  updatePersonalProduct,
} from "@body-os/client-runtime/nutrition";
import type { NutritionClientError } from "@body-os/client-runtime/nutrition";
import { CALORIES_MAX, GRAMS_MAX } from "@body-os/domain/nutrition/nutrition-values";
import type { NutritionBasis } from "@body-os/domain/nutrition/nutrition-values";
import type {
  BarcodeTakenError,
  NutritionValuesInconsistentError,
  PersonalProductNotFoundError,
} from "@body-os/domain/nutrition/nutrition.errors";
import type { PersonalProduct } from "@body-os/domain/nutrition/personal-product";
import { referenceOf } from "@body-os/domain/nutrition/product";
import { cn } from "@body-os/ui/lib/utils";
import { useAtomSet, useAtomValue } from "@effect/atom-react";
import { StackActions, useNavigation } from "@react-navigation/native";
import { Cause, Exit, Match, Option, Result } from "effect";
import { useState } from "react";
import type { ReactNode } from "react";
import {
  Alert,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { m } from "../../../paraglide/messages.js";
import { decimalText } from "../../../shared/decimal.ts";
import { useHaptics } from "../../../shared/haptics.tsx";
import { PrimaryButton } from "../../../shared/ui/buttons.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { SheetKeyboardAvoidingView } from "../../../shared/ui/sheet-keyboard-avoiding-view.tsx";
import { addFoodSession, productForm } from "../add-food-session.ts";
import { barcodeDigits, BARCODE_LENGTH } from "../barcode.ts";
import { formatTenths } from "../food-day-view.ts";
import {
  addedServings,
  DraftProblem,
  draftOf,
  EXTRA_FIELDS,
  fieldsOf,
  hasExtraProblem,
  inconsistencyOf,
  MAIN_FIELDS,
  personalProductOf,
  ProductFormStart,
  withServing,
  withValue,
} from "../product-draft.ts";
import type { NutritionField, ProductDraft } from "../product-draft.ts";
import { NewServingSheet } from "./new-serving-sheet.tsx";
import { failureReason } from "./nutrition-failure.ts";

const styles = StyleSheet.create({
  card: { boxShadow: "0 0 0 1px rgba(27, 34, 54, 0.06)" },
  picked: { boxShadow: "0 2px 6px -2px rgba(28, 42, 110, 0.2)" },
  refused: { boxShadow: "0 0 0 1.5px #c03a4b" },
  dashed: { borderStyle: "dashed", borderWidth: 1, borderColor: "rgba(27, 34, 54, 0.2)" },
  numeric: { fontVariant: ["tabular-nums"] },
});

const fieldName: Readonly<Record<NutritionField, () => string>> = {
  calories: m.food_product_calories,
  protein: m.food_product_protein,
  carbohydrates: m.food_product_carbohydrates,
  fat: m.food_product_fat,
  sugars: m.food_product_sugars,
  salt: m.food_product_salt,
  fibre: m.food_product_fibre,
  saturatedFat: m.food_product_saturated_fat,
};

const fieldId: Readonly<Record<NutritionField, string>> = {
  calories: "calories",
  protein: "protein",
  carbohydrates: "carbohydrates",
  fat: "fat",
  sugars: "sugars",
  salt: "salt",
  fibre: "fibre",
  saturatedFat: "saturated-fat",
};

const unitOf = (field: NutritionField) => (field === "calories" ? "kcal" : "g");

const problemText = (problem: DraftProblem): string =>
  DraftProblem.$match(problem, {
    Name: () => m.food_product_problem_name(),
    Brand: () => m.food_product_problem_brand(),
    Barcode: () => m.food_product_problem_barcode(),
    Value: ({ field }) =>
      m.food_product_problem_value({
        field: fieldName[field](),
        maximum: String(field === "calories" ? CALORIES_MAX : GRAMS_MAX),
      }),
    Inconsistent: ({ field, actual, expected }) => {
      const values = {
        actual: decimalText(actual),
        expected: decimalText(Math.round(expected * 10) / 10),
      };

      return Match.value(field).pipe(
        Match.when("calories", () => m.food_product_problem_calories(values)),
        Match.when("macronutrients", () => m.food_product_problem_macronutrients(values)),
        Match.when("sugars", () => m.food_product_problem_sugars(values)),
        Match.when("saturatedFat", () => m.food_product_problem_saturated_fat(values)),
        Match.exhaustive,
      );
    },
  });

type SaveFailure =
  | NutritionValuesInconsistentError
  | BarcodeTakenError
  | PersonalProductNotFoundError
  | NutritionClientError;

const titleOf = (start: ProductFormStart) =>
  ProductFormStart.$match(start, {
    New: () => m.food_product_new_title(),
    Correct: () => m.food_product_correct_title(),
    Edit: () => m.food_product_edit_title(),
  });

const hintOf = (start: ProductFormStart) =>
  ProductFormStart.$match(start, {
    New: () => m.food_product_new_hint(),
    Correct: () => m.food_product_correct_hint(),
    Edit: () => m.food_product_edit_hint(),
  });

const lockedBarcodeCaption = (start: ProductFormStart): string | undefined =>
  ProductFormStart.$match(start, {
    New: ({ barcode, scanned }) =>
      barcode === null
        ? undefined
        : scanned
          ? m.food_product_barcode_scanned()
          : m.food_product_barcode_typed(),
    Correct: () => m.food_product_barcode_catalog(),
    Edit: () => undefined,
  });

const IdentityRow = ({
  label,
  first = false,
  children,
}: {
  readonly label: string;
  readonly first?: boolean;
  readonly children: ReactNode;
}) => (
  <View
    className={cn(
      "min-h-[46px] flex-row items-center gap-3",
      first ? undefined : "border-t border-surface-divider",
    )}
  >
    <Text className="w-[62px] font-sans text-[13px] leading-[17px] text-ink-secondary">
      {label}
    </Text>
    {children}
  </View>
);

const BasisToggle = ({
  basis,
  onBasis,
}: {
  readonly basis: NutritionBasis;
  readonly onBasis: (basis: NutritionBasis) => void;
}) => (
  <View className="flex-row rounded-full bg-surface-quiet p-[3px]" accessibilityRole="tablist">
    {(["g", "ml"] as const).map((option) => {
      const active = option === basis;

      return (
        <Pressable
          key={option}
          className={cn(
            "h-7 justify-center rounded-full px-3",
            active ? "bg-surface-card" : undefined,
          )}
          style={active ? styles.picked : undefined}
          onPress={() => onBasis(option)}
          accessibilityRole="tab"
          aria-selected={active}
          testID={`food-product-basis-${option}`}
        >
          <Text
            className={cn(
              "text-[13px] leading-[17px]",
              active
                ? "font-sans-semibold text-ink-primary"
                : "font-sans-medium text-ink-secondary",
            )}
          >
            {option === "g" ? m.food_product_basis_g() : m.food_product_basis_ml()}
          </Text>
        </Pressable>
      );
    })}
  </View>
);

const ValueRow = ({
  field,
  draft,
  refused,
  onText,
}: {
  readonly field: NutritionField;
  readonly draft: ProductDraft;
  readonly refused: boolean;
  readonly onText: (text: string) => void;
}) => {
  const read = draft.fromLabel.includes(field);

  return (
    <View
      className="flex-row items-center gap-2.5 border-t border-surface-divider py-2.5"
      testID={`food-product-row-${fieldId[field]}`}
    >
      <View
        className={cn("size-1.5 rounded-full", read ? "bg-tint-primary" : undefined)}
        accessibilityLabel={read ? m.food_product_read() : undefined}
        testID={read ? `food-product-read-${fieldId[field]}` : undefined}
      />
      <Text className="flex-1 font-sans text-[15px] leading-5 text-ink-primary">
        {fieldName[field]()}
      </Text>
      <View
        className={cn(
          "h-[34px] w-[104px] flex-row items-center justify-end gap-1 rounded-[10px] px-3",
          refused ? "bg-status-alert-bg" : "bg-surface-quiet",
        )}
        style={refused ? styles.refused : undefined}
      >
        <TextInput
          className="h-[34px] flex-1 text-right font-sans-semibold text-[15px] text-ink-primary"
          style={styles.numeric}
          value={draft.values[field]}
          onChangeText={onText}
          keyboardType="decimal-pad"
          maxLength={6}
          placeholder="—"
          placeholderTextColorClassName="accent-ink-tertiary"
          accessibilityLabel={fieldName[field]()}
          testID={`food-product-${fieldId[field]}`}
        />
        <Text className="font-sans-semibold text-[15px] leading-5 text-ink-primary">
          {unitOf(field)}
        </Text>
      </View>
    </View>
  );
};

const extrasSummary = (draft: ProductDraft) =>
  EXTRA_FIELDS.map((field) => {
    const text = draft.values[field].trim();

    return text === ""
      ? m.food_product_extra_missing({ name: fieldName[field]() })
      : m.food_product_extra_value({ name: fieldName[field](), value: text });
  }).join(" · ");

const ProductForm = ({ start }: { readonly start: ProductFormStart }) => {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const haptics = useHaptics();
  const setSession = useAtomSet(addFoodSession);
  const create = useAtomSet(createPersonalProduct, { mode: "promiseExit" });
  const update = useAtomSet(updatePersonalProduct, { mode: "promiseExit" });
  const remove = useAtomSet(deletePersonalProduct, { mode: "promiseExit" });
  const saveServing = useAtomSet(addServing, { mode: "promiseExit" });
  const [draft, setDraft] = useState(() => draftOf(start));
  const [problem, setProblem] = useState<DraftProblem | undefined>(undefined);
  const [failure, setFailure] = useState<string | undefined>(undefined);
  const [extras, setExtras] = useState(false);
  const [naming, setNaming] = useState(false);
  const [saving, setSaving] = useState(false);
  const refused = fieldsOf(problem);
  const lockedCaption = lockedBarcodeCaption(start);
  const edited = ProductFormStart.$is("Edit")(start) ? start.product : undefined;

  const change = (next: ProductDraft) => {
    setDraft(next);
    setProblem(undefined);
    setFailure(undefined);
  };

  const refuse = (next: DraftProblem) => {
    haptics.failure();
    setProblem(next);
    setExtras(extras || hasExtraProblem(next));
  };

  const finish = (saved: PersonalProduct) => {
    haptics.success();
    setSession((current) => (current === undefined ? current : { ...current, picked: saved }));

    if (ProductFormStart.$is("New")(start)) {
      navigation.dispatch(StackActions.replace("FoodServing"));
    } else {
      navigation.goBack();
    }
  };

  const report = (cause: Cause.Cause<SaveFailure>) => {
    haptics.failure();
    setFailure(failureReason(cause));
  };

  const failed = (cause: Cause.Cause<SaveFailure>) =>
    Option.match(Cause.findErrorOption(cause), {
      onNone: () => report(cause),
      onSome: Match.type<SaveFailure>().pipe(
        Match.tag("NutritionValuesInconsistentError", (error) => refuse(inconsistencyOf(error))),
        Match.orElse(() => report(cause)),
      ),
    });

  const save = () => {
    Keyboard.dismiss();

    const checked = personalProductOf(draft);

    if (Result.isFailure(checked)) {
      refuse(checked.failure);

      return;
    }

    const product = checked.success;
    setSaving(true);

    const saving =
      edited === undefined
        ? create(product)
        : update({
            id: edited.id,
            name: product.name,
            brand: product.brand,
            barcode: product.barcode,
            nutritionBasis: product.nutritionBasis,
            nutritionValues: product.nutritionValues,
          });

    void saving.then(async (exit) => {
      if (Exit.isFailure(exit)) {
        setSaving(false);
        failed(exit.cause);

        return;
      }

      let saved = exit.value;

      if (edited !== undefined) {
        for (const serving of addedServings(edited, draft)) {
          const added = await saveServing({
            product: referenceOf(saved),
            name: serving.name,
            amount: serving.amount,
          });

          if (Exit.isSuccess(added)) {
            saved = Match.value(added.value).pipe(
              Match.tag("PersonalProduct", (product) => product),
              Match.orElse(() => saved),
            );
          }
        }
      }

      setSaving(false);
      finish(saved);
    });
  };

  const confirmDeletion = (product: PersonalProduct) =>
    Alert.alert(m.food_product_delete_title(), m.food_product_delete_body({ name: product.name }), [
      { text: m.food_product_delete_cancel(), style: "cancel" },
      {
        text: m.food_product_delete_confirm(),
        style: "destructive",
        onPress: () =>
          void remove(product.id).then((exit) => {
            if (Exit.isFailure(exit)) {
              haptics.failure();
              setFailure(failureReason(exit.cause));

              return;
            }

            haptics.success();
            setSession((current) =>
              current === undefined ? current : { ...current, picked: undefined },
            );
            navigation.dispatch(StackActions.popToTop());
          }),
      },
    ]);

  return (
    <View className="flex-1 bg-surface-quiet">
      <SheetKeyboardAvoidingView className="flex-1">
        <ScrollView
          className="flex-1"
          contentContainerClassName="gap-4 px-5 pt-2.5 pb-6"
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          testID="food-product-screen"
        >
          <View className="h-[5px] w-[38px] self-center rounded-full bg-ink-primary opacity-15" />
          <View className="flex-row items-center justify-between px-1">
            <View className="flex-1 gap-0.5">
              <Text
                className="font-serif-medium text-[26px] leading-[30px] tracking-[-0.4px] text-ink-primary"
                accessibilityRole="header"
                testID="food-product-title"
              >
                {titleOf(start)}
              </Text>
              <Text
                className="font-sans text-[13px] leading-[17px] text-ink-secondary"
                testID="food-product-hint"
              >
                {draft.fromLabel.length > 0 ? (
                  <>
                    <Text className="text-tint-primary">●</Text> {m.food_product_from_label()}
                  </>
                ) : (
                  hintOf(start)
                )}
              </Text>
            </View>
            <Pressable
              className="size-9 items-center justify-center rounded-full bg-surface-divider active:opacity-70"
              onPress={() => navigation.goBack()}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={m.food_product_close()}
              testID="food-product-close"
            >
              <Icon name="close" color={palette.inkPrimary} size={14} />
            </Pressable>
          </View>
          <View className="rounded-[30px] bg-surface-card px-5 py-1" style={styles.card}>
            <IdentityRow label={m.food_product_name()} first>
              <TextInput
                className={cn(
                  "h-[46px] flex-1 font-sans-medium text-[15px]",
                  problem !== undefined && DraftProblem.$is("Name")(problem)
                    ? "text-status-alert"
                    : "text-ink-primary",
                )}
                value={draft.name}
                onChangeText={(name) => change({ ...draft, name })}
                placeholder={m.food_product_name_placeholder()}
                placeholderTextColorClassName="accent-ink-tertiary"
                maxLength={200}
                accessibilityLabel={m.food_product_name()}
                testID="food-product-name"
              />
            </IdentityRow>
            <IdentityRow label={m.food_product_brand()}>
              <TextInput
                className="h-[46px] flex-1 font-sans-medium text-[15px] text-ink-primary"
                value={draft.brand}
                onChangeText={(brand) => change({ ...draft, brand })}
                placeholder={m.food_product_optional()}
                placeholderTextColorClassName="accent-ink-tertiary"
                maxLength={100}
                accessibilityLabel={m.food_product_brand()}
                testID="food-product-brand"
              />
            </IdentityRow>
            <IdentityRow label={m.food_product_barcode()}>
              {lockedCaption === undefined ? (
                <TextInput
                  className={cn(
                    "h-[46px] flex-1 font-sans-medium text-[15px]",
                    problem !== undefined && DraftProblem.$is("Barcode")(problem)
                      ? "text-status-alert"
                      : "text-ink-primary",
                  )}
                  style={styles.numeric}
                  value={draft.barcode}
                  onChangeText={(text) => change({ ...draft, barcode: barcodeDigits(text) })}
                  placeholder={m.food_product_optional()}
                  placeholderTextColorClassName="accent-ink-tertiary"
                  keyboardType="number-pad"
                  maxLength={BARCODE_LENGTH}
                  accessibilityLabel={m.food_product_barcode()}
                  testID="food-product-barcode"
                />
              ) : (
                <>
                  <Text
                    className="flex-1 font-sans-medium text-[15px] leading-5 text-ink-primary"
                    style={styles.numeric}
                    testID="food-product-barcode"
                  >
                    {draft.barcode}
                  </Text>
                  <Text
                    className="font-sans-medium text-[12px] leading-4 text-ink-secondary"
                    testID="food-product-barcode-source"
                  >
                    {lockedCaption}
                  </Text>
                </>
              )}
            </IdentityRow>
          </View>
          <View className="rounded-[30px] bg-surface-card px-5 pt-3.5 pb-1.5" style={styles.card}>
            <View className="flex-row items-center justify-between pb-2">
              <Text className="font-sans-medium text-[15px] leading-5 text-ink-primary">
                {m.food_product_values()}
              </Text>
              <BasisToggle
                basis={draft.basis}
                onBasis={(basis) => {
                  haptics.selection();
                  change({ ...draft, basis });
                }}
              />
            </View>
            {MAIN_FIELDS.map((field) => (
              <ValueRow
                key={field}
                field={field}
                draft={draft}
                refused={refused.includes(field)}
                onText={(text) => change(withValue(draft, field, text))}
              />
            ))}
            {extras ? (
              EXTRA_FIELDS.map((field) => (
                <ValueRow
                  key={field}
                  field={field}
                  draft={draft}
                  refused={refused.includes(field)}
                  onText={(text) => change(withValue(draft, field, text))}
                />
              ))
            ) : (
              <View className="flex-row items-center gap-2.5 border-t border-surface-divider py-2.5">
                <View className="size-1.5" />
                <Text
                  className="flex-1 font-sans text-[14px] leading-[19px] text-ink-secondary"
                  testID="food-product-extras"
                >
                  {extrasSummary(draft)}
                </Text>
                <Pressable
                  onPress={() => setExtras(true)}
                  hitSlop={8}
                  accessibilityRole="button"
                  testID="food-product-extras-edit"
                  className="active:opacity-70"
                >
                  <Text className="font-sans-semibold text-[13px] leading-[17px] text-tint-primary">
                    {m.food_product_extras_edit()}
                  </Text>
                </Pressable>
              </View>
            )}
          </View>
          {problem === undefined ? undefined : (
            <Text
              className="px-1 font-sans text-[13px] leading-[18px] text-status-alert"
              testID="food-product-problem"
            >
              {problemText(problem)}
            </Text>
          )}
          <View className="gap-2.5 rounded-[30px] bg-surface-card px-5 py-3.5" style={styles.card}>
            <Text className="font-sans-medium text-[15px] leading-5 text-ink-primary">
              {m.food_product_servings()}
            </Text>
            <View className="flex-row flex-wrap gap-2">
              {draft.servings.map((serving) => (
                <View
                  key={serving.name}
                  className="h-[34px] justify-center rounded-full bg-surface-quiet px-3.5"
                  testID={`food-product-serving-${serving.name}`}
                >
                  <Text className="font-sans-medium text-[13px] leading-[17px] text-ink-primary">
                    {m.food_product_serving({
                      name: serving.name,
                      amount: formatTenths(serving.amount),
                      basis: draft.basis,
                    })}
                  </Text>
                </View>
              ))}
              <Pressable
                className="h-[34px] justify-center rounded-full px-3.5 active:opacity-70"
                style={styles.dashed}
                onPress={() => {
                  Keyboard.dismiss();
                  setNaming(true);
                }}
                accessibilityRole="button"
                testID="food-product-add-serving"
              >
                <Text className="font-sans-medium text-[13px] leading-[17px] text-tint-primary">
                  {m.food_product_add_serving()}
                </Text>
              </Pressable>
            </View>
          </View>
          {failure === undefined ? undefined : (
            <Text
              className="px-1 font-sans text-[13px] leading-[18px] text-status-alert"
              testID="food-product-failure"
            >
              {failure}
            </Text>
          )}
          {edited === undefined ? undefined : (
            <Pressable
              className="items-center py-2 active:opacity-70"
              onPress={() => confirmDeletion(edited)}
              accessibilityRole="button"
              testID="food-product-delete"
            >
              <Text className="font-sans-medium text-[15px] leading-5 text-status-alert">
                {m.food_product_delete()}
              </Text>
            </Pressable>
          )}
        </ScrollView>
        <View className="px-4 pt-2" style={{ paddingBottom: Math.max(insets.bottom, 16) }}>
          <PrimaryButton
            label={saving ? m.food_product_saving() : m.food_product_save()}
            onPress={save}
            disabled={saving}
            testID="food-product-save"
          />
        </View>
      </SheetKeyboardAvoidingView>
      <NewServingSheet
        open={naming}
        basis={draft.basis}
        values={Option.getOrUndefined(
          Option.map(
            Result.getSuccess(personalProductOf(draft)),
            (product) => product.nutritionValues,
          ),
        )}
        onClose={() => setNaming(false)}
        onSave={(serving) => {
          change(withServing(draft, serving));
          setNaming(false);

          return Promise.resolve(Option.none());
        }}
      />
    </View>
  );
};

export const ProductFormScreen = (): ReactNode => {
  const start = useAtomValue(productForm);

  return start === undefined ? (
    <View className="flex-1 bg-surface-quiet" testID="food-product-screen" />
  ) : (
    <ProductForm start={start} />
  );
};
