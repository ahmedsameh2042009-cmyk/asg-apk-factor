package com.asg.duet;

import android.content.Context;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.text.Html;
import android.text.method.LinkMovementMethod;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.BaseAdapter;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.List;

public class MsgAdapter extends BaseAdapter {
    private final Context ctx;
    private final List<Msg> data;

    public MsgAdapter(Context c, List<Msg> d) { ctx = c; data = d; }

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

        TextView t = new TextView(ctx);
        t.setTextSize(16);
        t.setTextColor(user ? Color.WHITE : Ui.INK);
        t.setTextIsSelectable(true);
        t.setMaxWidth(max);
        String body = m.text;
        if (body.length() == 0 && m.pending) body = "…";
        t.setText(body);
        bubble.addView(t);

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
