import { View } from "react-native";

import { PrimaryButton, QuietButton } from "./buttons.tsx";
import { Card } from "./card.tsx";
import { Typography } from "./typography.tsx";

type ActionPromptCardProps = {
  readonly title: string;
  readonly body: string;
  readonly actionLabel: string;
  readonly onAction: () => void;
  readonly testID: string;
  readonly actionDisabled?: boolean;
  readonly secondaryAction?: { readonly label: string; readonly onPress: () => void } | undefined;
};

export const ActionPromptCard = ({
  title,
  body,
  actionLabel,
  onAction,
  testID,
  actionDisabled = false,
  secondaryAction,
}: ActionPromptCardProps) => (
  <Card
    className={secondaryAction === undefined ? "flex-row items-center gap-4" : "gap-4"}
    testID={testID}
  >
    <View className={secondaryAction === undefined ? "flex-1 gap-1" : "gap-1"}>
      <Typography variant="title" className="text-[19px] leading-6">
        {title}
      </Typography>
      <Typography variant="caption" testID={`${testID}-body`}>
        {body}
      </Typography>
    </View>
    <View className="flex-row justify-end gap-2">
      {secondaryAction === undefined ? undefined : (
        <QuietButton
          label={secondaryAction.label}
          onPress={secondaryAction.onPress}
          disabled={actionDisabled}
          testID={`${testID}-secondary`}
        />
      )}
      <PrimaryButton
        label={actionLabel}
        onPress={onAction}
        disabled={actionDisabled}
        testID={`${testID}-action`}
      />
    </View>
  </Card>
);
