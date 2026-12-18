# Mobile app

`apps/mobile` is a native Expo app that talks to the same api as the web app (root ADR 0009). It signs in with email and password and opens on five tabs, Dziś, Analiza, Jedzenie, Ciało and Trening. Dziś shows Diagnostics' Daily Cockpit for the Day picked in the strip, the check-in and the Adherence of running Experiments. Analiza shows the Tag Correlations and runs Experiments. Jedzenie shows Nutrition's Food Day for a Day picked with arrows, opens a Meal and edits or deletes a Food Entry, and closes and reopens the Day. Ciało shows Body's Weigh-ins, Circumferences and Lab Panels and syncs the scale from Apple Health. Trening shows the recovery signal from the Daily Cockpit, a calendar of Planned Workouts, the Templates, the Exercise Catalog, a logger for Strength Sessions, the Weekly Volume and the sync with the watch. iOS is the platform we run day to day; Android builds from the same code.

## Set up once

- Xcode with an iOS simulator runtime. `xcrun simctl list devices available` should list an iPhone.
- CocoaPods. `expo run:ios` runs `pod install` and tries to install CocoaPods itself when `pod` is missing. If that fails, install it yourself (`brew install cocoapods`, or `gem install cocoapods` into a Ruby of your own) and make sure `pod` is on your `PATH`.
- For Android, Android Studio with an emulator and `ANDROID_HOME` set.

## Run it against your dev stack

Start `pnpm dev` first. Then, in a second terminal:

```sh
pnpm dev:mobile                                # builds the development variant and opens it in the default iOS simulator
pnpm dev:mobile -- --device "iPhone 17"        # pick the simulator; arguments after -- go to expo run:ios
```

The command needs the dev stack of this checkout to be ready. It sets `APP_VARIANT=development` and points `EXPO_PUBLIC_API_URL` at the web URL `pnpm dev` printed, where Vite forwards `/api` to the api, the same way the web app reaches it. Metro runs on a port derived from the checkout path like the other dev ports; `DEV_METRO_PORT` overrides it.

The first run generates `apps/mobile/ios` (Git ignores it), installs the pods and compiles the app, which takes several minutes. Later runs reuse the build and only start Metro. A change under `apps/mobile/src` or in a workspace package reloads in the simulator. A new native dependency or a change to `app.config.ts` needs a new native build: run `APP_VARIANT=development pnpm --filter @body-os/mobile exec expo prebuild --clean` and then `pnpm dev:mobile` again. Without `APP_VARIANT` the generated project gets the production bundle id.

Sign in as `demo@example.com` / `demo12345` after `pnpm dev:doctor` has created that user.

On the Android emulator `localhost` is the emulator itself. Run the app with the host machine's address instead:

```sh
cd apps/mobile
APP_VARIANT=development EXPO_PUBLIC_API_URL=http://10.0.2.2:<web port> pnpm exec expo run:android
```

## Variants

`APP_VARIANT` picks one of three builds, which can sit side by side on one device:

| `APP_VARIANT`           | Name               | Bundle id and package               | URL scheme        |
| ----------------------- | ------------------ | ----------------------------------- | ----------------- |
| `development`           | `BodyOS (dev)`     | `com.patryksztuczka.bodyos.dev`     | `body-os-dev`     |
| `preview`               | `BodyOS (preview)` | `com.patryksztuczka.bodyos.preview` | `body-os-preview` |
| `production` (or unset) | `BodyOS`           | `com.patryksztuczka.bodyos`         | `body-os`         |

`app.config.ts` holds the table. The api trusts all three schemes as origins (`packages/auth/src/better-auth.ts`), so a new variant needs its scheme added there too.

`EXPO_PUBLIC_API_URL` is the api origin the app talks to, such as the deployed app's URL. Expo builds it into the app config, so set it before you start Metro or a build. The app stops at launch with a message naming the variable when it is missing.

## Styling

