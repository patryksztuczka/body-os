# Tabs

## What exists

After sign-in the app opens on five tabs over Gestalt haze backgrounds ([design-system.md](../../../../docs/product/design-system.md)). The floating island at the bottom switches them; the active tab writes out its label.

| Tab      | Tab button          | Screen                 | Haze   |
| -------- | ------------------- | ---------------------- | ------ |
| Dziś     | `id="tab-today"`    | `id="today-screen"`    | `dawn` |
| Analiza  | `id="tab-analysis"` | `id="analysis-screen"` | `mist` |
| Jedzenie | `id="tab-food"`     | `id="food-screen"`     | `glow` |
| Ciało    | `id="tab-body"`     | `id="body-screen"`     | `mist` |
| Trening  | `id="tab-training"` | `id="training-screen"` | `dusk` |

Dziś shows the last seven days (`id="today-day-<YYYY-MM-DD>"`), the day card (`id="today-hero"`, [today-and-analysis.md](today-and-analysis.md)), the check-in card of the selected day (`id="today-check-in"`, [check-in.md](check-in.md)) and a prompt to connect an AI assistant (`id="today-assistant-action"`, opens `/mcp` on the web app). Analiza and Ciało each switch two views with a glass control (`id="analysis-view-tag-correlations"`, `id="analysis-view-experiment"`, `id="body-view-weigh-ins"`, `id="body-view-lab-panels"`). Until data arrives every screen shows an empty state with dashes, never numbers. Dziś and Analiza are driven in [today-and-analysis.md](today-and-analysis.md).

The account orb in the top right (`id="account-open"`, on every tab but Jedzenie, whose day arrows sit there) opens the Konto sheet (`id="account-screen"`) with who is signed in and "Wyloguj się" (`id="sign-out"`).

Code: `apps/mobile/src/app/signed-in-tabs.tsx`, `apps/mobile/src/features/{today,analysis,nutrition,body,training,auth}/`, `apps/mobile/src/shared/ui/`.

## Drive

1. Sign in as the demo user (the launch steps in the skill). Dziś opens with "Dzień dobry" or "Dobry wieczór" and today selected in the strip.
2. Tap the first day in the strip. The day card's date changes to that day.
3. Tap each tab in turn. Its screen appears, the island writes out its label and the haze changes colour on Jedzenie and Trening. Screenshot each tab.
4. On Analiza tap "Eksperyment", on Ciało tap "Krew". The card below changes.
5. Tap the account orb. The Konto sheet names the demo user.
6. Relaunch the app. It opens on Dziś again: the session survived in the keychain.
7. Open the account orb and tap "Wyloguj się". The sign-in screen appears.
