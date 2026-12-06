import { View } from "react-native";

import { PrimaryButton } from "./buttons.tsx";
import { Card } from "./card.tsx";
import { Typography } from "./typography.tsx";

type ActionPromptCardProps = {
  readonly title: string;
  readonly body: string;
  readonly actionLabel: string;
  readonly onAction: () => void;
  readonly testID: string;
};

export const ActionPromptCard = ({
  title,
  body,
  actionLabel,
  onAction,
  testID,
}: ActionPromptCardProps) => (
  <Card className="flex-row items-center gap-4" testID={testID}>
    <View className="flex-1 gap-1">
      <Typography variant="title" className="text-[19px] leading-6">
        {title}
      </Typography>
      <Typography variant="caption">{body}</Typography>
    </View>
    <PrimaryButton label={actionLabel} onPress={onAction} testID={`${testID}-action`} />
  </Card>
);
