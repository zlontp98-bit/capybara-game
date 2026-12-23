package app.capybara;

import android.app.Activity;
import android.net.wifi.WifiManager;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.util.HashMap;
import org.json.JSONObject;

/** Оболочка: показывает зашитую в APK игру и даёт ей сеть Wi-Fi ({@link LanNet}). */
public class MainActivity extends Activity {
    static final String HOST = "capybara.game";

    WebView web;
    LanNet net;
    WifiManager.MulticastLock wifiLock;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setTextZoom(100);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setBackgroundColor(0xFFF3C89B);
        web.addJavascriptInterface(new Bridge(), "CapyApp");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return !HOST.equals(r.getUrl().getHost()); }

            /** Из интернета ничего не грузим: есть только страница игры. */
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                try {
                    if (HOST.equals(r.getUrl().getHost()) && "/index.html".equals(r.getUrl().getPath())) {
                        InputStream in = getAssets().open("index.html");
                        return new WebResourceResponse("text/html", "utf-8", in);
                    }
                } catch (Exception ignored) { }
                return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", new HashMap<String, String>(), new ByteArrayInputStream(new byte[0]));
            }
        });
        setContentView(web);
        web.loadUrl("https://" + HOST + "/index.html");

        net = new LanNet(new LanNet.Listener() {
            public void event(String kind, int cid, String data) {
                final String js = "window.onCapyNet&&window.onCapyNet('" + kind + "'," + cid + "," + JSONObject.quote(data) + ")";
                runOnUiThread(new Runnable() { public void run() { web.evaluateJavascript(js, null); } });
            }
        });
    }

    @Override
    protected void onDestroy() {
        net.stopHost(); net.leave(); net.scan(false);
        if (wifiLock != null && wifiLock.isHeld()) wifiLock.release();
        web.destroy();
        super.onDestroy();
    }

    /** «Назад» в игре открывает паузу, в меню закрывает приложение. */
    @Override
    public void onBackPressed() {
        web.evaluateJavascript("!!(window.onCapyBack&&window.onCapyBack())", new ValueCallback<String>() {
            public void onReceiveValue(String v) { if (!"true".equals(v)) finish(); }
        });
    }

    @Override
    public void onWindowFocusChanged(boolean has) {
        super.onWindowFocusChanged(has);
        if (has) getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
    }

    @Override protected void onPause() { super.onPause(); web.onPause(); }
    @Override protected void onResume() { super.onResume(); web.onResume(); }

    /** Без этого многие телефоны не принимают широковещательные пакеты (поиск игры). */
    void wifiLock() {
        try {
            if (wifiLock == null) {
                wifiLock = ((WifiManager) getApplicationContext().getSystemService(WIFI_SERVICE)).createMulticastLock("capybara");
                wifiLock.setReferenceCounted(false);
            }
            wifiLock.acquire();
        } catch (Exception ignored) { }
    }

    class Bridge {
        @JavascriptInterface
        public String host(String name) {
            try { wifiLock(); return net.host(name); } catch (Exception e) { return "error:" + e.getMessage(); }
        }
        @JavascriptInterface public void stopHost() { net.stopHost(); }
        @JavascriptInterface public void sendTo(int cid, String m) { net.sendTo(cid, m); }
        @JavascriptInterface public void kick(int cid) { net.kick(cid); }
        @JavascriptInterface public void scan(boolean on) { if (on) wifiLock(); net.scan(on); }
        @JavascriptInterface public void join(String address) { net.join(address); }
        @JavascriptInterface public void send(String m) { net.send(m); }
        @JavascriptInterface public void leave() { net.leave(); }
    }
}
