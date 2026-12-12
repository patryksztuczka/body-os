# Trening

## What exists

Trening (`id="tab-training"`, on the `dusk` haze) opens on `id="training-screen"`:

- **Recovery signal**: directly under the title from `GET /api/diagnostics/cockpit`. `training-recovery-quiet` (no watch data today) and `training-recovery-ok` render as a single inline line on the haze. `training-recovery-watch` and `training-recovery-alert` render as a full glass banner with "Utrzymaj ciężar, zrób o 25–30% mniej serii roboczych." and the lead Finding's recommendation.
  With a lowered signal and a Planned Workout today it also has `id="training-recovery-adjust"`.

- **Notices**: `id="training-resume"` while a workout runs (opens `id="training-session"`), `id="training-saved"` after a session, and `id="training-pending"` while sessions wait on the phone, with `training-pending-rejected-<seq>` for each one the api refused: the cause is in `-reason`, and `-remove` asks in an alert before it deletes the session from the phone. `id="training-saved-plan"` with `training-saved-plan-refresh` shows while the plan comes from the copy on the phone.
- **Tabs**: `id="training-tabs-calendar"` ("Kalendarz") and `id="training-tabs-library"` ("Szablony i ćwiczenia", which stacks Templates above the Exercise Catalog in `id="training-library"`).
- **Zegarek** (`id="training-sync-open"`, with `id="training-sync-draft-count"` when Workout Drafts wait) opens `id="training-sync-sheet"`: `training-sync-auto`, `training-sync-horizon-<days>`, `training-sync-push`, `training-sync-pull`, the outcome in `training-sync-notice`.

**Kalendarz** starts with a single compact Workout Drafts inbox (`id="training-drafts-inbox"`, `-title`, `-subtitle`) when drafts exist, then the haze week strip (`id="training-calendar"`, `training-day-<YYYY-MM-DD>`, `training-calendar-previous`, `-next`, `-month`, `-today`; tapping `-month` opens the white month card with `training-calendar-legend`). Below the strip sits the selected day's content: a `PlannedWorkoutCard` (`id="training-planned-<id>"` with `-start`, `-send`, `-options`, `-status`), a `DayDraftCard` (`id="training-day-draft-<id>"` with `-open`), a `DaySessionCard` (`id="training-day-session-<id>"` with `-open`) or `EmptyDayCard` (`id="training-day-empty"`, which holds "Rozpocznij trening" — `id="training-ad-hoc-start"` with no Templates, or `id="training-day-start"` opening `id="training-start-sheet"` with `training-start-template-<id>` and `training-ad-hoc-start` — and `id="training-day-plan"` inside the card). On non-empty days there are no buttons beneath the card; `id="training-day-plan"` sits as a compact `+` pill in the week header. When the plan fails to load, `id="training-ad-hoc-start"` still shows. Below that sits the Weekly Volume (`id="training-volume"`, collapsed to a single haze strip `training-volume-empty` or `training-week-empty-drafts` when 0 working sets) and Ostatnie treningi (`id="training-recent"`, hidden when empty; a row `training-recent-<id>` opens `id="training-session-detail"`). Options on a Planned Workout open `id="training-day-actions-sheet"`: `training-day-actions-move`, `-edit`, `-lighter`, `-skip`, `-restore`, `-remove`, then `-scope-single`, `-scope-following` and `-submit`.

**Szablony i ćwiczenia** (`id="training-library"`) shows Templates first — "Nowy szablon" (`id="training-template-new"`) and a card per Template (`training-template-start-<id>`, `-plan-<id>`, `-edit-<id>`, `-remove-<id>`, then `-remove-confirm-<id>`) — followed by the Exercise Catalog: search (`id="training-catalog-search"`), `training-catalog-tab-<tab>`, `training-catalog-muscle-<group>`, `training-catalog-equipment-<kind>`, `training-catalog-new`, and per Exercise `training-catalog-<id>` (opens `id="training-exercise-detail"`) and `training-catalog-favourite-<id>`. A built-in Exercise without a Garmin equivalent has `id="training-exercise-detail-copy"`, which opens the new Exercise sheet filled in.

The Template, plan and day edit sheets share one editor; its ids start with `training-template`, `training-plan` or `training-day-actions`. `<prefix>-add` opens the picker (`training-picker-search`, `training-picker-<id>`, `training-picker-add`). Row `n` is `<prefix>-exercise-<n>` with `-open`, `-up`, `-down`, `-remove`, `-sets-more`, `-reps-min-more`, `-warm-up-more`, `-rest-<seconds>`, `-load-fixed` and `-load`. The watch preview is `<prefix>-watch-steps`.

A started session is a full screen over the tabs (`id="training-session"`). The bar has `training-session-minimize`, `training-session-title` and the running `training-session-elapsed`. Each Exercise has a card (`id="training-exercise-<n>"`) with `-target`, the Previous Performance line (`-previous`, `-previous-retry` when it failed), `-up`, `-down`, `-remove` and a `SetTileRow` per Set:

