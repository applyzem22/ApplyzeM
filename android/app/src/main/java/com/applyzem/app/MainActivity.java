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
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String host = uri.getHost();
                if (host != null && (host.equals("applyze-m.vercel.app") || host.endsWith(".supabase.co"))) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, uri)); } catch (Exception ignored) { }
                return true;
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
        LinearLayout panel = new LinearLayout(this);
        panel.setOrientation(LinearLayout.VERTICAL);
        panel.setGravity(Gravity.CENTER);
        panel.setPadding(32, 32, 32, 32);
        GradientDrawable bg = new GradientDrawable(GradientDrawable.Orientation.TL_BR,
            new int[] { Color.rgb(10, 12, 24), Color.rgb(35, 24, 62), Color.rgb(9, 34, 42) });
        panel.setBackground(bg);

        ImageView mark = new ImageView(this);
        mark.setImageResource(com.applyzem.app.R.drawable.ic_applyzem_mark);
        int size = (int)(104 * getResources().getDisplayMetrics().density);
        LinearLayout.LayoutParams markParams = new LinearLayout.LayoutParams(size, size);
        markParams.bottomMargin = (int)(22 * getResources().getDisplayMetrics().density);
        panel.addView(mark, markParams);

        TextView wordmark = new TextView(this);
        wordmark.setText("ApplyzeM");
        wordmark.setTextColor(Color.WHITE);
        wordmark.setTextSize(32);
        wordmark.setTypeface(Typeface.create("sans-serif", Typeface.BOLD));
        wordmark.setLetterSpacing(-0.04f);
        panel.addView(wordmark);

        TextView tagline = new TextView(this);
        tagline.setText("FIND BETTER. MATCH SMARTER.");
        tagline.setTextColor(Color.rgb(184, 166, 238));
        tagline.setTextSize(10);
        tagline.setLetterSpacing(0.22f);
        LinearLayout.LayoutParams tagParams = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        tagParams.topMargin = (int)(10 * getResources().getDisplayMetrics().density);
        panel.addView(tagline, tagParams);

        splash = panel;
        root.addView(splash, new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        mark.setScaleX(0.72f);
        mark.setScaleY(0.72f);
        mark.setAlpha(0.2f);
        AnimatorSet intro = new AnimatorSet();
        intro.playTogether(
            ObjectAnimator.ofFloat(mark, View.SCALE_X, 0.72f, 1.08f, 1f),
            ObjectAnimator.ofFloat(mark, View.SCALE_Y, 0.72f, 1.08f, 1f),
            ObjectAnimator.ofFloat(mark, View.ALPHA, 0.2f, 1f),
            ObjectAnimator.ofFloat(wordmark, View.ALPHA, 0f, 1f)
        );
        intro.setDuration(900);
        intro.start();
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
