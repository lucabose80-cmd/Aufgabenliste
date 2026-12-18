package de.lucabose.aufgabenliste;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.View;
import android.widget.RemoteViews;
import org.json.JSONObject;

public class ReadingTimerWidgetProvider extends AppWidgetProvider {
    public static final String ACTION_TOGGLE_TIMER = "de.lucabose.aufgabenliste.WIDGET_TOGGLE_TIMER";
    public static final String ACTION_FINISH_TIMER = "de.lucabose.aufgabenliste.WIDGET_FINISH_TIMER";
    public static final String ACTION_PREV_BOOK = "de.lucabose.aufgabenliste.WIDGET_PREV_BOOK";
    public static final String ACTION_NEXT_BOOK = "de.lucabose.aufgabenliste.WIDGET_NEXT_BOOK";

    public static void refreshAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        ComponentName component = new ComponentName(context, ReadingTimerWidgetProvider.class);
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

        String action = intent.getAction();
        if (ACTION_TOGGLE_TIMER.equals(action)) {
            WidgetDataStore.toggleTimer(context);
            refreshAll(context);
            ReadingStatsWidgetProvider.refreshAll(context);
            DailyOverviewWidgetProvider.refreshAll(context);
            ReadingTimerService.syncNotification(context);
        } else if (ACTION_FINISH_TIMER.equals(action)) {
            WidgetDataStore.finishTimerForSave(context);
            refreshAll(context);
            ReadingStatsWidgetProvider.refreshAll(context);
            DailyOverviewWidgetProvider.refreshAll(context);
            ReadingTimerService.syncNotification(context);

            Intent openApp = new Intent(context, MainActivity.class);
            openApp.setAction("de.lucabose.aufgabenliste.OPEN_READING_SAVE");
            openApp.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            openApp.putExtra("open_reading_save", true);
            openApp.putExtra("open_tab", "reading-speed");
            context.startActivity(openApp);
        } else if (ACTION_PREV_BOOK.equals(action) || ACTION_NEXT_BOOK.equals(action)) {
            int dir = ACTION_PREV_BOOK.equals(action) ? -1 : 1;
            WidgetDataStore.cycleSelectedBook(context, dir);
            refreshAll(context);
            ReadingStatsWidgetProvider.refreshAll(context);
            DailyOverviewWidgetProvider.refreshAll(context);
            ReadingTimerService.syncNotification(context);

            String coverUrl = WidgetDataStore.getSelectedBookCoverUrl(context);
            if (coverUrl != null && !coverUrl.isEmpty()
                    && CoverCacheManager.getCachedFilePath(context, coverUrl) == null) {
                CoverCacheManager.ensureCachedAsync(context, coverUrl, () -> {
                    refreshAll(context);
                    ReadingStatsWidgetProvider.refreshAll(context);
                });
            }
        }
    }

    private static PendingIntent broadcastIntent(Context context, String action, int requestCode) {
        Intent intent = new Intent(context, ReadingTimerWidgetProvider.class);
        intent.setAction(action);
        return PendingIntent.getBroadcast(
            context,
            requestCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    static void updateAppWidget(Context context, AppWidgetManager appWidgetManager, int appWidgetId) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_reading_timer);

        String coverUrl = WidgetDataStore.getSelectedBookCoverUrl(context);
        boolean running = WidgetDataStore.isTimerRunning(context);
        long elapsedMs = WidgetDataStore.getCurrentElapsedMs(context);
        int bookCount = WidgetDataStore.getBooks(context).length();
        JSONObject bookObj = WidgetDataStore.getSelectedBookObject(context);
        String bookTitle = bookObj != null ? bookObj.optString("name", "Lese-Timer") : WidgetDataStore.getSelectedBookName(context);
        String bookAuthor = bookObj != null ? bookObj.optString("author", "") : "";
        int pagesRead = bookObj != null ? bookObj.optInt("pagesRead", 0) : 0;
        int totalPages = bookObj != null ? bookObj.optInt("totalPages", 0) : 0;
        boolean hasPct = bookObj != null && !bookObj.isNull("pct");
        int pct = hasPct ? bookObj.optInt("pct", 0) : 0;

        Bundle opts = appWidgetManager.getAppWidgetOptions(appWidgetId);
        int widthDp = opts != null ? opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 150) : 150;
        int heightDp = opts != null ? opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0) : 0;
        if (heightDp <= 0 && opts != null) {
            heightDp = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 160);
        }
        if (widthDp <= 0) widthDp = 150;
        if (heightDp <= 0) heightDp = 160;

        int maxSide = Math.max(widthDp, heightDp);
        int targetW = Math.max(160, Math.round((widthDp / (float) maxSide) * 360f));
        int targetH = Math.max(160, Math.round((heightDp / (float) maxSide) * 360f));
        float cornerRadiusPx = Math.max(16f, 21f * (targetW / Math.max((float) widthDp, 1f)));

        Bitmap coverBitmap = null;
        if (coverUrl != null && !coverUrl.isEmpty()) {
            coverBitmap = CoverCacheManager.loadWidgetCoverBitmap(context, coverUrl, targetW, targetH, cornerRadiusPx);
            if (coverBitmap == null) {
                CoverCacheManager.ensureCachedAsync(context, coverUrl, () -> refreshAll(context));
            }
        }

        if (coverBitmap != null) {
            views.setImageViewBitmap(R.id.iv_book_cover, coverBitmap);
            views.setViewVisibility(R.id.iv_book_cover, View.VISIBLE);
            views.setViewVisibility(R.id.iv_fallback_icon, View.GONE);
        } else {
            views.setViewVisibility(R.id.iv_book_cover, View.GONE);
            views.setViewVisibility(R.id.iv_fallback_icon, View.VISIBLE);
        }

        views.setTextViewText(R.id.tv_book_title, (bookTitle != null && !bookTitle.isEmpty()) ? bookTitle : "Kein aktives Buch");

        String progressText = "";
        if (totalPages > 0) {
            progressText = "S. " + pagesRead + " / " + totalPages + (hasPct ? (" · " + pct + " %") : "");
        } else if (bookAuthor != null && !bookAuthor.trim().isEmpty()) {
            progressText = bookAuthor.trim();
        }

        if (running) {
            long baseRealtime = SystemClock.elapsedRealtime() - elapsedMs;
            views.setViewVisibility(R.id.layout_status_pill, View.VISIBLE);
            views.setViewVisibility(R.id.layout_book_switcher, View.GONE);
            views.setViewVisibility(R.id.tv_book_progress, View.GONE);
            views.setInt(R.id.iv_status_dot, "setColorFilter", 0xFFD9825B);
            views.setTextViewText(R.id.tv_timer_status, "Läuft");
            views.setTextColor(R.id.tv_timer_status, 0xFFD9825B);

            views.setViewVisibility(R.id.chronometer_timer, View.VISIBLE);
            views.setViewVisibility(R.id.tv_paused_time, View.GONE);
            views.setChronometer(R.id.chronometer_timer, baseRealtime, null, true);

            views.setInt(R.id.btn_toggle_timer, "setBackgroundResource", R.drawable.widget_glass_pill);
            views.setTextColor(R.id.btn_toggle_timer, 0xFFF3ECE4);
            views.setTextViewText(R.id.btn_toggle_timer, "❚❚ Pause");
            views.setViewVisibility(R.id.btn_finish_timer, View.VISIBLE);
        } else if (elapsedMs > 0L) {
            views.setViewVisibility(R.id.layout_status_pill, View.VISIBLE);
            views.setViewVisibility(R.id.layout_book_switcher, View.GONE);
            views.setViewVisibility(R.id.tv_book_progress, View.GONE);
            views.setInt(R.id.iv_status_dot, "setColorFilter", 0xFFE2B164);
            views.setTextViewText(R.id.tv_timer_status, "Pause");
            views.setTextColor(R.id.tv_timer_status, 0xFFE2B164);

            views.setViewVisibility(R.id.chronometer_timer, View.GONE);
            views.setViewVisibility(R.id.tv_paused_time, View.VISIBLE);
            views.setChronometer(R.id.chronometer_timer, SystemClock.elapsedRealtime(), null, false);
            views.setTextViewText(R.id.tv_paused_time, WidgetDataStore.formatDuration(elapsedMs));

            views.setInt(R.id.btn_toggle_timer, "setBackgroundResource", R.drawable.widget_btn_primary);
            views.setTextColor(R.id.btn_toggle_timer, 0xFF171412);
            views.setTextViewText(R.id.btn_toggle_timer, "▶ Weiter");
            views.setViewVisibility(R.id.btn_finish_timer, View.VISIBLE);
        } else {
            views.setViewVisibility(R.id.layout_status_pill, View.GONE);
            views.setViewVisibility(R.id.layout_book_switcher, bookCount > 1 ? View.VISIBLE : View.GONE);
            if (!progressText.isEmpty()) {
                views.setViewVisibility(R.id.tv_book_progress, View.VISIBLE);
                views.setTextViewText(R.id.tv_book_progress, progressText);
            } else {
                views.setViewVisibility(R.id.tv_book_progress, View.GONE);
            }
            views.setViewVisibility(R.id.chronometer_timer, View.GONE);
            views.setViewVisibility(R.id.tv_paused_time, View.GONE);
            views.setChronometer(R.id.chronometer_timer, SystemClock.elapsedRealtime(), null, false);

            views.setInt(R.id.btn_toggle_timer, "setBackgroundResource", R.drawable.widget_btn_primary);
            views.setTextColor(R.id.btn_toggle_timer, 0xFF171412);
            views.setTextViewText(R.id.btn_toggle_timer, "▶ Lesen");
            views.setViewVisibility(R.id.btn_finish_timer, View.GONE);
        }

        // Open Reading tab when tapping cover or widget background
        Intent openIntent = new Intent(context, MainActivity.class);
        openIntent.setAction("de.lucabose.aufgabenliste.OPEN_TAB_reading-speed");
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        openIntent.putExtra("open_tab", "reading-speed");
        PendingIntent openPending = PendingIntent.getActivity(
            context, 200, openIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        views.setOnClickPendingIntent(R.id.widget_reading_root, openPending);
        views.setOnClickPendingIntent(R.id.iv_book_cover, openPending);

        views.setOnClickPendingIntent(R.id.btn_prev_book, broadcastIntent(context, ACTION_PREV_BOOK, 201));
        views.setOnClickPendingIntent(R.id.btn_next_book, broadcastIntent(context, ACTION_NEXT_BOOK, 202));
        views.setOnClickPendingIntent(R.id.btn_toggle_timer, broadcastIntent(context, ACTION_TOGGLE_TIMER, 203));
        views.setOnClickPendingIntent(R.id.btn_finish_timer, broadcastIntent(context, ACTION_FINISH_TIMER, 204));

        appWidgetManager.updateAppWidget(appWidgetId, views);
    }
}
