import { cn } from "@body-os/ui/lib/utils";
import { View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { Typography } from "../../../shared/ui/typography.tsx";
import { SaveState } from "./use-save.ts";

const Status = ({
  message,
  failed,
  testID,
}: {
  readonly message: string;
  readonly failed: boolean;
  readonly testID: string;
}) => (
  <Typography variant="caption" className={cn(failed && "text-status-alert")} testID={testID}>
    {message}
  </Typography>
);

export const SaveStatus = ({
  state,
  testID,
}: {
  readonly state: SaveState;
  readonly testID: string;
}) => (
  <View className="min-h-[17px]">
    {SaveState.$match(state, {
      Idle: () => undefined,
      Invalid: ({ message }) => <Status message={message} failed testID={testID} />,
      Saving: () => <Status message={m.body_saving()} failed={false} testID={testID} />,
      Saved: () => <Status message={m.body_saved()} failed={false} testID={testID} />,
      Failed: ({ reason }) => (
        <Status message={m.body_save_failed({ reason })} failed testID={testID} />
      ),
    })}
  </View>
);
