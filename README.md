# VNmessenger

VNmessenger is a mobile-first chat and media web app with an Android APK wrapper. The Android app opens the live deployment at `https://vnmax.vercel.app`, so sign-in, chat, calls, music, and other server-backed features use the same services as the website.

The APK needs an internet connection. The attached web bundle does not include the separate Capacitor native plugins, so native FCM push registration and background music controls are not part of this WebView build.

## Build the Android APK

Pushes that change Android project files build a debug APK in GitHub Actions. Download `VNmessenger-debug` from the workflow run's **Artifacts** section.

The current installable APK is also checked in at `apk/VNmessenger.apk`.

To build locally, install JDK 17, Gradle 8.9, and Android SDK Platform 35, then run:

```sh
gradle assembleDebug
```

The APK is written to `app/build/outputs/apk/debug/app-debug.apk`. To point the app at another deployment, pass `-PappStartUrl=https://your-app.example` to Gradle.

## Web deployment

The repository root contains the Vercel web app and its `/api` functions. Deploy the repository root to Vercel to host the website and backend.
