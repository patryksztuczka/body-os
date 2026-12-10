import { act } from "@testing-library/react";
import { Alert } from "react-native";
import { onTestFinished, vi } from "vite-plus/test";

export const recordingAlerts = () => {
  const alert = vi.spyOn(Alert, "alert");

  onTestFinished(() => alert.mockRestore());

  return {
    titles: () => alert.mock.calls.map(([title]) => title),
    press: async (label: string) => {
      const button = alert.mock.calls.at(-1)?.[2]?.find(({ text }) => text === label);

      if (button === undefined) throw new Error(`The last alert has no button "${label}"`);

      await act(async () => button.onPress?.());
    },
  };
};
