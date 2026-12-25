package com.vnmessenger.app;

import android.Manifest;
import android.app.Activity;
import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.app.ActivityManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.PowerManager;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import androidx.core.app.NotificationManagerCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import com.google.firebase.messaging.FirebaseMessaging;

import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

public final class MainActivity extends Activity {
    private static final int REQUEST_NOTIFICATION_PERMISSION = 3;
    private static final int REQUEST_MEDIA_PERMISSIONS = 1;
    private static final int REQUEST_FILE_CHOOSER = 2;
    private static final String PREFERENCES = "vn_android";
    private static final String PREF_LAUNCH_URL = "launch_url";
    private static final String PREF_MEDIA_ACTION = "media_action";
    private static final String PREF_NOTIFICATION_PROMPTED = "notification_prompted";
    private static final String PREF_MEDIA_PERMISSION_REQUESTED = "media_permission_requested";
    private static final Uri APP_URL = Uri.parse(BuildConfig.APP_START_URL);

    private static volatile boolean inForeground;
    private static volatile MainActivity visibleActivity;
    private WebView webView;
    private ValueCallback<Uri[]> fileChooserCallback;
    private final List<PermissionRequest> pendingWebPermissionRequests = new ArrayList<>();
    private Set<String> requestedMediaPermissions = Collections.emptySet();
    private boolean mediaPermissionRequestInProgress;
    private String pendingNotificationCallbackId;
    private boolean documentStartScriptSupported;
    private boolean pageLoaded;
    private String nativeBridgeScript;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        saveIntentData(getIntent());
        getWindow().setStatusBarColor(Color.rgb(8, 19, 31));
        getWindow().setNavigationBarColor(Color.rgb(8, 19, 31));

