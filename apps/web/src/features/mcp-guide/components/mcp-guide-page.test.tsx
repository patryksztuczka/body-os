import { render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { describe, expect, it } from "vite-plus/test";

import { McpGuidePage } from "./mcp-guide-page.tsx";

const ADDRESS = `${globalThis.location.origin}/api/mcp`;

const steps = () =>
  within(screen.getByRole("tabpanel"))
    .getAllByRole("heading", { level: 3 })
    .map((heading) => heading.textContent);

describe("McpGuidePage", () => {
  it("shows the MCP server address of this origin without a session and copies it", async () => {
    const user = userEvent.setup();

    render(<McpGuidePage />);

    expect(screen.getByLabelText("Adres serwera MCP")).toHaveValue(ADDRESS);

    await user.click(screen.getByRole("button", { name: "Kopiuj adres serwera" }));

    expect(await screen.findByRole("button", { name: "Skopiowano" })).toBeInTheDocument();
    expect(await globalThis.navigator.clipboard.readText()).toBe(ADDRESS);
  });

  it("starts with the steps for Claude", () => {
    render(<McpGuidePage />);

    expect(screen.getByRole("tab", { name: "Claude" })).toHaveAttribute("aria-selected", "true");
    expect(steps()).toEqual(["Dodaj konektor", "Wklej adres", "Zaloguj się i zezwól"]);
  });

  it("switches to the steps of the chosen client and copies its command", async () => {
    const user = userEvent.setup();

    render(<McpGuidePage />);

    await user.click(screen.getByRole("tab", { name: "Claude Code" }));

    expect(screen.getByRole("tab", { name: "Claude Code" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(steps()).toEqual(["Dodaj serwer", "Zaloguj się", "Zezwól"]);

    await user.click(screen.getByRole("button", { name: "Kopiuj polecenie" }));

    expect(await globalThis.navigator.clipboard.readText()).toBe(
      `claude mcp add --transport http bodyos ${ADDRESS}`,
    );
  });

  it("gives Cursor a config with the address of this origin", async () => {
    const user = userEvent.setup();

    render(<McpGuidePage />);

    await user.click(screen.getByRole("tab", { name: "Cursor" }));
    await user.click(screen.getByRole("button", { name: "Kopiuj konfigurację" }));

    expect(JSON.parse(await globalThis.navigator.clipboard.readText())).toEqual({
      mcpServers: { bodyos: { url: ADDRESS } },
    });
  });

  it("gives another client the bare address", async () => {
    const user = userEvent.setup();

    render(<McpGuidePage />);

    await user.click(screen.getByRole("tab", { name: "Inny klient" }));

    expect(steps()).toEqual(["Dodaj serwer", "Zaloguj się", "Zezwól"]);
    expect(within(screen.getByRole("tabpanel")).getByText(/Streamable HTTP/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Kopiuj adres" }));

    expect(await globalThis.navigator.clipboard.readText()).toBe(ADDRESS);
  });

  it("moves between clients with the arrow keys", async () => {
    const user = userEvent.setup();

    render(<McpGuidePage />);

    await user.click(screen.getByRole("tab", { name: "Claude" }));
    await user.keyboard("{ArrowLeft}");

    expect(screen.getByRole("tab", { name: "Inny klient" })).toHaveFocus();
    expect(screen.getByRole("tab", { name: "Inny klient" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });
});
