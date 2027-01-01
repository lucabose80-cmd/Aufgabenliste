package de.lucabose.aufgabenliste;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.VibrationEffect;
import android.os.Vibrator;
import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Rings the alarm independently of the full-screen activity: even if Android or the phone maker
 * blocks the activity, there is one notification with a button that turns the alarm off.
 */
public class TaskAlarmService extends Service {
    public static final String CHANNEL_ID = "task_alarm_ringing_channel";
    public static final int NOTIFICATION_ID = 4301;
    private static final int MISSED_NOTIFICATION_ID = 4302;
    private static final long TIMEOUT_MS = 5 * 60_000L;

    public static final String ACTION_RING = "de.lucabose.aufgabenliste.ACTION_ALARM_RING";
    public static final String ACTION_STOP = "de.lucabose.aufgabenliste.ACTION_ALARM_STOP";
    public static final String ACTION_SNOOZE = "de.lucabose.aufgabenliste.ACTION_ALARM_SNOOZE";
    public static final String ACTION_COMPLETE = "de.lucabose.aufgabenliste.ACTION_ALARM_COMPLETE";

    private static final Map<String, Intent> ACTIVE = new LinkedHashMap<>();
    private static boolean ringing;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private Ringtone ringtone;
    private Vibrator vibrator;
    private PowerManager.WakeLock wakeLock;

    /** False if Android refuses the service; the caller then falls back to a plain notification. */
    public static boolean ring(Context ctx, Intent alarm) {
        Intent intent = new Intent(ctx, TaskAlarmService.class);
        if (alarm.getExtras() != null) intent.putExtras(alarm.getExtras());
        intent.setAction(ACTION_RING);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                ctx.startForegroundService(intent);
            } else {
                ctx.startService(intent);
            }
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    public static void stop(Context ctx) {
        ringing = false;
        ACTIVE.clear();
        ctx.stopService(new Intent(ctx, TaskAlarmService.class));
    }

    public static boolean isRinging() {
        return ringing;
    }

    /** Everything that is ringing right now, oldest first. */
    public static List<Intent> activeAlarms() {
        return new ArrayList<>(ACTIVE.values());
    }

    public static void remove(String taskId, String subTaskId) {
        ACTIVE.remove(key(taskId, subTaskId));
    }

    private static String key(String taskId, String subTaskId) {
        return (taskId == null ? "" : taskId) + "|" + (subTaskId == null ? "" : subTaskId);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : null;
        if (ACTION_RING.equals(action)) {
            String k = key(intent.getStringExtra("task_id"), intent.getStringExtra("subtask_id"));
            ACTIVE.put(k, intent);
            createChannels();
            startForeground(NOTIFICATION_ID, buildNotification());
            if (!ringing) startAlert();
            handler.removeCallbacksAndMessages(null);
            handler.postDelayed(this::giveUp, TIMEOUT_MS);
            // Opens the alarm screen with the overlay permission; otherwise Android ignores this
            // and the full-screen intent of the notification is what opens it.
            try {
                startActivity(screenIntent());
            } catch (Exception ignored) {}
            return START_NOT_STICKY;
        }

        if (ACTION_SNOOZE.equals(action)) {
            for (Intent a : ACTIVE.values()) {
                TaskReminderScheduler.scheduleSnoozeAlarm(
                    this,
                    a.getStringExtra("task_id"),
                    a.getStringExtra("subtask_id"),
                    a.getStringExtra("title"),
                    a.getStringExtra("body"),
                    a.getStringExtra("due_time"),
                    true,
                    10
                );
            }
        } else if (ACTION_COMPLETE.equals(action)) {
            for (Intent a : ACTIVE.values()) {
                String taskId = a.getStringExtra("task_id");
                String subTaskId = a.getStringExtra("subtask_id");
                if (taskId != null && !taskId.isEmpty() && (subTaskId == null || subTaskId.isEmpty())) {
                    WidgetDataStore.completeTaskOptimistically(this, taskId);
                }
            }
            TasksCompactWidgetProvider.refreshAll(this);
            DailyOverviewWidgetProvider.refreshAll(this);
            FocusDeadlineWidgetProvider.refreshAll(this);
        }
        finishAlarm();
        return START_NOT_STICKY;
    }

    private void finishAlarm() {
        ringing = false;
        ACTIVE.clear();
        TaskAlarmActivity.dismiss();
        stopForeground(true);
        stopSelf();
    }

