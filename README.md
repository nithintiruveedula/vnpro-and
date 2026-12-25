# VNmessenger

VNmessenger is a mobile-first chat and media web app with an Android APK wrapper. The Android app opens the live deployment at `https://vnmax.vercel.app`, so sign-in, chat, calls, music, and other server-backed features use the same services as the website.

The APK needs an internet connection. Its Android shell bridges the web app to Firebase Cloud Messaging, Android notification permissions, and a native foreground media service. Music playback has lock-screen controls and a persistent media notification; active Together sessions have a separate ongoing notification with playback controls.

Push delivery requires the Firebase Android config in the GitHub Actions secret `GOOGLE_SERVICES_JSON`. The backend must also have the Firebase service-account credential configured as `FCM_SERVICE_ACCOUNT` in Supabase; never commit either credential. Notification permission must be granted on Android 13 and later, and notification channels must remain enabled in Android settings. The app offers the system battery-optimization exemption prompt and a shortcut to its Android app settings; only the user can choose **Unrestricted** battery use, and OEM power managers may have separate controls.

Android foreground services can keep the app process available, but cannot override Android device policies or source restrictions: some manufacturers still limit background work, and YouTube playback is restricted by YouTube itself.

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
