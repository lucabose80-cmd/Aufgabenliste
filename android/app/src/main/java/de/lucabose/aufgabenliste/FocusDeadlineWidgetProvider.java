package de.lucabose.aufgabenliste;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.View;
import android.widget.RemoteViews;
import org.json.JSONArray;
import org.json.JSONObject;

public class FocusDeadlineWidgetProvider extends AppWidgetProvider {
    public static final String ACTION_COMPLETE_FOCUS_TASK = "de.lucabose.aufgabenliste.WIDGET_COMPLETE_FOCUS_TASK";

    public static void refreshAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        ComponentName component = new ComponentName(context, FocusDeadlineWidgetProvider.class);
        int[] ids = manager.getAppWidgetIds(component);
        if (ids != null && ids.length > 0) {
            for (int id : ids) {
                updateAppWidget(context, manager, id);
            }
        }
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int appWidgetId : appWidgetIds) {
            updateAppWidget(context, appWidgetManager, appWidgetId);
        }
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager appWidgetManager, int appWidgetId, Bundle newOptions) {
        super.onAppWidgetOptionsChanged(context, appWidgetManager, appWidgetId, newOptions);
        updateAppWidget(context, appWidgetManager, appWidgetId);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (intent == null || intent.getAction() == null) return;
        if (ACTION_COMPLETE_FOCUS_TASK.equals(intent.getAction())) {
            String taskId = intent.getStringExtra("task_id");
            if (taskId != null && !taskId.isEmpty()) {
                WidgetDataStore.completeTaskOptimistically(context, taskId);
                refreshAll(context);
                TasksCompactWidgetProvider.refreshAll(context);
                DailyOverviewWidgetProvider.refreshAll(context);
            }
        }
    }

    private static int parseMinutes(String hhmm) {
        if (hhmm == null) return Integer.MAX_VALUE;
        String clean = hhmm.trim();
        if (!clean.matches("^\\d{1,2}:\\d{2}$")) return Integer.MAX_VALUE;
        String[] parts = clean.split(":");
        try {
            int h = Integer.parseInt(parts[0]);
            int m = Integer.parseInt(parts[1]);
            if (h < 0 || h > 23 || m < 0 || m > 59) return Integer.MAX_VALUE;
            return h * 60 + m;
        } catch (Exception e) {
            return Integer.MAX_VALUE;
        }
    }

    static void updateAppWidget(Context context, AppWidgetManager appWidgetManager, int appWidgetId) {
        JSONArray tasks = WidgetDataStore.getTasks(context);
        int doneToday = WidgetDataStore.getTasksDoneToday(context);
        int totalToday = WidgetDataStore.getTasksTotalToday(context);

        RemoteViews result = WidgetSizeHelper.buildResponsive(
            context,
            appWidgetManager,
            appWidgetId,
            260,
            140,
            (widthDp, heightDp) -> buildViews(context, appWidgetId, tasks, doneToday, totalToday, widthDp, heightDp)
        );
        appWidgetManager.updateAppWidget(appWidgetId, result);
    }

    private static RemoteViews buildViews(
            Context context,
            int appWidgetId,
            JSONArray tasks,
            int doneToday,
            int totalToday,
            int widthDp,
            int heightDp
    ) {
        boolean compact = heightDp < 105;
        boolean isLarge = !compact && heightDp >= 185;

        RemoteViews views = new RemoteViews(
            context.getPackageName(),
            compact ? R.layout.widget_focus_deadline_compact : R.layout.widget_focus_deadline
        );

        if (!compact) {
            int padPx = WidgetSizeHelper.dpToPx(context, isLarge ? 18 : 13);
            views.setViewPadding(R.id.widget_focus_root, padPx, padPx, padPx, padPx);
            views.setTextViewTextSize(R.id.tv_focus_eyebrow, TypedValue.COMPLEX_UNIT_SP, isLarge ? 11f : 9.5f);
            views.setTextViewTextSize(R.id.tv_focus_time_pill, TypedValue.COMPLEX_UNIT_SP, isLarge ? 12f : 10f);
            views.setTextViewTextSize(R.id.tv_focus_title, TypedValue.COMPLEX_UNIT_SP, isLarge ? 22f : 17f);
            views.setTextViewTextSize(R.id.tv_focus_sub, TypedValue.COMPLEX_UNIT_SP, isLarge ? 13f : 10.5f);
            views.setTextViewTextSize(R.id.tv_focus_progress_label, TypedValue.COMPLEX_UNIT_SP, isLarge ? 12f : 10f);
            views.setTextViewTextSize(R.id.btn_focus_complete, TypedValue.COMPLEX_UNIT_SP, isLarge ? 13f : 11.5f);
            views.setInt(R.id.tv_focus_title, "setMaxLines", isLarge ? 3 : 2);
        }

        int openCount = tasks.length();
        JSONObject focusTask = null;
        int focusIdx = -1;
        int bestMins = Integer.MAX_VALUE;
        for (int i = 0; i < openCount; i++) {
            JSONObject obj = tasks.optJSONObject(i);
            if (obj == null) continue;
            int mins = parseMinutes(obj.optString("dueTime", ""));
            if (mins < bestMins) {
                bestMins = mins;
                focusTask = obj;
                focusIdx = i;
            }
        }
        if (focusTask == null && openCount > 0) {
            focusTask = tasks.optJSONObject(0);
            focusIdx = 0;
        }

        // Find next-up task for extra context when widget is Large
        JSONObject nextTask = null;
        int nextMins = Integer.MAX_VALUE;
        if (isLarge && openCount > 1) {
            for (int i = 0; i < openCount; i++) {
                if (i == focusIdx) continue;
                JSONObject obj = tasks.optJSONObject(i);
                if (obj == null) continue;
                int mins = parseMinutes(obj.optString("dueTime", ""));
                if (nextTask == null || mins < nextMins) {
                    nextMins = mins;
                    nextTask = obj;
                }
            }
        }

        if (focusTask == null) {
            if (!compact) {
                views.setTextViewText(R.id.tv_focus_eyebrow, "TAGESFOKUS");
                views.setTextColor(R.id.tv_focus_eyebrow, 0xFF7FA98B);
                views.setTextViewText(R.id.tv_focus_sub, "Genieße den Rest des Tages");
            }
            views.setViewVisibility(R.id.tv_focus_time_pill, View.GONE);
            views.setTextViewText(R.id.tv_focus_title, "Alles erledigt ✓");
            views.setViewVisibility(R.id.btn_focus_complete, View.GONE);
        } else {
            String taskId = focusTask.optString("id", "");
            String title = focusTask.optString("title", "Aufgabe");
            String dueTime = focusTask.optString("dueTime", "").trim();

            String subText;
            if (isLarge && nextTask != null) {
                String ntTitle = nextTask.optString("title", "Aufgabe");
                String ntTime = nextTask.optString("dueTime", "").trim();
                StringBuilder sb = new StringBuilder("Danach: ").append(ntTitle);
                if (!ntTime.isEmpty()) {
                    sb.append(" (").append(ntTime).append(")");
                }
                if (openCount > 2) {
                    sb.append(" · +").append(openCount - 2).append(" weitere");
                }
                subText = sb.toString();
            } else if (openCount > 1) {
                subText = "+" + (openCount - 1) + " weitere offen";
            } else {
                subText = dueTime.isEmpty() ? "Keine Uhrzeit gesetzt" : "Letzte Aufgabe für heute";
            }

            if (!dueTime.isEmpty()) {
                if (!compact) {
                    views.setTextViewText(R.id.tv_focus_eyebrow, "NÄCHSTE FRIST");
                    views.setTextColor(R.id.tv_focus_eyebrow, 0xFFD9825B);
                    views.setTextViewText(R.id.tv_focus_sub, subText);
                }
                views.setViewVisibility(R.id.tv_focus_time_pill, View.VISIBLE);
                views.setTextViewText(R.id.tv_focus_time_pill, compact ? dueTime : ("bis " + dueTime));
            } else {
                if (!compact) {
                    views.setTextViewText(R.id.tv_focus_eyebrow, "NÄCHSTER SCHRITT");
                    views.setTextColor(R.id.tv_focus_eyebrow, 0xFFE2B164);
                    views.setTextViewText(R.id.tv_focus_sub, subText);
                }
                views.setViewVisibility(R.id.tv_focus_time_pill, View.GONE);
            }

            views.setTextViewText(R.id.tv_focus_title, title);

            if (!taskId.isEmpty()) {
                views.setViewVisibility(R.id.btn_focus_complete, View.VISIBLE);
                views.setTextViewText(R.id.btn_focus_complete, compact ? "✓" : "✓ Erledigt");
                Intent doneIntent = new Intent(context, FocusDeadlineWidgetProvider.class);
                doneIntent.setAction(ACTION_COMPLETE_FOCUS_TASK);
                doneIntent.putExtra("task_id", taskId);
                PendingIntent donePending = PendingIntent.getBroadcast(
                    context,
                    610 + (appWidgetId % 50),
                    doneIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                );
                views.setOnClickPendingIntent(R.id.btn_focus_complete, donePending);
            } else {
                views.setViewVisibility(R.id.btn_focus_complete, View.GONE);
            }
        }

        if (!compact) {
            if (totalToday > 0) {
                int pct = Math.min(100, Math.max(0, Math.round((doneToday * 100f) / totalToday)));
                boolean complete = doneToday >= totalToday;
                views.setTextViewText(R.id.tv_focus_progress_label, doneToday + "/" + totalToday + " erledigt");
                if (complete) {
                    views.setViewVisibility(R.id.pb_focus_terracotta, View.GONE);
                    views.setViewVisibility(R.id.pb_focus_sage, View.VISIBLE);
                    views.setProgressBar(R.id.pb_focus_sage, 100, pct, false);
                } else {
                    views.setViewVisibility(R.id.pb_focus_sage, View.GONE);
                    views.setViewVisibility(R.id.pb_focus_terracotta, View.VISIBLE);
                    views.setProgressBar(R.id.pb_focus_terracotta, 100, pct, false);
                }
            } else {
                views.setTextViewText(R.id.tv_focus_progress_label, openCount + " offen");
                views.setViewVisibility(R.id.pb_focus_sage, View.GONE);
                views.setViewVisibility(R.id.pb_focus_terracotta, View.VISIBLE);
                views.setProgressBar(R.id.pb_focus_terracotta, 100, 0, false);
            }
        }

        Intent openIntent = new Intent(context, MainActivity.class);
        openIntent.setAction("de.lucabose.aufgabenliste.OPEN_TAB_home");
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        openIntent.putExtra("open_tab", "home");
        PendingIntent openPending = PendingIntent.getActivity(
            context, 600, openIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        views.setOnClickPendingIntent(R.id.widget_focus_root, openPending);

        return views;
    }
}
