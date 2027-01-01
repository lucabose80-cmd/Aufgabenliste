package de.lucabose.aufgabenliste;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;

public class TaskReminderReceiver extends BroadcastReceiver {
    public static final String CHANNEL_ID = "task_reminders_channel";
    public static final String ALARM_CHANNEL_ID = "task_alarms_channel";
    public static final String ACTION_FIRE_REMINDER = "de.lucabose.aufgabenliste.ACTION_FIRE_TASK_REMINDER";
    public static final String ACTION_SNOOZE_REMINDER = "de.lucabose.aufgabenliste.ACTION_SNOOZE_TASK_REMINDER";
    public static final String ACTION_COMPLETE_FROM_ALARM = "de.lucabose.aufgabenliste.ACTION_COMPLETE_TASK_FROM_ALARM";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null || intent.getAction() == null) return;
        String action = intent.getAction();

        if (Intent.ACTION_BOOT_COMPLETED.equals(action)
                || Intent.ACTION_TIME_CHANGED.equals(action)
                || Intent.ACTION_TIMEZONE_CHANGED.equals(action)
                || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)) {
            TaskReminderScheduler.scheduleFromStored(context);
            return;
        }

        if (ACTION_SNOOZE_REMINDER.equals(action)) {
            int notificationId = intent.getIntExtra("notification_id", 0);
            String taskId = intent.getStringExtra("task_id");
            String subTaskId = intent.getStringExtra("subtask_id");
            String title = intent.getStringExtra("title");
            String body = intent.getStringExtra("body");
            String dueTime = intent.getStringExtra("due_time");
            boolean alarmMode = intent.getBooleanExtra("alarm_mode", false);
            if (notificationId != 0) {
                try {
                    NotificationManagerCompat.from(context).cancel(notificationId);
                } catch (Exception ignored) {}
            }
            TaskReminderScheduler.scheduleSnoozeAlarm(context, taskId, subTaskId, title, body, dueTime, alarmMode, 10);
            return;
        }

        if (ACTION_COMPLETE_FROM_ALARM.equals(action)) {
            int notificationId = intent.getIntExtra("notification_id", 0);
            String taskId = intent.getStringExtra("task_id");
            if (notificationId != 0) {
                try {
                    NotificationManagerCompat.from(context).cancel(notificationId);
                } catch (Exception ignored) {}
            }
            if (taskId != null && !taskId.isEmpty()) {
                WidgetDataStore.completeTaskOptimistically(context, taskId);
                TasksCompactWidgetProvider.refreshAll(context);
                DailyOverviewWidgetProvider.refreshAll(context);
                FocusDeadlineWidgetProvider.refreshAll(context);
            }
            return;
        }

        if (!ACTION_FIRE_REMINDER.equals(action)) return;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS)
                    != PackageManager.PERMISSION_GRANTED) {
                return;
            }
        }

        ensureChannels(context);

        String title = intent.getStringExtra("title");
        if (title == null || title.isEmpty()) title = "Aufgaben-Erinnerung";
        String body = intent.getStringExtra("body");
        if (body == null) body = "";
        String dueTime = intent.getStringExtra("due_time");
        if (dueTime == null) dueTime = "";
        String taskId = intent.getStringExtra("task_id");
        if (taskId == null) taskId = "";
        String subTaskId = intent.getStringExtra("subtask_id");
        if (subTaskId == null) subTaskId = "";
        boolean isFinal = intent.getBooleanExtra("is_final", false);
        boolean alarmMode = intent.getBooleanExtra("alarm_mode", false);
        boolean isAlarm = alarmMode && isFinal;

        int notificationId = intent.getIntExtra("notification_id", (int) (System.currentTimeMillis() & 0x7fffffff));

        // The service rings until turned off. The plain notification below is the fallback.
        if (isAlarm && TaskAlarmService.ring(context, intent)) return;

        Intent openIntent = new Intent(context, MainActivity.class);
        openIntent.setAction("de.lucabose.aufgabenliste.OPEN_TAB_home");
        openIntent.putExtra("open_tab", "home");
        openIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent openPending = PendingIntent.getActivity(
            context,
            notificationId,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent snoozeIntent = new Intent(context, TaskReminderReceiver.class);
        snoozeIntent.setAction(ACTION_SNOOZE_REMINDER);
        snoozeIntent.putExtra("notification_id", notificationId);
        snoozeIntent.putExtra("task_id", taskId);
        snoozeIntent.putExtra("subtask_id", subTaskId);
        snoozeIntent.putExtra("title", title);
        snoozeIntent.putExtra("body", body);
        snoozeIntent.putExtra("due_time", dueTime);
        snoozeIntent.putExtra("alarm_mode", alarmMode);
        PendingIntent snoozePending = PendingIntent.getBroadcast(
            context,
            notificationId + 10000,
            snoozeIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        NotificationCompat.Builder builder = new NotificationCompat.Builder(
            context,
            isAlarm ? ALARM_CHANNEL_ID : CHANNEL_ID
        )
            .setSmallIcon(R.drawable.ic_stat_task)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setColor(isAlarm ? 0xFFE07A70 : 0xFFD9825B)
            .setContentIntent(openPending);

        if (!taskId.isEmpty() && subTaskId.isEmpty()) {
            Intent completeIntent = new Intent(context, TaskReminderReceiver.class);
            completeIntent.setAction(ACTION_COMPLETE_FROM_ALARM);
            completeIntent.putExtra("notification_id", notificationId);
            completeIntent.putExtra("task_id", taskId);
            PendingIntent completePending = PendingIntent.getBroadcast(
                context,
                notificationId + 20000,
                completeIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );
            builder.addAction(0, "✓ Erledigt", completePending);
        }

        builder.addAction(0, "+10 Min", snoozePending);

        Intent alarmIntent = null;
        if (isAlarm) {
            alarmIntent = new Intent(context, TaskAlarmActivity.class);
            alarmIntent.putExtra("notification_id", notificationId);
            alarmIntent.putExtra("task_id", taskId);
            alarmIntent.putExtra("subtask_id", subTaskId);
            alarmIntent.putExtra("title", title);
            alarmIntent.putExtra("body", body);
            alarmIntent.putExtra("due_time", dueTime);
            alarmIntent.putExtra("alarm_mode", true);
            alarmIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            PendingIntent alarmPending = PendingIntent.getActivity(
                context,
                notificationId + 30000,
                alarmIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );

            builder
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setOngoing(true)
                .setAutoCancel(false)
                .setContentIntent(alarmPending)
                .setFullScreenIntent(alarmPending, true);
        } else {
            builder
                .setDefaults(NotificationCompat.DEFAULT_ALL)
                .setCategory(NotificationCompat.CATEGORY_REMINDER)
                .setAutoCancel(true);
        }

        try {
            NotificationManagerCompat.from(context).notify(notificationId, builder.build());
        } catch (SecurityException ignored) {}

        // Android only honours the full-screen intent while the screen is off or locked.
        // The direct start covers a phone in use; without the overlay permission Android ignores it.
        if (alarmIntent != null) {
            try {
                context.startActivity(alarmIntent);
            } catch (Exception ignored) {}
        }
    }

    static void ensureChannels(Context ctx) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager manager = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager == null) return;

            if (manager.getNotificationChannel(CHANNEL_ID) == null) {
                NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID,
                    "Aufgaben-Erinnerungen",
                    NotificationManager.IMPORTANCE_HIGH
                );
                channel.setDescription("Erinnerungen vor Fälligkeit einer Aufgabe oder Unteraufgabe");
                channel.enableVibration(true);
                channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
                manager.createNotificationChannel(channel);
            }

            if (manager.getNotificationChannel(ALARM_CHANNEL_ID) == null) {
                NotificationChannel alarmChannel = new NotificationChannel(
                    ALARM_CHANNEL_ID,
                    "Aufgaben-Wecker (Vollbild)",
                    NotificationManager.IMPORTANCE_HIGH
                );
                alarmChannel.setDescription("Dringender Vollbild-Wecker für die letzte Erinnerung wichtiger Aufgaben");
                alarmChannel.enableVibration(true);
                alarmChannel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
                alarmChannel.setBypassDnd(true);
                Uri alarmSound = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
                if (alarmSound != null) {
                    alarmChannel.setSound(
                        alarmSound,
                        new AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_ALARM)
                            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                            .build()
                    );
                }
                manager.createNotificationChannel(alarmChannel);
            }
        }
    }
}
