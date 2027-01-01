package de.lucabose.aufgabenliste;

import android.Manifest;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.app.ActivityCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONArray;

import java.util.ArrayList;
import java.util.List;

@CapacitorPlugin(name = "NativeWidgets")
public class NativeWidgetsPlugin extends Plugin {

    @PluginMethod
    public void syncBooks(PluginCall call) {
        String booksJson = call.getString("booksJson", "[]");
        String selectedBookId = call.getString("selectedBookId", "");
        String selectedCoverUrl = call.getString("selectedCoverUrl", "");
        Context ctx = getContext();
        WidgetDataStore.saveBooks(ctx, booksJson, selectedBookId, selectedCoverUrl);
        ReadingTimerWidgetProvider.refreshAll(ctx);
        ReadingStatsWidgetProvider.refreshAll(ctx);
        DailyOverviewWidgetProvider.refreshAll(ctx);
        ReadingTimerService.syncNotification(ctx);

        String resolvedCoverUrl = WidgetDataStore.getSelectedBookCoverUrl(ctx);
        if (resolvedCoverUrl != null && !resolvedCoverUrl.isEmpty()
                && CoverCacheManager.getCachedFilePath(ctx, resolvedCoverUrl) == null) {
            CoverCacheManager.ensureCachedAsync(ctx, resolvedCoverUrl, () -> {
                ReadingTimerWidgetProvider.refreshAll(ctx);
                ReadingStatsWidgetProvider.refreshAll(ctx);
            });
        }
        call.resolve();
    }

    @PluginMethod
    public void cacheCovers(PluginCall call) {
        String urlsJson = call.getString("urlsJson", "[]");
        List<String> urls = new ArrayList<>();
        try {
            JSONArray arr = new JSONArray(urlsJson);
            for (int i = 0; i < arr.length(); i++) {
                String u = arr.optString(i, "");
                if (u != null && !u.trim().isEmpty()) {
                    urls.add(u.trim());
                }
            }
        } catch (Exception ignored) {}
        CoverCacheManager.cacheUrlsAsync(getContext(), urls);
        call.resolve();
    }

    @PluginMethod
    public void getCachedCover(PluginCall call) {
        String url = call.getString("url", "");
        String localPath = CoverCacheManager.getCachedFilePath(getContext(), url);
        JSObject ret = new JSObject();
        ret.put("localPath", localPath);
        call.resolve(ret);
    }

    @PluginMethod
    public void syncTasks(PluginCall call) {
        String tasksJson = call.getString("tasksJson", "[]");
        Integer doneTodayObj = call.getInt("doneToday");
        Integer totalTodayObj = call.getInt("totalToday");
        int doneToday = doneTodayObj != null ? doneTodayObj : 0;
        int totalToday = totalTodayObj != null ? totalTodayObj : -1;
        Context ctx = getContext();
        WidgetDataStore.saveTasks(ctx, tasksJson, doneToday, totalToday);
        TasksCompactWidgetProvider.refreshAll(ctx);
        DailyOverviewWidgetProvider.refreshAll(ctx);
        FocusDeadlineWidgetProvider.refreshAll(ctx);
        call.resolve();
    }

    @PluginMethod
    public void syncShopping(PluginCall call) {
        String listName = call.getString("listName", "Einkaufsliste");
        String listId = call.getString("listId", "");
        String itemsJson = call.getString("itemsJson", "[]");
        Context ctx = getContext();
        WidgetDataStore.saveShopping(ctx, listName, listId, itemsJson);
        ShoppingWidgetProvider.refreshAll(ctx);
        DailyOverviewWidgetProvider.refreshAll(ctx);
        call.resolve();
    }

    @PluginMethod
    public void syncReadingStats(PluginCall call) {
        String statsJson = call.getString("statsJson", "{}");
        Context ctx = getContext();
        WidgetDataStore.saveReadingStats(ctx, statsJson);
        ReadingStatsWidgetProvider.refreshAll(ctx);
        DailyOverviewWidgetProvider.refreshAll(ctx);
        call.resolve();
    }

    @PluginMethod
    public void syncReminders(PluginCall call) {
        String remindersJson = call.getString("remindersJson", "[]");
        TaskReminderScheduler.syncReminders(getContext(), remindersJson);
        call.resolve();
    }

    @PluginMethod
    public void syncTimer(PluginCall call) {
        boolean running = call.getBoolean("running", false);
        int elapsedSeconds = call.getInt("elapsedSeconds", 0);
        String bookId = call.getString("bookId", null);
        Context ctx = getContext();
        WidgetDataStore.setTimerState(ctx, running, elapsedSeconds * 1000L, bookId);
        ReadingTimerWidgetProvider.refreshAll(ctx);
        ReadingStatsWidgetProvider.refreshAll(ctx);
        DailyOverviewWidgetProvider.refreshAll(ctx);
        ReadingTimerService.syncNotification(ctx);
        call.resolve();
    }

