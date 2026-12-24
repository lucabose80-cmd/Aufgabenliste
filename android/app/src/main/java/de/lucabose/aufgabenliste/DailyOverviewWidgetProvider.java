package de.lucabose.aufgabenliste;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.widget.RemoteViews;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

public class DailyOverviewWidgetProvider extends AppWidgetProvider {

    public static void refreshAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        ComponentName component = new ComponentName(context, DailyOverviewWidgetProvider.class);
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

    private static PendingIntent tabIntent(Context context, String tab, int requestCode) {
        Intent openIntent = new Intent(context, MainActivity.class);
        openIntent.setAction("de.lucabose.aufgabenliste.OPEN_TAB_" + tab);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        openIntent.putExtra("open_tab", tab);
        return PendingIntent.getActivity(
            context, requestCode, openIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    static void updateAppWidget(Context context, AppWidgetManager appWidgetManager, int appWidgetId) {
        Bundle opts = appWidgetManager.getAppWidgetOptions(appWidgetId);
        int heightDp = opts != null ? opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 64) : 64;
        boolean compact = heightDp < 105;

        RemoteViews views = new RemoteViews(
            context.getPackageName(),
            compact ? R.layout.widget_daily_overview_compact : R.layout.widget_daily_overview
        );

        if (!compact) {
            try {
                String dateStr = new SimpleDateFormat("EEE, d. MMM", Locale.GERMAN).format(new Date());
                views.setTextViewText(R.id.tv_overview_date, dateStr);
            } catch (Exception e) {
                views.setTextViewText(R.id.tv_overview_date, "Heute");
            }
        }

        // Tile 1: Tasks
        int openTasks = WidgetDataStore.getTasks(context).length();
        int doneToday = WidgetDataStore.getTasksDoneToday(context);
        int totalToday = WidgetDataStore.getTasksTotalToday(context);
        if (totalToday > 0) {
            views.setTextViewText(R.id.tv_overview_tasks_value, doneToday + "/" + totalToday);
            if (!compact) {
                if (openTasks == 0) {
                    views.setTextViewText(R.id.tv_overview_tasks_sub, "Alles erledigt ✓");
                    views.setTextColor(R.id.tv_overview_tasks_sub, 0xFF7FA98B);
                } else {
                    views.setTextViewText(R.id.tv_overview_tasks_sub, openTasks + " offen");
                    views.setTextColor(R.id.tv_overview_tasks_sub, 0xFFB8ACA0);
                }
            }
        } else {
            views.setTextViewText(R.id.tv_overview_tasks_value, openTasks == 0 ? "0 ✓" : (openTasks + (compact ? "" : " offen")));
            if (!compact) {
                views.setTextViewText(R.id.tv_overview_tasks_sub, openTasks == 0 ? "Alles erledigt" : "Heute fällig");
                views.setTextColor(R.id.tv_overview_tasks_sub, openTasks == 0 ? 0xFF7FA98B : 0xFFB8ACA0);
            }
        }

        // Tile 2: Reading
        JSONObject readingStats = WidgetDataStore.getReadingStats(context);
        boolean running = WidgetDataStore.isTimerRunning(context);
        int todayMinutes = readingStats.optInt("todayMinutes", 0);
        int goalMinutes = readingStats.optInt("goalMinutes", 0);
        int streakDays = readingStats.optInt("streakDays", 0);
        String activeBookName = WidgetDataStore.getSelectedBookName(context);

        if (running) {
            views.setTextViewText(R.id.tv_overview_reading_value, "Läuft");
            views.setTextColor(R.id.tv_overview_reading_value, 0xFFD9825B);
            if (!compact) {
                views.setTextViewText(R.id.tv_overview_reading_sub,
                    (activeBookName != null && !activeBookName.isEmpty()) ? activeBookName : "Timer aktiv");
                views.setTextColor(R.id.tv_overview_reading_sub, 0xFFB8ACA0);
            }
        } else {
            views.setTextViewText(R.id.tv_overview_reading_value, todayMinutes + " Min");
            views.setTextColor(R.id.tv_overview_reading_value, 0xFFF3ECE4);
            if (!compact) {
                if (goalMinutes > 0) {
                    boolean reached = todayMinutes >= goalMinutes;
                    views.setTextViewText(R.id.tv_overview_reading_sub, reached ? ("Ziel " + goalMinutes + "m ✓") : ("Ziel " + goalMinutes + " Min"));
                    views.setTextColor(R.id.tv_overview_reading_sub, reached ? 0xFF7FA98B : 0xFFB8ACA0);
                } else {
                    views.setTextViewText(R.id.tv_overview_reading_sub, streakDays + " Tage Serie");
                    views.setTextColor(R.id.tv_overview_reading_sub, 0xFFB8ACA0);
                }
            }
        }

        // Tile 3: Shopping
        int shoppingCount = WidgetDataStore.getShoppingItems(context).length();
        String listName = WidgetDataStore.getShoppingListName(context);
        views.setTextViewText(R.id.tv_overview_shopping_value, shoppingCount == 0 ? "0 ✓" : (shoppingCount + (compact ? "" : " offen")));
        if (!compact) {
            views.setTextViewText(R.id.tv_overview_shopping_sub,
                shoppingCount == 0 ? "Alles da" : ((listName != null && !listName.isEmpty()) ? listName : "Einkaufsliste"));
            views.setTextColor(R.id.tv_overview_shopping_sub, shoppingCount == 0 ? 0xFF7FA98B : 0xFFB8ACA0);
        }

        // Deep link click targets
        views.setOnClickPendingIntent(R.id.widget_daily_root, tabIntent(context, "home", 600));
        views.setOnClickPendingIntent(R.id.tile_overview_tasks, tabIntent(context, "home", 601));
        views.setOnClickPendingIntent(R.id.tile_overview_reading, tabIntent(context, "reading-speed", 602));
        views.setOnClickPendingIntent(R.id.tile_overview_shopping, tabIntent(context, "shopping", 603));

        appWidgetManager.updateAppWidget(appWidgetId, views);
    }
}
