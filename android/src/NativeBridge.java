package __PKG__;

import android.content.ContentResolver;
import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.JavascriptInterface;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.Charset;
import java.security.SecureRandom;

/**
 * window.OneStopNative in the web app: where the shared OneStop Local data lives.
 *
 * Server mode (an address saved, e.g. http://100.101.102.103:8787): the data lives on the OneStop server
 * on the laptop, reached over Tailscale or Wi-Fi. The Customer app, the Business app and the Admin website
 * all read and save the same copy there.
 * Phone mode ("local"): the data lives in the Customer app's provider on this phone, shared by both apps.
 * If neither is available, available() says "no" and the web app keeps its own copy.
 *
 * getVersioned() returns "version\ndata"; setIf(data, version) saves only if nobody saved since that version
 * ("conflict" otherwise), so no app ever overwrites another app's change.
 */
public class NativeBridge {
    static final String AUTHORITY = "com.onestoplocal.data";
    private static final Charset UTF8 = Charset.forName("UTF-8");
    private static final SecureRandom RANDOM = new SecureRandom();
    static final int CONNECT_MS = 3000, READ_MS = 8000;
    static final String DEFAULT_SERVER = "http://100.84.148.45:8787";
    /** Sent with every server request. build_apk.py fills it in from ONESTOP_APP_KEY; empty = no key. */
    private static final String APP_KEY_RAW = "__APP_KEY__";
    static final String APP_KEY = APP_KEY_RAW.startsWith("__") ? "" : APP_KEY_RAW;

    private final ContentResolver resolver;
    private final SharedPreferences prefs;
    private final Uri state = Uri.parse("content://" + AUTHORITY + "/state");

    private volatile String server;            // "", "local" or "http://host:port"
    private volatile String polledVersion = "";
    private volatile boolean online = true;
    private volatile long lastFail = 0;
    private volatile String cached = null;      // "version\ndata" last read or saved (server mode)
    private volatile String who = "";          // "app|device|id|name" (URL-encoded parts) for the server's activity log
    private VersionPoller poller;

    NativeBridge(Context context) {
        Context app = context.getApplicationContext();
        resolver = app.getContentResolver();
        prefs = app.getSharedPreferences("onestop_app", 0);
        // The OneStop server is built in. An address typed on the "Server address" screen is kept; anything older is replaced.
        server = "user".equals(prefs.getString("server_set_by", "")) ? prefs.getString("server", DEFAULT_SERVER) : DEFAULT_SERVER;
    }

    boolean serverMode() {
        String s = server;
        return s != null && (s.startsWith("http://") || s.startsWith("https://"));
    }

    /** Who is using this app right now, sent with every server request so the server log can say who did what. */
    @JavascriptInterface
    public String setWho(String value) {
        String v = value == null ? "" : value.trim();
        who = v.length() > 400 ? v.substring(0, 400) : v;
        return "yes";
    }

    // ---------- settings used by the "Connect to your OneStop server" screen ----------

    @JavascriptInterface
    public String getServer() {
        String s = server;
        return s == null ? "" : s;
    }

    @JavascriptInterface
    public String setServer(String value) {
        String v = value == null ? "" : value.trim();
        prefs.edit().putString("server", v).putString("server_set_by", "user").commit();
        server = v;
        polledVersion = "";
        cached = null;
        online = true;
        lastFail = 0;
        return "yes";
    }

    /** "yes" if a OneStop server answers at url. */
    @JavascriptInterface
    public String checkServer(String url) {
        try {
            return "onestop-local".equals(http("GET", trim(url) + "/api/hello", null)) ? "yes" : "no";
        } catch (Exception e) {
            return "no";
        }
    }

    @JavascriptInterface
    public String serverLabel() {
        return serverMode() ? server.replaceFirst("^https?://", "") : "";
    }

    /** "online" / "offline" in server mode, "local" otherwise. */
    @JavascriptInterface
    public String status() {
        if (!serverMode()) return "local";
        return online ? "online" : "offline";
    }

    // ---------- shared data ----------

    @JavascriptInterface
    public String available() {
        if (serverMode()) return "yes";
        try {
            Bundle b = resolver.call(state, "version", null, null);
            return b != null ? "yes" : "no";
        } catch (Exception e) {
            return "no";
        }
    }

    @JavascriptInterface
    public String version() {
        if (serverMode()) {
            ensurePoller();
            return online ? polledVersion : "";
        }
        String v = providerVersion();
        return v == null ? "" : v;
    }

    @JavascriptInterface
    public String get() {
        String v = getVersioned();
        int i = v.indexOf('\n');
        return i < 0 ? "" : v.substring(i + 1);
    }

    /** "version\ndata", read consistently; "" if it could not be read. */
    @JavascriptInterface
    public String getVersioned() {
        if (serverMode()) {
            if (recentlyFailed()) return "";
            try {
                // Over mobile data the data is ~350 KB: only download it when the version moved.
                String v = http("GET", server + "/api/version", null).trim();
                String c = cached;
                if (c != null && c.startsWith(v + "\n")) { markOnline(v); return c; }
                String r = http("GET", server + "/api/state", null);
                if (r.indexOf('\n') < 0) return "";
                markOnline(r.substring(0, r.indexOf('\n')));
                cached = r;
                return r;
            } catch (Exception e) {
                markOffline();
                return "";
            }
        }
        for (int i = 0; i < 8; i++) {
            String before = providerVersion();
            String data = readOnce();
            String after = providerVersion();
            if (before != null && data != null && before.equals(after)) return before + "\n" + data;
            try { Thread.sleep(2L * (i + 1)); } catch (InterruptedException e) { break; }   // the other app is saving
        }
        return "";
    }

