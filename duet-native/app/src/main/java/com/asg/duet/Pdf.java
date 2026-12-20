package com.asg.duet;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Typeface;
import android.graphics.pdf.PdfDocument;
import android.text.Layout;
import android.text.StaticLayout;
import android.text.TextDirectionHeuristics;
import android.text.TextPaint;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/** Builds the fixed-template lecture summary PDF. */
public class Pdf {
    private static final int W = 595, H = 842, M = 46;

    public static File dir(Context c) {
        File d = new File(c.getExternalFilesDir(null) == null ? c.getFilesDir() : c.getExternalFilesDir(null), "pdf");
        if (!d.exists()) d.mkdirs();
        return d;
    }

    private static TextPaint paint(float size, boolean bold, int color) {
        TextPaint p = new TextPaint(Paint.ANTI_ALIAS_FLAG);
        p.setTextSize(size);
        p.setColor(color);
        p.setTypeface(bold ? Typeface.DEFAULT_BOLD : Typeface.DEFAULT);
        return p;
    }

    private static class Doc {
        PdfDocument doc = new PdfDocument();
        Canvas cv;
        int pageNo = 1;
        float y = M;

        Doc() { start(); }

        void start() {
            PdfDocument.Page p = doc.startPage(new PdfDocument.PageInfo.Builder(W, H, pageNo).create());
            cv = p.getCanvas();
            cv.drawColor(0xFFFFFFFF);
            y = M;
        }

        void finishPage() { doc.finishPage(doc.getPages().get(doc.getPages().size() - 1)); }

        void brk(float need) {
            if (y + need > H - M - 24) {
                finishPage();
                pageNo++;
                start();
            }
        }

        void space(float h) { y += h; }

        void text(String t, TextPaint tp, float indent) {
            if (t == null || t.trim().length() == 0) return;
            float width = W - 2 * M - indent;
            StaticLayout sl = StaticLayout.Builder.obtain(t, 0, t.length(), tp, (int) width)
                    .setAlignment(Layout.Alignment.ALIGN_NORMAL)
                    .setTextDirection(TextDirectionHeuristics.RTL)
                    .setLineSpacing(0, 1.28f)
                    .setIncludePad(false)
                    .build();
            brk(sl.getHeight() + 4);
            cv.save();
            cv.translate(W - M, y);
            sl.draw(cv);
            cv.restore();
            y += sl.getHeight() + 4;
        }

        void rule() {
            brk(18);
            Paint p = new Paint();
            p.setColor(0xFFDFF2E8);
            p.setStrokeWidth(1.2f);
            cv.drawLine(M, y + 6, W - M, y + 6, p);
            y += 16;
        }

        void end() { finishPage(); }
    }

    public static File build(Context ctx, JSONObject data) throws Exception {
        JSONObject video = data.optJSONObject("video");
        JSONObject s = data.optJSONObject("summary");
        if (s == null) s = new JSONObject();

        Doc d = new Doc();
        TextPaint h1 = paint(19, true, Ui.ACCENT_D);
        TextPaint h2 = paint(13.5f, true, Ui.ACCENT_D);
        TextPaint body = paint(11, false, 0xFF1B1B1B);
        TextPaint small = paint(9, false, 0xFF6B6B6B);

        String title = video == null ? "ملخص محاضرة" : video.optString("title", "ملخص محاضرة");
        d.text(title, h1, 0);
        d.space(2);
        String meta = "";
        if (video != null) {
            String ch = video.optString("channel", "");
            int mins = video.optInt("minutes", 0);
            if (ch.length() > 0) meta += ch;
            if (mins > 0) meta += (meta.length() > 0 ? " · " : "") + mins + " دقيقة";
        }
        String date = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
        meta += (meta.length() > 0 ? " · " : "") + date;
        d.text(meta, small, 0);
        if (video != null && video.optString("url", "").length() > 0) d.text(video.optString("url"), small, 0);
        d.rule();

        d.text("١. نظرة سريعة", h2, 0);
        d.text(s.optString("quick", ""), body, 0);
        d.space(8);

        JSONArray pts = s.optJSONArray("keyPoints");
        if (pts != null && pts.length() > 0) {
            d.text("٢. أهم النقاط", h2, 0);
            for (int i = 0; i < pts.length(); i++) d.text("• " + pts.optString(i, ""), body, 6);
            d.space(8);
        }

        JSONArray secs = s.optJSONArray("sections");
        if (secs != null && secs.length() > 0) {
            d.text("٣. الشرح التفصيلي", h2, 0);
            for (int i = 0; i < secs.length(); i++) {
                JSONObject sec = secs.optJSONObject(i);
                if (sec == null) continue;
                d.space(4);
                d.text(sec.optString("heading", ""), paint(11.5f, true, 0xFF14211C), 0);
                d.text(sec.optString("body", ""), body, 4);
            }
            d.space(8);
        }

        JSONArray terms = s.optJSONArray("terms");
        if (terms != null && terms.length() > 0) {
            d.text("٤. مصطلحات مهمة", h2, 0);
            for (int i = 0; i < terms.length(); i++) {
                JSONObject t = terms.optJSONObject(i);
                if (t == null) continue;
                d.text("• " + t.optString("term", "") + ": " + t.optString("meaning", ""), body, 6);
            }
            d.space(8);
        }

        JSONArray take = s.optJSONArray("takeaways");
        if (take != null && take.length() > 0) {
            d.text("٥. اللي تاخده معاك", h2, 0);
            for (int i = 0; i < take.length(); i++) d.text("• " + take.optString(i, ""), body, 6);
            d.space(8);
        }

        JSONArray qs = s.optJSONArray("questions");
        if (qs != null && qs.length() > 0) {
            d.text("٦. أسئلة مراجعة", h2, 0);
            for (int i = 0; i < qs.length(); i++) d.text((i + 1) + ". " + qs.optString(i, ""), body, 6);
        }

        d.rule();
        String src = data.optString("source", "");
        String srcNote = src.equals("transcript") || src.equals("client")
                ? "الملخص ده مبني على نص المحاضرة."
                : "الملخص ده مبني على وصف الفيديو ومصادر عامة (النص الكامل للمحاضرة مكنش متاح).";
        d.text(srcNote + "  ·  اتعمل بواسطة ASG", small, 0);
        d.end();

        File out = new File(dir(ctx), "ASG-" + System.currentTimeMillis() + ".pdf");
        FileOutputStream fos = new FileOutputStream(out);
        d.doc.writeTo(fos);
        fos.close();
        d.doc.close();
        return out;
    }
}
