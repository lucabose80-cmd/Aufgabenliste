package de.lucabose.aufgabenliste;

import android.content.Intent;
import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.webkit.WebView;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(NativeWidgetsPlugin.class);
        super.onCreate(savedInstanceState);

        int darkBg = Color.parseColor("#171412");
        Window window = getWindow();
        if (window != null) {
            window.setStatusBarColor(darkBg);
            window.setNavigationBarColor(darkBg);
            WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, window.getDecorView());
            if (controller != null) {
                controller.setAppearanceLightStatusBars(false);
                controller.setAppearanceLightNavigationBars(false);
            }
        }

        // Prevent Android 15+ edge-to-edge overlap with status bar & navigation bar
        View rootView = findViewById(android.R.id.content);
        if (rootView != null) {
            rootView.setBackgroundColor(darkBg);
            ViewCompat.setOnApplyWindowInsetsListener(rootView, (v, windowInsets) -> {
                Insets bars = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
                );
                v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return WindowInsetsCompat.CONSUMED;
            });
            ViewCompat.requestApplyInsets(rootView);
        }

        handleLaunchIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleLaunchIntent(intent);
        wakeWebView();
    }

    private void handleLaunchIntent(Intent intent) {
        if (intent == null) return;
        String openTab = intent.getStringExtra("open_tab");
        if (openTab == null || openTab.trim().isEmpty()) {
            String action = intent.getAction();
            if (action != null && action.startsWith("de.lucabose.aufgabenliste.OPEN_TAB_")) {
                openTab = action.substring("de.lucabose.aufgabenliste.OPEN_TAB_".length());
            }
        }
        if (openTab != null && !openTab.trim().isEmpty()) {
            WidgetDataStore.setPendingOpenTab(this, openTab.trim());
            intent.removeExtra("open_tab");
        }
    }

    private void wakeWebView() {
        if (this.bridge == null) return;
        final WebView webView = this.bridge.getWebView();
        if (webView == null) return;
        webView.onResume();
        webView.resumeTimers();
        webView.post(() -> {
            if (webView.isAttachedToWindow()) {
                webView.requestFocus();
                webView.invalidate();
            }
        });
    }

    @Override
    public void onResume() {
        super.onResume();
        wakeWebView();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            wakeWebView();
        }
    }
}
