# Keep WebView JavaScript bridge and Android framework callbacks intact.
-keepclassmembers class * extends android.webkit.WebChromeClient { *; }
-keepclassmembers class * extends android.webkit.WebViewClient { *; }
-keep class com.applyzem.app.MainActivity { *; }
