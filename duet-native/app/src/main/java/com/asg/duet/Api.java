package com.asg.duet;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/** Native HTTP client for the ASG Duet Supabase Edge Function. */
public class Api {
    public static final String BASE = "https://gsfopnsiyqiwthfvpbli.supabase.co/functions/v1/asg-duet";
    private static String token = null;
    private static SharedPreferences prefs = null;
    private static final Handler UI = new Handler(Looper.getMainLooper());

    public static void init(Context c) {
        if (prefs == null) {
            prefs = c.getApplicationContext().getSharedPreferences("asg_duet", Context.MODE_PRIVATE);
            token = prefs.getString("token", null);
        }
    }
    public static boolean hasToken() { return token != null && token.length() > 0; }
    public static void setToken(Context c, String t) { init(c); token = t; prefs.edit().putString("token", t).apply(); }
    public static void clearToken(Context c) { init(c); token = null; prefs.edit().remove("token").remove("convo").apply(); }
    public static String savedName(Context c) { init(c); return prefs.getString("name", ""); }
    public static String savedEmail(Context c) { init(c); return prefs.getString("email", ""); }
    public static void setUser(Context c, String n, String e) { init(c); prefs.edit().putString("name", n == null ? "" : n).putString("email", e == null ? "" : e).apply(); }
    public static String savedConvo(Context c) { init(c); return prefs.getString("convo", null); }
    public static void setConvo(Context c, String id) { init(c); prefs.edit().putString("convo", id == null ? "" : id).apply(); }

    public interface Cb { void ok(JSONObject o); void fail(String msg); }

    static HttpURLConnection open(String method, String path) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(BASE + path).openConnection();
        c.setRequestMethod(method);
        c.setConnectTimeout(20000);
        c.setReadTimeout(90000);
        c.setRequestProperty("content-type", "application/json");
        c.setRequestProperty("accept", "application/json");
        if (token != null) c.setRequestProperty("authorization", "Bearer " + token);
        if ("POST".equals(method) || "PATCH".equals(method)) c.setDoOutput(true);
        return c;
    }

    static JSONObject readBody(HttpURLConnection c, int code) {
        StringBuilder sb = new StringBuilder();
        try {
            InputStream is = code >= 400 ? c.getErrorStream() : c.getInputStream();
            if (is != null) {
                BufferedReader r = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8));
                String l;
                while ((l = r.readLine()) != null) sb.append(l);
                r.close();
            }
        } catch (Exception ignored) { }
        JSONObject o;
        try {
            String s = sb.toString().trim();
            o = s.isEmpty() ? new JSONObject() : new JSONObject(s);
        } catch (Exception e) {
            o = new JSONObject();
            try { o.put("raw", sb.toString()); } catch (Exception ignored) { }
        }
        try { o.put("_code", code); } catch (Exception ignored) { }
        return o;
    }

    public static String messageOf(JSONObject o) {
        if (o == null) return "حصلت مشكلة";
        String m = o.optString("message", "");
        if (m.isEmpty()) m = o.optString("error", "");
        if (m.isEmpty()) m = "حصلت مشكلة، جرّب تاني";
        return m;
    }

    public static void call(final String method, final String path, final JSONObject body, final Cb cb) {
        new Thread(new Runnable() {
            public void run() {
                JSONObject out = null;
                String err = null;
                try {
                    HttpURLConnection c = open(method, path);
                    if (body != null) {
                        OutputStream os = c.getOutputStream();
                        os.write(body.toString().getBytes(StandardCharsets.UTF_8));
                        os.flush();
                        os.close();
                    }
                    int code = c.getResponseCode();
                    out = readBody(c, code);
                    if (code >= 500) err = "السيرفر مش راضي يرد (" + code + ")";
                } catch (Exception e) {
                    err = "مشكلة في الاتصال بالنت";
                }
                final JSONObject fo = out;
                final String fe = err;
                UI.post(new Runnable() {
                    public void run() {
                        if (cb == null) return;
                        if (fe != null) cb.fail(fe);
                        else cb.ok(fo);
                    }
                });
            }
        }).start();
    }

    public static void get(String path, Cb cb) { call("GET", path, null, cb); }
    public static void post(String path, JSONObject body, Cb cb) { call("POST", path, body, cb); }

    // ---------- streaming chat ----------
    public interface Stream {
        void delta(String t);
        void status(String s);
        void sources(JSONArray a);
        void images(JSONArray a);
        void reminder(JSONObject r);
        void done(JSONObject o);
        void error(String m);
    }

    public static void chat(final String conversationId, final String text, final Stream s) {
        new Thread(new Runnable() {
            public void run() {
                try {
                    JSONObject body = new JSONObject();
                    body.put("text", text);
                    if (conversationId != null && conversationId.length() > 0) body.put("conversation_id", conversationId);
                    HttpURLConnection c = open("POST", "/chat");
                    OutputStream os = c.getOutputStream();
                    os.write(body.toString().getBytes(StandardCharsets.UTF_8));
                    os.flush();
                    os.close();
                    int code = c.getResponseCode();
                    if (code >= 400) {
                        JSONObject o = readBody(c, code);
                        final String m = messageOf(o);
                        UI.post(new Runnable() { public void run() { s.error(m); } });
                        return;
                    }
                    BufferedReader r = new BufferedReader(new InputStreamReader(c.getInputStream(), StandardCharsets.UTF_8));
                    String line;
                    boolean finished = false;
                    while ((line = r.readLine()) != null) {
                        line = line.trim();
                        if (!line.startsWith("data:")) continue;
                        String d = line.substring(5).trim();
                        if (d.isEmpty() || d.equals("[DONE]")) continue;
                        JSONObject o;
                        try { o = new JSONObject(d); } catch (Exception e) { continue; }
                        if (o.has("delta")) {
                            final String t = o.optString("delta", "");
                            if (t.length() > 0) UI.post(new Runnable() { public void run() { s.delta(t); } });
                        }
                        if (o.has("status")) {
                            final String t = o.optString("status", "");
                            UI.post(new Runnable() { public void run() { s.status(t); } });
                        }
                        if (o.has("sources")) {
                            final JSONArray a = o.optJSONArray("sources");
                            UI.post(new Runnable() { public void run() { s.sources(a); } });
                        }
                        if (o.has("images")) {
                            final JSONArray a = o.optJSONArray("images");
                            UI.post(new Runnable() { public void run() { s.images(a); } });
                        }
                        if (o.has("reminder")) {
                            final JSONObject ro = o.optJSONObject("reminder");
                            UI.post(new Runnable() { public void run() { s.reminder(ro); } });
                        }
                        if (o.has("error")) {
                            final String m = o.optString("error", "");
                            if (m.length() > 0) UI.post(new Runnable() { public void run() { s.error(m); } });
                        }
                        if (o.optBoolean("done", false)) {
                            final JSONObject fo = o;
                            finished = true;
                            UI.post(new Runnable() { public void run() { s.done(fo); } });
                        }
                    }
                    r.close();
                    if (!finished) {
                        UI.post(new Runnable() { public void run() { s.done(new JSONObject()); } });
                    }
                } catch (Exception e) {
                    UI.post(new Runnable() { public void run() { s.error("الاتصال قطع وأنا بجيب الرد"); } });
                }
            }
        }).start();
    }
}
