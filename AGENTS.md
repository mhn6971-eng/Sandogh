This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Before you start

- The user is not technical and speaks Persian: answer in short, simple Persian.
- Read `MASTER-PROMPT.md` first. It holds the financial rules, access rules, screens and the things the user rejected. The user's Excel file is the reference for every number.

## After every new version (standing user instruction)

1. Update `MASTER-PROMPT.md` (rules, screens, date at the top) and add a dated section to `CHANGELOG.md`.
2. Update the folder «Sandogh-App-Archive» in the user's Google Drive (find it by name; never write its link or ID in this public repository). It has three subfolders and each holds only the current version:
   - `۱- پرامپت برنامه`: one Google Doc made from `MASTER-PROMPT.md`. Convert the Markdown to right-to-left HTML and update the same document in place.
   - `۲- نسخهٔ برنامه`: one zip named `sandogh-<Jalali date>.zip`. Build it with `scripts/pack-release.sh`, upload it, check it, then move the previous zip to the trash.
   - `۳- راهنما و لینک‌ها`: the links document and tutorial videos. Change it only when a link or guide changes.
3. Never touch other files in the user's Drive, especially the folder «sandogh-Exel» with the accountant's Excel files.
4. Never upload fund data (backups, Excel files, receipts, member names) to this folder while it is shared by link.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md