Screens use Tailwind classes in `className`, which Uniwind turns into React Native styles when Metro bundles the app. The colours and radii come from `packages/ui/src/styles/tokens.css`, the same file the web app imports, so `bg-primary` or `text-muted-foreground` is the same colour on both. `apps/mobile/global.css` imports Tailwind, Uniwind and those tokens. Change a token in `tokens.css` and both apps follow; restart Metro with `--clear` if the simulator keeps the old value.

`apps/mobile/uniwind-types.d.ts` adds `className` to the React Native types. `pnpm install` generates it and Metro rewrites it on start; Git ignores it.

The mobile app is light only. The dark values in `tokens.css` sit under the web's `.dark` class, which Uniwind does not treat as its dark theme.

### Gestalt

The signed-in screens follow the Gestalt design system ([design-system.md](../product/design-system.md)). Its colour tokens (`--ink-*`, `--surface-*`, `--tint-*`, `--status-*`) live in `apps/mobile/global.css` and become classes such as `text-ink-primary` or `bg-surface-card`. `src/shared/ui/palette.ts` repeats the few colours that SVG drawings need, and a test keeps it equal to `global.css`.

- **Fonts.** `Newsreader` and `Geist` come from `@expo-google-fonts`, one file per weight, loaded by `expo-font` in `src/app/fonts.ts` before the splash screen hides. Use `font-serif`, `font-serif-medium`, `font-sans`, `font-sans-medium` or `font-sans-semibold`, never `font-medium` with a custom family: Android picks a custom font by file, not by weight. A new weight is a new import in `fonts.ts` and a new `--font-*` line in `global.css`.
- **Text.** `Typography` in `src/shared/ui/typography.tsx` gives the type scale (`display`, `title`, `body`, `label`, `caption`). Pass `numeric` for every measured value (`54 ms`, `82,4 kg`) so its digits are tabular.
- **Haze.** `HazeBackground` draws the `dawn`, `mist`, `glow` and `dusk` skies with React Native's own `backgroundImage` gradients, a top vignette and the grain in `assets/haze-grain.png`. Dziś sits on `dawn`, Analiza and Ciało on `mist`, Jedzenie and its Meal and Food Entry screens on `glow`, Trening on `dusk` (`src/app/signed-in-tabs.tsx`). A screen can ask its frame to fade toward another sky with `useHazeShift` (`src/shared/ui/haze-shift.tsx`): Dziś fades toward `mist` while the selected Day's severity is `watch` or `alert`.
- **Glass.** Floating controls on the haze (the tab island, the segmented control, the day strip, the account orb, Jedzenie's round buttons) blur what is behind them with `expo-blur`.
- **Components.** `Card`, `HeroCard`, `Tile`, `PrimaryButton`, `QuietButton`, `GlassSegmentedControl`, `DayStrip`, `ActionPromptCard` and `FloatingIslandTabBar` live in `src/shared/ui/`, where every feature may import them.

`expo-blur`, `expo-font`, `expo-haptics` and `react-native-svg` are native modules. A checkout that built the app before they arrived needs `APP_VARIANT=development pnpm --filter @body-os/mobile exec expo prebuild --clean` and a new `pnpm dev:mobile`.

## Apple Health

The Ciało tab reads the scale's Weigh-ins from Apple Health and sends them to Body through `logBodyMeasurement`, which keys a Weigh-in by its time (Body ADR 0002), so a second sync stores nothing twice. Body itself never reads Apple Health (CONTEXT-MAP.md).

HealthKit is reached through a local Expo module, `apps/mobile/modules/apple-health`, which Expo autolinks from `modules/`. It has two functions: `isAvailable()` and `readBodyMass(since)`, which asks once for read access to `HKQuantityTypeIdentifierBodyMass` and returns the samples since an ISO timestamp in kilograms. `app.config.ts` adds the HealthKit entitlement and `NSHealthShareUsageDescription`. A change under `modules/` is native: run `expo prebuild --clean` and a new `pnpm dev:mobile`.

The screens never import the module. `src/runtime.ts` builds `AppleHealthNativeLayer` from `requireOptionalNativeModule` and seeds the `appleHealthLayer` atom with it; `SessionAtoms` passes it on. A build without the module, or a device where `HKHealthStore.isHealthDataAvailable()` is false, gets a layer that answers `AppleHealthUnavailableError`, and the card says so in Polish instead of crashing. The iOS simulator does have HealthKit: the first sync shows the permission sheet, and with no samples in the simulator's Health app the card says there is nothing to sync. Tests seed `appleHealthLayer` with a stub layer.

## Tests

`pnpm --filter @body-os/mobile test` renders components in jsdom through `react-native-web`: `apps/mobile/vite.config.ts` points `react-native` at it, so a test taps a control by its `testID` the way agent-device does, without mocking a module. `src/test/render.tsx` wraps a screen in a phone-sized safe area. Expo modules that only work on a device stay out of the screens under test: `src/app/app.tsx` loads the fonts and provides the device haptics (`src/app/haptics.ts`) through `HapticsProvider`, and the tests never reach it. A screen calls `useHaptics()`; outside the provider it is silent, and a test passes its own to check that a tap was felt. `src/test/render.tsx` has `renderSignedIn`, which seeds `clientLayer` with stub clients from `src/test/clients.ts`.

## Accessibility and test ids

Agents drive the app through the accessibility tree, the same one VoiceOver reads. A control that is missing from that tree cannot be found by a selector, and the agent has to tap by coordinates. So every control in `apps/mobile/src` carries:

| Element                                     | Needs                                                  |
| ------------------------------------------- | ------------------------------------------------------ |
| `Pressable` and the `Touchable*` components | `testID` and `accessibilityRole` (`button`, `link`, …) |
| `TextInput` and `Switch`                    | `testID` and `accessibilityLabel`                      |
| `Button`                                    | `testID`; its `title` already names it                 |

The lint rule `@body-os/frontend/accessible-controls` enforces the table. It skips an element with a spread prop, because it cannot see what the spread holds.

- Name a `testID` after what the control does, in kebab case with the screen first: `sign-in-submit`, `sign-in-email`, `sign-out`. A row in a list adds what makes it unique, such as `measurement-remove-${measurement.id}`. Tests, the `verify-mobile` skill and agent-device scripts select by these ids, so renaming one is a breaking change for them.
- An `accessibilityLabel` reuses the message from `m` that the screen shows next to the control, so it changes language with the screen. A visible label next to an input is not linked to it, so the input still needs its own.
- A `Pressable` whose children are only `Text` takes its name from that text. Give it an `accessibilityLabel` when the visible text alone is not enough, such as "Remove" on every row of a list, where the label says which row.
- State a screen reader should hear goes in `accessibilityState`, such as `{ checked }` on a checkbox.

## Drive it with agent-device

[agent-device](https://github.com/callstackincubator/agent-device) (a devDependency, run with `pnpm -s device`) drives the iOS simulator and the Android emulator through the accessibility tree: it opens the app, lists the controls with refs, taps, types, and saves screenshots and recordings. The `verify-mobile` skill uses it to check a change in the running app. You need nothing in the app for it.

```sh
METRO="$(node -p 'require("./.dev/state.json").ports.metro')"
LAUNCH="exp+body-os://?__expo_url=http%3A%2F%2Flocalhost%3A$METRO&__expo_disable_fab=1&__expo_disable_onboarding=1"

pnpm -s device open com.patryksztuczka.bodyos.dev --platform ios --device "iPhone 18 Pro" --metro-port "$METRO" --launch-url "$LAUNCH" --relaunch
pnpm -s device fill 'id="sign-in-email"' "demo@example.com" --settle
pnpm -s device screenshot "$PWD/.scratch/evidence/sign-in.png"
pnpm -s device close
```

Use the simulator `pnpm dev:mobile` opened the app on. `--launch-url` is the link `expo run:ios` opens the development build with. Without it agent-device builds its own link, and the development client then shows its floating menu button over the top right corner, where it swallows taps on the account orb. `pnpm -s device help` prints the guide for the installed version, and `pnpm -s device help react-native` covers Metro, red boxes and React DevTools.

## How the session works

The better-auth Expo plugin keeps the session cookie in the iOS keychain or the Android keystore through `expo-secure-store`. The screens read their data from the shared atoms in `packages/client-runtime` (root ADR 0010). `apps/mobile/src/runtime.ts` seeds them with the clients over a `fetch` that sends that cookie in a `cookie` header, so the api checks it the same way it checks the browser's cookie. The signed-in screens keep their atoms in their own registry (`apps/mobile/src/app/session-atoms.tsx`), one per User, so leaving them interrupts what is still running. When the api answers 401 to any call, the client reports it, the app drops the session and shows the sign-in screen with a note that the session expired. Signing out replaces that registry, and the cached data goes with it.

## Builds and updates with EAS

`apps/mobile/eas.json` has one build profile per variant. `development` builds a development client, `preview` an internal build, and `production` a store build whose build number EAS raises on every build.

The app is the EAS project `@patsztuczka/body-os`. Its id is `EAS_PROJECT_ID` in `app.config.ts`, which also sets `owner` and `updates.url`; `app.config.ts` is code, so `eas init` and `eas update:configure` print these values instead of writing them. Each build profile reads the EAS environment of the same name, and `EXPO_PUBLIC_API_URL` is set in `preview` and `production` to the deployed api, `https://body-os.lastlab.win`. `npx eas-cli env:list production` shows the values.

A `production` build goes to TestFlight, where the owner installs it as an internal tester, without Beta App Review:

```sh
cd apps/mobile
npx eas-cli build --profile production --platform ios --auto-submit
```

The first build asks for the Apple ID, then creates the distribution certificate and the provisioning profile and keeps them on EAS. The first submit creates the app in App Store Connect. A TestFlight build expires 90 days after upload, and an update does not move that date.

`expo-updates` ships JavaScript changes without a store release. The runtime version is a fingerprint of everything native: dependencies with native code, config plugins and the app config. `npx eas-cli update --channel production --environment production` reaches every installed build whose fingerprint matches the update. A change that alters the fingerprint, such as a new native module, a different `EXPO_PUBLIC_API_URL` or a new icon, needs a new build first; `pnpm exec expo-updates fingerprint:generate` prints the current one.

After `CI` passes on `master`, `.github/workflows/mobile-release.yml` publishes the update or starts the build on its own ([CI](ci.md)). It reads `EXPO_TOKEN` from 1Password, so the repository keeps one secret, `OP_SERVICE_ACCOUNT_TOKEN`:

1. In 1Password, a vault `BodyOS` holds an API Credential item `EXPO_TOKEN` whose `credential` field is an Expo access token of `patsztuczka` (expo.dev, Account settings, Access tokens).
2. A 1Password service account has read access to that vault only.
3. Its token is the repository secret: `gh secret set OP_SERVICE_ACCOUNT_TOKEN`.

The builds from CI use the credentials the first interactive build stored on EAS: the distribution certificate, the provisioning profile and the App Store Connect API key.

## Icons

The icon, the splash and the web favicon come from the Paper file _Body OS · Design System & iPhone_, page "Eksport · ikony i splash", exported at 1x. A new mark means a new export of every file below.

- `assets/icon.png`: the mark on the Dawn haze, 1024 px, square and opaque. iOS refuses transparent icons and rounds the corners itself.
- `assets/adaptive-icon.png`: the white mark alone on a transparent ground, inside Android's safe zone. It is also the monochrome icon. `assets/adaptive-icon-background.png` is the haze behind it.
- `assets/splash.png`: the full launch screen on iOS, 1290×2796, the haze with the mark in the middle, drawn edge to edge with `enableFullScreenImage_legacy`.
- `assets/splash-icon.png`: the white mark alone, which Android's launch screen draws on the haze colour `#6E82C8`.

`src/app/app.tsx` hides the splash, with a short fade on iOS, once the fonts and the session have loaded and the first screen has laid out, so the haze of the splash runs straight into the haze of the first screen.
