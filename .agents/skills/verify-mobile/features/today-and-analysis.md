# Dziś and Analiza

## What exists

Dziś reads Diagnostics' Daily Cockpit (`GET /api/diagnostics/cockpit?day=<YYYY-MM-DD>`) for the Day picked in the strip, and today's cockpit for the strip's completeness rings. Each day button's label ends in "kompletność danych <n>%".

| Element                         | Selector                                                                       |
| ------------------------------- | ------------------------------------------------------------------------------ |
| Day card, headline, verdict     | `id="today-hero"`, `id="today-hero-headline"`, `id="today-hero-verdict"`       |
| Status glyph                    | `id="today-status-ok"`, `-watch`, `-alert`, or `id="today-status-missing"`     |
| Facts (Sen, Stres nocny, Tętno) | `id="today-fact-<signal>-value"`, such as `id="today-fact-night_stress-value"` |
| Findings                        | `id="today-finding-<ruleId>"`                                                  |
| "Pokaż liczby" and its rows     | `id="today-evidence-toggle"`, `id="today-evidence-<signal>"`                   |
| Experiment Adherence on the Day | `id="today-experiment-<id>-action"` (Tak), `-secondary` (Nie), `-body`         |
| Failure and retry               | `id="today-retry"`                                                             |

Without telemetry the card reads "Brak danych z zegarka" and every fact is "—". When the Day's severity is `watch` or `alert`, the haze fades toward mist (`id="haze-shift-mist"` over `id="haze-dawn"`). Saving a check-in or an Adherence reads the cockpit again.

Analiza switches Wzorce (`id="analysis-tag-correlations"`) and Eksperyment (`id="analysis-experiment"`). Wzorce reads `GET /api/diagnostics/tag-correlations` and shows confirmed rows (`id="patterns-row-<tag>-<signal>"`) and the Tags still short of 7 Nights (`id="patterns-collecting-<tag>"`), or `id="patterns-empty"`. Eksperyment reads `GET /api/diagnostics/experiments`:

| Element                                 | Selector                                                                                                                            |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| No active Experiment, start one         | `id="experiment-none"`, `id="experiment-new"`                                                                                       |
| Start sheet                             | `id="experiment-form"`, `-intervention`, `-hypothesis`, `-days-<7\|14\|21\|28>`, `-signal-<signal>`, `-start`, `-close`, `-failure` |
| Active Experiment card                  | `id="experiment-<id>"`, `-progress`, `-adherence`, `-report-toggle`, `-end`                                                         |
| Today's Adherence under the active card | `id="experiment-<id>-today-action"` (Tak), `-secondary` (Nie)                                                                       |
| Ending                                  | `id="experiment-<id>-end-completed"`, `-end-cancelled`, `-end-keep`                                                                 |
| History row and its report              | `id="experiment-history-<id>"`, `-report-toggle`, `-report`                                                                         |

Code: `apps/mobile/src/features/{today,analysis,diagnostics}/`, `packages/client-runtime/src/diagnostics/`.

## Drive

1. Sign in as the demo user. A fresh user has no telemetry: the day card reads "Brak danych z zegarka", the facts are "—" and the rings are empty. Screenshot Dziś.
2. Tap `today-evidence-toggle`. It reads "Brak pomiarów tego dnia." Tap it again.
3. Log a check-in for today ([check-in.md](check-in.md)). Today's ring fills to 14% and `.dev/logs/api.log` shows a second `GET /api/diagnostics/cockpit`.
4. Tap another day in the strip. The card's date changes and the api log shows the cockpit of that day.
5. Open Analiza. Wzorce shows `patterns-empty` or the Tags collecting a sample. Tap "Eksperyment".
6. Tap `experiment-new`, tap `experiment-form-start` empty: it says what is missing. Fill the change and the hypothesis, pick 14 days and two signals, tap `experiment-form-start`. The sheet closes and the active card shows "Dzień 1 z 14".
7. Tap Tak under the card. The card's adherence line reads "100%". Back on Dziś, today shows the same Experiment with "Zapisano: trzymanie się planu."
8. Relaunch the app. The Experiment and the Adherence are still there.
9. Tap `experiment-<id>-report-toggle`: the report says "Za mało danych". Tap `-end`, then `-end-completed`. The Experiment moves to the history; its report still opens.

To see the drop in recovery with real numbers, the demo user needs synced telemetry (`pnpm cli` against a Garmin account) or seeded `daily_telemetry` rows for this checkout's database.
