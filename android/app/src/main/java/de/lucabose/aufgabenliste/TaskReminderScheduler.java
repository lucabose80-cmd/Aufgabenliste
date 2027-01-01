package de.lucabose.aufgabenliste;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import org.json.JSONArray;
import org.json.JSONObject;

import java.util.HashSet;
import java.util.Set;

public class TaskReminderScheduler {
    private static final String PREFS = "aufgabenliste_reminders_prefs";
    private static final String KEY_REMINDERS_JSON = "reminders_json";
    private static final String KEY_ACTIVE_REQUEST_CODES = "active_request_codes";
    private static final int MAX_ALARMS = 64;

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    public static synchronized void syncReminders(Context ctx, String remindersJson) {
        if (ctx == null) return;
        cancelAllScheduled(ctx);
        prefs(ctx).edit()
            .putString(KEY_REMINDERS_JSON, remindersJson != null ? remindersJson : "[]")
            .apply();
        scheduleFromStored(ctx);
    }

    public static synchronized void scheduleFromStored(Context ctx) {
        if (ctx == null) return;
        AlarmManager alarmManager = (AlarmManager) ctx.getApplicationContext().getSystemService(Context.ALARM_SERVICE);
        if (alarmManager == null) return;

        cancelAllScheduled(ctx);

        String raw = prefs(ctx).getString(KEY_REMINDERS_JSON, "[]");
        JSONArray array;
        try {
            array = new JSONArray(raw);
        } catch (Exception e) {
            return;
        }

        long now = System.currentTimeMillis();
        Set<String> scheduledCodes = new HashSet<>();
        Set<Integer> usedCodes = new HashSet<>();

        int scheduledCount = 0;
        for (int i = 0; i < array.length() && scheduledCount < MAX_ALARMS; i++) {
            JSONObject item = array.optJSONObject(i);
            if (item == null) continue;

            long triggerAtMs = item.optLong("triggerAtMs", 0L);
            if (triggerAtMs <= now + 2000L) continue;

            String id = item.optString("id", "rem_" + i);
            String title = item.optString("title", "Erinnerung");
            String body = item.optString("body", "");
            String dueTime = item.optString("dueTime", "");
            String taskId = item.optString("taskId", "");
            String subTaskId = item.optString("subTaskId", "");
            boolean isFinal = item.optBoolean("isFinal", false);
            boolean alarmMode = item.optBoolean("alarmMode", false);

            int reqCode = 50000 + Math.abs(id.hashCode() % 100000);
            while (usedCodes.contains(reqCode)) {
                reqCode++;
            }
            usedCodes.add(reqCode);

            Intent intent = new Intent(ctx.getApplicationContext(), TaskReminderReceiver.class);
            intent.setAction(TaskReminderReceiver.ACTION_FIRE_REMINDER);
            intent.putExtra("reminder_id", id);
            intent.putExtra("title", title);
            intent.putExtra("body", body);
            intent.putExtra("due_time", dueTime);
            intent.putExtra("task_id", taskId);
            intent.putExtra("subtask_id", subTaskId);
            intent.putExtra("is_final", isFinal);
            intent.putExtra("alarm_mode", alarmMode);
            intent.putExtra("notification_id", reqCode);

            PendingIntent pending = PendingIntent.getBroadcast(
                ctx.getApplicationContext(),
                reqCode,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );

            scheduleAlarm(alarmManager, triggerAtMs, pending);
            scheduledCodes.add(String.valueOf(reqCode));
            scheduledCount++;
        }

        prefs(ctx).edit().putStringSet(KEY_ACTIVE_REQUEST_CODES, scheduledCodes).apply();
    }

