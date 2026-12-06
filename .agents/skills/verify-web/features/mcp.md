# MCP

## What exists

The signed-in landing page at `/mcp`: the MCP server address of this origin (`<origin>/api/mcp`) with a Kopiuj (copy) button, and the list of MCP clients the User gave Consent to, by public name, with the date. The list comes from better-auth's `GET /api/auth/oauth2/get-consents`; each name from `GET /api/auth/oauth2/public-client`. The consent screen at `/oauth/consent` is in [auth.md](auth.md).

Code: `apps/web/src/features/mcp/`, the clients in `packages/client-runtime/src/identity/` (`consents.ts`, `mcp-client-directory.ts`), the MCP server in `apps/api/src/mcp/`.

## How to reach it

Sign in as `demo@example.com` / `demo12345` (the doctor creates the user). `/` and a successful sign-in both land on `/mcp`. Signed out, `/mcp` redirects to `/sign-in`.

## Drive

1. The address field shows `<web URL>/api/mcp`. Press "Kopiuj"; the button says "Skopiowano".
2. With no Consent yet, the list says no assistant is allowed.
3. Give Consent from an MCP client, for example `npx @modelcontextprotocol/inspector` pointed at the address, and choose "Zezwól" on the consent screen.
4. Reload `/mcp`. The client appears by its registered name, with today's date.
5. Call `getCurrentUser` from the client. It answers with the demo user's email.

## What usually lies

- **An empty list after a 401.** The page treats a refused session as sign-out and sends you to `/sign-in`; an empty list with no redirect means the api answered 200. Check `.dev/logs/api.log`.
