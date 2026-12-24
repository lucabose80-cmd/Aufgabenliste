package de.lucabose.aufgabenliste;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.View;
import android.widget.RemoteViews;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.ArrayList;
import java.util.List;

public class TasksCompactWidgetProvider extends AppWidgetProvider {
    public static final String ACTION_COMPLETE_TASK = "de.lucabose.aufgabenliste.WIDGET_COMPLETE_TASK";

    private static final int[] ROW_IDS = {
        R.id.row_task_0, R.id.row_task_1, R.id.row_task_2, R.id.row_task_3,
        R.id.row_task_4, R.id.row_task_5, R.id.row_task_6, R.id.row_task_7,
        R.id.row_task_8, R.id.row_task_9, R.id.row_task_10, R.id.row_task_11,
        R.id.row_task_12, R.id.row_task_13, R.id.row_task_14, R.id.row_task_15
    };
    private static final int[] DOT_IDS = {
        R.id.dot_task_0, R.id.dot_task_1, R.id.dot_task_2, R.id.dot_task_3,
        R.id.dot_task_4, R.id.dot_task_5, R.id.dot_task_6, R.id.dot_task_7,
        R.id.dot_task_8, R.id.dot_task_9, R.id.dot_task_10, R.id.dot_task_11,
        R.id.dot_task_12, R.id.dot_task_13, R.id.dot_task_14, R.id.dot_task_15
    };
    private static final int[] TEXT_IDS = {
        R.id.tv_task_0, R.id.tv_task_1, R.id.tv_task_2, R.id.tv_task_3,
        R.id.tv_task_4, R.id.tv_task_5, R.id.tv_task_6, R.id.tv_task_7,
        R.id.tv_task_8, R.id.tv_task_9, R.id.tv_task_10, R.id.tv_task_11,
        R.id.tv_task_12, R.id.tv_task_13, R.id.tv_task_14, R.id.tv_task_15
    };
    private static final int[] TIME_IDS = {
        R.id.tv_task_time_0, R.id.tv_task_time_1, R.id.tv_task_time_2, R.id.tv_task_time_3,
        R.id.tv_task_time_4, R.id.tv_task_time_5, R.id.tv_task_time_6, R.id.tv_task_time_7,
        R.id.tv_task_time_8, R.id.tv_task_time_9, R.id.tv_task_time_10, R.id.tv_task_time_11,
        R.id.tv_task_time_12, R.id.tv_task_time_13, R.id.tv_task_time_14, R.id.tv_task_time_15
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

    private static List<JSONObject> getSortedTasks(JSONArray tasks) {
        List<JSONObject> list = new ArrayList<>();
        if (tasks == null) return list;
        for (int i = 0; i < tasks.length(); i++) {
            JSONObject obj = tasks.optJSONObject(i);
            if (obj != null) {
                list.add(obj);
            }
        }
        // TimSort is stable: timed tasks first in chronological order, then untimed tasks in original order
        list.sort((a, b) -> Integer.compare(
            parseMinutes(a.optString("dueTime", "")),
            parseMinutes(b.optString("dueTime", ""))
        ));
        return list;
    }

    static void updateAppWidget(Context context, AppWidgetManager appWidgetManager, int appWidgetId) {
        List<JSONObject> sortedTasks = getSortedTasks(WidgetDataStore.getTasks(context));
        int doneToday = WidgetDataStore.getTasksDoneToday(context);
        int totalToday = WidgetDataStore.getTasksTotalToday(context);

        RemoteViews result = WidgetSizeHelper.buildResponsive(
            context,
            appWidgetManager,
            appWidgetId,
            160,
            160,
            (widthDp, heightDp) -> buildViews(context, sortedTasks, doneToday, totalToday, widthDp, heightDp)
        );
        appWidgetManager.updateAppWidget(appWidgetId, result);
    }

    private static RemoteViews buildViews(
            Context context,
            List<JSONObject> tasks,
            int doneToday,
            int totalToday,
            int widthDp,
            int heightDp
    ) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_tasks_compact);

