package com.asg.duet;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.DialogInterface;
import android.content.Intent;
import android.graphics.Color;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.AdapterView;
import android.widget.LinearLayout;
import android.widget.ListView;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

public class ConvosActivity extends Activity {
    private final JSONArray data = new JSONArray();
    private ConvoAdapter adapter;

    protected void onCreate(Bundle b) {
        super.onCreate(b);
        Api.init(this);
        LinearLayout root = Ui.col(this);
        root.setBackgroundColor(Color.WHITE);

        LinearLayout bar = Ui.row(this);
        bar.setPadding(Ui.dp(this, 8), Ui.dp(this, 12), Ui.dp(this, 8), Ui.dp(this, 12));
        TextView back = Ui.text(this, "\u2039", 30, Ui.ACCENT_D, true);
        back.setPadding(Ui.dp(this, 12), 0, Ui.dp(this, 14), Ui.dp(this, 4));
        back.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) { finish(); }
        });
        bar.addView(back);
        TextView t = Ui.text(this, "المحادثات", 18, Ui.INK, true);
        bar.addView(t, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        TextView plus = Ui.text(this, "+", 26, Ui.ACCENT_D, true);
        plus.setPadding(Ui.dp(this, 12), 0, Ui.dp(this, 12), 0);
        plus.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) {
                Intent i = new Intent();
                i.putExtra("convo", "");
                setResult(RESULT_OK, i);
                finish();
            }
        });
        bar.addView(plus);
        root.addView(bar);

        ListView list = new ListView(this);
        list.setDivider(null);
        list.setDividerHeight(0);
        list.setPadding(Ui.dp(this, 12), Ui.dp(this, 8), Ui.dp(this, 12), Ui.dp(this, 12));
        list.setBackgroundColor(Color.WHITE);
        adapter = new ConvoAdapter(this, data);
        list.setAdapter(adapter);
        list.setOnItemClickListener(new AdapterView.OnItemClickListener() {
            public void onItemClick(AdapterView<?> p, View v, int pos, long id) {
                JSONObject o = data.optJSONObject(pos);
                if (o == null) return;
                Intent i = new Intent();
                i.putExtra("convo", o.optString("id", ""));
                setResult(RESULT_OK, i);
                finish();
            }
        });
        list.setOnItemLongClickListener(new AdapterView.OnItemLongClickListener() {
            public boolean onItemLongClick(AdapterView<?> p, View v, int pos, long id) {
                final JSONObject o = data.optJSONObject(pos);
                if (o == null) return true;
                new AlertDialog.Builder(ConvosActivity.this)
                        .setTitle("تحذف المحادثة؟")
                        .setPositiveButton("احذف", new DialogInterface.OnClickListener() {
                            public void onClick(DialogInterface d, int w) {
                                Api.call("DELETE", "/conversations?id=" + o.optString("id", ""), null, new Api.Cb() {
                                    public void ok(JSONObject r) { load(); }
                                    public void fail(String m) { Toast.makeText(ConvosActivity.this, m, Toast.LENGTH_SHORT).show(); }
                                });
                            }
                        })
                        .setNegativeButton("لا", null)
                        .show();
                return true;
            }
        });
        root.addView(list, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        setContentView(root);
        load();
    }

    private void load() {
        Api.get("/conversations", new Api.Cb() {
            public void ok(JSONObject o) {
                JSONArray arr = o.optJSONArray("conversations");
                data.length();
                while (data.length() > 0) data.remove(0);
                if (arr != null) for (int i = 0; i < arr.length(); i++) {
                    JSONObject c = arr.optJSONObject(i);
                    if (c != null) data.put(c);
                }
                adapter.notifyDataSetChanged();
            }
            public void fail(String m) { Toast.makeText(ConvosActivity.this, m, Toast.LENGTH_SHORT).show(); }
        });
    }
}
