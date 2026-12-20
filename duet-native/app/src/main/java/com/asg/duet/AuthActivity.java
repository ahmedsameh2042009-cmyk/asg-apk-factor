package com.asg.duet;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.os.Bundle;
import android.text.InputType;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import org.json.JSONObject;

public class AuthActivity extends Activity {
    private EditText fName, fEmail, fPass, fCode;
    private TextView err, sub;
    private Button main, alt, alt2;
    private String mode = "login";
    private String pendingEmail = "";

    protected void onCreate(Bundle b) {
        super.onCreate(b);
        Api.init(this);
        ScrollView sc = new ScrollView(this);
        sc.setBackgroundColor(Color.WHITE);
        LinearLayout root = Ui.col(this);
        root.setPadding(Ui.dp(this, 26), Ui.dp(this, 64), Ui.dp(this, 26), Ui.dp(this, 40));

        TextView brand = Ui.text(this, "ASG", 30, Ui.ACCENT_D, true);
        root.addView(brand);
        sub = Ui.text(this, "مساعدك الشخصي", 14, Ui.MUTED, false);
        sub.setPadding(0, Ui.dp(this, 6), 0, Ui.dp(this, 26));
        root.addView(sub);

        fName = Ui.input(this, "اسمك", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_WORDS);
        fEmail = Ui.input(this, "الإيميل", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS);
        fPass = Ui.input(this, "الباسورد", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        fCode = Ui.input(this, "كود التحقق (٦ أرقام)", InputType.TYPE_CLASS_NUMBER);

        root.addView(fName, field());
        root.addView(fEmail, field());
        root.addView(fPass, field());
        root.addView(fCode, field());

        err = Ui.text(this, "", 13, 0xFFD93025, false);
        err.setPadding(0, Ui.dp(this, 10), 0, 0);
        root.addView(err);

        main = Ui.button(this, "دخول", true);
        main.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) { act(); }
        });
        root.addView(main, field());

        alt = Ui.button(this, "إنشاء حساب جديد", false);
        alt.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) {
                if (mode.equals("login")) { mode = "signup"; }
                else if (mode.equals("signup")) { mode = "login"; }
                else if (mode.equals("otp")) { resend(); return; }
                else if (mode.equals("reset") || mode.equals("resetotp")) { mode = "login"; }
                apply();
            }
        });
        root.addView(alt, field());

        alt2 = Ui.button(this, "نسيت الباسورد", false);
        alt2.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) {
                if (mode.equals("otp") || mode.equals("resetotp")) { mode = "login"; apply(); return; }
                mode = "reset";
                apply();
            }
        });
        root.addView(alt2, field());

        sc.addView(root, new ScrollView.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        setContentView(sc);
        apply();
    }

    private LinearLayout.LayoutParams field() {
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        p.topMargin = Ui.dp(this, 10);
        return p;
    }

    private void apply() {
        fName.setVisibility(mode.equals("signup") ? View.VISIBLE : View.GONE);
        fEmail.setVisibility(mode.equals("otp") ? View.GONE : View.VISIBLE);
        fPass.setVisibility(mode.equals("otp") ? View.GONE : View.VISIBLE);
        fCode.setVisibility((mode.equals("otp") || mode.equals("resetotp")) ? View.VISIBLE : View.GONE);
        alt2.setVisibility((mode.equals("signup") || mode.equals("otp")) ? View.GONE : View.VISIBLE);
        err.setText("");
        if (mode.equals("login")) {
            main.setText("دخول");
            alt.setText("إنشاء حساب جديد");
            alt2.setText("نسيت الباسورد");
            sub.setText("مساعدك الشخصي");
        } else if (mode.equals("signup")) {
            main.setText("إنشاء الحساب");
            alt.setText("عندي حساب بالفعل");
            sub.setText("حساب جديد");
        } else if (mode.equals("otp")) {
            main.setText("تأكيد الكود");
            alt.setText("إعادة إرسال الكود");
            sub.setText("بعتنالك كود على " + pendingEmail);
        } else if (mode.equals("reset")) {
            main.setText("ابعتلي كود");
            alt.setText("رجوع");
            alt2.setText("");
            sub.setText("استعادة الباسورد");
        } else if (mode.equals("resetotp")) {
            main.setText("تأكيد وتغيير الباسورد");
            alt.setText("رجوع");
            alt2.setText("");
            sub.setText("اكتب الكود والباسورد الجديد");
        }
    }

    private void busy(boolean on) {
        main.setEnabled(!on);
        alt.setEnabled(!on);
        main.setText(on ? "لحظة…" : main.getText().toString().replace("لحظة…", ""));
        if (!on) apply();
    }

    private JSONObject body(String... kv) {
        JSONObject o = new JSONObject();
        try {
            for (int i = 0; i + 1 < kv.length; i += 2) o.put(kv[i], kv[i + 1]);
        } catch (Exception ignored) { }
        return o;
    }

    private void act() {
        final String email = fEmail.getText().toString().trim().toLowerCase();
        final String pass = fPass.getText().toString();
        final String name = fName.getText().toString().trim();
        final String code = fCode.getText().toString().replaceAll("\\D", "");
        err.setText("");
        main.setEnabled(false);
        Api.Cb cb = new Api.Cb() {
            public void ok(JSONObject o) {
                main.setEnabled(true);
                int c = o.optInt("_code", 200);
                if (c >= 400) { err.setText(Api.messageOf(o)); return; }
                if (mode.equals("signup")) {
                    pendingEmail = email;
                    mode = "otp";
                    apply();
                    return;
                }
                if (mode.equals("reset")) {
                    pendingEmail = email;
                    mode = "resetotp";
                    apply();
                    return;
                }
                String token = o.optString("token", "");
                if (token.length() > 0) {
                    Api.setToken(AuthActivity.this, token);
                    JSONObject u = o.optJSONObject("user");
                    if (u != null) Api.setUser(AuthActivity.this, u.optString("name", ""), u.optString("email", email));
                    startActivity(new Intent(AuthActivity.this, ChatActivity.class));
                    finish();
                } else {
                    err.setText(Api.messageOf(o));
                }
            }
            public void fail(String m) {
                main.setEnabled(true);
                err.setText(m);
            }
        };
        if (mode.equals("login")) {
            Api.post("/auth/login", body("email", email, "password", pass), cb);
        } else if (mode.equals("signup")) {
            if (name.length() == 0) { err.setText("اكتب اسمك"); main.setEnabled(true); return; }
            Api.post("/auth/signup", body("name", name, "email", email, "password", pass), cb);
        } else if (mode.equals("otp")) {
            Api.post("/auth/verify", body("email", pendingEmail, "code", code), cb);
        } else if (mode.equals("reset")) {
            Api.post("/auth/reset", body("email", email), cb);
        } else if (mode.equals("resetotp")) {
            Api.post("/auth/reset/verify", body("email", pendingEmail, "code", code, "password", pass), cb);
        }
    }

    private void resend() {
        err.setText("بيبعت كود جديد…");
        Api.post("/auth/resend", body("email", pendingEmail), new Api.Cb() {
            public void ok(JSONObject o) {
                err.setText(o.optInt("_code", 200) >= 400 ? Api.messageOf(o) : "اتبعت كود جديد");
            }
            public void fail(String m) { err.setText(m); }
        });
    }
}
