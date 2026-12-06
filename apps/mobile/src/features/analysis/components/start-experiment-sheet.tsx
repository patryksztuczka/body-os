import { startExperiment } from "@body-os/client-runtime/diagnostics";
import {
  HYPOTHESIS_MAX_LENGTH,
  INTERVENTION_MAX_LENGTH,
} from "@body-os/domain/diagnostics/experiment";
import type { Day } from "@body-os/domain/telemetry/day";
import { cn } from "@body-os/ui/lib/utils";
import { useAtom } from "@effect/atom-react";
import { Exit, Result } from "effect";
import { useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";

import { m } from "../../../paraglide/messages.js";
import { useHaptics } from "../../../shared/haptics.tsx";
import { PrimaryButton, QuietButton } from "../../../shared/ui/buttons.tsx";
import { Card } from "../../../shared/ui/card.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import { causeReasonOf, signalLabel } from "../../diagnostics/index.ts";
import {
  DURATION_CHOICES,
  SIGNAL_CHOICES,
  emptyDraft,
  endDayOf,
  hasRoomForSignal,
  newExperimentFrom,
  toggleSignal,
} from "../experiment-draft.ts";
import type { DraftProblem } from "../experiment-draft.ts";
import { longDayLabel } from "../period.ts";

const inputClassName =
  "rounded-[14px] bg-surface-quiet px-4 py-3 font-sans text-[15px] leading-5 text-ink-primary";

const problemMessage: Readonly<Record<DraftProblem, () => string>> = {
  intervention: m.experiment_form_invalid_intervention,
  hypothesis: m.experiment_form_invalid_hypothesis,
  signals: m.experiment_form_invalid_signals,
};

const Pill = ({
  label,
  picked,
  onPress,
  role,
  disabled = false,
  testID,
}: {
  readonly label: string;
  readonly picked: boolean;
  readonly onPress: () => void;
  readonly role: "radio" | "checkbox";
  readonly disabled?: boolean;
  readonly testID: string;
}) => (
  <Pressable
    className={cn(
      "min-h-9 items-center justify-center rounded-full px-4 py-2 active:opacity-80 disabled:opacity-50",
      picked ? "bg-tint-primary" : "bg-surface-quiet",
    )}
    onPress={onPress}
    disabled={disabled}
    hitSlop={2}
    accessibilityRole={role}
    aria-checked={picked}
    testID={testID}
  >
    <Text
      className={cn(
        "font-sans-medium text-[14px] leading-5",
        picked ? "text-ink-on-haze" : "text-ink-primary",
      )}
    >
      {label}
    </Text>
  </Pressable>
);

const StartExperimentForm = ({
  today,
  onClose,
}: {
  readonly today: Day;
  readonly onClose: () => void;
}) => {
  const [draft, setDraft] = useState(emptyDraft);
  const [saving, start] = useAtom(startExperiment, { mode: "promiseExit" });
  const [failure, setFailure] = useState<string | undefined>(undefined);
  const haptics = useHaptics();

  const submit = async () => {
    setFailure(undefined);

    const experiment = newExperimentFrom(draft, today);

    if (Result.isFailure(experiment)) {
      haptics.failure();
      setFailure(problemMessage[experiment.failure]());

      return;
    }

    const exit = await start(experiment.success);

    if (Exit.isSuccess(exit)) {
      haptics.success();
      onClose();

      return;
    }

    haptics.failure();
    setFailure(m.experiment_form_failed({ reason: causeReasonOf(exit.cause) }));
  };

  return (
    <KeyboardAvoidingView className="flex-1 bg-surface-quiet" behavior="padding">
      <ScrollView
        className="flex-1"
        contentContainerClassName="gap-4 p-5 pb-12"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        testID="experiment-form"
      >
        <View className="flex-row items-start gap-4">
          <Typography variant="title" accessibilityRole="header" className="flex-1">
            {m.experiment_form_title()}
          </Typography>
          <QuietButton
            label={m.experiment_form_close()}
            onPress={onClose}
            testID="experiment-form-close"
          />
        </View>
        <Card>
          <Typography variant="label">{m.experiment_form_intervention()}</Typography>
          <TextInput
            className={inputClassName}
            placeholderTextColorClassName="accent-ink-secondary"
            value={draft.intervention}
            onChangeText={(intervention) => setDraft((current) => ({ ...current, intervention }))}
            placeholder={m.experiment_form_intervention_hint()}
            accessibilityLabel={m.experiment_form_intervention()}
            maxLength={INTERVENTION_MAX_LENGTH}
            returnKeyType="next"
            testID="experiment-form-intervention"
          />
          <Typography variant="label">{m.experiment_form_hypothesis()}</Typography>
          <TextInput
            className={`min-h-20 ${inputClassName}`}
            placeholderTextColorClassName="accent-ink-secondary"
            value={draft.hypothesis}
            onChangeText={(hypothesis) => setDraft((current) => ({ ...current, hypothesis }))}
            placeholder={m.experiment_form_hypothesis_hint()}
            accessibilityLabel={m.experiment_form_hypothesis()}
            maxLength={HYPOTHESIS_MAX_LENGTH}
            multiline
            textAlignVertical="top"
            testID="experiment-form-hypothesis"
          />
        </Card>
        <Card>
          <View className="gap-0.5">
            <Typography variant="label">{m.experiment_form_days()}</Typography>
            <Typography variant="caption" testID="experiment-form-period">
              {m.experiment_form_days_hint({
                from: longDayLabel(today),
                to: longDayLabel(endDayOf(today, draft.days)),
              })}
            </Typography>
          </View>
          <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup">
            {DURATION_CHOICES.map((days) => (
              <Pill
                key={days}
                label={m.experiment_form_days_value({ days })}
                picked={draft.days === days}
                onPress={() => {
                  haptics.selection();
                  setDraft((current) => ({ ...current, days }));
                }}
                role="radio"
                testID={`experiment-form-days-${days}`}
              />
            ))}
          </View>
        </Card>
        <Card>
          <View className="gap-0.5">
            <Typography variant="label">{m.experiment_form_signals()}</Typography>
            <Typography variant="caption">{m.experiment_form_signals_hint()}</Typography>
          </View>
          <View className="flex-row flex-wrap gap-2">
            {SIGNAL_CHOICES.map((signal) => {
              const picked = draft.signals.includes(signal);

              return (
                <Pill
                  key={signal}
                  label={signalLabel[signal]()}
                  picked={picked}
                  disabled={!picked && !hasRoomForSignal(draft)}
                  onPress={() => {
                    haptics.selection();
                    setDraft((current) => toggleSignal(current, signal));
                  }}
                  role="checkbox"
                  testID={`experiment-form-signal-${signal}`}
                />
              );
            })}
          </View>
        </Card>
        {failure === undefined ? undefined : (
          <Typography variant="body" className="text-status-alert" testID="experiment-form-failure">
            {failure}
          </Typography>
        )}
        <PrimaryButton
          label={saving.waiting ? m.experiment_form_starting() : m.experiment_form_start()}
          onPress={() => void submit()}
          disabled={saving.waiting}
          testID="experiment-form-start"
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

type StartExperimentSheetProps = {
  readonly today: Day;
  readonly open: boolean;
  readonly onClose: () => void;
};

export const StartExperimentSheet = ({ today, open, onClose }: StartExperimentSheetProps) => (
  <Modal
    visible={open}
    animationType="slide"
    presentationStyle="pageSheet"
    onRequestClose={onClose}
  >
    {open ? <StartExperimentForm today={today} onClose={onClose} /> : undefined}
  </Modal>
);
