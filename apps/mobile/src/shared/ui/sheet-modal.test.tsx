import { fireEvent, render, screen } from "@testing-library/react";
import { Text } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { describe, expect, it, vi } from "vite-plus/test";

import { Sheet, SheetModal } from "./sheet-modal.tsx";

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, right: 0, bottom: 34, left: 0 },
};

describe("SheetModal", () => {
  it("mounts its content only while open and closes from the sheet header button", () => {
    const onClose = vi.fn<() => void>();

    const { rerender } = render(
      <SafeAreaProvider initialMetrics={metrics}>
        <SheetModal open={false} onClose={onClose}>
          <Sheet
            title="Skopiuj"
            subtitle={<Text testID="subtitle">Wczoraj</Text>}
            closeLabel="Zamknij"
            onClose={onClose}
            closeTestID="sheet-close"
            testID="sheet-body"
            footer={<Text testID="sheet-footer">Gotowe</Text>}
          >
            <Text testID="sheet-content">Treść</Text>
          </Sheet>
        </SheetModal>
      </SafeAreaProvider>,
    );

    expect(screen.queryByTestId("sheet-body")).toBeNull();

    rerender(
      <SafeAreaProvider initialMetrics={metrics}>
        <SheetModal open onClose={onClose}>
          <Sheet
            title="Skopiuj"
            subtitle={<Text testID="subtitle">Wczoraj</Text>}
            closeLabel="Zamknij"
            onClose={onClose}
            closeTestID="sheet-close"
            testID="sheet-body"
            footer={<Text testID="sheet-footer">Gotowe</Text>}
          >
            <Text testID="sheet-content">Treść</Text>
          </Sheet>
        </SheetModal>
      </SafeAreaProvider>,
    );

    expect(screen.getByTestId("sheet-body")).toBeTruthy();
    expect(screen.getByTestId("subtitle").textContent).toBe("Wczoraj");
    expect(screen.getByTestId("sheet-content").textContent).toBe("Treść");
    expect(screen.getByTestId("sheet-footer").textContent).toBe("Gotowe");

    fireEvent.click(screen.getByTestId("sheet-close"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
