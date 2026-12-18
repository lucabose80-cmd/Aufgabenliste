package de.lucabose.aufgabenliste;

import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONArray;
import org.json.JSONObject;

import java.util.HashSet;
import java.util.Set;

public class WidgetDataStore {
    private static final String PREFS = "aufgabenliste_widget_prefs";
    private static final String KEY_BOOKS = "books_json";
    private static final String KEY_SELECTED_BOOK_ID = "selected_book_id";
    private static final String KEY_TASKS = "tasks_json";
    private static final String KEY_TASKS_DONE_TODAY = "tasks_done_today";
    private static final String KEY_TASKS_TOTAL_TODAY = "tasks_total_today";
    private static final String KEY_PENDING_COMPLETED_TASK_IDS = "pending_completed_task_ids_json";
    private static final String KEY_SHOPPING_LIST_NAME = "shopping_list_name";
    private static final String KEY_SHOPPING_LIST_ID = "shopping_list_id";
    private static final String KEY_SHOPPING_ITEMS = "shopping_items_json";
    private static final String KEY_PENDING_CHECKED_SHOPPING = "pending_checked_shopping_json";
    private static final String KEY_READING_STATS = "reading_stats_json";
    private static final String KEY_PENDING_OPEN_TAB = "pending_open_tab";
    private static final String KEY_TIMER_RUNNING = "timer_running";
    private static final String KEY_TIMER_BASE_MS = "timer_base_ms";
    private static final String KEY_TIMER_START_EPOCH_MS = "timer_start_epoch_ms";
    private static final String KEY_PENDING_FINISH = "pending_finish";
    private static final String KEY_PENDING_FINISH_SECONDS = "pending_finish_seconds";
    private static final String KEY_PENDING_FINISH_BOOK_ID = "pending_finish_book_id";
    private static final String KEY_LATEST_BOOK_COVER_URL = "latest_book_cover_url";

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    public static void saveBooks(Context ctx, String booksJson, String selectedBookId) {
        saveBooks(ctx, booksJson, selectedBookId, null);
    }

    public static void saveBooks(Context ctx, String booksJson, String selectedBookId, String selectedCoverUrl) {
        SharedPreferences.Editor ed = prefs(ctx).edit();
        ed.putString(KEY_BOOKS, booksJson != null ? booksJson : "[]");
        if (selectedBookId != null) {
            ed.putString(KEY_SELECTED_BOOK_ID, selectedBookId);
        }
        if (selectedCoverUrl != null && !selectedCoverUrl.isEmpty()) {
            ed.putString(KEY_LATEST_BOOK_COVER_URL, selectedCoverUrl);
        } else {
            ed.remove(KEY_LATEST_BOOK_COVER_URL);
        }
        ed.apply();
    }

    public static JSONArray getBooks(Context ctx) {
        String raw = prefs(ctx).getString(KEY_BOOKS, "[]");
        try {
            return new JSONArray(raw);
        } catch (Exception e) {
            return new JSONArray();
        }
    }

    public static String getSelectedBookId(Context ctx) {
        return prefs(ctx).getString(KEY_SELECTED_BOOK_ID, "");
    }

    public static void setSelectedBookId(Context ctx, String bookId) {
        prefs(ctx).edit().putString(KEY_SELECTED_BOOK_ID, bookId != null ? bookId : "").apply();
    }

    public static JSONObject getSelectedBookObject(Context ctx) {
        JSONArray books = getBooks(ctx);
        if (books.length() == 0) return null;
        String selectedId = getSelectedBookId(ctx);
        if (selectedId != null && !selectedId.isEmpty()) {
            for (int i = 0; i < books.length(); i++) {
                JSONObject b = books.optJSONObject(i);
                if (b != null && selectedId.equals(b.optString("id"))) {
                    return b;
                }
            }
        }
        return books.optJSONObject(0);
    }

    public static String getSelectedBookName(Context ctx) {
        JSONObject book = getSelectedBookObject(ctx);
        if (book == null) return "Kein aktives Buch";
        String id = book.optString("id", "");
        if (!id.isEmpty() && !id.equals(getSelectedBookId(ctx))) {
            setSelectedBookId(ctx, id);
        }
        return book.optString("name", "Buch");
    }

    public static String getSelectedBookCoverUrl(Context ctx) {
        JSONObject book = getSelectedBookObject(ctx);
        if (book != null) {
            String u = book.optString("coverUrl", "");
            if (u != null && !u.trim().isEmpty()) {
                return u.trim();
            }
        }
        String stored = prefs(ctx).getString(KEY_LATEST_BOOK_COVER_URL, "");
        return stored != null ? stored.trim() : "";
    }