        boolean isCompact = heightDp < 120;
        boolean isLarge = heightDp >= 240;

        float headingSp = isCompact ? 13f : (isLarge ? 16f : 14.5f);
        float rowTextSp = isCompact ? 11f : (isLarge ? 13f : 12f);
        float timeSp = isCompact ? 9f : (isLarge ? 10.5f : 9.5f);
        int padDp = isCompact ? 10 : (isLarge ? 16 : 13);
        int padPx = WidgetSizeHelper.dpToPx(context, padDp);
        views.setViewPadding(R.id.widget_tasks_root, padPx, padPx, padPx, padPx);
        views.setTextViewTextSize(R.id.tv_tasks_heading, TypedValue.COMPLEX_UNIT_SP, headingSp);
        views.setTextViewTextSize(R.id.tv_tasks_count, TypedValue.COMPLEX_UNIT_SP, isLarge ? 11f : 10f);
        views.setTextViewTextSize(R.id.tv_tasks_more, TypedValue.COMPLEX_UNIT_SP, isLarge ? 11f : 10f);

        int totalOpen = tasks.size();
        boolean allDone = totalOpen == 0 && totalToday > 0;
        if (totalToday > 0) {
            views.setTextViewText(R.id.tv_tasks_count, doneToday + "/" + totalToday + (allDone ? " ✓" : ""));
        } else {
            views.setTextViewText(R.id.tv_tasks_count, totalOpen == 0 ? "0 offen" : totalOpen + " offen");
        }
        views.setTextColor(R.id.tv_tasks_count, allDone ? 0xFF7FA98B : 0xFFD9825B);

        int headerReserveDp = (totalToday > 0 ? 64 : 48);
        int rowHeightDp = isCompact ? 20 : (isLarge ? 26 : 23);
        int capacity = Math.max(2, Math.min(ROW_IDS.length, (heightDp - headerReserveDp) / rowHeightDp));
        int rowPadVPx = WidgetSizeHelper.dpToPx(context, isCompact ? 1 : (isLarge ? 4 : 2));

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
            views.setTextViewTextSize(R.id.tv_tasks_empty, TypedValue.COMPLEX_UNIT_SP, isLarge ? 14f : 12f);
            views.setViewVisibility(R.id.tv_tasks_more, View.GONE);
            for (int i = 0; i < ROW_IDS.length; i++) {
                views.setViewVisibility(ROW_IDS[i], View.GONE);
            }
        } else {
            views.setViewVisibility(R.id.tv_tasks_empty, View.GONE);
            boolean hasMore = totalOpen > capacity;
            int visibleRows = hasMore ? Math.max(1, capacity - 1) : Math.min(totalOpen, capacity);
            boolean showTimeBadge = widthDp >= 130;

            for (int i = 0; i < ROW_IDS.length; i++) {
                if (i < visibleRows) {
                    JSONObject item = tasks.get(i);
                    String taskId = item != null ? item.optString("id", "") : "";
                    String title = item != null ? item.optString("title", "") : "";
                    String dueTime = item != null ? item.optString("dueTime", "") : "";
                    String colorStr = item != null ? item.optString("color", "#D9825B") : "#D9825B";

                    views.setViewVisibility(ROW_IDS[i], View.VISIBLE);
                    views.setViewPadding(ROW_IDS[i], 0, rowPadVPx, 0, rowPadVPx);
                    views.setTextViewText(TEXT_IDS[i], title);
                    views.setTextViewTextSize(TEXT_IDS[i], TypedValue.COMPLEX_UNIT_SP, rowTextSp);

                    if (showTimeBadge && dueTime != null && !dueTime.trim().isEmpty()) {
                        views.setViewVisibility(TIME_IDS[i], View.VISIBLE);
                        views.setTextViewText(TIME_IDS[i], dueTime.trim());
                        views.setTextViewTextSize(TIME_IDS[i], TypedValue.COMPLEX_UNIT_SP, timeSp);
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

        return views;
    }
}
