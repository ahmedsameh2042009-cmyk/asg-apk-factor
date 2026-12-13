package com.asg.shell;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.*;
import android.widget.FrameLayout;
import android.widget.ProgressBar;
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout;

public class MainActivity extends Activity {
  WebView web; SwipeRefreshLayout swipe; ProgressBar bar;
  ValueCallback<Uri[]> chooser;

  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    if (BuildConfig.FULLSCREEN) getWindow().getDecorView().setSystemUiVisibility(
        View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_FULLSCREEN);
    FrameLayout root = new FrameLayout(this);
    web = new WebView(this);
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setDatabaseEnabled(true); s.setLoadWithOverviewMode(true);
    s.setUseWideViewPort(true); s.setMediaPlaybackRequiresUserGesture(false); s.setAllowFileAccess(false);
    CookieManager.getInstance().setAcceptCookie(true);
    if (BuildConfig.PULL_REFRESH) {
      swipe = new SwipeRefreshLayout(this); swipe.addView(web);
      swipe.setOnRefreshListener(() -> web.reload());
      root.addView(swipe, new FrameLayout.LayoutParams(-1, -1));
    } else root.addView(web, new FrameLayout.LayoutParams(-1, -1));
    if (BuildConfig.PROGRESS) {
      bar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
      root.addView(bar, new FrameLayout.LayoutParams(-1, 8));
    }
    setContentView(root);
    web.setWebViewClient(new WebViewClient() {
      @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
        String u = r.getUrl().toString();
        if (u.startsWith("http://") || u.startsWith("https://")) return false;
        try { startActivity(new Intent(Intent.ACTION_VIEW, r.getUrl())); } catch (Exception e) {}
        return true;
      }
      @Override public void onPageStarted(WebView v, String u, Bitmap f) { if (bar != null) bar.setVisibility(View.VISIBLE); }
      @Override public void onPageFinished(WebView v, String u) {
        if (bar != null) bar.setVisibility(View.GONE); if (swipe != null) swipe.setRefreshing(false);
      }
      @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
        if (r.isForMainFrame()) v.loadData("<html><body style='font-family:sans-serif;text-align:center;padding-top:30%'><h3>No connection</h3><p>Pull or reopen to retry.</p></body></html>", "text/html", "utf-8");
      }
    });
    web.setWebChromeClient(new WebChromeClient() {
      @Override public void onProgressChanged(WebView v, int p) { if (bar != null) bar.setProgress(p); }
      @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
        if (chooser != null) chooser.onReceiveValue(null);
        chooser = cb;
        try { startActivityForResult(p.createIntent(), 7); } catch (Exception e) { chooser = null; return false; }
        return true;
      }
    });
    web.setDownloadListener((u, ua, cd, mt, l) -> startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(u))));
    web.loadUrl(BuildConfig.APP_URL);
  }
  @Override protected void onActivityResult(int rq, int rs, Intent d) {
    if (rq == 7 && chooser != null) { chooser.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(rs, d)); chooser = null; }
  }
  @Override protected void onPause() {
    super.onPause();
    // الجلسة تفضل محفوظة: نثبّت الكوكيز على القرص قبل ما التطبيق يروح للخلفية.
    try { CookieManager.getInstance().flush(); } catch (Exception e) {}
  }
  @Override public void onBackPressed() { if (web.canGoBack()) web.goBack(); else super.onBackPressed(); }
}
