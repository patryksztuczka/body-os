# Trening

## What exists

Trening (`id="tab-training"`, on the `dusk` haze) opens on `id="training-screen"`:

- **Recovery signal**: a glass banner from `GET /api/diagnostics/cockpit`. Its id carries the tone: `training-recovery-quiet` when the watch has no data for today, `training-recovery-ok`, or `training-recovery-watch` / `training-recovery-alert` with "Utrzymaj ciężar, zrób o 25–30% mniej serii roboczych." and the lead Finding's recommendation.
- **Templates** (`id="training-templates"`): "Nowy szablon" (`id="training-template-new"`), one row per Template with "Usuń" (`id="training-template-remove-<id>"`, then `id="training-template-remove-confirm-<id>"`) and "Start" (`id="training-template-start-<id>"`), and "Trening bez szablonu" (`id="training-ad-hoc-start"`).
- **Weekly Volume** (`id="training-volume"`, one `id="training-volume-<muscleGroup>"` row each) and **Ostatnie treningi** (`id="training-recent"`).

The template sheet (`id="training-template-sheet"`) has the name (`id="training-template-name"`), the picked Exercises with `−`/`+` for target Sets, "Zapisz szablon" (`id="training-template-save"`) and the Exercise Catalog below it; each catalog row is a checkbox labelled with the Exercise's name.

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
2. Tap `training-template-new`, type a name, pick two Exercises from the catalog (scroll; select by `label="<name>"`), tap `training-template-save`. The row appears with "Ćwiczenia: 2 · Serie: 6".
3. Tap "Start". Fill Load and reps of Set 1, tap its tile: it turns into a check on `tint-primary`. The number pad hides behind its "Done" key (`press 'role="button" label="Done"'`).
4. Open Set 2's RIR chip, pick 1, confirm the Set. Confirm one Set of the second Exercise.
5. Tap `training-session-finish`. "Trening zapisany" appears and the Weekly Volume counts the Working Sets, half a set for each secondary Muscle Group. `.dev/logs/api.log` shows `POST /api/training/strength-sessions` and a new `GET /api/training/load`.
6. Relaunch. The Weekly Volume and Ostatnie treningi still show the session.
7. Start the Template again: each Exercise reads "Poprzednio <day>: …" and the fields show those values as placeholders. Discard with two taps on `training-session-discard`.
8. Start the Template, confirm a Set and relaunch: the session is still open with that Set confirmed.
9. Stop the api, tap `training-session-finish`: "Trening zapisany na telefonie" appears. Start the api again: within about a minute `.dev/logs/api.log` shows one `POST /api/training/strength-sessions`.
10. Remove the Template with "Usuń" and "Tak, usuń".
