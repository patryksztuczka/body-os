# Daily check-in

## What exists

Dziś shows a check-in card for the Day selected in the strip (`id="today-check-in"`). Before anything is logged it says "Check-in dnia" and its button (`id="today-check-in-action"`) reads "Zacznij"; after a save it says "Check-in zapisany" with a summary such as "Energia 4/5 · Bolesność 2/5 · Tagi: 2" and the button reads "Edytuj". The button is disabled while the card loads.

The button opens the check-in sheet (`id="check-in-sheet"`), a page sheet over Dziś:

| Control                  | Selector                                                     |
| ------------------------ | ------------------------------------------------------------ |
| Tag pill                 | `id="check-in-tag-<tag>"`, such as `id="check-in-tag-sauna"` |
| Custom tag field and add | `id="check-in-custom-tag"`, `id="check-in-custom-tag-add"`   |
| Energy 1–5, Soreness 1–5 | `id="check-in-energy-<n>"`, `id="check-in-soreness-<n>"`     |
| Note, its counter        | `id="check-in-note"`, `id="check-in-note-count"`             |
| Save, close              | `id="check-in-save"`, `id="check-in-close"`                  |
| Failure after a save     | `id="check-in-failure"`                                      |

Tag pills and ratings report their state as `checked`. Tapping a picked tag or rating again clears it. Saving sends every field (`PUT /api/context/check-ins/<day>`), closes the sheet with a success haptic and refreshes the card and the tag list.

Code: `apps/mobile/src/features/context/`, `packages/client-runtime/src/context/`.

## Drive

1. Sign in as the demo user. On Dziś the check-in card reads "Zacznij" for today.
2. Tap `today-check-in-action`. The sheet opens with today's date.
3. Tap `check-in-tag-sauna` and `check-in-tag-alkohol`, then `check-in-tag-alkohol` again: only sauna stays checked.
4. Type a custom tag into `check-in-custom-tag` and tap `check-in-custom-tag-add`. It appears checked among the pills.
5. Tap `check-in-energy-4` and `check-in-soreness-2`, type a note into `check-in-note`. Screenshot the sheet.
6. Tap `check-in-save`. The sheet closes and the card reads "Check-in zapisany" with the summary. `.dev/logs/api.log` shows the `PUT`.
7. Relaunch the app. The card still reads "Check-in zapisany": the save reached the api, not only the atom.
8. Tap "Edytuj". The sheet opens with the same tags, ratings and note picked. The custom tag is now offered for every day.
9. Pick another day in the strip. Its card reads "Zacznij".
