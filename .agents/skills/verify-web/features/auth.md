# Auth

## What exists

BodyOS has one User. Sign-up, email verification and password reset are off, and the api sends no mail. The User signs in with email and password through better-auth, mounted at `/api/auth` in the api, or with GitHub and Google when their client id and secret are set; `GET /api/sign-in-methods` tells the web which buttons to show.

The web has two auth pages, both steps of the OAuth flow an MCP client starts (better-auth MCP plugin, `loginPage: "/sign-in"`, `consentPage: "/oauth/consent"`):

- `/sign-in`: a split layout, the haze panel on the left (hidden below 1024px, replaced by a short haze header) and the form on the right. When the URL carries a signed MCP client request (`client_id` and `sig`), a chip above the title says "{client} prosi o dostęp". There is no link to sign-up or to a password reset, and no sign-out anywhere.
- `/oauth/consent`: needs a Session. The MCP client's tile, its name, the scopes it asks for, **Odmów** and **Zezwól** side by side, and "W obu przypadkach wrócisz do {host}". Invalid, expired and unavailable requests get their own screens in the same layout.

The api reads the Session in its HttpApi middleware and answers `401` without one.

Code: `apps/web/src/features/auth/`, `packages/auth/`.

## How to reach it

You reach both pages through an MCP client, not from a link in the app. Point `npx @modelcontextprotocol/inspector` at `<web URL>/api/mcp` (the address `/` shows) and start its OAuth flow; it opens `/sign-in?client_id=…&sig=…`. The demo user is `demo@example.com` / `demo12345`; `pnpm dev:doctor` creates it.

`/sign-in` opened directly, without a client request, shows the form without the chip and, after a successful sign-in, lands on `/`.

## Drive

1. Start the OAuth flow from the inspector. `/sign-in` shows the chip with the client's registered name, which the web reads before sign-in from `POST /api/auth/oauth2/public-client-prelogin` with the signed query. A tampered or expired `sig` makes the chip fall back to "Asystent AI prosi o dostęp".
2. Submit the empty form. Both fields show an error and the inputs are marked invalid.
3. Sign in as the demo user. The browser follows better-auth to `/oauth/consent`, which names the client by its registered name and lists its scopes.
4. Choose **Odmów**. The inspector gets `error=access_denied`. Start again, sign in and choose **Zezwól**; the inspector gets a code and can call `getCurrentUser`, which answers with the demo user's email.
5. Wait more than 10 minutes on `/sign-in` before submitting, or tamper with `sig`. The page says the request expired, with no redirect.
6. Open `/oauth/consent` without a Session. It redirects to `/sign-in?redirectTo=…`.
7. Repeat steps 1 and 3 at a 390px wide viewport: no horizontal scroll, the haze panel becomes a short header.

## What usually lies

- **"Invalid origin" or a rejected callback URL in dev.** `pnpm dev` sets `AUTH_BASE_URL` to the web URL, so redirects stay on the web origin, and `AUTH_TRUSTED_ORIGINS` to the api URL, because the Vite proxy rewrites `Origin` to it. If sign-in fails only in dev with `403`, one of the two drifted. Check `.dev/logs/api.log`.
- **A session cookie from an earlier run.** A reused browser profile is already signed in, so `/sign-in` without a client request jumps to `/`, and the OAuth flow goes straight to `/oauth/consent`. Start from a fresh profile.
- **A request older than 10 minutes.** The inspector's authorize URL expires; a stale tab fails with an expired request that looks like a bug. Start the flow again.
- **Unit tests of the forms.** They never talk to better-auth, so a broken `/api/auth` route passes them.
