import { createContext, useContext } from "react";

export type HapticFeedback = {
  readonly selection: () => void;
  readonly success: () => void;
  readonly failure: () => void;
};

const silent: HapticFeedback = {
  selection: () => undefined,
  success: () => undefined,
  failure: () => undefined,
};

const HapticsContext = createContext<HapticFeedback>(silent);

export const HapticsProvider = HapticsContext.Provider;

export const useHaptics = () => useContext(HapticsContext);