    public static void cycleSelectedBook(Context ctx, int direction) {
        JSONArray books = getBooks(ctx);
        if (books.length() == 0) return;
        String currentId = getSelectedBookId(ctx);
        int currentIdx = 0;
        for (int i = 0; i < books.length(); i++) {
            JSONObject b = books.optJSONObject(i);
            if (b != null && currentId.equals(b.optString("id"))) {
                currentIdx = i;
                break;
            }
        }
        int nextIdx = (currentIdx + direction + books.length()) % books.length();
        JSONObject next = books.optJSONObject(nextIdx);
        if (next != null) {
            String nextId = next.optString("id", "");
            String nextCover = next.optString("coverUrl", "");
            SharedPreferences.Editor ed = prefs(ctx).edit();
            ed.putString(KEY_SELECTED_BOOK_ID, nextId);
            if (nextCover != null && !nextCover.trim().isEmpty()) {
                ed.putString(KEY_LATEST_BOOK_COVER_URL, nextCover.trim());
            } else {
                ed.remove(KEY_LATEST_BOOK_COVER_URL);
            }
            ed.apply();
        }
    }

    // ── Tasks & Optimistic Completions ─────────────────────────────────────

    private static Set<String> getPendingCompletedTaskIdSet(Context ctx) {
        Set<String> set = new HashSet<>();
        String raw = prefs(ctx).getString(KEY_PENDING_COMPLETED_TASK_IDS, "[]");
        try {
            JSONArray arr = new JSONArray(raw);
            for (int i = 0; i < arr.length(); i++) {
                String id = arr.optString(i, "");
                if (!id.isEmpty()) set.add(id);
            }
        } catch (Exception ignored) {}
        return set;
    }

    public static void saveTasks(Context ctx, String tasksJson) {
        saveTasks(ctx, tasksJson, 0, -1);
    }

    public static void saveTasks(Context ctx, String tasksJson, int doneToday, int totalToday) {
        Set<String> pendingSet = getPendingCompletedTaskIdSet(ctx);
        JSONArray filtered = new JSONArray();
        try {
            JSONArray rawArr = new JSONArray(tasksJson != null ? tasksJson : "[]");
            for (int i = 0; i < rawArr.length(); i++) {
                JSONObject item = rawArr.optJSONObject(i);
                if (item != null && !pendingSet.contains(item.optString("id", ""))) {
                    filtered.put(item);
                }
            }
        } catch (Exception ignored) {}

        int resolvedTotal = totalToday >= 0 ? totalToday : (filtered.length() + Math.max(0, doneToday));
        int resolvedDone = Math.max(0, doneToday) + pendingSet.size();
        if (resolvedDone > resolvedTotal && resolvedTotal > 0) {
            resolvedDone = resolvedTotal;
        }

        prefs(ctx).edit()
            .putString(KEY_TASKS, filtered.toString())
            .putInt(KEY_TASKS_DONE_TODAY, Math.max(0, resolvedDone))
            .putInt(KEY_TASKS_TOTAL_TODAY, Math.max(0, resolvedTotal))
            .apply();
    }

    public static JSONArray getTasks(Context ctx) {
        String raw = prefs(ctx).getString(KEY_TASKS, "[]");
        try {
            return new JSONArray(raw);
        } catch (Exception e) {
            return new JSONArray();
        }
    }

    public static int getTasksDoneToday(Context ctx) {
        return Math.max(0, prefs(ctx).getInt(KEY_TASKS_DONE_TODAY, 0));
    }

    public static int getTasksTotalToday(Context ctx) {
        int stored = prefs(ctx).getInt(KEY_TASKS_TOTAL_TODAY, -1);
        if (stored >= 0) return stored;
        return getTasks(ctx).length() + getTasksDoneToday(ctx);
    }

    public static void completeTaskOptimistically(Context ctx, String taskId) {
        if (taskId == null || taskId.trim().isEmpty()) return;
        JSONArray current = getTasks(ctx);
        JSONArray remaining = new JSONArray();
        boolean removed = false;
        for (int i = 0; i < current.length(); i++) {
            JSONObject obj = current.optJSONObject(i);
            if (obj == null) continue;
            if (!removed && taskId.equals(obj.optString("id", ""))) {
                removed = true;
            } else {
                remaining.put(obj);
            }
        }
        if (!removed) return;

        JSONArray pending;
        try {
            pending = new JSONArray(prefs(ctx).getString(KEY_PENDING_COMPLETED_TASK_IDS, "[]"));
        } catch (Exception e) {
            pending = new JSONArray();
        }
        boolean alreadyPending = false;
        for (int i = 0; i < pending.length(); i++) {
            if (taskId.equals(pending.optString(i, ""))) {
                alreadyPending = true;
                break;
            }
        }
        if (!alreadyPending) {
            pending.put(taskId);
        }

        int done = getTasksDoneToday(ctx) + 1;
        int total = Math.max(getTasksTotalToday(ctx), done);

        prefs(ctx).edit()
            .putString(KEY_TASKS, remaining.toString())
            .putString(KEY_PENDING_COMPLETED_TASK_IDS, pending.toString())
            .putInt(KEY_TASKS_DONE_TODAY, done)
            .putInt(KEY_TASKS_TOTAL_TODAY, total)
            .apply();
    }

