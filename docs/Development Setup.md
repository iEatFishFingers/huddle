# Development Setup

Back to [[Home]] · see also [[Testing]], [[Troubleshooting]]

## Why a development build
The music player and library run in **Expo Go** and on the web, with no build ([[Expo Go and Web]]). Only **listen together** uses native modules: Bluetooth (`expo-ble-kit`) and raw TCP for the [[Host Server]] (`react-native-tcp-socket`). Expo Go can't run those, so to host or join a session each phone needs a **development build** of Huddle.

To just try the player: `npx expo start`, scan the QR code with Expo Go, and sign in to your Navidrome server.

Builds run in the cloud with **EAS**, so no Xcode or Android Studio is needed. That's important here, because development is on Windows.

## One-time: install a build on each phone
```bash
npx eas-cli@latest login
npx eas-cli@latest build --profile development --platform android   # APK
npx eas-cli@latest device:create                                    # register an iPhone
npx eas-cli@latest build --profile development --platform ios       # paid Apple Developer account
```
- **iPhone:** turn on *Developer Mode* (Settings → Privacy & Security).
- **Install:** open the build page on the phone and tap Install. For Android, you can instead scan its QR code with the camera app.
- Profiles are in `eas.json`. `development` is an internal-distribution dev client, and an APK on Android.

## When to rebuild
| Change | Rebuild? |
| --- | --- |
| JS/TS code: screens, sync, queue | **No**, it reloads live |
| A new library with native code | **Yes** |
| `app.json`: permissions, plugins, icons | **Yes** |

If a phone shows `Cannot find native module …`, it's running an old build. See [[Troubleshooting]].

## Daily loop
```bash
npx expo start --dev-client
```
1. Open Huddle on each phone and connect to `http://<PC LAN IP>:8081` with **Enter URL manually**. The Android dev client's QR scanner can hang while "downloading barcode UI".
2. The phones and PC must share a Wi-Fi network (not a guest network).
3. Host on one phone and join from the other ([[Discovery]]).

## Scripts
| Script | Does |
| --- | --- |
| `npm start` | `expo start` |
| `npm run check` | typecheck + lint + tests ([[Testing]]) |
| `npm run build:dev:android` / `build:dev:ios` | EAS development builds |

## Config worth knowing
- **Permissions are kept minimal.** No microphone (the app never records): `expo-audio` is configured with `microphonePermission: false` and `recordAudioAndroid: false`, and `RECORD_AUDIO` is in `blockedPermissions`. The storage permissions in the final manifest come from `expo-file-system` and only apply to Android 12 and older.
- `app.json` → `expo-build-properties` sets Android `usesCleartextTraffic: true`. Joiners use plain `ws://` and `http://` to the host's LAN IP.
- `app.json` → `expo-ble-kit` sets the Bluetooth permission text, Android `advertise: true` and `neverForLocation: true`.
- iOS: `NSLocalNetworkUsageDescription` and `NSAllowsLocalNetworking` for LAN access.
- Use `npx expo install <pkg>`, not `npm install`, so versions match SDK 58.
