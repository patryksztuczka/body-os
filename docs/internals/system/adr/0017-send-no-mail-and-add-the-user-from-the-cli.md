# Send no mail, and add the User from the command line

**Status:** accepted, 2026-12-06. Supersedes root ADR 0006.

Root ADR 0006 put mail behind a `Mailer` port because Sign-up needed a verified email and a forgotten password needed a reset link. body-os has one User, its owner. Nobody else should be able to sign up, so the Sign-up page, the confirmation mail and the reset mail only gave strangers a way in and gave the owner a mail provider, a sending domain and a Mailpit container to keep running for two messages a year.

body-os sends no mail. better-auth refuses Sign-up with email and password, and Social sign-in only signs in a User who already exists; it never creates one. The owner adds the User with `pnpm cli user create` and changes the password with `pnpm cli user set-password`, both against the database the CLI points at. The CLI hashes the password with better-auth's own function and writes the User with a verified email, so Sign-in accepts it unchanged. The `Mailer` port, its templates, `packages/mail`, the Worker's `send_email` binding, the `MAIL_*` variables and Mailpit are gone.

## Consequences

- A forgotten password is reset by whoever can reach the production database: `APP_ENV=production varlock run -- pnpm --filter @body-os/cli start user set-password --email <email>`. There is no self-service path, on purpose.
- Social sign-in with a GitHub or Google account whose email no User has fails. When the email matches a User and the provider reports it verified, better-auth links the account to that User on the first Sign-in.
- Bringing mail back, for a notification or a second User, means a new ADR and the port from root ADR 0006, not a revert of this one.

## Considered options

- Keep Sign-up and limit it to one email through a better-auth hook: the mail stack stays for a flow that runs once.
- Keep password reset by mail and drop only Sign-up: a reset link still needs a sending domain and a provider, and the owner already has the CLI and the database.