    public static String getPendingCompletedTaskIdsJson(Context ctx) {
        return prefs(ctx).getString(KEY_PENDING_COMPLETED_TASK_IDS, "[]");
    }

    public static void clearPendingCompletedTaskIds(Context ctx) {
        prefs(ctx).edit().putString(KEY_PENDING_COMPLETED_TASK_IDS, "[]").apply();
    }

    // ── Shopping List & Optimistic Checks ──────────────────────────────────

    private static Set<String> getPendingCheckedShoppingKeySet(Context ctx) {
        Set<String> set = new HashSet<>();
        String raw = prefs(ctx).getString(KEY_PENDING_CHECKED_SHOPPING, "[]");
        try {
            JSONArray arr = new JSONArray(raw);
            for (int i = 0; i < arr.length(); i++) {
                JSONObject obj = arr.optJSONObject(i);
                if (obj != null) {
                    String listId = obj.optString("listId", "");
                    String itemId = obj.optString("itemId", "");
                    if (!listId.isEmpty() && !itemId.isEmpty()) {
                        set.add(listId + ":" + itemId);
                    }
                }
            }
        } catch (Exception ignored) {}
        return set;
    }

    public static void saveShopping(Context ctx, String listName, String listId, String itemsJson) {
        String safeListId = listId != null ? listId : "";
        Set<String> pendingSet = getPendingCheckedShoppingKeySet(ctx);
        JSONArray filtered = new JSONArray();
        try {
            JSONArray rawArr = new JSONArray(itemsJson != null ? itemsJson : "[]");
            for (int i = 0; i < rawArr.length(); i++) {
                JSONObject item = rawArr.optJSONObject(i);
                if (item != null) {
                    String itemId = item.optString("id", "");
                    if (safeListId.isEmpty() || !pendingSet.contains(safeListId + ":" + itemId)) {
                        filtered.put(item);
                    }
                }
            }
        } catch (Exception ignored) {}

        prefs(ctx).edit()
            .putString(KEY_SHOPPING_LIST_NAME, (listName != null && !listName.trim().isEmpty()) ? listName.trim() : "Einkaufsliste")
            .putString(KEY_SHOPPING_LIST_ID, safeListId)
            .putString(KEY_SHOPPING_ITEMS, filtered.toString())
            .apply();
    }

    public static String getShoppingListName(Context ctx) {
        return prefs(ctx).getString(KEY_SHOPPING_LIST_NAME, "Einkaufsliste");
    }

    public static String getShoppingListId(Context ctx) {
        return prefs(ctx).getString(KEY_SHOPPING_LIST_ID, "");
    }

    public static JSONArray getShoppingItems(Context ctx) {
        String raw = prefs(ctx).getString(KEY_SHOPPING_ITEMS, "[]");
        try {
            return new JSONArray(raw);
        } catch (Exception e) {
            return new JSONArray();
        }
    }

    public static void checkShoppingItemOptimistically(Context ctx, String itemId) {
        String listId = getShoppingListId(ctx);
        if (itemId == null || itemId.trim().isEmpty()) return;

        JSONArray current = getShoppingItems(ctx);
        JSONArray remaining = new JSONArray();
        boolean removed = false;
        for (int i = 0; i < current.length(); i++) {
            JSONObject obj = current.optJSONObject(i);
            if (obj == null) continue;
            if (!removed && itemId.equals(obj.optString("id", ""))) {
                removed = true;
            } else {
                remaining.put(obj);
            }
        }
        if (!removed) return;

        JSONArray pending;
        try {
            pending = new JSONArray(prefs(ctx).getString(KEY_PENDING_CHECKED_SHOPPING, "[]"));
        } catch (Exception e) {
            pending = new JSONArray();
        }

        if (!listId.isEmpty()) {
            boolean exists = false;
            for (int i = 0; i < pending.length(); i++) {
                JSONObject p = pending.optJSONObject(i);
                if (p != null && listId.equals(p.optString("listId")) && itemId.equals(p.optString("itemId"))) {
                    exists = true;
                    break;
                }
            }
            if (!exists) {
                try {
                    JSONObject entry = new JSONObject();
                    entry.put("listId", listId);
                    entry.put("itemId", itemId);
                    pending.put(entry);
                } catch (Exception ignored) {}
            }
        }

        prefs(ctx).edit()
            .putString(KEY_SHOPPING_ITEMS, remaining.toString())
            .putString(KEY_PENDING_CHECKED_SHOPPING, pending.toString())
            .apply();
    }

