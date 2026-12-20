package com.asg.duet;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.graphics.Typeface;
import android.text.Html;
import android.text.method.LinkMovementMethod;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.BaseAdapter;
import android.widget.Button;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.List;

public class MsgAdapter extends BaseAdapter {
    public interface Listener { void onPdf(Msg m); }

    private final Context ctx;
    private final List<Msg> data;
    private Listener listener;

    public MsgAdapter(Context c, List<Msg> d) { ctx = c; data = d; }

    public void setListener(Listener l) { listener = l; }

    private void copy(String text) {
        try {
            ClipboardManager cm = (ClipboardManager) ctx.getSystemService(Context.CLIPBOARD_SERVICE);
            if (cm != null) cm.setPrimaryClip(ClipData.newPlainText("ASG", text));
            Toast.makeText(ctx, "اتنسخ", Toast.LENGTH_SHORT).show();
        } catch (Exception e) {
            Toast.makeText(ctx, "مش قادر أنسخ", Toast.LENGTH_SHORT).show();
        }
    }

    private TextView chip(String label, final String payload) {
        TextView t = new TextView(ctx);
        t.setText(label);
        t.setTextSize(12);
        t.setTextColor(Ui.ACCENT_D);
        t.setTypeface(Typeface.DEFAULT_BOLD);
        t.setBackground(Ui.round(Ui.MINT, 12, ctx));
        t.setPadding(Ui.dp(ctx, 12), Ui.dp(ctx, 5), Ui.dp(ctx, 12), Ui.dp(ctx, 5));
        t.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) { copy(payload); }
        });
        return t;
    }

    public int getCount() { return data.size(); }
    public Object getItem(int i) { return data.get(i); }
    public long getItemId(int i) { return i; }

    public View getView(int i, View recycle, ViewGroup parent) {
        Msg m = data.get(i);
        boolean user = "user".equals(m.role);
        int max = (int) (ctx.getResources().getDisplayMetrics().widthPixels * 0.78f);

        LinearLayout row = new LinearLayout(ctx);
        row.setOrientation(LinearLayout.VERTICAL);
        row.setGravity(user ? Gravity.END : Gravity.START);
        row.setPadding(Ui.dp(ctx, 10), Ui.dp(ctx, 3), Ui.dp(ctx, 10), Ui.dp(ctx, 3));

        LinearLayout bubble = new LinearLayout(ctx);
        bubble.setOrientation(LinearLayout.VERTICAL);
        GradientDrawable bg = Ui.round(user ? Ui.ACCENT_D : 0xFFFFFFFF, 18, ctx);
        if (!user) bg.setStroke(Ui.dp(ctx, 1), Ui.LINE);
        bubble.setBackground(bg);
        bubble.setPadding(Ui.dp(ctx, 14), Ui.dp(ctx, 10), Ui.dp(ctx, 14), Ui.dp(ctx, 10));

        String full = m.text;
        if (full.length() == 0 && m.pending) full = "…";
        String[] parts = full.split("```", -1);
        for (int pi = 0; pi < parts.length; pi++) {
            String part = parts[pi];
            if (part.trim().length() == 0) continue;
            if (pi % 2 == 1) {
                LinearLayout box = new LinearLayout(ctx);
                box.setOrientation(LinearLayout.VERTICAL);
                box.setBackground(Ui.round(user ? 0xFF0A6B4A : Ui.MINT, 12, ctx));
                box.setPadding(Ui.dp(ctx, 10), Ui.dp(ctx, 8), Ui.dp(ctx, 10), Ui.dp(ctx, 8));
                TextView code = new TextView(ctx);
                code.setText(part.trim());
                code.setTextSize(13);
                code.setTypeface(Typeface.MONOSPACE);
                code.setTextColor(user ? Color.WHITE : Ui.INK);
                code.setTextIsSelectable(true);
                code.setMaxWidth(max - Ui.dp(ctx, 24));
                box.addView(code);
                TextView cp = chip("نسخ", part.trim());
                LinearLayout.LayoutParams cpp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
                cpp.topMargin = Ui.dp(ctx, 6);
                box.addView(cp, cpp);
                LinearLayout.LayoutParams boxp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
                boxp.topMargin = Ui.dp(ctx, 6);
                bubble.addView(box, boxp);
            } else {
                TextView t = new TextView(ctx);
                t.setTextSize(16);
                t.setTextColor(user ? Color.WHITE : Ui.INK);
                t.setTextIsSelectable(true);
                t.setMaxWidth(max);
                t.setText(part.trim());
                bubble.addView(t);
            }
        }

        if (m.summary != null) {
            Button pdf = Ui.button(ctx, "حفظ الملخص PDF", true);
            pdf.setTextSize(14);
            pdf.setOnClickListener(new View.OnClickListener() {
                public void onClick(View v) {
                    if (listener != null) listener.onPdf(m);
                }
            });
            LinearLayout.LayoutParams pp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            pp.topMargin = Ui.dp(ctx, 10);
            bubble.addView(pdf, pp);
        }

        if (!user) {
            LinearLayout tools = new LinearLayout(ctx);
            tools.setOrientation(LinearLayout.HORIZONTAL);
            tools.setPadding(0, Ui.dp(ctx, 6), 0, 0);
            tools.addView(chip("نسخ", full));
            bubble.addView(tools);
        }

        if (m.images != null && m.images.length() > 0) {
            for (int k = 0; k < m.images.length(); k++) {
                String u = m.images.optString(k, "");
                if (u.length() == 0) continue;
                ImageView iv = new ImageView(ctx);
                iv.setAdjustViewBounds(true);
                iv.setScaleType(ImageView.ScaleType.FIT_START);
                LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(max, ViewGroup.LayoutParams.WRAP_CONTENT);
                p.topMargin = Ui.dp(ctx, 6);
                bubble.addView(iv, p);
                Img.load(iv, u);
            }
        }

        if (m.sources != null && m.sources.length() > 0) {
            StringBuilder sb = new StringBuilder();
            for (int k = 0; k < m.sources.length(); k++) {
                JSONObject s = m.sources.optJSONObject(k);
                if (s == null) continue;
                String url = s.optString("url", "");
                String title = s.optString("title", "");
                if (url.length() == 0) continue;
                sb.append("&bull; <a href=\"").append(url).append("\">")
                        .append(title.length() == 0 ? url : title).append("</a><br/>");
            }
            if (sb.length() > 0) {
                TextView src = new TextView(ctx);
                src.setTextSize(13);
                src.setTextColor(Ui.ACCENT_D);
                src.setLinkTextColor(Ui.ACCENT_D);
                src.setText(Html.fromHtml(sb.toString()));
                src.setMovementMethod(LinkMovementMethod.getInstance());
                src.setPadding(0, Ui.dp(ctx, 8), 0, 0);
                src.setMaxWidth(max);
                bubble.addView(src);
            }
        }
        row.addView(bubble);
        return row;
    }
}
