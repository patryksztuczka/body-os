# frontend

Oxlint JS plugin with four rules for the client apps.

## feature-boundaries

`@body-os/frontend/feature-boundaries`, on for `apps/web` and `apps/mobile`, keeps a client app's imports pointing one way, so a feature can be changed or deleted without touching the others.

```
apps/web/src/
  shared/      may import: shared, packages, libraries
  features/    may import: shared, its own files, another feature's index.ts
  app/         may import: features (through their index.ts), shared
  main.tsx and test/ sit outside the layers; they still reach a feature through its index.ts
  runtime.ts is the composition root: it may import a feature's adapters (api/*-client.ts) directly
```

| Flags                                                                                                                 | Message id |
| --------------------------------------------------------------------------------------------------------------------- | ---------- |
| an import that points up the order `shared → features → app` (shared importing a feature, a feature importing `app/`) | `upward`   |
| an import of a file inside another feature, from anywhere outside it (another feature, `app/`, `main.tsx`)            | `feature`  |

Each feature exports what others may use from `features/<name>/index.ts`. Everything else in the folder is private. If two features need the same thing, it moves down to `shared/` or into `packages/ui`.

Options (defaults match this starter): `featuresRoot` (`apps/web/src/features`), `layers`, bottom to top (`apps/web/src/shared`, `apps/web/src/features`, `apps/web/src/app`), and `roots`, the composition roots that wire adapters into the runtime (`apps/web/src/runtime.ts`). Only relative specifiers are checked; package imports such as `@body-os/ui/...` are never flagged.

This is the frontend counterpart of `@body-os/effect/module-boundaries`, which fences bounded contexts in `apps/api`. It is a separate rule because a feature's subfolders (`api/`, `components/`, `forms/`) are layers of one feature, not modules with their own index.

## accessible-controls

`@body-os/frontend/accessible-controls`, on for `apps/mobile/src`, makes every React Native control findable in the accessibility tree, where agent-device and VoiceOver look for it. The table of what each element needs and how to name a `testID` is in [docs/operations/mobile.md](../../../../docs/operations/mobile.md#accessibility-and-test-ids).

| Flags                                                                                | Message id |
| ------------------------------------------------------------------------------------ | ---------- |
| a `Pressable`, `Touchable*`, `TextInput`, `Switch` or `Button` without `testID`      | `testID`   |
| a `Pressable` or `Touchable*` without `accessibilityRole` or `role`                  | `role`     |
| a `TextInput` or `Switch` without `accessibilityLabel`, `aria-label` or a labelledby | `label`    |

Only elements imported from `react-native` are checked, by name, alias or namespace (`RN.Pressable`). An element with a spread prop is skipped, because the spread may carry the props.

## hermes-array-methods

`@body-os/frontend/hermes-array-methods`, on for `apps/mobile` and the packages it bundles (`client-runtime`, `domain`, `ui`), refuses `.toSorted()`, `.toReversed()` and `.toSpliced()`. Hermes, the engine the iPhone app runs on, does not have them, so a screen that calls one fails with `undefined is not a function` in the simulator while its jsdom test passes.

| Flags                                                        | Message id |
| ------------------------------------------------------------ | ---------- |
| a call of `.toSorted`, `.toReversed` or `.toSpliced` by name | `missing`  |

The rule matches the method name, not the receiver's type, so it also flags a method of that name on something that is not an array; rename that method.

## sheet-modal

`@body-os/frontend/sheet-modal`, on for `apps/mobile/src`, refuses importing `Modal` from `react-native` outside `apps/mobile/src/shared/ui/sheet-modal.tsx`. Every mobile sheet goes through `SheetModal`, which presents as a native iOS `pageSheet` with `animationType="slide"` and `allowSwipeDismissal`.

| Flags                                                                 | Message id |
| --------------------------------------------------------------------- | ---------- |
| importing `Modal` from `react-native`, or `<RN.Modal>` on a namespace | `rawModal` |
