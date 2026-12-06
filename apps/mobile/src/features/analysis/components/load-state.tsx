import { View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { QuietButton } from "../../../shared/ui/buttons.tsx";
import { Card } from "../../../shared/ui/card.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";

export const Loading = ({ testID }: { readonly testID: string }) => (
  <Card testID={testID}>
    <Typography variant="caption">{m.analysis_loading()}</Typography>
  </Card>
);

export const Unavailable = ({
  reason,
  onRetry,
  testID,
}: {
  readonly reason: string;
  readonly onRetry: () => void;
  readonly testID: string;
}) => (
  <Card testID={testID}>
    <Typography variant="body">{m.analysis_unavailable({ reason })}</Typography>
    <View className="flex-row">
      <QuietButton label={m.analysis_retry()} onPress={onRetry} testID={`${testID}-retry`} />
    </View>
  </Card>
);