| Control                            | Selector                                                                                                    |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Confirm tile (checkbox)            | `id="training-set-<exercise>-<set>-tile"`                                                                   |
| Load, reps                         | `id="training-set-<e>-<s>-load"`, `id="training-set-<e>-<s>-reps"`                                          |
| Options, then RIR                  | `id="training-set-<e>-<s>-more"`, `id="training-set-<e>-<s>-rir-<n>"` (the chosen one again clears it)      |
| Target RIR, a hint only            | `id="training-set-<e>-<s>-rir-target"`                                                                      |
| Warm-up, remove the Set            | `id="training-set-<e>-<s>-warm-up"`, `id="training-set-<e>-<s>-remove"`                                     |
| Add a Set, add an Exercise         | `id="training-exercise-<n>-add-set"`, `id="training-session-add-exercise"`                                  |
| Rest timer                         | `id="training-rest"`, `training-rest-left`, `-less`, `-more`, `-skip`                                       |
| RPE, note                          | `id="training-session-rpe-<n>"`, `id="training-session-note"`                                               |
| Finish and save                    | `id="training-session-finish"`                                                                              |
| Filled Sets that are not confirmed | `id="training-session-unconfirmed"`: `training-session-confirm-all`, `-save-confirmed`, `-unconfirmed-back` |
| Discard                            | `id="training-session-discard"`, then `-discard-confirm` or `-discard-cancel`                               |

An empty Load or reps takes its placeholder when the tile is tapped: the Previous Performance of the same Set, or the target. A bodyweight Exercise suggests 0 kg. An Exercise set to "Bez timera" starts no rest, and one added during the workout rests 90 s. Only confirmed Sets are saved.

**Draft review** (`id="training-draft-review"`) has a horizontal queue switcher (`id="training-draft-queue"`, pills `id="training-draft-queue-<id>"`) when more than one draft waits, plus `-issues`, the section `-attention` and the folded `-matched`. Exercise `n` is `-exercise-<n>` with `-toggle`, `-pick`, `-remember`, `-set-<s>-load`, `-add-set` and `-remove`. A planned Exercise the watch did not record is `-skipped-<exerciseId>` with `-add` and `-ignore`. Below are `-rpe-<n>`, `-note`, `-confirm` and `-discard`. Confirming shows `id="training-confirmation"` with `training-confirmation-<exerciseId>-e1rm`, `-delta`, `-next`, `training-confirmation-next-draft` when another draft waits, and `training-confirmation-done`.

**Session detail** (`id="training-session-detail"`) has `-title`, `-when`, `-source`, `-exertion`, `-exercise-<n>-open`, `-edit` and `-delete`. Editing uses the same Exercise ids as the draft review, with `-add-exercise`, `-save` and `-cancel`. Leaving the editor or the draft review with unsaved changes asks "Odrzucić zmiany?" in an alert.

Code: `apps/mobile/src/features/training/`, `packages/client-runtime/src/training/`.

## Drive

1. Sign in as the demo user and tap `tab-training`. Screenshot the banner and the empty cards.
2. Tap `training-tabs-library`, then `training-template-new`. Type a name, tap `training-template-add`, pick two Exercises, tap `training-picker-add` and `training-template-save`. The card appears with "Ćwiczenia: 2 · Serie: 6".
3. Tap "Start". Fill Load and reps of Set 1, tap its tile: it turns into a check on `tint-primary`. The number pad hides behind its "Done" key (`press 'role="button" label="Done"'`).
   The rest timer appears and counts down. Tap `training-rest-more` and `training-rest-skip`, then confirm another Set and let a short rest run out: the banner goes away.
4. Open Set 2's options, pick RIR 1, confirm the Set. Confirm one Set of the second Exercise and fill another without confirming it. Focus the note: it stays above the keyboard.
5. Tap `training-session-finish`, then `training-session-save-confirmed`. "Trening zapisany" appears and the Weekly Volume counts the Working Sets, half a set for each secondary Muscle Group. `.dev/logs/api.log` shows `POST /api/training/strength-sessions` and a new `GET /api/training/load`.
6. Relaunch. The Weekly Volume and Ostatnie treningi still show the session.
7. Start the Template again: each Exercise reads "Poprzednio <day>: …" and the fields show those values as placeholders. Discard with `training-session-discard` and `training-session-discard-confirm`.
8. Start the Template, confirm a Set and relaunch: `training-resume` shows the running workout, and opens it with that Set confirmed.
9. Stop the api, tap `training-session-finish`: "Trening zapisany na telefonie" appears. Start the api again: within about a minute `.dev/logs/api.log` shows one `POST /api/training/strength-sessions`. Relaunch with the api stopped: `training-saved-plan` shows and the Template still starts.
10. Tap `training-template-plan-<id>`, pick "Co tydzień" and "+4 tyg.", and save: the series has 4 Planned Workouts. The end day is `training-plan-until` with `-previous`, `-next` and `-week-later`. The calendar opens on that day with the card, and the month shows a dot each week. Move one with `training-day-actions-move`.
11. Open an Exercise you logged twice: its chart moves the value when you touch a point or a row under "Ostatnie serie".
12. Open Zegarek and tap `training-sync-push`. The demo user has no Garmin account, so it says Garmin does not answer. Never run this step as a user with a linked Garmin account: it writes to their calendar.
13. Open a session from Ostatnie treningi. Tap `training-session-detail-edit`, change a Set and save: the detail shows the new Set. Delete it with `training-session-detail-delete` and `-delete-confirm`: the Weekly Volume drops.
14. The draft review needs a Workout Draft, which only a watch activity creates. Without one, say that you did not check it.
15. Remove the Planned Workouts with "Ten i następne", then the Template with the bin and "Tak, usuń".
