import { useState } from "react";
import { View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { PrimaryButton, QuietButton } from "../../../shared/ui/buttons.tsx";
import { Card } from "../../../shared/ui/card.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";

type ConfirmQuestionProps = {
  readonly question: string;
  readonly confirmLabel: string;
  readonly busy?: boolean;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
  readonly testID: string;
};

export const ConfirmQuestion = ({
  question,
  confirmLabel,
  busy = false,
  onConfirm,
  onCancel,
  testID,
}: ConfirmQuestionProps) => (
  <View className="gap-3" testID={`${testID}-question`}>
    <Typography variant="body">{question}</Typography>
    <View className="flex-row gap-2">
      <View className="flex-1">
        <QuietButton
          label={m.training_cancel()}
          onPress={onCancel}
          disabled={busy}
          testID={`${testID}-cancel`}
        />
      </View>
      <View className="flex-1">
        <PrimaryButton
          label={confirmLabel}
          onPress={onConfirm}
          disabled={busy}
          testID={`${testID}-confirm`}
        />
      </View>
    </View>
  </View>
);

type ConfirmActionProps = Omit<ConfirmQuestionProps, "onCancel"> & { readonly label: string };

export const ConfirmAction = ({ label, ...question }: ConfirmActionProps) => {
  const [asking, setAsking] = useState(false);

  return asking ? (
    <Card>
      <ConfirmQuestion {...question} onCancel={() => setAsking(false)} />
    </Card>
  ) : (
    <View className="flex-row justify-center">
      <QuietButton
        label={label}
        onPress={() => setAsking(true)}
        disabled={question.busy ?? false}
        testID={question.testID}
      />
    </View>
  );
};
