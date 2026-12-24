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

public class ShoppingWidgetProvider extends AppWidgetProvider {
    public static final String ACTION_CHECK_SHOPPING = "de.lucabose.aufgabenliste.WIDGET_CHECK_SHOPPING";

    private static final int[] ROW_IDS = {
        R.id.row_shop_0, R.id.row_shop_1, R.id.row_shop_2, R.id.row_shop_3,
        R.id.row_shop_4, R.id.row_shop_5, R.id.row_shop_6, R.id.row_shop_7,
        R.id.row_shop_8, R.id.row_shop_9, R.id.row_shop_10, R.id.row_shop_11,
        R.id.row_shop_12, R.id.row_shop_13, R.id.row_shop_14, R.id.row_shop_15
    };
    private static final int[] DOT_IDS = {
        R.id.dot_shop_0, R.id.dot_shop_1, R.id.dot_shop_2, R.id.dot_shop_3,
        R.id.dot_shop_4, R.id.dot_shop_5, R.id.dot_shop_6, R.id.dot_shop_7,
        R.id.dot_shop_8, R.id.dot_shop_9, R.id.dot_shop_10, R.id.dot_shop_11,
        R.id.dot_shop_12, R.id.dot_shop_13, R.id.dot_shop_14, R.id.dot_shop_15
    };
    private static final int[] TEXT_IDS = {
        R.id.tv_shop_0, R.id.tv_shop_1, R.id.tv_shop_2, R.id.tv_shop_3,
        R.id.tv_shop_4, R.id.tv_shop_5, R.id.tv_shop_6, R.id.tv_shop_7,
        R.id.tv_shop_8, R.id.tv_shop_9, R.id.tv_shop_10, R.id.tv_shop_11,
        R.id.tv_shop_12, R.id.tv_shop_13, R.id.tv_shop_14, R.id.tv_shop_15
    };
    private static final int[] QTY_IDS = {
        R.id.tv_shop_qty_0, R.id.tv_shop_qty_1, R.id.tv_shop_qty_2, R.id.tv_shop_qty_3,
        R.id.tv_shop_qty_4, R.id.tv_shop_qty_5, R.id.tv_shop_qty_6, R.id.tv_shop_qty_7,
        R.id.tv_shop_qty_8, R.id.tv_shop_qty_9, R.id.tv_shop_qty_10, R.id.tv_shop_qty_11,
        R.id.tv_shop_qty_12, R.id.tv_shop_qty_13, R.id.tv_shop_qty_14, R.id.tv_shop_qty_15
    };

    public static void refreshAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        ComponentName component = new ComponentName(context, ShoppingWidgetProvider.class);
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

