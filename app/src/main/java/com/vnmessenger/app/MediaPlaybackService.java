package com.vnmessenger.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.app.Notification.MediaStyle;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.view.KeyEvent;

public final class MediaPlaybackService extends Service {
    public static final String EXTRA_BUTTON_ID = "vn_button_id";
    public static final String EXTRA_SCOPE = "vn_media_scope";

    private static final String CHANNEL_ID = "media_playback";
    private static final int MUSIC_NOTIFICATION_ID = 7101;
    private static final int TOGETHER_NOTIFICATION_ID = 7102;
    private static final String ACTION_MUSIC = "com.vnmessenger.app.MUSIC";
    private static final String ACTION_STOP_MUSIC = "com.vnmessenger.app.STOP_MUSIC";
    private static final String ACTION_TOGETHER = "com.vnmessenger.app.TOGETHER";
    private static final String ACTION_STOP_TOGETHER = "com.vnmessenger.app.STOP_TOGETHER";
    private static final String ACTION_MEDIA_BUTTON = "com.vnmessenger.app.MEDIA_BUTTON";
    private static final String EXTRA_TITLE = "title";
    private static final String EXTRA_BODY = "body";
    private static final String EXTRA_PLAYING = "playing";
    private static final String EXTRA_KIND = "kind";
    private static final String STATE_PREFERENCES = "vn_media_state";

    private MediaSession mediaSession;
    private PowerManager.WakeLock wakeLock;
    private NotificationManager notificationManager;
    private boolean musicActive;
    private boolean musicPlaying;
    private boolean togetherActive;
    private boolean togetherPlaying;
    private boolean foregroundStarted;
    private int foregroundNotificationId;
    private String musicTitle = "Music";
    private String musicArtist = "VNmessenger";
    private String togetherTitle = "Together";
    private String togetherBody = "Session active";
    private String togetherKind = "listen";

    public static void startMusic(Context context, String title, String body) {
        Intent intent = new Intent(context, MediaPlaybackService.class)
                .setAction(ACTION_MUSIC)
                .putExtra(EXTRA_TITLE, title)
                .putExtra(EXTRA_BODY, body);
        start(context, intent);
    }

    public static void stopMusic(Context context) {
        start(context, new Intent(context, MediaPlaybackService.class).setAction(ACTION_STOP_MUSIC));
    }

    public static void setTogether(
            Context context,
            boolean active,
            String title,
            String body,
            boolean playing,
            String kind) {
        Intent intent = new Intent(context, MediaPlaybackService.class)
                .setAction(active ? ACTION_TOGETHER : ACTION_STOP_TOGETHER)
                .putExtra(EXTRA_TITLE, title)
                .putExtra(EXTRA_BODY, body)
                .putExtra(EXTRA_PLAYING, playing)
                .putExtra(EXTRA_KIND, kind);
        start(context, intent);
    }

    private static void start(Context context, Intent intent) {
        String action = intent.getAction();
        boolean startsPlayback = ACTION_MUSIC.equals(action) || ACTION_TOGETHER.equals(action);
        if (startsPlayback && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            context.startForegroundService(intent);
        } else {
            context.startService(intent);
        }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        notificationManager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        createChannel();
        mediaSession = new MediaSession(this, "VNmessenger");
        mediaSession.setCallback(new MediaSession.Callback() {
            @Override
            public void onPlay() {
                dispatchMusicButton(12);
            }

            @Override
            public void onPause() {
                dispatchMusicButton(12);
            }

            @Override
            public void onSkipToNext() {
                dispatchMusicButton(13);
            }

            @Override
            public void onSkipToPrevious() {
                dispatchMusicButton(11);
            }

            @Override
            public void onStop() {
                dispatchMusicButton(12);
            }

            @Override
            public boolean onMediaButtonEvent(Intent mediaButtonIntent) {
                KeyEvent event = mediaButtonIntent.getParcelableExtra(Intent.EXTRA_KEY_EVENT);
                if (event != null && event.getAction() == KeyEvent.ACTION_DOWN) {
                    switch (event.getKeyCode()) {
                        case KeyEvent.KEYCODE_MEDIA_PLAY:
                        case KeyEvent.KEYCODE_MEDIA_PAUSE:
                        case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE:
                            dispatchMusicButton(12);
                            return true;
                        case KeyEvent.KEYCODE_MEDIA_NEXT:
                            dispatchMusicButton(13);
                            return true;
                        case KeyEvent.KEYCODE_MEDIA_PREVIOUS:
                            dispatchMusicButton(11);
                            return true;
                        default:
                            break;
                    }
                }
                return super.onMediaButtonEvent(mediaButtonIntent);
            }
        });
        mediaSession.setFlags(
                MediaSession.FLAG_HANDLES_MEDIA_BUTTONS
                        | MediaSession.FLAG_HANDLES_TRANSPORT_CONTROLS);
        restoreState();
    }

