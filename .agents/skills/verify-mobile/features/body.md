# Ciało

## What exists

Ciało (`id="tab-body"`, `id="body-screen"`) reads `getBodyAndLabs` through the `bodyAndLabs` atom and switches two views with `id="body-view-weigh-ins"` and `id="body-view-lab-panels"`.

Waga i obwody (`id="body-weigh-ins"`):

| Card            | Ids                                                                                                                                        |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Weight Trend    | `body-weight-trend`, `body-weight-trend-kg`, `body-weekly-change`, `body-weight-latest`, `body-weight-chart` (from the second Weigh-in on) |
| Apple Health    | `body-apple-health`, button `body-apple-health-action`                                                                                     |
| Manual Weigh-in | `body-weigh-in-weight`, `body-weigh-in-save`, `body-weigh-in-status`                                                                       |
| Circumferences  | `body-whtr`, `body-us-navy`, `body-circumference-<site>` for waist, neck, hips, chest, arm, thigh, `body-circumferences-save`              |
| Body Profile    | `body-profile-height`, `body-profile-sex-male`, `body-profile-sex-female`, `body-profile-save`, `body-profile-status`                      |

Krew (`id="body-lab-panels"`) shows one card per Lab Panel (`id="body-lab-panel-<YYYY-MM-DD>"`) and one row per Lab Result (`id="lab-result-<day>-<biomarker>"`, with `-value` and `-standing`). The app cannot log a Lab Panel; seed one over the api (`POST /api/body/lab-panels`) or through an AI assistant.

Code: `apps/mobile/src/features/body/`, `apps/mobile/modules/apple-health/`, `packages/client-runtime/src/body/`.

## Drive

1. Open Ciało. A new user sees "Brak ważeń" and, under Obwody, only the hint to fill the body data.
2. Tap "Synchronizuj" (`body-apple-health-action`). On a fresh simulator the HealthKit sheet asks for Weight; allow it by coordinates (see "When the app lies" in the skill). The card then says "Apple Health nie ma ważeń z ostatniego roku." Tap it again: same answer, no second sheet, no red box.
3. Type a weight such as `82,7` and stop typing. "Zapisano." appears without a tap and the trend shows 82,7 kg. Correct it to `82,8`: `.dev/logs/api.log` shows a second POST, and the trend shows one Weigh-in at 82,8, not two.
4. Fill the height and tap the ♂ or ♀ icon in Dane ciała; it saves on its own. The hint under Obwody changes to asking for the waist and neck.
5. Fill waist and neck (and any control Circumference) and wait a moment. WHtR and US Navy show numbers.
6. Relaunch the app and open Ciało again: every value is still there.
7. Tap "Krew". Each Lab Result shows its value, the bar and a standing pill.
8. Check `.dev/logs/api.log`: every `/api/body` request answered 200.