    private void giveUp() {
        NotificationCompat.Builder missed = new NotificationCompat.Builder(this, TaskReminderReceiver.CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_task)
            .setContentTitle("Verpasster Wecker")
            .setContentText(summary())
            .setAutoCancel(true)
            .setSilent(true)
            .setContentIntent(PendingIntent.getActivity(
                this, MISSED_NOTIFICATION_ID,
                new Intent(this, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        try {
            NotificationManagerCompat.from(this).notify(MISSED_NOTIFICATION_ID, missed.build());
        } catch (SecurityException ignored) {}
        finishAlarm();
    }

    private Intent screenIntent() {
        Intent screen = new Intent(this, TaskAlarmActivity.class);
        screen.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return screen;
    }

    private String summary() {
        StringBuilder text = new StringBuilder();
        for (Intent a : ACTIVE.values()) {
            String body = a.getStringExtra("body");
            if (body == null || body.isEmpty()) body = a.getStringExtra("title");
            if (body == null) continue;
            if (text.length() > 0) text.append('\n');
            text.append(body);
        }
        return text.toString();
    }

    private PendingIntent serviceAction(int code, String action) {
        return PendingIntent.getService(this, code,
            new Intent(this, TaskAlarmService.class).setAction(action),
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private Notification buildNotification() {
        PendingIntent screen = PendingIntent.getActivity(this, NOTIFICATION_ID, screenIntent(),
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        String title = ACTIVE.size() > 1 ? ACTIVE.size() + " Aufgaben fällig" : "Wecker";
        boolean completable = false;
        for (Intent a : ACTIVE.values()) {
            String taskId = a.getStringExtra("task_id");
            String subTaskId = a.getStringExtra("subtask_id");
            if (taskId != null && !taskId.isEmpty() && (subTaskId == null || subTaskId.isEmpty())) completable = true;
            if (ACTIVE.size() == 1 && a.getStringExtra("title") != null) title = a.getStringExtra("title");
        }

        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_task)
            .setContentTitle(title)
            .setContentText(summary())
            .setStyle(new NotificationCompat.BigTextStyle().bigText(summary()))
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .setColor(0xFFE07A70)
            .setOngoing(true)
            .setAutoCancel(false)
            .setContentIntent(screen)
            .setFullScreenIntent(screen, true)
            .setDeleteIntent(serviceAction(NOTIFICATION_ID + 1, ACTION_STOP))
            .addAction(0, "Ausschalten", serviceAction(NOTIFICATION_ID + 2, ACTION_STOP))
            .addAction(0, "+10 Min", serviceAction(NOTIFICATION_ID + 3, ACTION_SNOOZE));
        if (completable) {
            builder.addAction(0, "✓ Erledigt", serviceAction(NOTIFICATION_ID + 4, ACTION_COMPLETE));
        }
        return builder.build();
    }

    private void createChannels() {
        TaskReminderReceiver.ensureChannels(this);
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null || manager.getNotificationChannel(CHANNEL_ID) != null) return;
        // Silent on purpose: the service plays the sound itself so that it loops and can be stopped
        NotificationChannel channel = new NotificationChannel(CHANNEL_ID, "Wecker (klingelt)", NotificationManager.IMPORTANCE_HIGH);
        channel.setSound(null, null);
        channel.enableVibration(false);
        channel.setBypassDnd(true);
        channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        manager.createNotificationChannel(channel);
    }

    private void startAlert() {
        ringing = true;
        AudioAttributes alarm = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ALARM)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build();
        try {
            PowerManager power = (PowerManager) getSystemService(Context.POWER_SERVICE);
            wakeLock = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "aufgabenliste:alarm");
            wakeLock.acquire(TIMEOUT_MS + 10_000L);
        } catch (Exception ignored) {}
        try {
            Uri uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
            if (uri == null) uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
            ringtone = RingtoneManager.getRingtone(getApplicationContext(), uri);
            if (ringtone != null) {
                ringtone.setAudioAttributes(alarm);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) ringtone.setLooping(true);
                ringtone.play();
            }
        } catch (Exception ignored) {}
        try {
            vibrator = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
            long[] pattern = new long[]{0, 450, 350, 450, 900};
            if (vibrator != null && vibrator.hasVibrator()) {
                // The alarm usage lets it vibrate while the app is in the background
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    vibrator.vibrate(VibrationEffect.createWaveform(pattern, 0), alarm);
                } else {
                    vibrator.vibrate(pattern, 0, alarm);
                }
            }
        } catch (Exception ignored) {}
    }

    @Override
    public void onDestroy() {
        ringing = false;
        handler.removeCallbacksAndMessages(null);
        try {
            if (ringtone != null) ringtone.stop();
        } catch (Exception ignored) {}
        try {
            if (vibrator != null) vibrator.cancel();
        } catch (Exception ignored) {}
        try {
            if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        } catch (Exception ignored) {}
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
