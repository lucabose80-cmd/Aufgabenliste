package de.lucabose.aufgabenliste;

import android.app.KeyguardManager;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.view.LayoutInflater;
import android.view.View;
import android.view.WindowManager;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.app.NotificationManagerCompat;
import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

public class TaskAlarmActivity extends AppCompatActivity {
    private static class AlarmEntry {
        final String key;
        final String taskId;
        final String subTaskId;
        final String title;
        final String body;
        final String dueTime;
        final int notificationId;
        final boolean alarmMode;

        AlarmEntry(String key, String taskId, String subTaskId, String title, String body, String dueTime, int notificationId, boolean alarmMode) {
            this.key = key;
            this.taskId = taskId != null ? taskId : "";
            this.subTaskId = subTaskId != null ? subTaskId : "";
            this.title = (title != null && !title.trim().isEmpty()) ? title.trim() : "Aufgabe fällig";
            this.body = body != null ? body.trim() : "";
            this.dueTime = dueTime != null ? dueTime.trim() : "";
            this.notificationId = notificationId;
            this.alarmMode = alarmMode;
        }

        boolean canDirectComplete() {
            return !taskId.isEmpty() && subTaskId.isEmpty();
        }
    }

    private Ringtone ringtone;
    private Vibrator vibrator;
    private final List<AlarmEntry> activeAlarms = new ArrayList<>();
    private final Set<Integer> notificationIds = new HashSet<>();

