import { render } from "@testing-library/react";
import type { RenderResult } from "@testing-library/react";
import type { ReactNode } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

const phone = {
  frame: { x: 0, y: 0, width: 402, height: 874 },
  insets: { top: 62, left: 0, right: 0, bottom: 34 },
};

export const renderOnPhone = (ui: ReactNode): RenderResult =>
  render(<SafeAreaProvider initialMetrics={phone}>{ui}</SafeAreaProvider>);
