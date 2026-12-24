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
import android.util.TypedValue;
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
        boolean running = WidgetDataStore.isTimerRunning(context);
        long elapsedMs = WidgetDataStore.getCurrentElapsedMs(context);
        int bookCount = WidgetDataStore.getBooks(context).length();
        JSONObject bookObj = WidgetDataStore.getSelectedBookObject(context);
        String bookTitle = bookObj != null ? bookObj.optString("name", "Lese-Timer") : WidgetDataStore.getSelectedBookName(context);
        String bookAuthor = bookObj != null ? bookObj.optString("author", "") : "";
        String coverUrl = WidgetDataStore.getSelectedBookCoverUrl(context);
        int pagesRead = bookObj != null ? bookObj.optInt("pagesRead", 0) : 0;
        int totalPages = bookObj != null ? bookObj.optInt("totalPages", 0) : 0;
        boolean hasPct = bookObj != null && !bookObj.isNull("pct");
        int pct = hasPct ? bookObj.optInt("pct", 0) : (totalPages > 0 ? Math.min(100, Math.max(0, Math.round((pagesRead * 100f) / totalPages))) : 0);

        if (coverUrl != null && !coverUrl.trim().isEmpty()
                && CoverCacheManager.getCachedFilePath(context, coverUrl.trim()) == null) {
            CoverCacheManager.ensureCachedAsync(context, coverUrl.trim(), () -> refreshAll(context));
        }

        RemoteViews result = WidgetSizeHelper.buildResponsive(
            context,
            appWidgetManager,
            appWidgetId,
            160,
            160,
            (widthDp, heightDp) -> buildViews(
                context, running, elapsedMs, bookCount, bookTitle, bookAuthor, coverUrl,
                pagesRead, totalPages, pct, widthDp, heightDp
            )
        );
        appWidgetManager.updateAppWidget(appWidgetId, result);
    }

    private static RemoteViews buildViews(
            Context context,
            boolean running,
            long elapsedMs,
            int bookCount,
            String bookTitle,
            String bookAuthor,
            String coverUrl,
            int pagesRead,
            int totalPages,
            int pct,
            int widthDp,
            int heightDp
    ) {
        boolean compact = heightDp < 105;
        boolean isLarge = !compact && heightDp >= 200;

        RemoteViews views = new RemoteViews(
            context.getPackageName(),
            compact ? R.layout.widget_reading_timer_compact : R.layout.widget_reading_timer
        );

        if (!compact) {
            int padPx = WidgetSizeHelper.dpToPx(context, isLarge ? 18 : 13);
            views.setViewPadding(R.id.widget_reading_root, padPx, padPx, padPx, padPx);
            views.setTextViewTextSize(R.id.tv_timer_eyebrow, TypedValue.COMPLEX_UNIT_SP, isLarge ? 11f : 9.5f);
            views.setTextViewTextSize(R.id.tv_book_title, TypedValue.COMPLEX_UNIT_SP, isLarge ? 20f : 15f);
            views.setTextViewTextSize(R.id.tv_book_progress, TypedValue.COMPLEX_UNIT_SP, isLarge ? 13f : 10.5f);
            views.setTextViewTextSize(R.id.chronometer_timer, TypedValue.COMPLEX_UNIT_SP, isLarge ? 36f : 24f);
            views.setTextViewTextSize(R.id.tv_paused_time, TypedValue.COMPLEX_UNIT_SP, isLarge ? 36f : 24f);
            views.setTextViewTextSize(R.id.btn_toggle_timer, TypedValue.COMPLEX_UNIT_SP, isLarge ? 14f : 12f);
            views.setTextViewTextSize(R.id.btn_finish_timer, TypedValue.COMPLEX_UNIT_SP, isLarge ? 14f : 12f);
            views.setInt(R.id.tv_book_title, "setMaxLines", isLarge ? 3 : 2);

            Bitmap shelfBitmap = null;
            if (widthDp >= 145 && coverUrl != null && !coverUrl.trim().isEmpty()) {
                int bw = isLarge ? 160 : 120;
                int bh = isLarge ? 240 : 180;
                shelfBitmap = CoverCacheManager.loadShelfBookBitmap(context, coverUrl.trim(), bw, bh);
            }
            if (shelfBitmap != null) {
                views.setViewVisibility(R.id.layout_book_shelf, View.VISIBLE);
                views.setImageViewBitmap(R.id.iv_timer_shelf_cover, shelfBitmap);
            } else {
                views.setViewVisibility(R.id.layout_book_shelf, View.GONE);
            }
        }

        views.setTextViewText(R.id.tv_book_title, (bookTitle != null && !bookTitle.trim().isEmpty()) ? bookTitle.trim() : "Kein aktives Buch");

        String progressText = "";
        if (totalPages > 0) {
            progressText = "S. " + pagesRead + " / " + totalPages + " · " + pct + " %";
        } else if (bookAuthor != null && !bookAuthor.trim().isEmpty()) {
            progressText = bookAuthor.trim();
        }

        if (running) {
            long baseRealtime = SystemClock.elapsedRealtime() - elapsedMs;
            if (!compact) {
                views.setViewVisibility(R.id.layout_status_pill, View.VISIBLE);
                views.setViewVisibility(R.id.layout_book_switcher, View.GONE);
                views.setInt(R.id.iv_status_dot, "setColorFilter", 0xFFD9825B);
                views.setTextViewText(R.id.tv_timer_status, "Läuft");
                views.setTextColor(R.id.tv_timer_status, 0xFFD9825B);
            }
            if (isLarge && !progressText.isEmpty()) {
                views.setViewVisibility(R.id.tv_book_progress, View.VISIBLE);
                views.setTextViewText(R.id.tv_book_progress, progressText);
                if (totalPages > 0) {
                    views.setViewVisibility(R.id.pb_timer_book, View.VISIBLE);
                    views.setProgressBar(R.id.pb_timer_book, 100, Math.min(100, Math.max(0, pct)), false);
                } else {
                    views.setViewVisibility(R.id.pb_timer_book, View.GONE);
                }
            } else {
                views.setViewVisibility(R.id.tv_book_progress, View.GONE);
                views.setViewVisibility(R.id.pb_timer_book, View.GONE);
            }
            views.setViewVisibility(R.id.chronometer_timer, View.VISIBLE);
            views.setViewVisibility(R.id.tv_paused_time, View.GONE);
            views.setChronometer(R.id.chronometer_timer, baseRealtime, null, true);

            views.setInt(R.id.btn_toggle_timer, "setBackgroundResource", R.drawable.widget_tile_dark);
            views.setTextColor(R.id.btn_toggle_timer, 0xFFF3ECE4);
            views.setTextViewText(R.id.btn_toggle_timer, compact ? "❚❚" : "❚❚ Pause");
            views.setViewVisibility(R.id.btn_finish_timer, View.VISIBLE);
        } else if (elapsedMs > 0L) {
            if (!compact) {
                views.setViewVisibility(R.id.layout_status_pill, View.VISIBLE);
                views.setViewVisibility(R.id.layout_book_switcher, View.GONE);
                views.setInt(R.id.iv_status_dot, "setColorFilter", 0xFFE2B164);
                views.setTextViewText(R.id.tv_timer_status, "Pause");
                views.setTextColor(R.id.tv_timer_status, 0xFFE2B164);
            }
            if (isLarge && !progressText.isEmpty()) {
                views.setViewVisibility(R.id.tv_book_progress, View.VISIBLE);
                views.setTextViewText(R.id.tv_book_progress, progressText);
                if (totalPages > 0) {
                    views.setViewVisibility(R.id.pb_timer_book, View.VISIBLE);
                    views.setProgressBar(R.id.pb_timer_book, 100, Math.min(100, Math.max(0, pct)), false);
                } else {
                    views.setViewVisibility(R.id.pb_timer_book, View.GONE);
                }
            } else {
                views.setViewVisibility(R.id.tv_book_progress, View.GONE);
                views.setViewVisibility(R.id.pb_timer_book, View.GONE);
            }
            views.setViewVisibility(R.id.chronometer_timer, View.GONE);
            views.setViewVisibility(R.id.tv_paused_time, View.VISIBLE);
            views.setChronometer(R.id.chronometer_timer, SystemClock.elapsedRealtime(), null, false);
            views.setTextViewText(R.id.tv_paused_time, WidgetDataStore.formatDuration(elapsedMs));

            views.setInt(R.id.btn_toggle_timer, "setBackgroundResource", R.drawable.widget_btn_primary);
            views.setTextColor(R.id.btn_toggle_timer, 0xFF171412);
            views.setTextViewText(R.id.btn_toggle_timer, compact ? "▶" : "▶ Weiter");
            views.setViewVisibility(R.id.btn_finish_timer, View.VISIBLE);
        } else {
            if (!compact) {
                views.setViewVisibility(R.id.layout_status_pill, View.GONE);
                views.setViewVisibility(R.id.layout_book_switcher, bookCount > 1 ? View.VISIBLE : View.GONE);
            }
            if (!progressText.isEmpty()) {
                views.setViewVisibility(R.id.tv_book_progress, View.VISIBLE);
                views.setTextViewText(R.id.tv_book_progress, progressText);
            } else {
                views.setViewVisibility(R.id.tv_book_progress, View.GONE);
            }
            if (!compact && totalPages > 0) {
                views.setViewVisibility(R.id.pb_timer_book, View.VISIBLE);
                views.setProgressBar(R.id.pb_timer_book, 100, Math.min(100, Math.max(0, pct)), false);
            } else {
                views.setViewVisibility(R.id.pb_timer_book, View.GONE);
            }
            views.setViewVisibility(R.id.chronometer_timer, View.GONE);
            views.setViewVisibility(R.id.tv_paused_time, View.GONE);
            views.setChronometer(R.id.chronometer_timer, SystemClock.elapsedRealtime(), null, false);

            views.setInt(R.id.btn_toggle_timer, "setBackgroundResource", R.drawable.widget_btn_primary);
            views.setTextColor(R.id.btn_toggle_timer, 0xFF171412);
            views.setTextViewText(R.id.btn_toggle_timer, compact ? "▶" : "▶ Lesen");
            views.setViewVisibility(R.id.btn_finish_timer, View.GONE);
        }

        // Open Reading tab when tapping widget background
        Intent openIntent = new Intent(context, MainActivity.class);
        openIntent.setAction("de.lucabose.aufgabenliste.OPEN_TAB_reading-speed");
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        openIntent.putExtra("open_tab", "reading-speed");
        PendingIntent openPending = PendingIntent.getActivity(
            context, 200, openIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        views.setOnClickPendingIntent(R.id.widget_reading_root, openPending);

        if (!compact) {
            views.setOnClickPendingIntent(R.id.btn_prev_book, broadcastIntent(context, ACTION_PREV_BOOK, 201));
            views.setOnClickPendingIntent(R.id.btn_next_book, broadcastIntent(context, ACTION_NEXT_BOOK, 202));
        }
        views.setOnClickPendingIntent(R.id.btn_toggle_timer, broadcastIntent(context, ACTION_TOGGLE_TIMER, 203));
        views.setOnClickPendingIntent(R.id.btn_finish_timer, broadcastIntent(context, ACTION_FINISH_TIMER, 204));

        return views;
    }
}
