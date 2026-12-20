package com.asg.duet;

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
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** YouTube helpers that run on the phone, so captions come from a normal IP. */
public class Yt {
    private static final String UA = "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Mobile Safari/537.36";
    private static final Handler UI = new Handler(Looper.getMainLooper());

    public static String idOf(String s) {
        if (s == null) return null;
        Matcher m = Pattern.compile("(?:v=|youtu\\.be/|/shorts/|/embed/|/live/)([A-Za-z0-9_-]{11})").matcher(s);
        if (m.find()) return m.group(1);
        if (s.matches("^[A-Za-z0-9_-]{11}$")) return s;
        return null;
    }

    private static String get(String url) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(20000);
        c.setReadTimeout(40000);
        c.setRequestProperty("user-agent", UA);
        c.setRequestProperty("accept-language", "ar,en;q=0.8");
        c.setRequestProperty("referer", "https://www.youtube.com/");
        InputStream is = c.getInputStream();
        BufferedReader r = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8));
        StringBuilder sb = new StringBuilder();
        String line;
        while ((line = r.readLine()) != null) sb.append(line).append('\n');
        r.close();
        return sb.toString();
    }

    /** Blocking: fetch captions for a video id, or "" when the phone can't read it. */
    public static String transcript(String vid) {
        try {
            String html = get("https://www.youtube.com/watch?v=" + vid + "&hl=ar");
            Matcher m = Pattern.compile("\"captionTracks\":(\\[[\\s\\S]*?\\])\\s*,\\s*\"audioTracks\"").matcher(html);
            if (!m.find()) {
                m = Pattern.compile("\"captionTracks\":(\\[[\\s\\S]*?\\])").matcher(html);
                if (!m.find()) return "";
            }
            JSONArray tracks = new JSONArray(m.group(1));
            String base = null;
            for (int i = 0; i < tracks.length(); i++) {
                JSONObject t = tracks.optJSONObject(i);
                if (t == null) continue;
                String lang = t.optString("languageCode", "");
                if (lang.startsWith("ar")) { base = t.optString("baseUrl", ""); break; }
            }
            if (base == null || base.length() == 0) {
                for (int i = 0; i < tracks.length(); i++) {
                    JSONObject t = tracks.optJSONObject(i);
                    if (t != null) { base = t.optString("baseUrl", ""); break; }
                }
            }
            if (base == null || base.length() == 0) return "";
            for (String suffix : new String[]{"&fmt=json3", ""}) {
                String body = get(base + suffix);
                if (body == null || body.length() < 200) continue;
                StringBuilder out = new StringBuilder();
                if (body.trim().startsWith("{")) {
                    JSONObject j = new JSONObject(body);
                    JSONArray ev = j.optJSONArray("events");
                    if (ev != null) for (int i = 0; i < ev.length(); i++) {
                        JSONObject e = ev.optJSONObject(i);
                        if (e == null) continue;
                        JSONArray segs = e.optJSONArray("segs");
                        if (segs == null) continue;
                        for (int k = 0; k < segs.length(); k++) {
                            JSONObject sg = segs.optJSONObject(k);
                            if (sg != null) out.append(sg.optString("utf8", ""));
                        }
                        out.append(' ');
                    }
                } else {
                    out.append(body.replaceAll("<[^>]+>", " "));
                }
                String text = out.toString().replaceAll("\\s+", " ").trim();
                if (text.length() > 300) return text;
            }
        } catch (Throwable ignored) { }
        return "";
    }

    public interface Sum { void ok(JSONObject summary); void fail(String msg); }

    /** Fetch the transcript on the phone, then ask the backend to summarise it. */
    public static void summarize(final String url, final Sum cb) {
        new Thread(new Runnable() {
            public void run() {
                String vid = idOf(url);
                String text = vid == null ? "" : transcript(vid);
                JSONObject body = new JSONObject();
                try {
                    body.put("url", url);
                    if (text.length() > 300) body.put("text", text);
                } catch (Exception ignored) { }
                String err = null;
                JSONObject out = null;
                try {
                    HttpURLConnection c = (HttpURLConnection) new URL(Api.BASE + "/yt/summary").openConnection();
                    c.setRequestMethod("POST");
                    c.setConnectTimeout(20000);
                    c.setReadTimeout(120000);
                    c.setRequestProperty("content-type", "application/json");
                    c.setDoOutput(true);
                    OutputStream os = c.getOutputStream();
                    os.write(body.toString().getBytes(StandardCharsets.UTF_8));
                    os.flush();
                    os.close();
                    InputStream is = c.getResponseCode() >= 400 ? c.getErrorStream() : c.getInputStream();
                    StringBuilder sb = new StringBuilder();
                    if (is != null) {
                        BufferedReader r = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8));
                        String line;
                        while ((line = r.readLine()) != null) sb.append(line);
                        r.close();
                    }
                    out = new JSONObject(sb.toString());
                } catch (Exception e) {
                    err = "مشكلة في الاتصال وأنا بجيب الملخص";
                }
                final JSONObject fo = out;
                final String fe = err;
                UI.post(new Runnable() {
                    public void run() {
                        if (fe != null) { cb.fail(fe); return; }
                        if (fo == null || !fo.optBoolean("ok", false)) { cb.fail(fo == null ? "الملخص فشل" : Api.messageOf(fo)); return; }
                        cb.ok(fo);
                    }
                });
            }
        }).start();
    }

    public static String enc(String s) {
        try { return URLEncoder.encode(s, "UTF-8"); } catch (Exception e) { return s; }
    }
}
