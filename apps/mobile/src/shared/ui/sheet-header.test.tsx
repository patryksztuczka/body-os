import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vite-plus/test";

import { SheetHeader } from "./sheet-header.tsx";

describe("SheetHeader", () => {
  it("names the sheet and closes it from the icon button", () => {
    const onClose = vi.fn<() => void>();

    render(
      <SheetHeader title="Check-in" closeLabel="Zamknij" onClose={onClose} closeTestID="close" />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Zamknij" }));

    expect(screen.getByRole("heading", { name: "Check-in" })).toBeTruthy();
    expect(onClose).toHaveBeenCalledOnce();
  });
});
