package com.vnmessenger.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.app.NotificationCompat;

import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

import java.util.Map;
import java.util.UUID;

public final class VNFirebaseMessagingService extends FirebaseMessagingService {
    public static final String EXTRA_LAUNCH_URL = "vn_launch_url";
    private static final String PREFERENCES = "vn_android";
    private static final String PREF_FCM_TOKEN = "fcm_token";

    @Override
    public void onNewToken(String token) {
        super.onNewToken(token);
        getSharedPreferences(PREFERENCES, MODE_PRIVATE)
                .edit()
                .putString(PREF_FCM_TOKEN, token)
                .apply();
        MainActivity.notifyFcmTokenChanged();
    }

    @Override
    public void onCreate() {
        super.onCreate();
        ensureChannels(this);
    }

    static void ensureChannels(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager =
                (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        createChannel(manager, "messages", "Messages", "New chat messages",
                NotificationManager.IMPORTANCE_HIGH, false);
        createChannel(manager, "calls", "Incoming calls", "Voice and video calls",
                NotificationManager.IMPORTANCE_HIGH, true);
        createChannel(manager, "missed_calls", "Missed calls", "Calls you did not answer",
                NotificationManager.IMPORTANCE_DEFAULT, false);
        createChannel(manager, "channels_posts", "Channel posts", "New posts in channels you follow",
                NotificationManager.IMPORTANCE_LOW, false);
        createChannel(manager, "events", "Events and reminders", "Event invites and reminders",
                NotificationManager.IMPORTANCE_DEFAULT, false);
    }

    private static void createChannel(
            NotificationManager manager,
            String id,
            String name,
            String description,
            int importance,
            boolean ringing) {
        if (manager.getNotificationChannel(id) != null) return;
        NotificationChannel channel = new NotificationChannel(id, name, importance);
        channel.setDescription(description);
        if (ringing) {
            channel.enableVibration(true);
            channel.setVibrationPattern(new long[]{0, 600, 400, 600});
            channel.setSound(
                    Settings.System.DEFAULT_RINGTONE_URI,
                    new AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
                            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                            .build());
            channel.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);
        }
        manager.createNotificationChannel(channel);
    }

    @Override
    public void onMessageReceived(RemoteMessage message) {
        Map<String, String> data = message.getData();
        RemoteMessage.Notification fcmNotification = message.getNotification();
        if (data.isEmpty() && fcmNotification == null) return;
        if (MainActivity.isInForeground()) return;

        ensureChannels(this);
        boolean isCall = isTrue(data.get("isCall"))
                || "call".equalsIgnoreCase(data.get("type"))
                || "call".equalsIgnoreCase(data.get("kind"))
                || "calls".equalsIgnoreCase(data.get("channel"));
        String channel = data.get("channel");
        if (!isKnownChannel(channel)) channel = isCall ? "calls" : "messages";
        String url = safeLaunchUrl(data);
        String notificationTag = notificationTag(message, data);
        int notificationId = notificationTag.hashCode();
        int requestCode = notificationId & 0x7fffffff;
        PendingIntent open = openApp(url, requestCode);
        String title = nonEmpty(data.get("title"),
                nonEmpty(fcmNotification == null ? null : fcmNotification.getTitle(), "VNmessenger"));
        String body = nonEmpty(data.get("body"),
                nonEmpty(fcmNotification == null ? null : fcmNotification.getBody(), ""));

        NotificationCompat.Builder notification = new NotificationCompat.Builder(this, channel)
                .setSmallIcon(R.drawable.ic_stat_music)
                .setContentTitle(title)
                .setContentText(body)
                .setAutoCancel(!isCall)
                .setContentIntent(open)
                .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
                .setPriority(isCall ? NotificationCompat.PRIORITY_MAX : NotificationCompat.PRIORITY_HIGH)
                .setCategory(isCall ? NotificationCompat.CATEGORY_CALL : NotificationCompat.CATEGORY_MESSAGE)
                .setOnlyAlertOnce(true);

        if (isCall) {
            String declineUrl = appendQuery(url, "decline", "1");
            notification.setFullScreenIntent(open, true)
                    .setOngoing(true)
                    .setTimeoutAfter(30_000)
                    .addAction(0, "Answer", open)
                    .addAction(0, "Decline", openApp(declineUrl, requestCode ^ 0x5a5a));
            Notification callNotification = notification.build();
            callNotification.flags |= Notification.FLAG_INSISTENT;
            getManager().notify(notificationTag, notificationId, callNotification);
        } else {
            getManager().notify(notificationTag, notificationId, notification.build());
        }
    }

    private String notificationTag(RemoteMessage message, Map<String, String> data) {
        String tag = firstNonEmpty(
                data.get("tag"),
                data.get("notification_id"),
                data.get("message_id"),
                message.getMessageId());
        if (tag == null && isTrue(data.get("isCall"))) tag = data.get("call_id");
        if (tag != null) return tag;
        return "push-" + UUID.randomUUID();
    }

    private String firstNonEmpty(String... values) {
        for (String value : values) {
            if (value != null && !value.isEmpty()) return value;
        }
        return null;
    }

    private boolean isTrue(String value) {
        return "true".equalsIgnoreCase(value) || "1".equals(value);
    }

    private NotificationManager getManager() {
        return (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
    }

    private boolean isKnownChannel(String channel) {
        return "messages".equals(channel)
                || "calls".equals(channel)
                || "missed_calls".equals(channel)
                || "channels_posts".equals(channel)
                || "events".equals(channel);
    }

    private String safeLaunchUrl(Map<String, String> data) {
        String url = data.get("url");
        if (url != null && url.startsWith("/") && !url.startsWith("//") && !url.contains("\\")) {
            return url;
        }
        Uri.Builder builder = Uri.parse("/").buildUpon();
        String callId = data.get("call_id");
        String chatId = data.get("chat_id");
        if (callId != null && !callId.isEmpty()) {
            builder.appendQueryParameter("call", callId);
        } else if (chatId != null && !chatId.isEmpty()) {
            builder.appendQueryParameter("c", chatId);
        }
        return builder.build().toString();
    }

    private String appendQuery(String url, String key, String value) {
        Uri parsed = Uri.parse(url);
        return parsed.buildUpon().appendQueryParameter(key, value).build().toString();
    }

    private PendingIntent openApp(String url, int requestCode) {
        Intent intent = new Intent(this, MainActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK
                        | Intent.FLAG_ACTIVITY_CLEAR_TOP
                        | Intent.FLAG_ACTIVITY_SINGLE_TOP)
                .putExtra(EXTRA_LAUNCH_URL, url);
        return PendingIntent.getActivity(
                this,
                requestCode,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private String nonEmpty(String value, String fallback) {
        return value == null || value.isEmpty() ? fallback : value;
    }
}