    public static synchronized void scheduleSnoozeAlarm(
            Context ctx,
            String taskId,
            String subTaskId,
            String title,
            String body,
            String dueTime,
            boolean alarmMode,
            int minutes
    ) {
        if (ctx == null) return;
        AlarmManager alarmManager = (AlarmManager) ctx.getApplicationContext().getSystemService(Context.ALARM_SERVICE);
        if (alarmManager == null) return;

        long triggerAtMs = System.currentTimeMillis() + Math.max(1, minutes) * 60_000L;
        // One code per task: "+10 Min für alle" snoozes several within the same second
        String snoozeKey = taskId + "|" + subTaskId + "|" + title + "|" + body;
        int reqCode = 160000 + Math.abs(snoozeKey.hashCode() % 30000);

        Intent intent = new Intent(ctx.getApplicationContext(), TaskReminderReceiver.class);
        intent.setAction(TaskReminderReceiver.ACTION_FIRE_REMINDER);
        intent.putExtra("reminder_id", "snooze_" + reqCode);
        intent.putExtra("title", title != null ? title : "Erinnerung");
        intent.putExtra("body", body != null ? body : "");
        intent.putExtra("due_time", dueTime != null ? dueTime : "");
        intent.putExtra("task_id", taskId != null ? taskId : "");
        intent.putExtra("subtask_id", subTaskId != null ? subTaskId : "");
        intent.putExtra("is_final", true);
        intent.putExtra("alarm_mode", alarmMode);
        intent.putExtra("notification_id", reqCode);

        PendingIntent pending = PendingIntent.getBroadcast(
            ctx.getApplicationContext(),
            reqCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        scheduleAlarm(alarmManager, triggerAtMs, pending);
    }

    /** Fires a sample alarm so that the lock screen can be tried out. */
    public static void scheduleTestAlarm(Context ctx, int seconds) {
        AlarmManager alarmManager = (AlarmManager) ctx.getApplicationContext().getSystemService(Context.ALARM_SERVICE);
        if (alarmManager == null) return;
        Intent intent = new Intent(ctx.getApplicationContext(), TaskReminderReceiver.class);
        intent.setAction(TaskReminderReceiver.ACTION_FIRE_REMINDER);
        intent.putExtra("title", "Test-Wecker");
        intent.putExtra("body", "So sieht dein Wecker aus");
        intent.putExtra("is_final", true);
        intent.putExtra("alarm_mode", true);
        intent.putExtra("notification_id", 49999);
        PendingIntent pending = PendingIntent.getBroadcast(ctx.getApplicationContext(), 49999, intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        scheduleAlarm(alarmManager, System.currentTimeMillis() + seconds * 1000L, pending);
    }

    private static void scheduleAlarm(AlarmManager alarmManager, long triggerAtMs, PendingIntent pending) {
        boolean canExact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarmManager.canScheduleExactAlarms();
        try {
            if (canExact) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    alarmManager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pending);
                } else {
                    alarmManager.setExact(AlarmManager.RTC_WAKEUP, triggerAtMs, pending);
                }
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pending);
            } else {
                alarmManager.set(AlarmManager.RTC_WAKEUP, triggerAtMs, pending);
            }
        } catch (SecurityException se) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pending);
            } else {
                alarmManager.set(AlarmManager.RTC_WAKEUP, triggerAtMs, pending);
            }
        }
    }

    private static void cancelAllScheduled(Context ctx) {
        AlarmManager alarmManager = (AlarmManager) ctx.getApplicationContext().getSystemService(Context.ALARM_SERVICE);
        Set<String> oldCodes = prefs(ctx).getStringSet(KEY_ACTIVE_REQUEST_CODES, null);
        if (alarmManager != null && oldCodes != null) {
            for (String codeStr : oldCodes) {
                try {
                    int reqCode = Integer.parseInt(codeStr);
                    Intent intent = new Intent(ctx.getApplicationContext(), TaskReminderReceiver.class);
                    intent.setAction(TaskReminderReceiver.ACTION_FIRE_REMINDER);
                    PendingIntent pending = PendingIntent.getBroadcast(
                        ctx.getApplicationContext(),
                        reqCode,
                        intent,
                        PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE
                    );
                    if (pending != null) {
                        alarmManager.cancel(pending);
                        pending.cancel();
                    }
                } catch (Exception ignored) {}
            }
        }
        prefs(ctx).edit().putStringSet(KEY_ACTIVE_REQUEST_CODES, new HashSet<>()).apply();
    }
}
