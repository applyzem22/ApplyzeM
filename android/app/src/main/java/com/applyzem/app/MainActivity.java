package com.applyzem.app;

import android.app.Activity;
import android.os.Bundle;
import android.os.Handler;
import android.os.Build;
import android.view.Gravity;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.view.WindowInsets;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.animation.ObjectAnimator;
import android.animation.AnimatorSet;
import android.animation.ValueAnimator;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebSettings;
import android.webkit.ValueCallback;
import android.content.Intent;
import android.net.Uri;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

public class MainActivity extends Activity {
    private static final String HOME = "https://applyze-m.vercel.app/";
    private static final int FILE_CHOOSER_REQUEST = 1001;
    private WebView webView;
    private FrameLayout root;
    private View splash;
    private ValueCallback<Uri[]> filePathCallback;
    private final Handler handler = new Handler();
    private boolean pageReady = false;
    private boolean splashMinimumElapsed = false;

    @Override public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Window window = getWindow();
        window.setStatusBarColor(Color.rgb(8, 10, 18));
        window.setNavigationBarColor(Color.rgb(8, 10, 18));
        window.getDecorView().setSystemUiVisibility(0);

        root = new FrameLayout(this);
        root.setBackgroundColor(Color.rgb(8, 10, 18));
        setContentView(root);

        webView = new WebView(this);
        FrameLayout.LayoutParams webParams = new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT);
        root.addView(webView, webParams);

        // Android 15+ draws edge-to-edge for target SDK 35. Apply system-bar insets
        // to the app root so the web header never sits underneath the status bar.
        root.setOnApplyWindowInsetsListener((view, insets) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets bars = insets.getInsets(
                    WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
            } else {
                view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                    insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            }
            return insets;
        });

        showBrandedSplash();

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                    FileChooserParams params) {
                if (filePathCallback != null) filePathCallback.onReceiveValue(null);
                filePathCallback = callback;
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("*/*");
                intent.putExtra(Intent.EXTRA_MIME_TYPES, new String[] {
                    "application/pdf", "application/msword",
                    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                    "text/plain"
                });
                try {
                    startActivityForResult(Intent.createChooser(intent, "Choose your resume"), FILE_CHOOSER_REQUEST);
                    return true;
                } catch (Exception exception) {
                    filePathCallback = null;
                    callback.onReceiveValue(null);
                    return false;
                }
            }
        });

        webView.setWebViewClient(new WebViewClient() {
            private boolean handleNavigation(Uri uri) {
                if (uri == null) return true;
                String scheme = uri.getScheme();
                String host = uri.getHost();
                boolean webUrl = "https".equalsIgnoreCase(scheme) || "http".equalsIgnoreCase(scheme);
                boolean internalHost = host != null && (host.equalsIgnoreCase("applyze-m.vercel.app")
                    || host.toLowerCase().endsWith(".supabase.co"));
                if (webUrl && internalHost) return false;
                if (!webUrl && !"mailto".equalsIgnoreCase(scheme) && !"tel".equalsIgnoreCase(scheme)) return true;
                try { startActivity(new Intent(Intent.ACTION_VIEW, uri)); } catch (Exception ignored) { }
                return true;
            }

            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return handleNavigation(request.getUrl());
            }

            // Keep external-link handling working on Android versions that use the legacy callback.
            @Override public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return handleNavigation(Uri.parse(url));
            }

            @Override public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                pageReady = true;
                maybeHideSplash();
            }
        });

        handler.postDelayed(() -> {
            splashMinimumElapsed = true;
            maybeHideSplash();
        }, 1600);

        if (savedInstanceState == null) webView.loadUrl(HOME);
        else {
            webView.restoreState(savedInstanceState);
            pageReady = true;
            maybeHideSplash();
        }
    }

    private void showBrandedSplash() {
        FrameLayout stage = new FrameLayout(this);
        GradientDrawable background = new GradientDrawable(
            GradientDrawable.Orientation.TL_BR,
            new int[] { Color.rgb(7, 9, 18), Color.rgb(18, 16, 39), Color.rgb(8, 27, 34) });
        stage.setBackground(background);

        LinearLayout content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setGravity(Gravity.CENTER);
        content.setPadding(28, 28, 28, 28);

        ImageView mark = new ImageView(this);
        mark.setImageResource(com.applyzem.app.R.drawable.ic_applyzem_mark);
        int size = (int)(92 * getResources().getDisplayMetrics().density);
        LinearLayout.LayoutParams markParams = new LinearLayout.LayoutParams(size, size);
        markParams.bottomMargin = (int)(20 * getResources().getDisplayMetrics().density);
        content.addView(mark, markParams);

        TextView wordmark = new TextView(this);
        wordmark.setText("ApplyzeM");
        wordmark.setTextColor(Color.WHITE);
        wordmark.setTextSize(30);
        wordmark.setTypeface(Typeface.create("sans-serif", Typeface.BOLD));
        wordmark.setLetterSpacing(-0.035f);
        content.addView(wordmark);

        TextView tagline = new TextView(this);
        tagline.setText("FIND BETTER. MATCH SMARTER.");
        tagline.setTextColor(Color.rgb(183, 164, 239));
        tagline.setTextSize(10);
        tagline.setLetterSpacing(0.18f);
        LinearLayout.LayoutParams taglineParams = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        taglineParams.topMargin = (int)(9 * getResources().getDisplayMetrics().density);
        content.addView(tagline, taglineParams);

        View accent = new View(this);
        GradientDrawable accentBg = new GradientDrawable(GradientDrawable.Orientation.LEFT_RIGHT,
            new int[] { Color.rgb(151, 112, 235), Color.rgb(45, 190, 177) });
        accentBg.setCornerRadius((int)(3 * getResources().getDisplayMetrics().density));
        accent.setBackground(accentBg);
        LinearLayout.LayoutParams accentParams = new LinearLayout.LayoutParams(
            (int)(54 * getResources().getDisplayMetrics().density),
            (int)(3 * getResources().getDisplayMetrics().density));
        accentParams.topMargin = (int)(30 * getResources().getDisplayMetrics().density);
        content.addView(accent, accentParams);

        stage.addView(content, new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));

        splash = stage;
        root.addView(splash, new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));

        content.setAlpha(0f);
        content.setScaleX(0.96f);
        content.setScaleY(0.96f);
        content.animate().alpha(1f).scaleX(1f).scaleY(1f).setDuration(620).start();
    }

    private void maybeHideSplash() {
        if (!pageReady || !splashMinimumElapsed || splash == null) return;
        View oldSplash = splash;
        splash = null;
        oldSplash.animate().alpha(0f).setDuration(260).withEndAction(() -> root.removeView(oldSplash)).start();
    }

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == FILE_CHOOSER_REQUEST && filePathCallback != null) {
            Uri[] results = null;
            if (resultCode == RESULT_OK && data != null && data.getData() != null)
                results = new Uri[] { data.getData() };
            filePathCallback.onReceiveValue(results);
            filePathCallback = null;
        }
    }

    @Override protected void onSaveInstanceState(Bundle outState) {
        if (webView != null) webView.saveState(outState);
        super.onSaveInstanceState(outState);
    }

    @Override public void onBackPressed() {
        if (webView != null && webView.canGoBack()) webView.goBack();
        else super.onBackPressed();
    }

    @Override protected void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        if (filePathCallback != null) filePathCallback.onReceiveValue(null);
        if (webView != null) { webView.stopLoading(); webView.destroy(); }
        super.onDestroy();
    }
}
