# Keep WebView JS/asset bridge classes clean under R8
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