    private void createChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || notificationManager == null) return;
        if (notificationManager.getNotificationChannel(CHANNEL_ID) != null) return;
        NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID, "Music and Together", NotificationManager.IMPORTANCE_LOW);
        channel.setDescription("Music playback and active Together sessions");
        channel.setShowBadge(false);
        notificationManager.createNotificationChannel(channel);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null) {
            String action = intent.getAction();
            if (ACTION_MUSIC.equals(action)) {
                musicActive = true;
                musicPlaying = true;
                musicTitle = nonEmpty(intent.getStringExtra(EXTRA_TITLE), "Music");
                musicArtist = nonEmpty(intent.getStringExtra(EXTRA_BODY), "VNmessenger");
            } else if (ACTION_STOP_MUSIC.equals(action)) {
                musicActive = false;
                musicPlaying = false;
            } else if (ACTION_TOGETHER.equals(action)) {
                togetherActive = true;
                togetherTitle = nonEmpty(intent.getStringExtra(EXTRA_TITLE), "Together");
                togetherBody = nonEmpty(intent.getStringExtra(EXTRA_BODY), "Session active");
                togetherPlaying = intent.getBooleanExtra(EXTRA_PLAYING, false);
                togetherKind = nonEmpty(intent.getStringExtra(EXTRA_KIND), "listen");
            } else if (ACTION_STOP_TOGETHER.equals(action)) {
                togetherActive = false;
                togetherPlaying = false;
            } else if (ACTION_MEDIA_BUTTON.equals(action)) {
                dispatchMusicButton(intent.getIntExtra(EXTRA_BUTTON_ID, 12));
            }
        }
        persistState();
        refreshNotifications();
        return START_STICKY;
    }

    private void restoreState() {
        android.content.SharedPreferences state =
                getSharedPreferences(STATE_PREFERENCES, MODE_PRIVATE);
        musicActive = state.getBoolean("music_active", false);
        musicPlaying = state.getBoolean("music_playing", false);
        musicTitle = state.getString("music_title", "Music");
        musicArtist = state.getString("music_artist", "VNmessenger");
        togetherActive = state.getBoolean("together_active", false);
        togetherPlaying = state.getBoolean("together_playing", false);
        togetherTitle = state.getString("together_title", "Together");
        togetherBody = state.getString("together_body", "Session active");
        togetherKind = state.getString("together_kind", "listen");
    }

    private void persistState() {
        getSharedPreferences(STATE_PREFERENCES, MODE_PRIVATE)
                .edit()
                .putBoolean("music_active", musicActive)
                .putBoolean("music_playing", musicPlaying)
                .putString("music_title", musicTitle)
                .putString("music_artist", musicArtist)
                .putBoolean("together_active", togetherActive)
                .putBoolean("together_playing", togetherPlaying)
                .putString("together_title", togetherTitle)
                .putString("together_body", togetherBody)
                .putString("together_kind", togetherKind)
                .apply();
    }

    private void refreshNotifications() {
        if (!musicActive && !togetherActive) {
            if (foregroundStarted) {
                stopForeground(true);
                foregroundStarted = false;
            }
            if (notificationManager != null) {
                notificationManager.cancel(MUSIC_NOTIFICATION_ID);
                notificationManager.cancel(TOGETHER_NOTIFICATION_ID);
            }
            updateMediaSession();
            updateWakeLock();
            stopSelf();
            return;
        }

        int nextForegroundId = musicActive ? MUSIC_NOTIFICATION_ID : TOGETHER_NOTIFICATION_ID;
        Notification foreground = musicActive ? buildMusicNotification() : buildTogetherNotification();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(
                    nextForegroundId,
                    foreground,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        } else {
            startForeground(nextForegroundId, foreground);
        }
        if (foregroundStarted && foregroundNotificationId != nextForegroundId && notificationManager != null) {
            notificationManager.cancel(foregroundNotificationId);
        }
        foregroundStarted = true;
        foregroundNotificationId = nextForegroundId;

        if (musicActive && togetherActive && notificationManager != null) {
            notificationManager.notify(TOGETHER_NOTIFICATION_ID, buildTogetherNotification());
        } else if (notificationManager != null) {
            notificationManager.cancel(TOGETHER_NOTIFICATION_ID);
        }
        updateMediaSession();
        updateWakeLock();
    }

    private Notification buildMusicNotification() {
        int pauseIcon = musicPlaying ? R.drawable.ic_media_pause : R.drawable.ic_media_play;
        PendingIntent previous = mediaButtonIntent(11);
        PendingIntent toggle = mediaButtonIntent(12);
        PendingIntent next = mediaButtonIntent(13);
        Notification.Builder builder = notificationBuilder()
                .setSmallIcon(R.drawable.ic_stat_music)
                .setContentTitle(musicTitle)
                .setContentText(musicArtist)
                .setContentIntent(openAppIntent())
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setCategory(Notification.CATEGORY_TRANSPORT)
                .setOnlyAlertOnce(true)
                .setOngoing(musicPlaying)
                .addAction(new Notification.Action.Builder(
                        R.drawable.ic_media_previous, "Previous", previous).build())
                .addAction(new Notification.Action.Builder(
                        pauseIcon, musicPlaying ? "Pause" : "Play", toggle).build())
                .addAction(new Notification.Action.Builder(
                        R.drawable.ic_media_next, "Next", next).build())
                .setStyle(new MediaStyle()
                        .setMediaSession(mediaSession.getSessionToken())
                        .setShowActionsInCompactView(0, 1, 2));
        return builder.build();
    }

    private Notification buildTogetherNotification() {
        Notification.Builder builder = notificationBuilder()
                .setSmallIcon(R.drawable.ic_stat_music)
                .setContentTitle(togetherTitle)
                .setContentText(togetherBody)
                .setSubText("Together session: " + togetherKind)
                .setContentIntent(openAppIntent())
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setCategory(Notification.CATEGORY_TRANSPORT)
                .setOnlyAlertOnce(true)
                .setOngoing(true)
                .addAction(new Notification.Action.Builder(
                        R.drawable.ic_media_previous,
                        "Previous",
                        togetherButtonIntent(11)).build())
                .addAction(new Notification.Action.Builder(
                        togetherPlaying ? R.drawable.ic_media_pause : R.drawable.ic_media_play,
                        togetherPlaying ? "Pause" : "Play",
                        togetherButtonIntent(12)).build())
                .addAction(new Notification.Action.Builder(
                        R.drawable.ic_media_next,
                        "Next",
                        togetherButtonIntent(13)).build());
        return builder.build();
    }

    private Notification.Builder notificationBuilder() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            return new Notification.Builder(this, CHANNEL_ID);
        }
        return new Notification.Builder(this);
    }

    private PendingIntent mediaButtonIntent(int buttonId) {
        Intent intent = new Intent(this, MediaPlaybackService.class)
                .setAction(ACTION_MEDIA_BUTTON)
                .putExtra(EXTRA_BUTTON_ID, buttonId);
        return PendingIntent.getService(
                this,
                100 + buttonId,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private PendingIntent togetherButtonIntent(int buttonId) {
        Intent intent = new Intent(this, MainActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK
                        | Intent.FLAG_ACTIVITY_CLEAR_TOP
                        | Intent.FLAG_ACTIVITY_SINGLE_TOP)
                .putExtra(EXTRA_BUTTON_ID, buttonId)
                .putExtra(EXTRA_SCOPE, "together");
        return PendingIntent.getActivity(
                this,
                200 + buttonId,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private PendingIntent openAppIntent() {
        Intent intent = new Intent(this, MainActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK
                        | Intent.FLAG_ACTIVITY_CLEAR_TOP
                        | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(
                this,
                300,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private void updateMediaSession() {
        if (mediaSession == null) return;
        if (!musicActive) {
            mediaSession.setActive(false);
            return;
        }
        mediaSession.setMetadata(new MediaMetadata.Builder()
                .putString(MediaMetadata.METADATA_KEY_TITLE, musicTitle)
                .putString(MediaMetadata.METADATA_KEY_ARTIST, musicArtist)
                .build());
        long actions = PlaybackState.ACTION_PLAY
                | PlaybackState.ACTION_PAUSE
                | PlaybackState.ACTION_PLAY_PAUSE
                | PlaybackState.ACTION_SKIP_TO_NEXT
                | PlaybackState.ACTION_SKIP_TO_PREVIOUS
                | PlaybackState.ACTION_STOP;
        mediaSession.setPlaybackState(new PlaybackState.Builder()
                .setActions(actions)
                .setState(
                        musicPlaying ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED,
                        PlaybackState.PLAYBACK_POSITION_UNKNOWN,
                        musicPlaying ? 1f : 0f)
                .build());
        mediaSession.setActive(true);
    }

    private void dispatchMusicButton(int buttonId) {
        musicPlaying = buttonId == 12 && !musicPlaying;
        Intent intent = new Intent(this, MainActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK
                        | Intent.FLAG_ACTIVITY_CLEAR_TOP
                        | Intent.FLAG_ACTIVITY_SINGLE_TOP)
                .putExtra(EXTRA_BUTTON_ID, buttonId)
                .putExtra(EXTRA_SCOPE, "music");
        startActivity(intent);
        refreshNotifications();
    }

    private void updateWakeLock() {
        boolean shouldHold = (musicActive && musicPlaying) || (togetherActive && togetherPlaying);
        if (shouldHold && (wakeLock == null || !wakeLock.isHeld())) {
            PowerManager powerManager = (PowerManager) getSystemService(Context.POWER_SERVICE);
            if (powerManager != null) {
                wakeLock = powerManager.newWakeLock(
                        PowerManager.PARTIAL_WAKE_LOCK, "VNmessenger:MediaPlayback");
                wakeLock.acquire();
            }
        } else if (!shouldHold && wakeLock != null && wakeLock.isHeld()) {
            wakeLock.release();
        }
    }

    private String nonEmpty(String value, String fallback) {
        return value == null || value.trim().isEmpty() ? fallback : value;
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        super.onTaskRemoved(rootIntent);
    }

    @Override
    public void onDestroy() {
        if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        if (mediaSession != null) {
            mediaSession.setActive(false);
            mediaSession.release();
            mediaSession = null;
        }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