    @JavascriptInterface
    public String set(String value) {
        return setIf(value, "");
    }

    /** Saves value if the shared data is still at version expect (or always, when expect is empty).
     *  Returns "yes:newVersion", "conflict" or "no". */
    @JavascriptInterface
    public String setIf(String value, String expect) {
        String body = value == null ? "" : value;
        String exp = expect == null ? "" : expect;
        if (serverMode()) {
            if (recentlyFailed()) return "no";
            try {
                String r = http("POST", server + "/api/state?expect=" + URLEncoder.encode(exp, "UTF-8"), body);
                if (r.startsWith("yes:")) { markOnline(r.substring(4)); cached = r.substring(4) + "\n" + body; return r; }
                online = true;
                return "conflict".equals(r) ? "conflict" : "no";
            } catch (Exception e) {
                markOffline();
                return "no";
            }
        }
        byte[] t = new byte[12];
        RANDOM.nextBytes(t);
        StringBuilder token = new StringBuilder();
        for (byte x : t) {
            token.append(Character.forDigit((x >> 4) & 0xf, 16)).append(Character.forDigit(x & 0xf, 16));
        }
        Uri tmp = Uri.parse("content://" + AUTHORITY + "/tmp/" + token);
        OutputStream out = null;
        try {
            out = resolver.openOutputStream(tmp, "w");
            if (out == null) return "no";
            out.write(body.getBytes(UTF8));
            out.flush();
            out.close();
            out = null;
            Bundle extras = new Bundle();
            extras.putString("expect", exp);
            Bundle r = resolver.call(state, "commit", token.toString(), extras);
            if (r == null) return "no";
            if (r.getBoolean("conflict", false)) return "conflict";
            if (!r.getBoolean("ok", false)) return "no";
            return "yes:" + r.getString("v", "");
        } catch (Exception e) {
            return "no";
        } finally {
            if (out != null) try { out.close(); } catch (Exception ignored) { }
        }
    }

    // ---------- server polling (runs off the UI, so a missing server never freezes the app) ----------

    private synchronized void ensurePoller() {
        if (poller == null) {
            poller = new VersionPoller(this);
            poller.start();
        }
    }

    void pause() {
        VersionPoller p = poller;
        if (p != null) p.paused = true;
    }

    void resume() {
        VersionPoller p = poller;
        if (p != null) { p.paused = false; p.interrupt(); }
    }

    /** Called by the poller about once a second. */
    void pollOnce() {
        if (!serverMode()) return;
        try {
            String v = http("GET", server + "/api/version", null).trim();
            markOnline(v);
        } catch (Exception e) {
            markOffline();
        }
    }

    private void markOnline(String v) {
        if (v != null && v.length() > 0) polledVersion = v;
        online = true;
        lastFail = 0;
    }

    private void markOffline() {
        online = false;
        lastFail = System.currentTimeMillis();
    }

    private boolean recentlyFailed() {
        return !online && System.currentTimeMillis() - lastFail < 2500;
    }

    private static String trim(String url) {
        String u = url == null ? "" : url.trim();
        while (u.endsWith("/")) u = u.substring(0, u.length() - 1);
        return u;
    }

    String http(String method, String url, String body) throws Exception {
        return http(method, url, body, who);
    }

    static String http(String method, String url, String body, String who) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        try {
            c.setConnectTimeout(CONNECT_MS);
            c.setReadTimeout(READ_MS);
            c.setUseCaches(false);
            c.setRequestMethod(method);
            if (who != null && who.length() > 0) c.setRequestProperty("X-OneStop-Who", who);
            if (APP_KEY.length() > 0) c.setRequestProperty("X-OneStop-Key", APP_KEY);
            if (body != null) {
                byte[] b = body.getBytes(UTF8);
                c.setDoOutput(true);
                c.setFixedLengthStreamingMode(b.length);
                c.setRequestProperty("Content-Type", "text/plain; charset=utf-8");
                OutputStream o = c.getOutputStream();
                o.write(b);
                o.close();
            }
            int code = c.getResponseCode();
            if (code != 200) throw new Exception("HTTP " + code);
            InputStream in = c.getInputStream();
            ByteArrayOutputStream out = new ByteArrayOutputStream(64 * 1024);
            byte[] buf = new byte[64 * 1024];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            in.close();
            return new String(out.toByteArray(), UTF8);
        } finally {
            c.disconnect();
        }
    }

    // ---------- phone mode: the Customer app's provider ----------

    private String providerVersion() {
        try {
            Bundle b = resolver.call(state, "version", null, null);
            return b == null ? null : b.getString("v", null);
        } catch (Exception e) {
            return null;
        }
    }

    private String readOnce() {
        InputStream in = null;
        try {
            in = resolver.openInputStream(state);
            if (in == null) return null;
            ByteArrayOutputStream out = new ByteArrayOutputStream(256 * 1024);
            byte[] buf = new byte[64 * 1024];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            return new String(out.toByteArray(), UTF8);
        } catch (Exception e) {
            return null;
        } finally {
            if (in != null) try { in.close(); } catch (Exception ignored) { }
        }
    }
}
