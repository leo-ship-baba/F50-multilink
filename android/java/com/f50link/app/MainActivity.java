package com.f50link.app;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.ConnectivityManager;
import android.net.LinkAddress;
import android.net.LinkProperties;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.net.RouteInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Patterns;
import android.view.DisplayCutout;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.CookieHandler;
import java.net.CookieManager;
import java.net.CookiePolicy;
import java.net.HttpURLConnection;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.Proxy;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class MainActivity extends Activity {
    private static final int MAX_RESPONSE_BYTES = 8 * 1024 * 1024;
    private WebView webView;
    private ExecutorService pool;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private ConnectivityManager.NetworkCallback netCallback;
    private Object backCallbackObj;
    private long lastBackMs = 0;
    private boolean pageReady = false;
    private String lastInsetsJs = "";
    private String lastGateway = "192.168.77.1";

    static {
        CookieManager cm = new CookieManager(null, CookiePolicy.ACCEPT_ALL);
        CookieHandler.setDefault(cm);
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        pool = Executors.newFixedThreadPool(4, r -> {
            Thread t = new Thread(r, "f50-http");
            t.setDaemon(true);
            return t;
        });

        initWebView();
        registerNetworkWatcher();
        registerPredictiveBack();
    }

    private void initWebView() {
        pageReady = false;
        webView = new WebView(this);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setHorizontalScrollBarEnabled(false);
        setContentView(webView);

        // Inject real system bar / display cutout / IME insets as CSS variables so
        // notch/punch-hole phones, foldables, and tablets never clip header or bottom nav.
        webView.setOnApplyWindowInsetsListener((v, insets) -> {
            updateSafeAreaInsets(insets);
            return insets;
        });
        webView.requestApplyInsets();

        WebSettings ws = webView.getSettings();
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);
        ws.setDatabaseEnabled(true);
        ws.setAllowFileAccess(true);
        ws.setBuiltInZoomControls(false);
        ws.setDisplayZoomControls(false);
        ws.setTextZoom(100);
        ws.setCacheMode(WebSettings.LOAD_DEFAULT);

        webView.addJavascriptInterface(new Bridge(), "F50Android");
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                String u = request.getUrl().toString();
                return !(u.startsWith("file:///android_asset/") || u.equals("about:blank"));
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                pageReady = true;
                String gw = detectLanGateway();
                lastGateway = gw;
                if (!lastInsetsJs.isEmpty()) {
                    view.evaluateJavascript(lastInsetsJs, null);
                }
                view.evaluateJavascript(
                    "window.__f50DefaultHost=" + JSONObject.quote(gw) + ";" +
                    "if(!window.__f50Started && window.__f50Start){window.__f50Started=true;window.__f50Start(" + JSONObject.quote(gw) + ");}",
                    null
                );
            }

            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                // Gracefully recover if Android kills the WebView renderer under memory pressure
                runOnUiThread(() -> {
                    if (isFinishing() || isDestroyed()) return;
                    try {
                        if (webView != null) {
                            webView.removeJavascriptInterface("F50Android");
                            webView.destroy();
                        }
                    } catch (Throwable ignored) {}
                    initWebView();
                });
                return true;
            }
        });

        webView.loadUrl("file:///android_asset/app.html");
    }

    private void updateSafeAreaInsets(WindowInsets insets) {
        if (insets == null) return;
        float density = Math.max(1f, getResources().getDisplayMetrics().density);
        int top = 0, bottom = 0, left = 0, right = 0, ime = 0;

        if (Build.VERSION.SDK_INT >= 30) {
            Insets sys = insets.getInsets(WindowInsets.Type.displayCutout());
            top = Math.max(top, sys.top);
            bottom = Math.max(bottom, sys.bottom);
            left = Math.max(left, sys.left);
            right = Math.max(right, sys.right);
            Insets kb = insets.getInsets(WindowInsets.Type.ime());
            ime = kb.bottom;
        } else if (Build.VERSION.SDK_INT >= 28) {
            DisplayCutout cut = insets.getDisplayCutout();
            if (cut != null) {
                top = Math.max(top, cut.getSafeInsetTop());
                bottom = Math.max(bottom, cut.getSafeInsetBottom());
                left = Math.max(left, cut.getSafeInsetLeft());
                right = Math.max(right, cut.getSafeInsetRight());
            }
        }

        int topDp = Math.round(top / density);
        int bottomDp = Math.round(bottom / density);
        int leftDp = Math.round(left / density);
        int rightDp = Math.round(right / density);
        boolean imeOpen = ime > Math.round(110 * density);

        String js = "(function(){var r=document.documentElement;if(!r)return;" +
                "r.style.setProperty('--safe-top','" + topDp + "px');" +
                "r.style.setProperty('--safe-bottom','" + bottomDp + "px');" +
                "r.style.setProperty('--safe-left','" + leftDp + "px');" +
                "r.style.setProperty('--safe-right','" + rightDp + "px');" +
                "r.classList.toggle('ime-open'," + (imeOpen ? "true" : "false") + ");})();";
        lastInsetsJs = js;
        if (pageReady && webView != null) {
            webView.evaluateJavascript(js, null);
        }
    }

    private void registerPredictiveBack() {
        if (Build.VERSION.SDK_INT >= 33) {
            OnBackInvokedCallback cb = this::handleBackAction;
            backCallbackObj = cb;
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT, cb);
        }
    }

    private void handleBackAction() {
        if (webView == null) {
            finish();
            return;
        }
        webView.evaluateJavascript("window.__f50Back ? window.__f50Back() : 'exit'", value -> {
            if ("\"handled\"".equals(value)) return;
            long now = System.currentTimeMillis();
            if (now - lastBackMs < 2000) {
                finish();
            } else {
                lastBackMs = now;
                Toast.makeText(MainActivity.this, "再按一次退出 F50 Multilink", Toast.LENGTH_SHORT).show();
            }
        });
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        handleBackAction();
    }

    private void registerNetworkWatcher() {
        try {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) return;
            NetworkRequest req = new NetworkRequest.Builder()
                    .addTransportType(NetworkCapabilities.TRANSPORT_WIFI)
                    .addTransportType(NetworkCapabilities.TRANSPORT_ETHERNET)
                    .build();
            netCallback = new ConnectivityManager.NetworkCallback() {
                private void notifyChange() {
                    mainHandler.removeCallbacksAndMessages("net");
                    mainHandler.postDelayed(() -> {
                        String gw = detectLanGateway();
                        lastGateway = gw;
                        if (pageReady && webView != null) {
                            webView.evaluateJavascript(
                                    "window.__f50NetworkChanged && window.__f50NetworkChanged(" + JSONObject.quote(gw) + ");",
                                    null);
                        }
                    }, 900);
                }

                @Override
                public void onAvailable(Network network) { notifyChange(); }

                @Override
                public void onLost(Network network) { notifyChange(); }
            };
            cm.registerNetworkCallback(req, netCallback);
        } catch (Throwable ignored) {}
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (webView != null) {
            webView.evaluateJavascript("window.__f50Power && window.__f50Power('pause');", null);
            webView.onPause();
            webView.pauseTimers();
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) {
            webView.resumeTimers();
            webView.onResume();
            webView.evaluateJavascript("window.__f50Power && window.__f50Power('resume');", null);
        }
    }

    @Override
    protected void onDestroy() {
        mainHandler.removeCallbacksAndMessages(null);
        if (Build.VERSION.SDK_INT >= 33 && backCallbackObj instanceof OnBackInvokedCallback) {
            try {
                getOnBackInvokedDispatcher().unregisterOnBackInvokedCallback((OnBackInvokedCallback) backCallbackObj);
            } catch (Throwable ignored) {}
        }
        if (netCallback != null) {
            try {
                ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
                if (cm != null) cm.unregisterNetworkCallback(netCallback);
            } catch (Throwable ignored) {}
        }
        if (pool != null) pool.shutdownNow();
        if (webView != null) {
            webView.removeJavascriptInterface("F50Android");
            webView.destroy();
        }
        super.onDestroy();
    }

    private static boolean samePrefix24(String a, String b) {
        if (a == null || b == null) return false;
        int ia = a.lastIndexOf('.'), ib = b.lastIndexOf('.');
        return ia > 0 && ia == ib && a.regionMatches(0, b, 0, ia);
    }

    // Support both Wi-Fi and USB/Ethernet adapters on phones, foldables, and tablets.
    private Network findPreferredLanNetwork(String targetHost) {
        try {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) return null;
            Network best = null;
            int bestScore = -1;
            for (Network net : cm.getAllNetworks()) {
                NetworkCapabilities caps = cm.getNetworkCapabilities(net);
                if (caps == null) continue;
                boolean isWifi = caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI);
                boolean isEth = caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET);
                if (!isWifi && !isEth) continue;

                int score = isEth ? 20 : 15;
                LinkProperties lp = cm.getLinkProperties(net);
                if (lp != null && targetHost != null) {
                    for (LinkAddress la : lp.getLinkAddresses()) {
                        InetAddress addr = la.getAddress();
                        if (addr instanceof Inet4Address && samePrefix24(addr.getHostAddress(), targetHost)) {
                            score += 50;
                        }
                    }
                    for (RouteInfo r : lp.getRoutes()) {
                        InetAddress gw = r.getGateway();
                        if (gw instanceof Inet4Address && targetHost.equals(gw.getHostAddress())) {
                            score += 80;
                        }
                    }
                }
                if (score > bestScore) {
                    bestScore = score;
                    best = net;
                }
            }
            return best;
        } catch (Throwable ignored) {}
        return null;
    }

    private String detectLanGateway() {
        String bestIp = "192.168.77.1";
        int bestScore = 0;
        try {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) return bestIp;
            for (Network net : cm.getAllNetworks()) {
                NetworkCapabilities caps = cm.getNetworkCapabilities(net);
                if (caps == null) continue;
                boolean isWifi = caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI);
                boolean isEth = caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET);
                if (!isWifi && !isEth) continue;
                LinkProperties lp = cm.getLinkProperties(net);
                if (lp == null) continue;
                for (RouteInfo r : lp.getRoutes()) {
                    InetAddress gw = r.getGateway();
                    if (!(gw instanceof Inet4Address)) continue;
                    String ip = gw.getHostAddress();
                    if (!isPrivateIp(ip) || ip.startsWith("127.")) continue;
                    int score = ("192.168.77.1".equals(ip) ? 100 : 0)
                            + (ip.startsWith("192.168.") ? 20 : 10)
                            + (isEth ? 5 : 2);
                    if (score > bestScore) {
                        bestScore = score;
                        bestIp = ip;
                    }
                }
            }
        } catch (Throwable ignored) {}
        return bestIp;
    }

    private static boolean isPrivateIp(String host) {
        if (host == null) return false;
        if ("127.0.0.1".equals(host)) return true;
        String[] parts = host.split("\\.");
        if (parts.length != 4) return false;
        try {
            int a = Integer.parseInt(parts[0]);
            int b = Integer.parseInt(parts[1]);
            int c = Integer.parseInt(parts[2]);
            int d = Integer.parseInt(parts[3]);
            if (a < 0 || a > 255 || b < 0 || b > 255 || c < 0 || c > 255 || d < 0 || d > 255) return false;
            if (!host.equals(a + "." + b + "." + c + "." + d)) return false;
            return a == 10 || (a == 192 && b == 168) || (a == 172 && b >= 16 && b < 32);
        } catch (NumberFormatException e) {
            return false;
        }
    }

    private void dispatchResolve(final String id, final int status, final String body, final String err) {
        runOnUiThread(() -> {
            if (webView == null) return;
            String js = "window.__f50NativeResolve && window.__f50NativeResolve("
                    + JSONObject.quote(id) + "," + status + ","
                    + JSONObject.quote(body != null ? body : "") + ","
                    + JSONObject.quote(err != null ? err : "") + ");";
            webView.evaluateJavascript(js, null);
        });
    }

    private class Bridge {
        @JavascriptInterface
        public void openVault(final String host) {
            if (host == null || !Patterns.IP_ADDRESS.matcher(host).matches()
                    || !isPrivateIp(host) || host.startsWith("127.")) return;
            runOnUiThread(() -> {
                try {
                    Uri uri = Uri.parse("https://" + host + ":8787/");
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                } catch (Exception e) {
                    Toast.makeText(MainActivity.this, "请将地址复制到浏览器打开", Toast.LENGTH_LONG).show();
                }
            });
        }

        @JavascriptInterface
        @SuppressWarnings("deprecation")
        public void setTheme(final boolean dark) {
            runOnUiThread(() -> {
                try {
                    Window w = getWindow();
                    w.setStatusBarColor(Color.parseColor(dark ? "#0E1720" : "#F4F7F9"));
                    w.setNavigationBarColor(Color.parseColor(dark ? "#16222E" : "#FFFFFF"));
                    if (Build.VERSION.SDK_INT >= 30) {
                        WindowInsetsController ctrl = w.getInsetsController();
                        if (ctrl != null) {
                            int mask = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                                     | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                            ctrl.setSystemBarsAppearance(dark ? 0 : mask, mask);
                        }
                    } else {
                        View decor = w.getDecorView();
                        int flags = decor.getSystemUiVisibility();
                        if (Build.VERSION.SDK_INT >= 23) {
                            flags = dark ? (flags & ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR)
                                         : (flags | View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);
                        }
                        if (Build.VERSION.SDK_INT >= 26) {
                            flags = dark ? (flags & ~View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR)
                                         : (flags | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
                        }
                        decor.setSystemUiVisibility(flags);
                    }
                } catch (Throwable ignored) {}
            });
        }

        @JavascriptInterface
        public void request(final String id, final String reqJson) {
            pool.execute(() -> {
                HttpURLConnection conn = null;
                try {
                    JSONObject req = new JSONObject(reqJson);
                    String method = req.optString("method", "GET").toUpperCase();
                    String urlStr = req.optString("url", "");
                    String body = req.optString("body", "");
                    int timeout = Math.max(2000, Math.min(30000, req.optInt("timeout", 9000)));

                    URL url = new URL(urlStr);
                    int port = url.getPort();
                    String authority = url.getHost() + (port == -1 ? "" : ":" + port);
                    if (!"http".equalsIgnoreCase(url.getProtocol()) || !isPrivateIp(url.getHost())
                            || url.getUserInfo() != null || port == 0 || port > 65535
                            || !authority.equals(url.getAuthority())
                            || !(urlStr + "/").startsWith("http://" + authority + "/")) {
                        dispatchResolve(id, 0, "", "仅允许访问局域网设备地址");
                        return;
                    }

                    Network lan = findPreferredLanNetwork(url.getHost());
                    if (lan != null) {
                        conn = (HttpURLConnection) lan.openConnection(url, Proxy.NO_PROXY);
                    } else {
                        conn = (HttpURLConnection) url.openConnection(Proxy.NO_PROXY);
                    }
                    conn.setConnectTimeout(Math.min(timeout, 5000));
                    conn.setReadTimeout(timeout);
                    conn.setRequestMethod(method);
                    conn.setInstanceFollowRedirects(false);
                    conn.setRequestProperty("Connection", "keep-alive");

                    JSONObject hdrs = req.optJSONObject("headers");
                    if (hdrs != null) {
                        Iterator<String> it = hdrs.keys();
                        while (it.hasNext()) {
                            String k = it.next();
                            conn.setRequestProperty(k, hdrs.optString(k, ""));
                        }
                    }

                    if ("POST".equals(method)) {
                        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
                        conn.setDoOutput(true);
                        conn.setRequestProperty("Content-Length", String.valueOf(bytes.length));
                        try (OutputStream os = conn.getOutputStream()) {
                            os.write(bytes);
                        }
                    }

                    int status = conn.getResponseCode();
                    InputStream is = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
                    String respBody = "";
                    if (is != null) {
                        ByteArrayOutputStream baos = new ByteArrayOutputStream();
                        byte[] buf = new byte[8192];
                        int n, total = 0;
                        while ((n = is.read(buf)) != -1) {
                            total += n;
                            if (total > MAX_RESPONSE_BYTES) {
                                is.close();
                                dispatchResolve(id, 0, "", "响应体过大");
                                return;
                            }
                            baos.write(buf, 0, n);
                        }
                        is.close();
                        respBody = baos.toString("UTF-8");
                    }
                    dispatchResolve(id, status, respBody, "");
                } catch (Throwable t) {
                    dispatchResolve(id, 0, "", t.getMessage() != null ? t.getMessage() : t.getClass().getSimpleName());
                } finally {
                    if (conn != null) conn.disconnect();
                }
            });
        }
    }
}
