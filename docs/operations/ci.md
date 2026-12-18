# CI

`.github/workflows/ci.yml` runs on every pull request and every push to `master`. When a change touches only documentation, the jobs are skipped. Each stage needs the one before it, so a cheap failure stops the expensive ones:

1. Static checks: format and lint, the environment schema, exact dependency versions and pinned actions, versions named in the docs, unused code (knip), and the suppression count, which reports but never fails.
2. Typecheck.
3. Unit tests, only for the packages a change touches and their dependents. The stage fails if a changed package was not selected, so it cannot pass by testing nothing.
4. Build.
5. Integration: the Testcontainers Postgres suites.

The `CI OK` job fails when any stage failed or was cancelled and passes when they passed or were skipped, so a branch rule can require it instead of each stage.

`.github/workflows/pr-title.yml` checks that the pull request title is a Conventional Commit subject. On a branch, a newer run cancels the older one. On `master`, every run finishes.

`.github/workflows/mobile-release.yml` releases the iPhone app after `CI` passes on a push to `master`. It compares the app's native fingerprint with the `production` builds on EAS: when one matches, it publishes the JavaScript as an EAS Update on the `production` channel; when none does, it starts an EAS Build that goes to TestFlight. On the first of each month, and when started by hand with `build` checked, it builds even when the fingerprint matches, so the TestFlight build never reaches its 90 days. [mobile](mobile.md#builds-and-updates-with-eas) has the setup it needs.

`pnpm verify` runs stages 1 to 4 locally, and the pre-push hook runs it. `pnpm test:integration` runs stage 5 and needs Docker.
