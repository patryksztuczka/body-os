# Trening

## What exists

Trening (`id="tab-training"`, on the `dusk` haze) opens on `id="training-screen"`:

- **Recovery signal**: a glass banner from `GET /api/diagnostics/cockpit`. Its id carries the tone: `training-recovery-quiet` when the watch has no data for today, `training-recovery-ok`, or `training-recovery-watch` / `training-recovery-alert` with "Utrzymaj ciężar, zrób o 25–30% mniej serii roboczych." and the lead Finding's recommendation.
  With a lowered signal and a Planned Workout today it also has `id="training-recovery-adjust"`.

- **Notices**: one `id="training-draft-<id>"` row per Workout Draft (opens `id="training-draft-review"`), `id="training-saved"` after a session, and `id="training-pending"` while sessions wait on the phone.
- **Tabs**: `id="training-tabs-calendar"`, `id="training-tabs-templates"`, `id="training-tabs-exercises"`.
- **Zegarek** (`id="training-sync-open"`) opens `id="training-sync-sheet"`: `training-sync-auto`, `training-sync-horizon-<days>`, `training-sync-push`, `training-sync-pull`, the outcome in `training-sync-notice`.

**Kalendarz** has the week (`id="training-calendar"`, `training-day-<YYYY-MM-DD>`, `training-calendar-previous`, `-next`, `-month`, `-today`), a card per Planned Workout, "Zaplanuj trening" (`id="training-day-plan"`), "Trening bez planu" (`id="training-ad-hoc-start"`), the Weekly Volume (`id="training-volume"`) and Ostatnie treningi (`id="training-recent"`). A Planned Workout card is `id="training-planned-<id>"` with `-start`, `-send`, `-options` and `-status`. Options open `id="training-day-actions-sheet"`: `training-day-actions-move`, `-edit`, `-lighter`, `-skip`, `-restore`, `-remove`, then `-scope-single`, `-scope-following` and `-submit`.

**Szablony** has "Nowy szablon" (`id="training-template-new"`) and a card per Template: `training-template-start-<id>`, `-plan-<id>`, `-edit-<id>`, `-remove-<id>`, then `-remove-confirm-<id>`.

**Ćwiczenia** has the search (`id="training-catalog-search"`), `training-catalog-tab-<tab>`, `training-catalog-muscle-<group>`, `training-catalog-equipment-<kind>`, `training-catalog-new`, and per Exercise `training-catalog-<id>` (opens `id="training-exercise-detail"`) and `training-catalog-favourite-<id>`.

The Template, plan and day edit sheets share one editor; its ids start with `training-template`, `training-plan` or `training-day-actions`. `<prefix>-add` opens the picker (`training-picker-search`, `training-picker-<id>`, `training-picker-add`). Row `n` is `<prefix>-exercise-<n>` with `-open`, `-up`, `-down`, `-remove`, `-sets-more`, `-reps-min-more`, `-warm-up-more`, `-rest-<seconds>`, `-load-fixed` and `-load`. The watch preview is `<prefix>-watch-steps`.

A started session (`id="training-session"`) shows one card per Exercise (`id="training-exercise-<n>"`) with the Previous Performance line (`id="training-exercise-<n>-previous"`) and a `SetTileRow` per Set:

| Control                          | Selector                                                                   |
| -------------------------------- | -------------------------------------------------------------------------- |
| Confirm tile (checkbox)          | `id="training-set-<exercise>-<set>-tile"`                                  |
| Load, reps                       | `id="training-set-<e>-<s>-load"`, `id="training-set-<e>-<s>-reps"`         |
| RIR chip, then RIR 0–5           | `id="training-set-<e>-<s>-rir"`, `id="training-set-<e>-<s>-rir-<n>"`       |
| Warm-up, remove the Set          | `id="training-set-<e>-<s>-warm-up"`, `id="training-set-<e>-<s>-remove"`    |
| Add a Set, add an Exercise       | `id="training-exercise-<n>-add-set"`, `id="training-session-add-exercise"` |
| Finish and save, discard (twice) | `id="training-session-finish"`, `id="training-session-discard"`            |

An empty Load or reps takes the Previous Performance of the same Set (its placeholder) when the tile is tapped. Only confirmed Sets are saved.

Code: `apps/mobile/src/features/training/`, `packages/client-runtime/src/training/`.

## Drive

1. Sign in as the demo user and tap `tab-training`. Screenshot the banner and the empty cards.
2. Tap `training-tabs-templates`, then `training-template-new`. Type a name, tap `training-template-add`, pick two Exercises, tap `training-picker-add` and `training-template-save`. The card appears with "Ćwiczenia: 2 · Serie: 6".
3. Tap "Start". Fill Load and reps of Set 1, tap its tile: it turns into a check on `tint-primary`. The number pad hides behind its "Done" key (`press 'role="button" label="Done"'`).
4. Open Set 2's RIR chip, pick 1, confirm the Set. Confirm one Set of the second Exercise.
5. Tap `training-session-finish`. "Trening zapisany" appears and the Weekly Volume counts the Working Sets, half a set for each secondary Muscle Group. `.dev/logs/api.log` shows `POST /api/training/strength-sessions` and a new `GET /api/training/load`.
6. Relaunch. The Weekly Volume and Ostatnie treningi still show the session.
7. Start the Template again: each Exercise reads "Poprzednio <day>: …" and the fields show those values as placeholders. Discard with two taps on `training-session-discard`.
8. Start the Template, confirm a Set and relaunch: the session is still open with that Set confirmed.
9. Stop the api, tap `training-session-finish`: "Trening zapisany na telefonie" appears. Start the api again: within about a minute `.dev/logs/api.log` shows one `POST /api/training/strength-sessions`.
10. Tap `training-template-plan-<id>`, pick "Co tydzień" and save. The calendar opens on that day with the card, and the month shows a dot each week. Move one with `training-day-actions-move`.
11. Open an Exercise you logged twice: its chart moves the value when you touch a point or a row under "Ostatnie serie".
12. Open Zegarek and tap `training-sync-push`. The demo user has no Garmin account, so it says Garmin does not answer. Never run this step as a user with a linked Garmin account: it writes to their calendar.
13. Remove the Planned Workouts with "Ten i następne", then the Template with the bin and "Tak, usuń".
