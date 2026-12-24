package de.lucabose.aufgabenliste;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;
import org.json.JSONArray;
import org.json.JSONObject;

public class TasksCompactWidgetProvider extends AppWidgetProvider {
    public static final String ACTION_COMPLETE_TASK = "de.lucabose.aufgabenliste.WIDGET_COMPLETE_TASK";

    private static final int[] ROW_IDS = {
        R.id.row_task_0, R.id.row_task_1, R.id.row_task_2,
        R.id.row_task_3, R.id.row_task_4, R.id.row_task_5,
        R.id.row_task_6, R.id.row_task_7, R.id.row_task_8,
        R.id.row_task_9, R.id.row_task_10, R.id.row_task_11
    };
    private static final int[] DOT_IDS = {
        R.id.dot_task_0, R.id.dot_task_1, R.id.dot_task_2,
        R.id.dot_task_3, R.id.dot_task_4, R.id.dot_task_5,
        R.id.dot_task_6, R.id.dot_task_7, R.id.dot_task_8,
        R.id.dot_task_9, R.id.dot_task_10, R.id.dot_task_11
    };
    private static final int[] TEXT_IDS = {
        R.id.tv_task_0, R.id.tv_task_1, R.id.tv_task_2,
        R.id.tv_task_3, R.id.tv_task_4, R.id.tv_task_5,
        R.id.tv_task_6, R.id.tv_task_7, R.id.tv_task_8,
        R.id.tv_task_9, R.id.tv_task_10, R.id.tv_task_11
    };
    private static final int[] TIME_IDS = {
        R.id.tv_task_time_0, R.id.tv_task_time_1, R.id.tv_task_time_2,
        R.id.tv_task_time_3, R.id.tv_task_time_4, R.id.tv_task_time_5,
        R.id.tv_task_time_6, R.id.tv_task_time_7, R.id.tv_task_time_8,
        R.id.tv_task_time_9, R.id.tv_task_time_10, R.id.tv_task_time_11
    };

    public static void refreshAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        ComponentName component = new ComponentName(context, TasksCompactWidgetProvider.class);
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

