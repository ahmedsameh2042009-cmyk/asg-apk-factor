package com.asg.duet;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

public class SettingsActivity extends Activity {
    private LinearLayout memBox, remBox;
    private TextView notifState;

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
        bar.addView(Ui.text(this, "الإعدادات", 18, Ui.INK, true));
        root.addView(bar);

        ScrollView sc = new ScrollView(this);
        LinearLayout col = Ui.col(this);
        col.setPadding(Ui.dp(this, 20), Ui.dp(this, 8), Ui.dp(this, 20), Ui.dp(this, 30));

        // account
        col.addView(section("الحساب"));
        String nm = Api.savedName(this);
        String em = Api.savedEmail(this);
        col.addView(card((nm.length() > 0 ? nm : "بدون اسم") + "\n" + em));

        // notifications
        col.addView(section("الإشعارات والتذكيرات"));
        notifState = Ui.text(this, "", 13, Ui.MUTED, false);
        notifState.setPadding(Ui.dp(this, 4), Ui.dp(this, 6), 0, Ui.dp(this, 6));
        col.addView(notifState);
        Button nb = Ui.button(this, "تشغيل إذن الإشعارات", false);
        nb.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) { askNotifications(); }
        });
        col.addView(nb);
        TextView hint = Ui.text(this, "التذكيرات بتتسجل في الموبايل نفسه، فبتوصل حتى لو التطبيق مقفول، وبتترجع تاني بعد إعادة التشغيل.", 12, Ui.MUTED, false);
        hint.setPadding(0, Ui.dp(this, 8), 0, 0);
        col.addView(hint);

        // reminders
        col.addView(section("التذكيرات"));
        remBox = Ui.col(this);
        col.addView(remBox);

        // memory
        col.addView(section("ذاكرة المساعد"));
        memBox = Ui.col(this);
        col.addView(memBox);
        Button clearMem = Ui.button(this, "امسح كل الذاكرة", false);
        clearMem.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) {
                new AlertDialog.Builder(SettingsActivity.this).setTitle("تمسح كل الذاكرة؟")
                        .setPositiveButton("امسح", new DialogInterface.OnClickListener() {
                            public void onClick(DialogInterface d, int w) {
                                Api.call("DELETE", "/memory", null, new Api.Cb() {
                                    public void ok(JSONObject o) { loadMemory(); }
                                    public void fail(String m) { toast(m); }
                                });
                            }
                        }).setNegativeButton("لا", null).show();
            }
        });
        col.addView(clearMem);

        // logout
        col.addView(section("الحساب"));
        Button out = Ui.button(this, "خروج", false);
        out.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) {
                Api.clearToken(SettingsActivity.this);
                ReminderScheduler.clearAll(SettingsActivity.this);
                Intent i = new Intent(SettingsActivity.this, AuthActivity.class);
                i.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
                startActivity(i);
                finish();
            }
        });
        col.addView(out);

        sc.addView(col, new ScrollView.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        root.addView(sc, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        setContentView(root);

        refreshNotifState();
        loadMemory();
        loadReminders();
    }

    protected void onResume() {
        super.onResume();
        refreshNotifState();
    }

    private void toast(String m) { Toast.makeText(this, m, Toast.LENGTH_SHORT).show(); }

    private TextView section(String s) {
        TextView t = Ui.text(this, s, 13, Ui.ACCENT_D, true);
        t.setPadding(Ui.dp(this, 4), Ui.dp(this, 22), 0, Ui.dp(this, 8));
        return t;
    }

    private TextView card(String s) {
        TextView t = Ui.text(this, s, 15, Ui.INK, false);
        t.setBackground(Ui.round(Ui.MINT, 16, this));
        t.setPadding(Ui.dp(this, 16), Ui.dp(this, 14), Ui.dp(this, 16), Ui.dp(this, 14));
        t.setLineSpacing(Ui.dp(this, 3), 1f);
        return t;
    }

    private void refreshNotifState() {
        boolean on = true;
        if (Build.VERSION.SDK_INT >= 33) {
            on = checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
        }
        notifState.setText(on ? "الإشعارات مفتوحة ✓" : "الإشعارات مقفولة — لازم تفتحها عشان التذكيرات توصلك");
        notifState.setTextColor(on ? Ui.ACCENT_D : 0xFFB25000);
    }

    private void askNotifications() {
        if (Build.VERSION.SDK_INT >= 33) {
            if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 77);
                return;
            }
        }
        try {
            Intent i = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
            i.putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName());
            startActivity(i);
        } catch (Exception e) {
            try {
                startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName())));
            } catch (Exception ignored) { }
        }
    }

    public void onRequestPermissionsResult(int code, String[] perms, int[] res) {
        super.onRequestPermissionsResult(code, perms, res);
        refreshNotifState();
    }

    private void loadMemory() {
        Api.get("/memory", new Api.Cb() {
            public void ok(JSONObject o) {
                memBox.removeAllViews();
                JSONArray arr = o.optJSONArray("memory");
                if (arr == null || arr.length() == 0) {
                    memBox.addView(card("لسه مفيش حاجات متسجلة"));
                    return;
                }
                for (int i = 0; i < arr.length(); i++) {
                    final JSONObject m = arr.optJSONObject(i);
                    if (m == null) continue;
                    TextView t = card("• " + m.optString("fact", ""));
                    t.setOnClickListener(new View.OnClickListener() {
                        public void onClick(View v) {
                            Api.call("DELETE", "/memory?id=" + m.optString("id", ""), null, new Api.Cb() {
                                public void ok(JSONObject r) { loadMemory(); }
                                public void fail(String msg) { toast(msg); }
                            });
                        }
                    });
                    memBox.addView(t);
                }
            }
            public void fail(String msg) { }
        });
    }

    private void loadReminders() {
        Api.get("/reminders", new Api.Cb() {
            public void ok(JSONObject o) {
                remBox.removeAllViews();
                JSONArray arr = o.optJSONArray("reminders");
                if (arr == null || arr.length() == 0) {
                    remBox.addView(card("مفيش تذكيرات شغالة"));
                    return;
                }
                for (int i = 0; i < arr.length(); i++) {
                    final JSONObject r = arr.optJSONObject(i);
                    if (r == null) continue;
                    String due = r.optString("due_at", "");
                    if (due.length() >= 16) due = due.substring(0, 16).replace("T", " ");
                    TextView t = card("• " + r.optString("text", "") + "\n" + due);
                    t.setOnClickListener(new View.OnClickListener() {
                        public void onClick(View v) {
                            ReminderScheduler.cancel(SettingsActivity.this, r.optString("id", ""));
                            Api.call("DELETE", "/reminders?id=" + r.optString("id", ""), null, new Api.Cb() {
                                public void ok(JSONObject x) { loadReminders(); }
                                public void fail(String msg) { toast(msg); }
                            });
                        }
                    });
                    remBox.addView(t);
                }
            }
            public void fail(String msg) { }
        });
    }
}
