# Home

## What exists

After sign-in the app shows the Home screen (`testID="home-screen"`): the app name, who is signed in and a note that the daily overview comes later. "Wyloguj się" (sign out) sits in the header (`id="sign-out"`).

Code: `apps/mobile/src/features/home/`, `apps/mobile/src/features/auth/`.

## Drive

1. Sign in as the demo user (the launch steps in the skill). Home names the demo user.
2. Relaunch the app. It opens on Home again: the session survived in the keychain.
3. Tap "Wyloguj się". The sign-in screen appears.