        VNFirebaseMessagingService.ensureChannels(this);
        nativeBridgeScript = readNativeBridgeScript();
        webView = new WebView(this);
        webView.setBackgroundColor(Color.rgb(8, 19, 31));
        webView.addJavascriptInterface(new NativeBridge(), "VNAndroid");
        setContentView(webView);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            settings.setSafeBrowsingEnabled(true);
        }
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true);
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);

        if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            WebViewCompat.addDocumentStartJavaScript(
                    webView,
                    nativeBridgeScript,
                    Collections.singleton(appOriginRule()));
            documentStartScriptSupported = true;
        }

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
                Uri pageUri = Uri.parse(url);
                if (!isAppOrigin(pageUri)) {
                    view.stopLoading();
                    openExternalScheme(pageUri);
                    return;
                }
                if (!documentStartScriptSupported) {
                    view.evaluateJavascript(nativeBridgeScript, null);
                }
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                pageLoaded = true;
                dispatchPendingActions();
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return openExternalScheme(request.getUrl());
            }

            @Override
            public void onReceivedError(
                    WebView view,
                    WebResourceRequest request,
                    WebResourceError error) {
                if (request.isForMainFrame()) {
                    Toast.makeText(MainActivity.this, "Unable to load VNmessenger. Check your connection.", Toast.LENGTH_LONG).show();
                }
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(PermissionRequest request) {
                requestMediaPermission(request);
            }

            @Override
            public void onPermissionRequestCanceled(PermissionRequest request) {
                pendingWebPermissionRequests.remove(request);
            }

            @Override
            public boolean onShowFileChooser(
                    WebView view,
                    ValueCallback<Uri[]> callback,
                    FileChooserParams params) {
                if (fileChooserCallback != null) {
                    fileChooserCallback.onReceiveValue(null);
                }
                fileChooserCallback = callback;
                try {
                    startActivityForResult(params.createIntent(), REQUEST_FILE_CHOOSER);
                    return true;
                } catch (ActivityNotFoundException exception) {
                    fileChooserCallback = null;
                    callback.onReceiveValue(null);
                    Toast.makeText(MainActivity.this, "No file picker is available.", Toast.LENGTH_SHORT).show();
                    return false;
                }
            }
        });

        webView.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(
                    String url,
                    String userAgent,
                    String contentDisposition,
                    String mimeType,
                    long contentLength) {
                DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url));
                request.setMimeType(mimeType);
                String cookie = CookieManager.getInstance().getCookie(url);
                if (cookie != null) {
                    request.addRequestHeader("Cookie", cookie);
                }
                request.addRequestHeader("User-Agent", userAgent);
                request.setNotificationVisibility(
                        DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                request.setDestinationInExternalFilesDir(
                        MainActivity.this,
                        Environment.DIRECTORY_DOWNLOADS,
                        android.webkit.URLUtil.guessFileName(url, contentDisposition, mimeType));
                DownloadManager manager = (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
                if (manager != null) {
                    manager.enqueue(request);
                } else {
                    Toast.makeText(MainActivity.this, "Downloads are unavailable on this device.", Toast.LENGTH_SHORT).show();
                }
            }
        });

        if (savedInstanceState == null || webView.restoreState(savedInstanceState) == null) {
            webView.loadUrl(BuildConfig.APP_START_URL);
        }
    }

    private String appOriginRule() {
        StringBuilder rule = new StringBuilder(APP_URL.getScheme())
                .append("://")
                .append(APP_URL.getHost());
        if (APP_URL.getPort() != -1) {
            rule.append(':').append(APP_URL.getPort());
        }
        return rule.toString();
    }

    private String readNativeBridgeScript() {
        StringBuilder script = new StringBuilder();
        try (java.io.BufferedReader reader = new java.io.BufferedReader(
                new java.io.InputStreamReader(getAssets().open("native-bridge.js"), java.nio.charset.StandardCharsets.UTF_8))) {
            String line;
            while ((line = reader.readLine()) != null) {
                script.append(line).append('\n');
            }
        } catch (java.io.IOException exception) {
            throw new IllegalStateException("The Android bridge script is missing.", exception);
        }
        return script.toString();
    }

    private boolean openExternalScheme(Uri uri) {
        String scheme = uri.getScheme();
        if (isAppOrigin(uri)) {
            return false;
        }

        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (ActivityNotFoundException exception) {
            Toast.makeText(this, "No app can open this link.", Toast.LENGTH_SHORT).show();
        }
        return true;
    }

    private void requestNotificationPermission(String callbackId) {
        if (Build.VERSION.SDK_INT >= 33
                && checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) {
            android.content.SharedPreferences preferences =
                    getSharedPreferences(PREFERENCES, MODE_PRIVATE);
            if (preferences.getBoolean(PREF_NOTIFICATION_PROMPTED, false)
                    && !shouldShowRequestPermissionRationale(
                    android.Manifest.permission.POST_NOTIFICATIONS)) {
                openNotificationSettings();
                completeBridgeCall(callbackId, true, notificationStatus());
                return;
            }
            preferences.edit().putBoolean(PREF_NOTIFICATION_PROMPTED, true).apply();
            pendingNotificationCallbackId = callbackId;
            requestPermissions(
                    new String[]{android.Manifest.permission.POST_NOTIFICATIONS},
                    REQUEST_NOTIFICATION_PERMISSION);
            return;
        }
        if (Build.VERSION.SDK_INT < 33 && !NotificationManagerCompat.from(this).areNotificationsEnabled()) {
            openNotificationSettings();
        }
        completeBridgeCall(callbackId, true, notificationStatus());
    }

    private JSONObject notificationStatus() {
        JSONObject result = new JSONObject();
        NotificationManager manager =
                (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        boolean enabled = NotificationManagerCompat.from(this).areNotificationsEnabled();
        boolean messagesEnabled = enabled;
        boolean callsEnabled = enabled;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && manager != null) {
            NotificationChannel messages = manager.getNotificationChannel("messages");
            NotificationChannel calls = manager.getNotificationChannel("calls");
            messagesEnabled &= messages != null
                    && messages.getImportance() != NotificationManager.IMPORTANCE_NONE;
            callsEnabled &= calls != null
                    && calls.getImportance() != NotificationManager.IMPORTANCE_NONE;
        }
        try {
            result.put("enabled", enabled);
            result.put("messages", messagesEnabled);
            result.put("calls", callsEnabled);
        } catch (JSONException exception) {
            throw new IllegalStateException(exception);
        }
        return result;
    }

    private JSONObject deviceStatus() {
        JSONObject result = new JSONObject();
        boolean fullScreen = true;
        if (Build.VERSION.SDK_INT >= 34) {
            NotificationManager notificationManager =
                    (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            fullScreen = notificationManager != null && notificationManager.canUseFullScreenIntent();
        }
        PowerManager powerManager = (PowerManager) getSystemService(POWER_SERVICE);
        ActivityManager activityManager = (ActivityManager) getSystemService(ACTIVITY_SERVICE);
        boolean backgroundRestricted = Build.VERSION.SDK_INT >= 28
                && activityManager != null
                && activityManager.isBackgroundRestricted();
        JSONObject notifications = notificationStatus();
        try {
            result.put("notifications", notifications.optBoolean("enabled", false));
            result.put("messageChannel", notifications.optBoolean("messages", false));
            result.put("callChannel", notifications.optBoolean("calls", false));
            result.put("fullScreen", fullScreen);
            boolean batteryExempt = powerManager != null
                    && powerManager.isIgnoringBatteryOptimizations(getPackageName());
            result.put("battery", batteryExempt && !backgroundRestricted);
            result.put("batteryOptimizationExempt", batteryExempt);
            result.put("backgroundRestricted", backgroundRestricted);
        } catch (JSONException exception) {
            throw new IllegalStateException(exception);
        }
        return result;
    }

    private void openNotificationSettings() {
        Intent settings = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                .putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName());
        startActivity(settings);
    }

    private void openFullScreenSettings() {
        Intent settings;
        if (Build.VERSION.SDK_INT >= 34) {
            settings = new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT)
                    .setData(Uri.parse("package:" + getPackageName()));
        } else {
            settings = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                    .putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName());
        }
        try {
            startActivity(settings);
        } catch (ActivityNotFoundException exception) {
            openNotificationSettings();
        }
    }

    private void requestBatteryOptimizationExemption() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
            return;
        }
        PowerManager powerManager = (PowerManager) getSystemService(POWER_SERVICE);
        if (powerManager != null && powerManager.isIgnoringBatteryOptimizations(getPackageName())) {
            return;
        }
        try {
            startActivity(new Intent(
                    Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                    Uri.parse("package:" + getPackageName())));
        } catch (ActivityNotFoundException | SecurityException exception) {
            openBatterySettings();
        }
    }

    private void openBatterySettings() {
        Intent appSettings = new Intent(
                Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                Uri.parse("package:" + getPackageName()));
        try {
            startActivity(appSettings);
        } catch (ActivityNotFoundException exception) {
            startActivity(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS));
        }
    }

    private void saveIntentData(Intent intent) {
        if (intent == null) {
            return;
        }
        String launchUrl = intent.getStringExtra(VNFirebaseMessagingService.EXTRA_LAUNCH_URL);
        if (isSafeLaunchPath(launchUrl)) {
            getSharedPreferences(PREFERENCES, MODE_PRIVATE)
                    .edit()
                    .putString(PREF_LAUNCH_URL, launchUrl)
                    .apply();
        }
        int buttonId = intent.getIntExtra(MediaPlaybackService.EXTRA_BUTTON_ID, 0);
        String scope = intent.getStringExtra(MediaPlaybackService.EXTRA_SCOPE);
        if (buttonId != 0 && ("music".equals(scope) || "together".equals(scope))) {
            JSONObject action = new JSONObject();
            try {
                action.put("buttonId", buttonId);
                action.put("scope", scope);
                getSharedPreferences(PREFERENCES, MODE_PRIVATE)
                        .edit()
                        .putString(PREF_MEDIA_ACTION, action.toString())
                        .apply();
            } catch (JSONException exception) {
                throw new IllegalStateException(exception);
            }
        }
    }

    private boolean isSafeLaunchPath(String url) {
        return url != null && url.startsWith("/") && !url.startsWith("//") && !url.contains("\\");
    }

    private void dispatchPendingActions() {
        if (!pageLoaded || webView == null) {
            return;
        }
        android.content.SharedPreferences preferences = getSharedPreferences(PREFERENCES, MODE_PRIVATE);
        String mediaAction = preferences.getString(PREF_MEDIA_ACTION, null);
        String launchUrl = preferences.getString(PREF_LAUNCH_URL, null);
        if (mediaAction != null) {
            preferences.edit().remove(PREF_MEDIA_ACTION).apply();
            String json = JSONObject.quote(mediaAction);
            webView.evaluateJavascript(
                    "if(window.__vnDispatchNativeMediaAction){window.__vnDispatchNativeMediaAction(JSON.parse("
                            + json + "));}",
                    null);
        }
        if (launchUrl != null) {
            webView.evaluateJavascript("window.dispatchEvent(new Event('vnlaunch'));", null);
        }
    }

    private void completeBridgeCall(String callbackId, boolean success, JSONObject value) {
        if (callbackId == null || callbackId.isEmpty() || webView == null) {
            return;
        }
        String json = JSONObject.quote(value == null ? "{}" : value.toString());
        String script = "window.__vnAndroidComplete&&window.__vnAndroidComplete("
                + JSONObject.quote(callbackId) + "," + success + "," + json + ");";
        runOnUiThread(() -> {
            if (webView != null) {
                webView.evaluateJavascript(script, null);
            }
        });
    }

    private void failBridgeCall(String callbackId, String message) {
        JSONObject result = new JSONObject();
        try {
            result.put("message", message);
        } catch (JSONException exception) {
            throw new IllegalStateException(exception);
        }
        completeBridgeCall(callbackId, false, result);
    }

    private void requestMediaPermission(PermissionRequest request) {
        runOnUiThread(() -> handleMediaPermissionRequest(request));
    }

    private void handleMediaPermissionRequest(PermissionRequest request) {
        if (!isAppOrigin(request.getOrigin())) {
            request.deny();
            return;
        }

        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
            request.grant(request.getResources());
            return;
        }

        Set<String> neededPermissions = new LinkedHashSet<>();
        for (String resource : request.getResources()) {
            if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)) {
                neededPermissions.add(Manifest.permission.CAMERA);
            } else if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)) {
                neededPermissions.add(Manifest.permission.RECORD_AUDIO);
            } else {
                request.deny();
                return;
            }
        }
        if (neededPermissions.isEmpty()) {
            request.deny();
            return;
        }

        List<String> missingPermissions = new ArrayList<>();
        for (String permission : neededPermissions) {
            if (checkSelfPermission(permission) != PackageManager.PERMISSION_GRANTED) {
                missingPermissions.add(permission);
            }
        }

        if (missingPermissions.isEmpty()) {
            request.grant(request.getResources());
            return;
        }

        pendingWebPermissionRequests.add(request);
        requestQueuedMediaPermissions();
    }

    private void requestQueuedMediaPermissions() {
        if (mediaPermissionRequestInProgress || pendingWebPermissionRequests.isEmpty()) {
            return;
        }
        Set<String> missing = new LinkedHashSet<>();
        for (PermissionRequest request : pendingWebPermissionRequests) {
            for (String permission : androidPermissionsFor(request)) {
                if (checkSelfPermission(permission) != PackageManager.PERMISSION_GRANTED) {
                    missing.add(permission);
                }
            }
        }
        if (missing.isEmpty()) {
            resolvePendingMediaRequests(Collections.emptySet());
            return;
        }
        requestedMediaPermissions = new LinkedHashSet<>(missing);
        mediaPermissionRequestInProgress = true;
        getSharedPreferences(PREFERENCES, MODE_PRIVATE)
                .edit()
                .putBoolean(PREF_MEDIA_PERMISSION_REQUESTED, true)
                .apply();
        requestPermissions(missing.toArray(new String[0]), REQUEST_MEDIA_PERMISSIONS);
    }

    private Set<String> androidPermissionsFor(PermissionRequest request) {
        Set<String> needed = new LinkedHashSet<>();
        for (String resource : request.getResources()) {
            if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)) {
                needed.add(Manifest.permission.CAMERA);
            } else if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)) {
                needed.add(Manifest.permission.RECORD_AUDIO);
            }
        }
        return needed;
    }

    private void resolvePendingMediaRequests(Set<String> permissionsInLastPrompt) {
        List<PermissionRequest> requests = new ArrayList<>(pendingWebPermissionRequests);
        Set<String> deniedPermissions = new LinkedHashSet<>();
        for (PermissionRequest request : requests) {
            if (!isAppOrigin(request.getOrigin())) {
                request.deny();
                pendingWebPermissionRequests.remove(request);
                continue;
            }
            Set<String> required = androidPermissionsFor(request);
            boolean granted = !required.isEmpty();
            boolean pendingUnpromptedPermission = false;
            boolean deniedPermission = false;
            for (String permission : required) {
                if (checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED) {
                    continue;
                }
                granted = false;
                if (!permissionsInLastPrompt.contains(permission)) {
                    pendingUnpromptedPermission = true;
                } else {
                    deniedPermission = true;
                    deniedPermissions.add(permission);
                }
            }
            if (granted) {
                request.grant(request.getResources());
                pendingWebPermissionRequests.remove(request);
            } else if (deniedPermission) {
                request.deny();
                pendingWebPermissionRequests.remove(request);
            } else if (!pendingUnpromptedPermission) {
                request.deny();
                pendingWebPermissionRequests.remove(request);
            }
        }
        maybeOfferMediaSettings(deniedPermissions);
        if (!pendingWebPermissionRequests.isEmpty()) {
            requestQueuedMediaPermissions();
        }
    }

    private void maybeOfferMediaSettings(Set<String> deniedPermissions) {
        if (deniedPermissions.isEmpty()
                || !getSharedPreferences(PREFERENCES, MODE_PRIVATE)
                .getBoolean(PREF_MEDIA_PERMISSION_REQUESTED, false)) {
            return;
        }
        for (String permission : deniedPermissions) {
            if (shouldShowRequestPermissionRationale(permission)) {
                return;
            }
        }
        new android.app.AlertDialog.Builder(this)
                .setTitle("Camera or microphone permission is off")
                .setMessage("Allow camera and microphone access in Android app settings to make calls and switch between the front and back cameras.")
                .setNegativeButton("Not now", null)
                .setPositiveButton("Open settings", (dialog, which) -> openAppPermissionSettings())
                .show();
    }

    private void openAppPermissionSettings() {
        Intent settings = new Intent(
                Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                Uri.parse("package:" + getPackageName()));
        try {
            startActivity(settings);
        } catch (ActivityNotFoundException exception) {
            Toast.makeText(this, "Open VNmessenger in Android Settings to allow camera and microphone.", Toast.LENGTH_LONG).show();
        }
    }

    private boolean isAppOrigin(Uri origin) {
        return origin != null
                && APP_URL.getScheme().equalsIgnoreCase(origin.getScheme())
                && APP_URL.getHost().equalsIgnoreCase(origin.getHost())
                && APP_URL.getPort() == origin.getPort();
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQUEST_NOTIFICATION_PERMISSION) {
            String callbackId = pendingNotificationCallbackId;
            pendingNotificationCallbackId = null;
            if (callbackId != null) {
                completeBridgeCall(callbackId, true, notificationStatus());
            }
            return;
        }
        if (requestCode != REQUEST_MEDIA_PERMISSIONS) {
            return;
        }
        mediaPermissionRequestInProgress = false;
        Set<String> prompted = requestedMediaPermissions;
        requestedMediaPermissions = Collections.emptySet();
        resolvePendingMediaRequests(prompted);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == REQUEST_FILE_CHOOSER && fileChooserCallback != null) {
            fileChooserCallback.onReceiveValue(
                    WebChromeClient.FileChooserParams.parseResult(resultCode, data));
            fileChooserCallback = null;
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    @Override
    protected void onResume() {
        super.onResume();
        inForeground = true;
        visibleActivity = this;
        dispatchPendingActions();
    }

    @Override
    protected void onPause() {
        inForeground = false;
        if (visibleActivity == this) {
            visibleActivity = null;
        }
        super.onPause();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        saveIntentData(intent);
        dispatchPendingActions();
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) {
            webView.saveState(outState);
        }
    }

    public static boolean isInForeground() {
        return inForeground;
    }

    static void notifyFcmTokenChanged() {
        MainActivity activity = visibleActivity;
        if (activity == null || activity.webView == null) return;
        activity.runOnUiThread(() -> {
            if (activity.webView != null) {
                activity.webView.evaluateJavascript(
                        "window.dispatchEvent(new Event('vnfcm-token-refresh'));",
                        null);
            }
        });
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onDestroy() {
        if (fileChooserCallback != null) {
            fileChooserCallback.onReceiveValue(null);
            fileChooserCallback = null;
        }
        for (PermissionRequest request : new ArrayList<>(pendingWebPermissionRequests)) {
            request.deny();
        }
        pendingWebPermissionRequests.clear();
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    private final class NativeBridge {
        @JavascriptInterface
        public void invoke(String method, String args, String callbackId) {
            runOnUiThread(() -> handleBridgeCall(method, args, callbackId));
        }

        @JavascriptInterface
        public void setTogether(boolean active, String title, String body, boolean playing, String kind) {
            runOnUiThread(() -> MediaPlaybackService.setTogether(
                    MainActivity.this, active, title, body, playing, kind));
        }

        @JavascriptInterface
        public String consumeMediaAction() {
            android.content.SharedPreferences preferences =
                    getSharedPreferences(PREFERENCES, MODE_PRIVATE);
            String action = preferences.getString(PREF_MEDIA_ACTION, null);
            preferences.edit().remove(PREF_MEDIA_ACTION).apply();
            return action == null ? "" : action;
        }
    }

    private void handleBridgeCall(String method, String args, String callbackId) {
        JSONObject options;
        try {
            options = args == null || args.isEmpty() ? new JSONObject() : new JSONObject(args);
        } catch (JSONException exception) {
            failBridgeCall(callbackId, "Invalid native request.");
            return;
        }

        switch (method) {
            case "requestNotifications":
                requestNotificationPermission(callbackId);
                break;
            case "getToken":
                try {
                    FirebaseMessaging.getInstance().getToken().addOnCompleteListener(task -> {
                        if (!task.isSuccessful() || task.getResult() == null) {
                            failBridgeCall(callbackId, "Firebase could not obtain a push token.");
                            return;
                        }
                        JSONObject result = new JSONObject();
                        try {
                            result.put("token", task.getResult());
                            result.put("device", Build.MANUFACTURER + " " + Build.MODEL);
                        } catch (JSONException exception) {
                            failBridgeCall(callbackId, "Could not read the Firebase token.");
                            return;
                        }
                        completeBridgeCall(callbackId, true, result);
                    });
                } catch (IllegalStateException exception) {
                    failBridgeCall(callbackId, "Firebase is not configured for this APK.");
                }
                break;
            case "getLaunch":
                JSONObject launch = new JSONObject();
                String url = getSharedPreferences(PREFERENCES, MODE_PRIVATE)
                        .getString(PREF_LAUNCH_URL, "");
                getSharedPreferences(PREFERENCES, MODE_PRIVATE)
                        .edit()
                        .remove(PREF_LAUNCH_URL)
                        .apply();
                try {
                    launch.put("url", url);
                } catch (JSONException exception) {
                    failBridgeCall(callbackId, "Could not read the notification link.");
                    return;
                }
                completeBridgeCall(callbackId, true, launch);
                break;
            case "status":
                completeBridgeCall(callbackId, true, deviceStatus());
                break;
            case "openFullScreenSettings":
                openFullScreenSettings();
                completeBridgeCall(callbackId, true, new JSONObject());
                break;
            case "openNotificationSettings":
                openNotificationSettings();
                completeBridgeCall(callbackId, true, new JSONObject());
                break;
            case "openBatterySettings":
                openBatterySettings();
                completeBridgeCall(callbackId, true, new JSONObject());
                break;
            case "requestBattery":
                requestBatteryOptimizationExemption();
                completeBridgeCall(callbackId, true, new JSONObject());
                break;
            case "startForegroundService":
            case "updateForegroundService":
                MediaPlaybackService.startMusic(
                        this,
                        options.optString("title", "Music"),
                        options.optString("body", "VNmessenger"));
                completeBridgeCall(callbackId, true, new JSONObject());
                break;
            case "stopForegroundService":
                MediaPlaybackService.stopMusic(this);
                completeBridgeCall(callbackId, true, new JSONObject());
                break;
            default:
                failBridgeCall(callbackId, "Unsupported Android operation: " + method);
        }
    }
}