    public static String getPendingCheckedShoppingJson(Context ctx) {
        return prefs(ctx).getString(KEY_PENDING_CHECKED_SHOPPING, "[]");
    }

    public static void clearPendingCheckedShopping(Context ctx) {
        prefs(ctx).edit().putString(KEY_PENDING_CHECKED_SHOPPING, "[]").apply();
    }

    // ── Reading Stats & Deep-Link Tab Routing ──────────────────────────────

    public static void saveReadingStats(Context ctx, String statsJson) {
        prefs(ctx).edit().putString(KEY_READING_STATS, statsJson != null ? statsJson : "{}").apply();
    }

    public static JSONObject getReadingStats(Context ctx) {
        String raw = prefs(ctx).getString(KEY_READING_STATS, "{}");
        try {
            return new JSONObject(raw);
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    public static void setPendingOpenTab(Context ctx, String tab) {
        if (tab == null) {
            prefs(ctx).edit().remove(KEY_PENDING_OPEN_TAB).apply();
        } else {
            prefs(ctx).edit().putString(KEY_PENDING_OPEN_TAB, tab).apply();
        }
    }

    public static String getPendingOpenTab(Context ctx) {
        return prefs(ctx).getString(KEY_PENDING_OPEN_TAB, "");
    }

    public static void clearPendingOpenTab(Context ctx) {
        prefs(ctx).edit().remove(KEY_PENDING_OPEN_TAB).apply();
    }

    // ── Timer State ────────────────────────────────────────────────────────

    public static boolean isTimerRunning(Context ctx) {
        return prefs(ctx).getBoolean(KEY_TIMER_RUNNING, false);
    }

    public static long getCurrentElapsedMs(Context ctx) {
        SharedPreferences p = prefs(ctx);
        long base = p.getLong(KEY_TIMER_BASE_MS, 0L);
        if (p.getBoolean(KEY_TIMER_RUNNING, false)) {
            long start = p.getLong(KEY_TIMER_START_EPOCH_MS, System.currentTimeMillis());
            long diff = Math.max(0L, System.currentTimeMillis() - start);
            return base + diff;
        }
        return base;
    }

    public static void setTimerState(Context ctx, boolean running, long elapsedMs, String bookId) {
        SharedPreferences.Editor ed = prefs(ctx).edit();
        ed.putBoolean(KEY_TIMER_RUNNING, running);
        ed.putLong(KEY_TIMER_BASE_MS, Math.max(0L, elapsedMs));
        ed.putLong(KEY_TIMER_START_EPOCH_MS, System.currentTimeMillis());
        if (bookId != null) {
            ed.putString(KEY_SELECTED_BOOK_ID, bookId);
        }
        ed.apply();
    }

    public static void toggleTimer(Context ctx) {
        boolean running = isTimerRunning(ctx);
        long elapsed = getCurrentElapsedMs(ctx);
        setTimerState(ctx, !running, elapsed, null);
    }

    public static void finishTimerForSave(Context ctx) {
        long elapsedMs = getCurrentElapsedMs(ctx);
        int elapsedSec = Math.max(1, (int) Math.round(elapsedMs / 1000.0));
        String bookId = getSelectedBookId(ctx);
        prefs(ctx).edit()
            .putBoolean(KEY_TIMER_RUNNING, false)
            .putLong(KEY_TIMER_BASE_MS, 0L)
            .putBoolean(KEY_PENDING_FINISH, true)
            .putInt(KEY_PENDING_FINISH_SECONDS, elapsedSec)
            .putString(KEY_PENDING_FINISH_BOOK_ID, bookId != null ? bookId : "")
            .apply();
    }

    public static boolean hasPendingFinish(Context ctx) {
        return prefs(ctx).getBoolean(KEY_PENDING_FINISH, false);
    }

    public static int getPendingFinishSeconds(Context ctx) {
        return prefs(ctx).getInt(KEY_PENDING_FINISH_SECONDS, 0);
    }

    public static String getPendingFinishBookId(Context ctx) {
        return prefs(ctx).getString(KEY_PENDING_FINISH_BOOK_ID, "");
    }

    public static void clearPendingFinish(Context ctx) {
        prefs(ctx).edit()
            .putBoolean(KEY_PENDING_FINISH, false)
            .putInt(KEY_PENDING_FINISH_SECONDS, 0)
            .putString(KEY_PENDING_FINISH_BOOK_ID, "")
            .apply();
    }

    public static String formatDuration(long elapsedMs) {
        long totalSeconds = Math.max(0L, elapsedMs / 1000L);
        long h = totalSeconds / 3600L;
        long m = (totalSeconds % 3600L) / 60L;
        long s = totalSeconds % 60L;
        if (h > 0) {
            return String.format("%02d:%02d:%02d", h, m, s);
        }
        return String.format("%02d:%02d", m, s);
    }
}
