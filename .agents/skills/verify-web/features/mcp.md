# MCP guide

## What exists

`/` is a public page: no Session, no api call. It shows the MCP server address of this origin (`<origin>/api/mcp`) with **Kopiuj**, a segmented control of clients (Claude, Claude Code, Cursor, Inny klient) that switches three step cards and a dark block with the client's snippet, a few example questions and a footer. Every snippet uses the computed address and has its own copy button: the `claude mcp add --transport http bodyos <url>` command for Claude and Claude Code, the `mcpServers` JSON for `~/.cursor/mcp.json`, the bare address for another client.

The sign-in and consent screens an MCP client opens are in [auth.md](auth.md).

Code: `apps/web/src/features/mcp-guide/`, the MCP server in `apps/api/src/mcp/`.

## Drive

1. Open `/` in a fresh profile. It renders without redirecting, and the network shows no `/api` request.
2. The address field shows `<web URL>/api/mcp`. Press **Kopiuj**; the button says "Skopiowano" and the clipboard holds the address.
3. Switch to each client with a click, then with the arrow keys. The steps and the dark block change; copy each snippet and paste it somewhere to check the URL inside.
4. Paste the Claude Code command into a terminal with Claude Code, or the address into the inspector. The client opens `/sign-in` with the chip (see [auth.md](auth.md)).
5. Check the page at a 390px wide viewport: no horizontal scroll, the tabs wrap into two rows.

## What usually lies

- **The clipboard in an automated browser.** Headless Chrome may refuse `navigator.clipboard` without a permission; the button then stays on "Kopiuj". Grant the permission or read the snippet from the page.
- **An address from the wrong origin.** The page builds it from `location.origin`, so behind the Vite proxy it is the web URL, not the api URL. That is correct: the web proxies `/api/mcp`.
