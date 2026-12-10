# HourLog

Offline-first personal hourly activity tracker built with Expo, React Native, TypeScript, and Expo SQLite.

## Android package

- Package ID: `com.ankit.hourlog`

## Build from GitHub with your phone

1. Create an Expo account at https://expo.dev/signup.
2. From a phone browser, open https://expo.dev/accounts and create an access token.
3. In this GitHub repository, open **Settings > Secrets and variables > Actions > New repository secret**.
4. Name the secret `EXPO_TOKEN` and paste the Expo access token.
5. Open **Actions**, select **Build HourLog Android APK**, and choose **Run workflow**.
6. The workflow runs type checking and starts an EAS APK build.
7. Open the completed workflow or EAS build page, download the APK, and install it on Android.

You may be asked to create or accept an Android keystore the first time EAS builds the app.

EAS preview builds are internal installable APKs, but Expo build usage can be limited by your Expo account tier and build-credit status. The workflow will stop with a clear account/build limit error if your account cannot start or queue a build.

## Notification limitation

The standard Expo notification implementation supports hourly scheduling and Android quick-action buttons. Android inline `RemoteInput` replies are native-only and are not provided by this JavaScript notification category API. Text replies are available in the app.

For reliable manufacturer-independent inline notification replies, add a custom Expo native module/development build in a later stage. Schedule reliability can also be affected by battery optimization, exact-alarm permission, OEM background limits, app removal, or device restart.

## Features

- SQLite hourly timeline and editing
- Custom categories
- Hourly check-ins and test mode
- Statistics, heatmap, trends, and comparisons
- Gemini, Ollama, PocketPal, and OpenAI-compatible AI settings
- Secure API key storage
- Local AI chat history
- Daily summaries
- CSV and TXT sharing
