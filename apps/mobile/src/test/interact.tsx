import type { ClientLayer } from "@body-os/client-runtime/atom-runtime";
import { act, fireEvent, screen } from "@testing-library/react";
import type { ReactNode } from "react";

import { HapticsProvider } from "../shared/haptics.tsx";
import type { HapticFeedback } from "../shared/haptics.tsx";
import { renderSignedIn } from "./render.tsx";

export const recordingHaptics = () => {
  const felt: Array<keyof HapticFeedback> = [];

  return {
    felt,
    haptics: {
      selection: () => felt.push("selection"),
      success: () => felt.push("success"),
      failure: () => felt.push("failure"),
    },
  };
};

export const renderWithHaptics = (
  ui: ReactNode,
  clients: ClientLayer,
  haptics: HapticFeedback = recordingHaptics().haptics,
) => renderSignedIn(<HapticsProvider value={haptics}>{ui}</HapticsProvider>, clients);

export const tap = async (testID: string) => {
  const control = await screen.findByTestId(testID);

  await act(async () => {
    fireEvent.click(control);
  });
};

export const type = (testID: string, value: string) =>
  fireEvent.change(screen.getByTestId(testID), { target: { value } });

export const textOf = (testID: string) => screen.getByTestId(testID).textContent;
