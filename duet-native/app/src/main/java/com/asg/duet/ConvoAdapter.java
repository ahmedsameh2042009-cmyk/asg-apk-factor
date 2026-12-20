package com.asg.duet;

import android.content.Context;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.BaseAdapter;
import android.widget.LinearLayout;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONObject;

public class ConvoAdapter extends BaseAdapter {
    private final Context ctx;
    private final JSONArray data;

    public ConvoAdapter(Context c, JSONArray d) { ctx = c; data = d; }

    public int getCount() { return data.length(); }
    public Object getItem(int i) { return data.optJSONObject(i); }
    public long getItemId(int i) { return i; }

    public View getView(int i, View recycle, ViewGroup parent) {
        JSONObject o = data.optJSONObject(i);
        LinearLayout card = new LinearLayout(ctx);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setBackground(Ui.round(Ui.MINT, 16, ctx));
        card.setPadding(Ui.dp(ctx, 16), Ui.dp(ctx, 14), Ui.dp(ctx, 16), Ui.dp(ctx, 14));
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        p.topMargin = Ui.dp(ctx, 6);
        p.bottomMargin = Ui.dp(ctx, 6);
        card.setLayoutParams(p);

        String title = o == null ? "" : o.optString("title", "محادثة");
        if (title.length() == 0) title = "محادثة";
        TextView t = Ui.text(ctx, title, 16, Ui.INK, true);
        t.setSingleLine(true);
        t.setEllipsize(android.text.TextUtils.TruncateAt.END);
        card.addView(t);

        String up = o == null ? "" : o.optString("updated_at", "");
        if (up.length() > 10) up = up.substring(0, 10);
        TextView d = Ui.text(ctx, up, 12, Ui.MUTED, false);
        d.setPadding(0, Ui.dp(ctx, 4), 0, 0);
        card.addView(d);
        return card;
    }
}