        if (ACTION_CHECK_SHOPPING.equals(intent.getAction())) {
            String itemId = intent.getStringExtra("item_id");
            if (itemId != null && !itemId.isEmpty()) {
                WidgetDataStore.checkShoppingItemOptimistically(context, itemId);
                refreshAll(context);
                DailyOverviewWidgetProvider.refreshAll(context);
            }
        }
    }

    static void updateAppWidget(Context context, AppWidgetManager appWidgetManager, int appWidgetId) {
        String listName = WidgetDataStore.getShoppingListName(context);
        JSONArray items = WidgetDataStore.getShoppingItems(context);

        RemoteViews result = WidgetSizeHelper.buildResponsive(
            context,
            appWidgetManager,
            appWidgetId,
            160,
            160,
            (widthDp, heightDp) -> buildViews(context, listName, items, widthDp, heightDp)
        );
        appWidgetManager.updateAppWidget(appWidgetId, result);
    }

    private static RemoteViews buildViews(
            Context context,
            String listName,
            JSONArray items,
            int widthDp,
            int heightDp
    ) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_shopping);

        boolean isCompact = heightDp < 120;
        boolean isLarge = heightDp >= 240;

        float headingSp = isCompact ? 13f : (isLarge ? 16f : 14.5f);
        float rowTextSp = isCompact ? 11f : (isLarge ? 13f : 12f);
        float qtySp = isCompact ? 9f : (isLarge ? 10.5f : 9.5f);
        int padDp = isCompact ? 10 : (isLarge ? 16 : 13);
        int padPx = WidgetSizeHelper.dpToPx(context, padDp);
        views.setViewPadding(R.id.widget_shopping_root, padPx, padPx, padPx, padPx);
        views.setTextViewTextSize(R.id.tv_shopping_heading, TypedValue.COMPLEX_UNIT_SP, headingSp);
        views.setTextViewTextSize(R.id.tv_shopping_count, TypedValue.COMPLEX_UNIT_SP, isLarge ? 11f : 10f);
        views.setTextViewTextSize(R.id.tv_shopping_more, TypedValue.COMPLEX_UNIT_SP, isLarge ? 11f : 10f);

        int rowHeightDp = isCompact ? 20 : (isLarge ? 26 : 23);
        int capacity = Math.max(2, Math.min(ROW_IDS.length, (heightDp - 48) / rowHeightDp));
        int rowPadVPx = WidgetSizeHelper.dpToPx(context, isCompact ? 1 : (isLarge ? 4 : 2));

        int total = items.length();
        views.setTextViewText(R.id.tv_shopping_heading, (listName != null && !listName.isEmpty()) ? listName : "Einkaufsliste");
        views.setTextViewText(R.id.tv_shopping_count, total == 0 ? "0 offen" : total + " offen");
        views.setTextColor(R.id.tv_shopping_count, total == 0 ? 0xFF7FA98B : 0xFFD9825B);

        if (total == 0) {
            views.setViewVisibility(R.id.tv_shopping_empty, View.VISIBLE);
            views.setTextViewTextSize(R.id.tv_shopping_empty, TypedValue.COMPLEX_UNIT_SP, isLarge ? 14f : 12f);
            views.setViewVisibility(R.id.tv_shopping_more, View.GONE);
            for (int i = 0; i < ROW_IDS.length; i++) {
                views.setViewVisibility(ROW_IDS[i], View.GONE);
            }
        } else {
            views.setViewVisibility(R.id.tv_shopping_empty, View.GONE);
            boolean hasMore = total > capacity;
            int visibleRows = hasMore ? Math.max(1, capacity - 1) : Math.min(total, capacity);
            boolean showQtyBadge = widthDp >= 130;

            for (int i = 0; i < ROW_IDS.length; i++) {
                if (i < visibleRows) {
                    JSONObject item = items.optJSONObject(i);
                    String itemId = item != null ? item.optString("id", "") : "";
                    String text = item != null ? item.optString("text", "") : "";
                    String qtyLabel = item != null ? item.optString("qtyLabel", "") : "";
                    String category = item != null ? item.optString("category", "daily") : "daily";
                    String defaultColor = "general".equals(category) ? "#7FA98B" : "#D9825B";
                    String colorStr = item != null ? item.optString("color", defaultColor) : defaultColor;

                    views.setViewVisibility(ROW_IDS[i], View.VISIBLE);
                    views.setViewPadding(ROW_IDS[i], 0, rowPadVPx, 0, rowPadVPx);
                    views.setTextViewText(TEXT_IDS[i], text);
                    views.setTextViewTextSize(TEXT_IDS[i], TypedValue.COMPLEX_UNIT_SP, rowTextSp);

                    if (showQtyBadge && qtyLabel != null && !qtyLabel.trim().isEmpty()) {
                        views.setViewVisibility(QTY_IDS[i], View.VISIBLE);
                        views.setTextViewText(QTY_IDS[i], qtyLabel.trim());
                        views.setTextViewTextSize(QTY_IDS[i], TypedValue.COMPLEX_UNIT_SP, qtySp);
                    } else {
                        views.setViewVisibility(QTY_IDS[i], View.GONE);
                    }

                    try {
                        int parsed = Color.parseColor(colorStr);
                        views.setInt(DOT_IDS[i], "setColorFilter", parsed);
                    } catch (Exception e) {
                        views.setInt(DOT_IDS[i], "setColorFilter", "general".equals(category) ? 0xFF7FA98B : 0xFFD9825B);
                    }

                    if (!itemId.isEmpty()) {
                        Intent checkIntent = new Intent(context, ShoppingWidgetProvider.class);
                        checkIntent.setAction(ACTION_CHECK_SHOPPING);
                        checkIntent.putExtra("item_id", itemId);
                        PendingIntent checkPending = PendingIntent.getBroadcast(
                            context,
                            410 + i,
                            checkIntent,
                            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                        );
                        views.setOnClickPendingIntent(ROW_IDS[i], checkPending);
                    }
                } else {
                    views.setViewVisibility(ROW_IDS[i], View.GONE);
                }
            }

            if (hasMore) {
                views.setViewVisibility(R.id.tv_shopping_more, View.VISIBLE);
                views.setTextViewText(R.id.tv_shopping_more, "+" + (total - visibleRows) + " weitere");
            } else {
                views.setViewVisibility(R.id.tv_shopping_more, View.GONE);
            }
        }

        // Open Shopping tab when tapping background, header, empty label, or +more
        Intent openIntent = new Intent(context, MainActivity.class);
        openIntent.setAction("de.lucabose.aufgabenliste.OPEN_TAB_shopping");
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        openIntent.putExtra("open_tab", "shopping");
        PendingIntent openPending = PendingIntent.getActivity(
            context, 400, openIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        views.setOnClickPendingIntent(R.id.widget_shopping_root, openPending);
        views.setOnClickPendingIntent(R.id.layout_shopping_header, openPending);
        views.setOnClickPendingIntent(R.id.tv_shopping_empty, openPending);
        views.setOnClickPendingIntent(R.id.tv_shopping_more, openPending);

        return views;
    }
}