    private TextView tvEyebrow;
    private View layoutSingle;
    private TextView tvClock;
    private TextView tvTitle;
    private TextView tvBody;
    private ScrollView scrollMulti;
    private LinearLayout layoutItems;
    private TextView btnComplete;
    private TextView btnSnooze;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        } else {
            getWindow().addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                    | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
            );
        }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        setContentView(R.layout.activity_task_alarm);

        tvEyebrow = findViewById(R.id.tv_alarm_eyebrow);
        layoutSingle = findViewById(R.id.layout_alarm_single);
        tvClock = findViewById(R.id.tv_alarm_clock);
        tvTitle = findViewById(R.id.tv_alarm_title);
        tvBody = findViewById(R.id.tv_alarm_body);
        scrollMulti = findViewById(R.id.scroll_alarm_multi);
        layoutItems = findViewById(R.id.layout_alarm_items);
        btnComplete = findViewById(R.id.btn_alarm_complete);
        btnSnooze = findViewById(R.id.btn_alarm_snooze);
        TextView btnOpen = findViewById(R.id.btn_alarm_open);

        btnComplete.setOnClickListener(v -> {
            stopAlert();
            boolean changed = false;
            for (AlarmEntry entry : activeAlarms) {
                if (entry.canDirectComplete()) {
                    WidgetDataStore.completeTaskOptimistically(this, entry.taskId);
                    changed = true;
                }
            }
            if (changed) {
                refreshWidgets();
            }
            cancelAllNotifications();
            finish();
        });

        btnSnooze.setOnClickListener(v -> {
            stopAlert();
            for (AlarmEntry entry : activeAlarms) {
                TaskReminderScheduler.scheduleSnoozeAlarm(
                    this,
                    entry.taskId,
                    entry.subTaskId,
                    entry.title,
                    entry.body,
                    entry.dueTime,
                    entry.alarmMode,
                    10
                );
            }
            cancelAllNotifications();
            finish();
        });

        btnOpen.setOnClickListener(v -> {
            stopAlert();
            cancelAllNotifications();
            unlockAndOpenApp();
        });

        ingestIntent(getIntent());
        ingestDueTasksFromStore();
        renderAlarms();
        startAlert();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        ingestIntent(intent);
        ingestDueTasksFromStore();
        renderAlarms();
        if (ringtone == null || !ringtone.isPlaying()) {
            startAlert();
        }
    }

    // Asking for the PIN only here keeps the PIN prompt from covering the alarm itself
    private void unlockAndOpenApp() {
        KeyguardManager km = (KeyguardManager) getSystemService(Context.KEYGUARD_SERVICE);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && km != null && km.isKeyguardLocked()) {
            km.requestDismissKeyguard(this, new KeyguardManager.KeyguardDismissCallback() {
                @Override
                public void onDismissSucceeded() {
                    openApp();
                }
            });
            return;
        }
        openApp();
    }

    private void openApp() {
        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.setAction("de.lucabose.aufgabenliste.OPEN_TAB_home");
        openIntent.putExtra("open_tab", "home");
        openIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        startActivity(openIntent);
        finish();
    }

    private void addOrUpdateEntry(AlarmEntry entry) {
        if (entry.notificationId != 0) {
            notificationIds.add(entry.notificationId);
        }
        for (int i = 0; i < activeAlarms.size(); i++) {
            if (activeAlarms.get(i).key.equals(entry.key)) {
                return;
            }
        }
        activeAlarms.add(entry);
    }

    private void ingestIntent(Intent intent) {
        if (intent == null) return;
        int notifId = intent.getIntExtra("notification_id", 0);
        String taskId = intent.getStringExtra("task_id");
        String subTaskId = intent.getStringExtra("subtask_id");
        String title = intent.getStringExtra("title");
        String body = intent.getStringExtra("body");
        String dueTime = intent.getStringExtra("due_time");
        boolean alarmMode = intent.getBooleanExtra("alarm_mode", true);

        String key = buildKey(taskId, subTaskId, title, body);
        addOrUpdateEntry(new AlarmEntry(key, taskId, subTaskId, title, body, dueTime, notifId, alarmMode));
    }

    private void ingestDueTasksFromStore() {
        JSONArray tasks = WidgetDataStore.getTasks(this);
        if (tasks == null || tasks.length() == 0) return;

        Calendar now = Calendar.getInstance();
        int nowMins = now.get(Calendar.HOUR_OF_DAY) * 60 + now.get(Calendar.MINUTE);

        for (int i = 0; i < tasks.length(); i++) {
            JSONObject obj = tasks.optJSONObject(i);
            if (obj == null) continue;
            String taskId = obj.optString("id", "");
            String title = obj.optString("title", "");
            String dueTime = obj.optString("dueTime", "").trim();
            if (taskId.isEmpty() || dueTime.isEmpty()) continue;

            int dueMins = parseMinutes(dueTime);
            if (dueMins < 0) continue;

            int diff = dueMins - nowMins;
            // Include overdue tasks (up to 6h past) and tasks due within the next 15 minutes
            if (diff <= 15 && diff >= -360) {
                String statusSub = diff < 0
                    ? ("Überfällig seit " + Math.abs(diff) + " Min")
                    : (diff == 0 ? "Jetzt fällig" : ("Fällig in " + diff + " Min"));
                String key = buildKey(taskId, "", title, "");
                addOrUpdateEntry(new AlarmEntry(key, taskId, "", title, statusSub, dueTime, 0, true));
            }
        }
    }

    private static String buildKey(String taskId, String subTaskId, String title, String body) {
        String tid = taskId != null ? taskId.trim() : "";
        String sid = subTaskId != null ? subTaskId.trim() : "";
        if (!tid.isEmpty()) {
            return tid + "|" + sid;
        }
        String t = title != null ? title.trim() : "";
        String b = body != null ? body.trim() : "";
        return "title|" + t + "|" + b;
    }

    private static int parseMinutes(String hhmm) {
        if (hhmm == null) return -1;
        String clean = hhmm.trim();
        if (!clean.matches("^\\d{1,2}:\\d{2}$")) return -1;
        String[] parts = clean.split(":");
        try {
            int h = Integer.parseInt(parts[0]);
            int m = Integer.parseInt(parts[1]);
            if (h < 0 || h > 23 || m < 0 || m > 59) return -1;
            return h * 60 + m;
        } catch (Exception e) {
            return -1;
        }
    }

    private void renderAlarms() {
        if (activeAlarms.isEmpty()) {
            stopAlert();
            cancelAllNotifications();
            finish();
            return;
        }

        if (activeAlarms.size() == 1) {
            AlarmEntry e = activeAlarms.get(0);
            layoutSingle.setVisibility(View.VISIBLE);
            scrollMulti.setVisibility(View.GONE);

            tvEyebrow.setText(!e.dueTime.isEmpty() ? "DRINGEND · BIS " + e.dueTime : "DRINGEND · WECKER");
            if (!e.dueTime.isEmpty()) {
                tvClock.setText(e.dueTime);
                tvClock.setVisibility(View.VISIBLE);
            } else {
                tvClock.setVisibility(View.GONE);
            }
            tvTitle.setText(e.body.isEmpty() ? e.title : e.body);
            tvBody.setText(e.body.isEmpty() ? "Tippe unten zum Abhaken oder schlummern." : e.title);

            btnComplete.setVisibility(e.canDirectComplete() ? View.VISIBLE : View.GONE);
            btnComplete.setText("✓  Jetzt abhaken");
            btnSnooze.setText("+10 Min schlummern");
            return;
        }

        // Multi-alarm list view
        layoutSingle.setVisibility(View.GONE);
        scrollMulti.setVisibility(View.VISIBLE);
        tvEyebrow.setText(activeAlarms.size() + " FÄLLIGE AUFGABEN");

        layoutItems.removeAllViews();
        LayoutInflater inflater = LayoutInflater.from(this);
        boolean anyCompletable = false;

        for (AlarmEntry entry : new ArrayList<>(activeAlarms)) {
            if (entry.canDirectComplete()) anyCompletable = true;
            View row = inflater.inflate(R.layout.item_alarm_task, layoutItems, false);
            TextView tvTime = row.findViewById(R.id.tv_item_alarm_time);
            TextView tvRowTitle = row.findViewById(R.id.tv_item_alarm_title);
            TextView tvRowSub = row.findViewById(R.id.tv_item_alarm_sub);
            TextView btnDone = row.findViewById(R.id.btn_item_alarm_done);

            if (!entry.dueTime.isEmpty()) {
                tvTime.setText("bis " + entry.dueTime);
                tvTime.setVisibility(View.VISIBLE);
            } else {
                tvTime.setVisibility(View.GONE);
            }

            boolean fromNotification = !entry.body.isEmpty() && !entry.body.startsWith("Überfällig") && !entry.body.startsWith("Fällig") && !entry.body.startsWith("Jetzt");
            tvRowTitle.setText(fromNotification ? entry.body : entry.title);
            String subText = fromNotification ? entry.title : entry.body;
            if (!subText.isEmpty()) {
                tvRowSub.setText(subText);
                tvRowSub.setVisibility(View.VISIBLE);
            } else {
                tvRowSub.setVisibility(View.GONE);
            }

            btnDone.setVisibility(entry.canDirectComplete() ? View.VISIBLE : View.GONE);
            btnDone.setOnClickListener(v -> {
                if (entry.canDirectComplete()) {
                    WidgetDataStore.completeTaskOptimistically(this, entry.taskId);
                    refreshWidgets();
                }
                if (entry.notificationId != 0) {
                    try {
                        NotificationManagerCompat.from(this).cancel(entry.notificationId);
                    } catch (Exception ignored) {}
                    notificationIds.remove(entry.notificationId);
                }
                activeAlarms.remove(entry);
                renderAlarms();
            });

            layoutItems.addView(row);
        }

        btnComplete.setVisibility(anyCompletable ? View.VISIBLE : View.GONE);
        btnComplete.setText("✓  Alle abhaken");
        btnSnooze.setText("+10 Min für alle");
    }

    private void refreshWidgets() {
        TasksCompactWidgetProvider.refreshAll(this);
        DailyOverviewWidgetProvider.refreshAll(this);
        FocusDeadlineWidgetProvider.refreshAll(this);
    }

    private void startAlert() {
        try {
            Uri alarmUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
            if (alarmUri == null) {
                alarmUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
            }
            if (alarmUri != null) {
                ringtone = RingtoneManager.getRingtone(getApplicationContext(), alarmUri);
                if (ringtone != null) {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                        ringtone.setAudioAttributes(
                            new AudioAttributes.Builder()
                                .setUsage(AudioAttributes.USAGE_ALARM)
                                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                                .build()
                        );
                    }
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                        ringtone.setLooping(true);
                    }
                    ringtone.play();
                }
            }
        } catch (Exception ignored) {}

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                VibratorManager vm = (VibratorManager) getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
                if (vm != null) vibrator = vm.getDefaultVibrator();
            } else {
                vibrator = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
            }
            if (vibrator != null && vibrator.hasVibrator()) {
                long[] pattern = new long[]{0, 450, 350, 450, 900};
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    vibrator.vibrate(VibrationEffect.createWaveform(pattern, 0));
                } else {
                    vibrator.vibrate(pattern, 0);
                }
            }
        } catch (Exception ignored) {}
    }

    private void stopAlert() {
        try {
            if (ringtone != null && ringtone.isPlaying()) {
                ringtone.stop();
            }
        } catch (Exception ignored) {}
        ringtone = null;

        try {
            if (vibrator != null) {
                vibrator.cancel();
            }
        } catch (Exception ignored) {}
        vibrator = null;
    }

    private void cancelAllNotifications() {
        NotificationManagerCompat nm = NotificationManagerCompat.from(this);
        for (Integer id : notificationIds) {
            if (id != null && id != 0) {
                try {
                    nm.cancel(id);
                } catch (Exception ignored) {}
            }
        }
        notificationIds.clear();
    }

    @Override
    protected void onDestroy() {
        stopAlert();
        super.onDestroy();
    }
}
