package de.lucabose.aufgabenliste;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.view.View;
import android.widget.RemoteViews;
import org.json.JSONObject;

public class ReadingStatsWidgetProvider extends AppWidgetProvider {

    public static void refreshAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        ComponentName component = new ComponentName(context, ReadingStatsWidgetProvider.class);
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

    static void updateAppWidget(Context context, AppWidgetManager appWidgetManager, int appWidgetId) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_reading_stats);

        JSONObject stats = WidgetDataStore.getReadingStats(context);
        JSONObject selectedBook = WidgetDataStore.getSelectedBookObject(context);

        String bookName = selectedBook != null
            ? selectedBook.optString("name", "")
            : stats.optString("bookName", "");
        if (bookName == null || bookName.trim().isEmpty()) {
            bookName = stats.optString("bookName", "");
        }
        String bookAuthor = selectedBook != null
            ? selectedBook.optString("author", "")
            : stats.optString("bookAuthor", "");
        String coverUrl = selectedBook != null
            ? selectedBook.optString("coverUrl", "")
            : stats.optString("coverUrl", "");
        if ((coverUrl == null || coverUrl.trim().isEmpty())) {
            coverUrl = stats.optString("coverUrl", "");
        }

        int pagesRead = selectedBook != null
            ? selectedBook.optInt("pagesRead", stats.optInt("pagesRead", 0))
            : stats.optInt("pagesRead", 0);
        int totalPages = selectedBook != null
            ? selectedBook.optInt("totalPages", stats.optInt("totalPages", 0))
            : stats.optInt("totalPages", 0);

        boolean hasPct = (selectedBook != null && !selectedBook.isNull("pct")) || !stats.isNull("pct");
        int pct = (selectedBook != null && !selectedBook.isNull("pct"))
            ? selectedBook.optInt("pct", 0)
            : stats.optInt("pct", 0);
        if (!hasPct && totalPages > 0) {
            pct = Math.min(100, Math.max(0, Math.round((pagesRead * 100f) / totalPages)));
            hasPct = true;
        }

        int todayMinutes = stats.optInt("todayMinutes", 0);
        int goalMinutes = stats.optInt("goalMinutes", 0);
        int streakDays = stats.optInt("streakDays", 0);
        int activeCount = stats.optInt("activeCount", WidgetDataStore.getBooks(context).length());
        int lentCount = stats.optInt("lentCount", 0);

        // Cover bitmap
        Bitmap coverBitmap = null;
        if (coverUrl != null && !coverUrl.trim().isEmpty()) {
            coverBitmap = CoverCacheManager.loadWidgetCoverBitmap(context, coverUrl.trim(), 160, 230, 22f);
            if (coverBitmap == null) {
                CoverCacheManager.ensureCachedAsync(context, coverUrl.trim(), () -> refreshAll(context));
            }
        }
        if (coverBitmap != null) {
            views.setImageViewBitmap(R.id.iv_stats_cover, coverBitmap);
            views.setViewVisibility(R.id.iv_stats_cover, View.VISIBLE);
            views.setViewVisibility(R.id.iv_stats_fallback, View.GONE);
        } else {
            views.setViewVisibility(R.id.iv_stats_cover, View.GONE);
            views.setViewVisibility(R.id.iv_stats_fallback, View.VISIBLE);
        }

        // Book title & progress
        views.setTextViewText(R.id.tv_stats_book_title,
            (bookName != null && !bookName.trim().isEmpty()) ? bookName.trim() : "Kein aktives Buch");

        if (totalPages > 0) {
            String progressLine = "S. " + pagesRead + " / " + totalPages + (hasPct ? (" · " + pct + " %") : "");
            views.setTextViewText(R.id.tv_stats_book_progress, progressLine);
            views.setViewVisibility(R.id.pb_stats_book, View.VISIBLE);
            views.setProgressBar(R.id.pb_stats_book, 100, Math.min(100, Math.max(0, pct)), false);
        } else if (bookAuthor != null && !bookAuthor.trim().isEmpty()) {
            views.setTextViewText(R.id.tv_stats_book_progress, bookAuthor.trim());
            views.setViewVisibility(R.id.pb_stats_book, View.GONE);
        } else {
            views.setTextViewText(R.id.tv_stats_book_progress, activeCount > 0 ? "Lese-Session starten" : "Buch hinzufügen");
            views.setViewVisibility(R.id.pb_stats_book, View.GONE);
        }

        // Daily goal progress
        if (goalMinutes > 0) {
            boolean goalDone = todayMinutes >= goalMinutes;
            views.setTextViewText(R.id.tv_stats_daily_value, todayMinutes + " / " + goalMinutes + " Min" + (goalDone ? " ✓" : ""));
            views.setTextColor(R.id.tv_stats_daily_value, goalDone ? 0xFF7FA98B : 0xFFF3ECE4);
            int dailyPct = Math.min(100, Math.max(0, Math.round((todayMinutes * 100f) / goalMinutes)));
            if (goalDone) {
                views.setViewVisibility(R.id.pb_stats_daily_terracotta, View.GONE);
                views.setViewVisibility(R.id.pb_stats_daily_sage, View.VISIBLE);
                views.setProgressBar(R.id.pb_stats_daily_sage, 100, dailyPct, false);
            } else {
                views.setViewVisibility(R.id.pb_stats_daily_sage, View.GONE);
                views.setViewVisibility(R.id.pb_stats_daily_terracotta, View.VISIBLE);
                views.setProgressBar(R.id.pb_stats_daily_terracotta, 100, dailyPct, false);
            }
        } else {
            views.setTextViewText(R.id.tv_stats_daily_value, todayMinutes + " Min heute");
            views.setTextColor(R.id.tv_stats_daily_value, 0xFFF3ECE4);
            views.setViewVisibility(R.id.pb_stats_daily_terracotta, View.GONE);
            views.setViewVisibility(R.id.pb_stats_daily_sage, View.GONE);
        }

        // Streak + active/lent counts
        StringBuilder meta = new StringBuilder();
        meta.append(streakDays).append(streakDays == 1 ? " Tag Serie" : " Tage Serie");
        meta.append(" · ").append(activeCount).append(" aktiv");
        if (lentCount > 0) {
            meta.append(" · ").append(lentCount).append(" verliehen");
        }
        views.setTextViewText(R.id.tv_stats_meta, meta.toString());

        // Tap opens reading-speed tab
        Intent openIntent = new Intent(context, MainActivity.class);
        openIntent.setAction("de.lucabose.aufgabenliste.OPEN_TAB_reading-speed");
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        openIntent.putExtra("open_tab", "reading-speed");
        PendingIntent openPending = PendingIntent.getActivity(
            context, 500, openIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        views.setOnClickPendingIntent(R.id.widget_reading_stats_root, openPending);

        appWidgetManager.updateAppWidget(appWidgetId, views);
    }
}