        if (ACTION_COMPLETE_TASK.equals(intent.getAction())) {
            String taskId = intent.getStringExtra("task_id");
            if (taskId != null && !taskId.isEmpty()) {
                WidgetDataStore.completeTaskOptimistically(context, taskId);
                refreshAll(context);
                DailyOverviewWidgetProvider.refreshAll(context);
                FocusDeadlineWidgetProvider.refreshAll(context);
            }
        }
    }

    static void updateAppWidget(Context context, AppWidgetManager appWidgetManager, int appWidgetId) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_tasks_compact);

        Bundle opts = appWidgetManager.getAppWidgetOptions(appWidgetId);
        int heightDp = opts != null ? opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 140) : 140;

        JSONArray tasks = WidgetDataStore.getTasks(context);
        int totalOpen = tasks.length();
        int doneToday = WidgetDataStore.getTasksDoneToday(context);
        int totalToday = WidgetDataStore.getTasksTotalToday(context);

        boolean allDone = totalOpen == 0 && totalToday > 0;
        if (totalToday > 0) {
            views.setTextViewText(R.id.tv_tasks_count, doneToday + "/" + totalToday + (allDone ? " ✓" : ""));
        } else {
            views.setTextViewText(R.id.tv_tasks_count, totalOpen == 0 ? "0 offen" : totalOpen + " offen");
        }
        views.setTextColor(R.id.tv_tasks_count, allDone ? 0xFF7FA98B : 0xFFD9825B);

        int headerReserveDp = totalToday > 0 ? 74 : 58;
        int capacity = Math.max(2, Math.min(ROW_IDS.length, (heightDp - headerReserveDp) / 22));

        if (totalToday > 0) {
            int pct = Math.min(100, Math.max(0, Math.round((doneToday * 100f) / totalToday)));
            if (doneToday >= totalToday) {
                views.setViewVisibility(R.id.pb_tasks_terracotta, View.GONE);
                views.setViewVisibility(R.id.pb_tasks_sage, View.VISIBLE);
                views.setProgressBar(R.id.pb_tasks_sage, 100, pct, false);
            } else {
                views.setViewVisibility(R.id.pb_tasks_sage, View.GONE);
                views.setViewVisibility(R.id.pb_tasks_terracotta, View.VISIBLE);
                views.setProgressBar(R.id.pb_tasks_terracotta, 100, pct, false);
            }
        } else {
            views.setViewVisibility(R.id.pb_tasks_terracotta, View.GONE);
            views.setViewVisibility(R.id.pb_tasks_sage, View.GONE);
        }

        if (totalOpen == 0) {
            views.setViewVisibility(R.id.tv_tasks_empty, View.VISIBLE);
            views.setViewVisibility(R.id.tv_tasks_more, View.GONE);
            for (int i = 0; i < ROW_IDS.length; i++) {
                views.setViewVisibility(ROW_IDS[i], View.GONE);
            }
        } else {
            views.setViewVisibility(R.id.tv_tasks_empty, View.GONE);
            boolean hasMore = totalOpen > capacity;
            int visibleRows = hasMore ? Math.max(1, capacity - 1) : Math.min(totalOpen, capacity);

            for (int i = 0; i < ROW_IDS.length; i++) {
                if (i < visibleRows) {
                    JSONObject item = tasks.optJSONObject(i);
                    String taskId = item != null ? item.optString("id", "") : "";
                    String title = item != null ? item.optString("title", "") : "";
                    String dueTime = item != null ? item.optString("dueTime", "") : "";
                    String colorStr = item != null ? item.optString("color", "#D9825B") : "#D9825B";

                    views.setViewVisibility(ROW_IDS[i], View.VISIBLE);
                    views.setTextViewText(TEXT_IDS[i], title);

                    if (dueTime != null && !dueTime.trim().isEmpty()) {
                        views.setViewVisibility(TIME_IDS[i], View.VISIBLE);
                        views.setTextViewText(TIME_IDS[i], dueTime.trim());
                    } else {
                        views.setViewVisibility(TIME_IDS[i], View.GONE);
                    }

                    try {
                        int parsedColor = Color.parseColor(colorStr);
                        views.setInt(DOT_IDS[i], "setColorFilter", parsedColor);
                    } catch (Exception e) {
                        views.setInt(DOT_IDS[i], "setColorFilter", 0xFFD9825B);
                    }

                    if (!taskId.isEmpty()) {
                        Intent completeIntent = new Intent(context, TasksCompactWidgetProvider.class);
                        completeIntent.setAction(ACTION_COMPLETE_TASK);
                        completeIntent.putExtra("task_id", taskId);
                        PendingIntent completePending = PendingIntent.getBroadcast(
                            context,
                            310 + i,
                            completeIntent,
                            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                        );
                        views.setOnClickPendingIntent(ROW_IDS[i], completePending);
                    }
                } else {
                    views.setViewVisibility(ROW_IDS[i], View.GONE);
                }
            }

            if (hasMore) {
                views.setViewVisibility(R.id.tv_tasks_more, View.VISIBLE);
                views.setTextViewText(R.id.tv_tasks_more, "+" + (totalOpen - visibleRows) + " weitere");
            } else {
                views.setViewVisibility(R.id.tv_tasks_more, View.GONE);
            }
        }

        // Open Tasks ("home") tab when tapping root, header, empty state, or "+more"
        Intent openIntent = new Intent(context, MainActivity.class);
        openIntent.setAction("de.lucabose.aufgabenliste.OPEN_TAB_home");
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        openIntent.putExtra("open_tab", "home");
        PendingIntent openPending = PendingIntent.getActivity(
            context, 300, openIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        views.setOnClickPendingIntent(R.id.widget_tasks_root, openPending);
        views.setOnClickPendingIntent(R.id.layout_tasks_header, openPending);
        views.setOnClickPendingIntent(R.id.tv_tasks_empty, openPending);
        views.setOnClickPendingIntent(R.id.tv_tasks_more, openPending);

        appWidgetManager.updateAppWidget(appWidgetId, views);
    }
}
