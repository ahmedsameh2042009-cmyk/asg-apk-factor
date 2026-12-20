package com.asg.duet;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.os.Build;
import android.os.Bundle;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ListView;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

public class ChatActivity extends Activity {
    private final List<Msg> items = new ArrayList<Msg>();
    private MsgAdapter adapter;
    private ListView list;
    private EditText input;
    private TextView status, title;
    private String convoId;
    private boolean busy = false;

    protected void onCreate(Bundle b) {
        super.onCreate(b);
        Api.init(this);
        if (!Api.hasToken()) {
            startActivity(new Intent(this, AuthActivity.class));
            finish();
            return;
        }
        ReminderScheduler.createChannel(this);
        askNotifications();
        build();
        String c = getIntent().getStringExtra("convo");
        if (c == null) {
            String s = Api.savedConvo(this);
            c = (s != null && s.length() > 0) ? s : null;
        }
        convoId = c;
        if (convoId != null) loadMessages();
        syncReminders();
    }

    private void build() {
        LinearLayout root = Ui.col(this);
        root.setBackgroundColor(Color.WHITE);

        LinearLayout bar = Ui.row(this);
        bar.setPadding(Ui.dp(this, 8), Ui.dp(this, 10), Ui.dp(this, 8), Ui.dp(this, 10));
        bar.setBackgroundColor(Color.WHITE);

        TextView menu = Ui.text(this, "\u2630", 22, Ui.ACCENT_D, true);
        menu.setPadding(Ui.dp(this, 12), Ui.dp(this, 4), Ui.dp(this, 12), Ui.dp(this, 4));
        menu.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) { openConvos(); }
        });
        bar.addView(menu);

        title = Ui.text(this, "ASG", 18, Ui.INK, true);
        title.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams tp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        bar.addView(title, tp);

        TextView settings = Ui.text(this, "\u2699", 22, Ui.ACCENT_D, false);
        settings.setPadding(Ui.dp(this, 12), Ui.dp(this, 4), Ui.dp(this, 12), Ui.dp(this, 4));
        settings.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) { startActivity(new Intent(ChatActivity.this, SettingsActivity.class)); }
        });
        bar.addView(settings);

        TextView plus = Ui.text(this, "+", 26, Ui.ACCENT_D, true);
        plus.setPadding(Ui.dp(this, 12), Ui.dp(this, 2), Ui.dp(this, 12), Ui.dp(this, 2));
        plus.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) { newChat(); }
        });
        bar.addView(plus);
        root.addView(bar);

        View divider = new View(this);
        divider.setBackgroundColor(Ui.LINE);
        root.addView(divider, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, Math.max(1, Ui.dp(this, 0.7f))));

        status = Ui.text(this, "", 12, Ui.ACCENT_D, false);
        status.setPadding(Ui.dp(this, 18), Ui.dp(this, 8), Ui.dp(this, 18), Ui.dp(this, 4));
        status.setVisibility(View.GONE);
        root.addView(status);

        list = new ListView(this);
        list.setDivider(null);
        list.setDividerHeight(0);
        list.setBackgroundColor(Color.WHITE);
        list.setTranscriptMode(ListView.TRANSCRIPT_MODE_NORMAL);
        list.setStackFromBottom(false);
        adapter = new MsgAdapter(this, items);
        adapter.setListener(new MsgAdapter.Listener() {
            public void onPdf(Msg m) { makePdf(m); }
        });
        list.setAdapter(adapter);
        root.addView(list, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

        LinearLayout composer = Ui.row(this);
        composer.setBackgroundColor(Color.WHITE);
        composer.setPadding(Ui.dp(this, 10), Ui.dp(this, 8), Ui.dp(this, 10), Ui.dp(this, 12));

        input = new EditText(this);
        input.setHint("اكتب رسالتك…");
        input.setHintTextColor(Ui.MUTED);
        input.setTextColor(Ui.INK);
        input.setTextSize(16);
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES);
        input.setBackground(Ui.round(Ui.MINT, 22, this));
        input.setPadding(Ui.dp(this, 16), Ui.dp(this, 10), Ui.dp(this, 16), Ui.dp(this, 10));
        input.setMaxLines(5);
        input.setMinHeight(Ui.dp(this, 46));
        composer.addView(input, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        Button send = new Button(this);
        send.setText("إرسال");
        send.setAllCaps(false);
        send.setTextSize(15);
        send.setTextColor(Color.WHITE);
        send.setTypeface(Typeface.DEFAULT_BOLD);
        send.setBackground(Ui.grad(this, 22));
        send.setPadding(Ui.dp(this, 16), Ui.dp(this, 8), Ui.dp(this, 16), Ui.dp(this, 8));
        send.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) { send(); }
        });
        LinearLayout.LayoutParams sp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, Ui.dp(this, 46));
        sp.leftMargin = Ui.dp(this, 8);
        composer.addView(send, sp);

        root.addView(composer);
        setContentView(root);
    }

    private void scrollBottom() {
        list.post(new Runnable() {
            public void run() {
                if (adapter.getCount() > 0) list.setSelection(adapter.getCount() - 1);
            }
        });
    }

    private void toast(String m) { Toast.makeText(this, m, Toast.LENGTH_SHORT).show(); }

    private void newChat() {
        convoId = null;
        Api.setConvo(this, "");
        items.clear();
        adapter.notifyDataSetChanged();
        title.setText("ASG");
        status.setVisibility(View.GONE);
        toast("محادثة جديدة");
    }

    private void openConvos() {
        startActivityForResult(new Intent(this, ConvosActivity.class), 21);
    }

    protected void onActivityResult(int req, int res, Intent data) {
        super.onActivityResult(req, res, data);
        if (req == 21 && res == RESULT_OK && data != null) {
            String c = data.getStringExtra("convo");
            if (c != null && c.length() > 0) {
                convoId = c;
                Api.setConvo(this, c);
                items.clear();
                adapter.notifyDataSetChanged();
                loadMessages();
            }
        }
    }

    private void loadMessages() {
        Api.get("/messages?conversation_id=" + convoId, new Api.Cb() {
            public void ok(JSONObject o) {
                if (o.optInt("_code", 200) >= 400) { toast(Api.messageOf(o)); return; }
                items.clear();
                JSONArray arr = o.optJSONArray("messages");
                if (arr != null) {
                    for (int i = 0; i < arr.length(); i++) {
                        JSONObject m = arr.optJSONObject(i);
                        if (m == null) continue;
                        Msg x = new Msg(m.optString("role", "assistant"), m.optString("content", ""));
                        JSONObject meta = m.optJSONObject("meta");
                        if (meta != null) {
                            x.images = meta.optJSONArray("images");
                            x.sources = meta.optJSONArray("sources");
                        }
                        items.add(x);
                    }
                }
                adapter.notifyDataSetChanged();
                scrollBottom();
            }
            public void fail(String msg) { toast(msg); }
        });
    }

    private void syncReminders() {
        Api.get("/reminders", new Api.Cb() {
            public void ok(JSONObject o) {
                JSONArray arr = o.optJSONArray("reminders");
                if (arr == null) return;
                for (int i = 0; i < arr.length(); i++) {
                    JSONObject r = arr.optJSONObject(i);
                    if (r == null) continue;
                    ReminderScheduler.scheduleFromJson(ChatActivity.this, r.toString());
                }
            }
            public void fail(String msg) { }
        });
    }

    private void askNotifications() {
        if (Build.VERSION.SDK_INT >= 33) {
            if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 77);
            }
        }
    }

    private boolean wantsSummary(String t) {
        String s = t.toLowerCase();
        boolean link = Yt.idOf(t) != null;
        boolean ask = s.contains("لخص") || s.contains("ملخص") || s.contains("اسمع") || s.contains("سمعني")
                || s.contains("pdf") || s.contains("بي دي اف");
        return link && ask;
    }

    private void doSummary(String text) {
        final String url = "https://www.youtube.com/watch?v=" + Yt.idOf(text);
        items.add(new Msg("user", text));
        final Msg a = new Msg("assistant", "");
        a.pending = true;
        items.add(a);
        adapter.notifyDataSetChanged();
        scrollBottom();
        busy = true;
        status.setText("بقرا المحاضرة…");
        status.setVisibility(View.VISIBLE);
        Yt.summarize(url, new Yt.Sum() {
            public void ok(JSONObject r) {
                busy = false;
                status.setVisibility(View.GONE);
                a.summary = r;
                JSONObject sm = r.optJSONObject("summary");
                StringBuilder sb = new StringBuilder();
                if (sm != null) {
                    sb.append(sm.optString("quick", "")).append("\n\n");
                    JSONArray pts = sm.optJSONArray("keyPoints");
                    if (pts != null) for (int i = 0; i < pts.length(); i++) sb.append("• ").append(pts.optString(i, "")).append("\n");
                    String src = r.optString("source", "");
                    if (src.equals("description")) sb.append("\n(الملخص ده من وصف الفيديو ومصادر عامة — النص الكامل للمحاضرة مكنش متاح.)");
                }
                a.text = sb.toString().trim();
                a.pending = false;
                adapter.notifyDataSetChanged();
                scrollBottom();
            }
            public void fail(String m) {
                busy = false;
                status.setVisibility(View.GONE);
                a.text = "معلش، " + m;
                a.pending = false;
                adapter.notifyDataSetChanged();
            }
        });
    }

    private void makePdf(Msg m) {
        try {
            java.io.File f = Pdf.build(this, m.summary);
            android.net.Uri u = PdfProvider.uriFor(f.getName());
            android.content.Intent i = new android.content.Intent(android.content.Intent.ACTION_SEND);
            i.setType("application/pdf");
            i.putExtra(android.content.Intent.EXTRA_STREAM, u);
            i.addFlags(android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivity(android.content.Intent.createChooser(i, "ابعت الملخص PDF"));
        } catch (Exception e) {
            toast("مش قادر أعمل PDF: " + e.getClass().getSimpleName());
        }
    }

    private void send() {
        final String text = input.getText().toString().trim();
        if (text.length() == 0 || busy) return;
        input.setText("");
        if (wantsSummary(text)) { doSummary(text); return; }
        items.add(new Msg("user", text));
        final Msg a = new Msg("assistant", "");
        a.pending = true;
        items.add(a);
        adapter.notifyDataSetChanged();
        scrollBottom();
        busy = true;
        status.setText("بيفكر…");
        status.setVisibility(View.VISIBLE);

        Api.chat(convoId, text, new Api.Stream() {
            public void delta(String t) {
                a.pending = false;
                a.text = a.text + t;
                adapter.notifyDataSetChanged();
                scrollBottom();
            }
            public void status(String s) {
                status.setText(s);
                status.setVisibility(View.VISIBLE);
            }
            public void sources(JSONArray arr) {
                a.sources = arr;
                adapter.notifyDataSetChanged();
            }
            public void images(JSONArray arr) {
                a.images = arr;
                adapter.notifyDataSetChanged();
                scrollBottom();
            }
            public void reminder(JSONObject r) {
                if (r != null) ReminderScheduler.scheduleFromJson(ChatActivity.this, r.toString());
            }
            public void done(JSONObject o) {
                busy = false;
                status.setVisibility(View.GONE);
                String cid = o.optString("conversation_id", "");
                if (cid.length() > 0 && (convoId == null || convoId.length() == 0)) {
                    convoId = cid;
                    Api.setConvo(ChatActivity.this, cid);
                }
                if (a.text.trim().length() == 0) a.text = "(مفيش رد)";
                a.pending = false;
                adapter.notifyDataSetChanged();
                scrollBottom();
            }
            public void error(String m) {
                busy = false;
                status.setVisibility(View.GONE);
                if (a.text.trim().length() == 0) a.text = "معلش، " + m;
                else a.text = a.text + "\n\n" + m;
                a.pending = false;
                adapter.notifyDataSetChanged();
                scrollBottom();
            }
        });
    }
}
