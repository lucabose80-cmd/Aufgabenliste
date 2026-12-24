package de.lucabose.aufgabenliste;

import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.res.Configuration;
import android.os.Build;
import android.os.Bundle;
import android.util.SizeF;
import android.widget.RemoteViews;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Helper for building truly responsive Android AppWidget RemoteViews.
 *
 * On Android launchers in portrait mode, OPTION_APPWIDGET_MIN_HEIGHT holds the
 * LANDSCAPE height (often ~80-100 dp), while the real portrait height lives in
 * OPTION_APPWIDGET_MAX_HEIGHT — and on Android 12+ (API 31+) exact rendered
 * sizes are provided via OPTION_APPWIDGET_SIZES and RemoteViews(Map<SizeF, RemoteViews>).
 */
public final class WidgetSizeHelper {

    public interface RemoteViewsFactory {
        RemoteViews build(int widthDp, int heightDp);
    }

    private WidgetSizeHelper() {}

    public static RemoteViews buildResponsive(
            Context context,
            AppWidgetManager manager,
            int appWidgetId,
            int defaultWidthDp,
            int defaultHeightDp,
            RemoteViewsFactory factory
    ) {
        Bundle opts = manager != null ? manager.getAppWidgetOptions(appWidgetId) : null;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && opts != null) {
            ArrayList<SizeF> sizes = getWidgetSizes(opts);
            if (sizes != null && !sizes.isEmpty()) {
                Map<SizeF, RemoteViews> viewMap = new LinkedHashMap<>();
                for (SizeF s : sizes) {
                    if (s == null) continue;
                    int w = Math.max(40, Math.round(s.getWidth()));
                    int h = Math.max(40, Math.round(s.getHeight()));
                    viewMap.put(s, factory.build(w, h));
                }
                if (!viewMap.isEmpty()) {
                    return new RemoteViews(viewMap);
                }
            }
        }

        int widthDp = defaultWidthDp;
        int heightDp = defaultHeightDp;

        if (opts != null) {
            boolean isLandscape = context.getResources().getConfiguration().orientation
                    == Configuration.ORIENTATION_LANDSCAPE;
            if (isLandscape) {
                int w = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, 0);
                int h = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 0);
                if (w <= 0) w = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, defaultWidthDp);
                if (h <= 0) h = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, defaultHeightDp);
                widthDp = w > 0 ? w : defaultWidthDp;
                heightDp = h > 0 ? h : defaultHeightDp;
            } else {
                int w = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0);
                int h = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0);
                if (w <= 0) w = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, defaultWidthDp);
                if (h <= 0) h = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, defaultHeightDp);
                widthDp = w > 0 ? w : defaultWidthDp;
                heightDp = h > 0 ? h : defaultHeightDp;
            }
        }

        return factory.build(widthDp, heightDp);
    }

    @SuppressWarnings({"deprecation", "unchecked"})
    private static ArrayList<SizeF> getWidgetSizes(Bundle opts) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                return opts.getParcelableArrayList(AppWidgetManager.OPTION_APPWIDGET_SIZES, SizeF.class);
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                return opts.getParcelableArrayList(AppWidgetManager.OPTION_APPWIDGET_SIZES);
            }
        } catch (Exception ignored) {}
        return null;
    }

    public static int dpToPx(Context ctx, int dp) {
        float density = ctx.getResources().getDisplayMetrics().density;
        return Math.round(dp * density);
    }
}
