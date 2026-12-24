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
import android.view.View;
import android.view.WindowManager;
import android.widget.TextView;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.app.NotificationManagerCompat;

public class TaskAlarmActivity extends AppCompatActivity {
    private Ringtone ringtone;
    private Vibrator vibrator;
    private int notificationId;
    private String taskId;
    private String subTaskId;
    private String alarmTitle;
    private String alarmBody;
    private String dueTime;
    private boolean alarmMode;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
            KeyguardManager km = (KeyguardManager) getSystemService(Context.KEYGUARD_SERVICE);
            if (km != null) {
                km.requestDismissKeyguard(this, null);
            }
        } else {
            getWindow().addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                    | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
                    | WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD
            );
        }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        setContentView(R.layout.activity_task_alarm);

        Intent intent = getIntent();
        notificationId = intent.getIntExtra("notification_id", 0);
        taskId = intent.getStringExtra("task_id");
        subTaskId = intent.getStringExtra("subtask_id");
        alarmTitle = intent.getStringExtra("title");
        alarmBody = intent.getStringExtra("body");
        dueTime = intent.getStringExtra("due_time");
        alarmMode = intent.getBooleanExtra("alarm_mode", true);

        if (alarmTitle == null || alarmTitle.trim().isEmpty()) {
            alarmTitle = "Aufgabe fällig";
        }
        if (alarmBody == null) alarmBody = "";
        if (dueTime == null) dueTime = "";

        TextView tvEyebrow = findViewById(R.id.tv_alarm_eyebrow);
        TextView tvClock = findViewById(R.id.tv_alarm_clock);
        TextView tvTitle = findViewById(R.id.tv_alarm_title);
        TextView tvBody = findViewById(R.id.tv_alarm_body);
        TextView btnComplete = findViewById(R.id.btn_alarm_complete);
        TextView btnSnooze = findViewById(R.id.btn_alarm_snooze);
        TextView btnOpen = findViewById(R.id.btn_alarm_open);

        tvEyebrow.setText(!dueTime.isEmpty() ? "DRINGEND · BIS " + dueTime : "DRINGEND · WECKER");
        if (!dueTime.isEmpty()) {
            tvClock.setText(dueTime);
            tvClock.setVisibility(View.VISIBLE);
        } else {
            tvClock.setVisibility(View.GONE);
        }
        tvTitle.setText(alarmBody.isEmpty() ? alarmTitle : alarmBody);
        tvBody.setText(alarmBody.isEmpty() ? "Tippe unten zum Abhaken oder schlummern." : alarmTitle);

        boolean canDirectComplete = taskId != null && !taskId.isEmpty() && (subTaskId == null || subTaskId.isEmpty());
        btnComplete.setVisibility(canDirectComplete ? View.VISIBLE : View.GONE);

        btnComplete.setOnClickListener(v -> {
            stopAlert();
            if (canDirectComplete) {
                WidgetDataStore.completeTaskOptimistically(this, taskId);
                TasksCompactWidgetProvider.refreshAll(this);
                DailyOverviewWidgetProvider.refreshAll(this);
                FocusDeadlineWidgetProvider.refreshAll(this);
            }
            cancelNotification();
            finish();
        });

        btnSnooze.setOnClickListener(v -> {
            stopAlert();
            TaskReminderScheduler.scheduleSnoozeAlarm(
                this,
                taskId != null ? taskId : "",
                subTaskId != null ? subTaskId : "",
                alarmTitle,
                alarmBody,
                dueTime,
                alarmMode,
                10
            );
            cancelNotification();
            finish();
        });

        btnOpen.setOnClickListener(v -> {
            stopAlert();
            cancelNotification();
            Intent openIntent = new Intent(this, MainActivity.class);
            openIntent.setAction("de.lucabose.aufgabenliste.OPEN_TAB_home");
            openIntent.putExtra("open_tab", "home");
            openIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            startActivity(openIntent);
            finish();
        });

        startAlert();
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

    private void cancelNotification() {
        if (notificationId != 0) {
            try {
                NotificationManagerCompat.from(this).cancel(notificationId);
            } catch (Exception ignored) {}
        }
    }

    @Override
    protected void onDestroy() {
        stopAlert();
        super.onDestroy();
    }
}