    @PluginMethod
    public void getPendingState(PluginCall call) {
        Context ctx = getContext();
        JSObject ret = new JSObject();
        ret.put("timerRunning", WidgetDataStore.isTimerRunning(ctx));
        ret.put("elapsedSeconds", (int) Math.round(WidgetDataStore.getCurrentElapsedMs(ctx) / 1000.0));
        ret.put("selectedBookId", WidgetDataStore.getSelectedBookId(ctx));
        ret.put("pendingFinish", WidgetDataStore.hasPendingFinish(ctx));
        ret.put("pendingFinishSeconds", WidgetDataStore.getPendingFinishSeconds(ctx));
        ret.put("pendingFinishBookId", WidgetDataStore.getPendingFinishBookId(ctx));
        ret.put("pendingOpenTab", WidgetDataStore.getPendingOpenTab(ctx));
        ret.put("pendingCompletedTaskIdsJson", WidgetDataStore.getPendingCompletedTaskIdsJson(ctx));
        ret.put("pendingCheckedShoppingJson", WidgetDataStore.getPendingCheckedShoppingJson(ctx));
        call.resolve(ret);
    }

    @PluginMethod
    public void clearPendingFinish(PluginCall call) {
        WidgetDataStore.clearPendingFinish(getContext());
        call.resolve();
    }

    @PluginMethod
    public void clearPendingTaskCompletions(PluginCall call) {
        WidgetDataStore.clearPendingCompletedTaskIds(getContext());
        call.resolve();
    }

    @PluginMethod
    public void clearPendingShoppingChecks(PluginCall call) {
        WidgetDataStore.clearPendingCheckedShopping(getContext());
        call.resolve();
    }

    @PluginMethod
    public void clearPendingOpenTab(PluginCall call) {
        WidgetDataStore.clearPendingOpenTab(getContext());
        call.resolve();
    }

    @PluginMethod
    public void requestNotificationPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(getContext(), Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) {
                ActivityCompat.requestPermissions(
                    getActivity(),
                    new String[]{Manifest.permission.POST_NOTIFICATIONS},
                    1001
                );
            }
        }
        call.resolve();
    }

    /** Whether Android lets the alarm fill the screen: locked (full-screen intent) and in use (overlay). */
    @PluginMethod
    public void getAlarmScreenAccess(PluginCall call) {
        Context ctx = getContext();
        boolean whenLocked = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            NotificationManager manager = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            whenLocked = manager == null || manager.canUseFullScreenIntent();
        }
        JSObject ret = new JSObject();
        ret.put("whenLocked", whenLocked);
        ret.put("whenInUse", Settings.canDrawOverlays(ctx));
        ret.put("notifications", NotificationManagerCompat.from(ctx).areNotificationsEnabled());
        ret.put("device", Build.MANUFACTURER + " " + Build.MODEL);
        ret.put("android", Build.VERSION.RELEASE);
        call.resolve(ret);
    }

    @PluginMethod
    public void openAlarmScreenSettings(PluginCall call) {
        String access = call.getString("access", "");
        Uri appUri = Uri.fromParts("package", getContext().getPackageName(), null);
        Intent target;
        if ("whenLocked".equals(access) && Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            target = new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, appUri);
        } else if ("whenInUse".equals(access)) {
            target = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, appUri);
        } else if ("notifications".equals(access) && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            target = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                .putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName());
        } else {
            target = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, appUri);
        }
        try {
            getActivity().startActivity(target);
        } catch (Exception e) {
            // Some manufacturers lack the dedicated page
            try {
                getActivity().startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, appUri));
            } catch (Exception e2) {
                call.reject("Failed to open settings: " + e2.getMessage());
                return;
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void testAlarm(PluginCall call) {
        TaskReminderScheduler.scheduleTestAlarm(getContext(), 10);
        call.resolve();
    }

    @PluginMethod
    public void openExternalUrl(PluginCall call) {
        String rawUrl = call.getString("url", "");
        String url = rawUrl != null ? rawUrl.trim() : "";
        String lower = url.toLowerCase();
        if (!lower.startsWith("https://") && !lower.startsWith("http://")) {
            call.reject("Invalid URL");
            return;
        }
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception e) {
            call.reject("Failed to open external URL: " + e.getMessage());
        }
    }
}
