import * as Haptics from "expo-haptics";

import type { HapticFeedback } from "../shared/haptics.tsx";

export const deviceHaptics: HapticFeedback = {
  selection: () => void Haptics.selectionAsync(),
  success: () => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success),
  failure: () => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error),
};
