# ASG Notes

Native Expo / React Native build of the ASG Notes app: notes, folders, tasks, templates,
history, AI panel, reminders, export. Local-first: the account and all data live on the
device (AsyncStorage / SecureStore). Supabase sync and Gemini are optional, configured in
Settings; without them the app works fully offline.

Built from the source archive supplied on Dec 24, 2026. Source is unchanged except:

- `app.json`: app identity only (name, slug, Android package `com.asg.notesapp`, icons).
  The package moved off `com.asg.notes` because a build under that id collided with an app already
  on the phone, and Android refused it as an update to a differently signed app.
- `expo-font` declared explicitly (it was imported by `App.tsx` but missing from package.json)
- `react-native-reanimated` removed (never imported anywhere in `src/` or `App.tsx`)
- two runtime bug fixes, no visual or feature change:
  - `src/screens/AuthScreen.tsx`: the language toggle called `useApp()` inside an `onPress`
    handler, which throws; it now uses the `setLanguage` already in scope
  - `App.tsx`: the stack's `initialRouteName` is read only at mount, so signing up or signing
    in left the user sitting on the auth screen until an app restart. The app now follows the
    session (tabs after sign-in, auth after sign-out).

## Build

`.github/workflows/notes-apk.yml` (workflow_dispatch) installs dependencies, runs
`expo prebuild`, builds `:app:assembleRelease` for `arm64-v8a`, signs the APK and publishes
it as a GitHub release asset.
