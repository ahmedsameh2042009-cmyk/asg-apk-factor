package com.asg.duet;

import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import org.json.JSONObject;

public class ReminderScheduler {
    public static final String CHANNEL_ID = "asg_reminders";
    private static final String PREFS = "asg_reminders";

    public static void createChannel(Context ctx) {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            NotificationChannel ch = new NotificationChannel(CHANNEL_ID, "تذكيرات ASG", NotificationManager.IMPORTANCE_HIGH);
            ch.setDescription("منبهات وتذكيرات التطبيق");
            ch.enableVibration(true);
            ch.setShowBadge(true);
            if (nm != null) nm.createNotificationChannel(ch);
        }
    }

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static PendingIntent pi(Context ctx, String id, String text, int flags) {
        Intent i = new Intent(ctx, ReminderReceiver.class);
        i.putExtra("id", id);
        i.putExtra("text", text);
        int req = id.hashCode();
        int f = flags | PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getBroadcast(ctx, req, i, f);
    }

    public static void schedule(Context ctx, String id, String text, long timeMillis) {
        if (timeMillis <= System.currentTimeMillis()) return;
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        PendingIntent p = pi(ctx, id, text, PendingIntent.FLAG_UPDATE_CURRENT);
        try {
            if (Build.VERSION.SDK_INT >= 31) {
                if (am.canScheduleExactAlarms()) {
                    am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, timeMillis, p);
                } else {
                    am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, timeMillis, p);
                }
            } else if (Build.VERSION.SDK_INT >= 23) {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, timeMillis, p);
            } else {
                am.setExact(AlarmManager.RTC_WAKEUP, timeMillis, p);
            }
        } catch (SecurityException e) {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, timeMillis, p);
        }
        prefs(ctx).edit().putString("r:" + id, timeMillis + "|" + text).apply();
    }

    public static void cancel(Context ctx, String id) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am != null) {
            try { am.cancel(pi(ctx, id, "", PendingIntent.FLAG_UPDATE_CURRENT)); } catch (Exception ignored) {}
        }
        prefs(ctx).edit().remove("r:" + id).apply();
    }

    public static void clearAll(Context ctx) {
        for (String k : prefs(ctx).getAll().keySet()) {
            if (k.startsWith("r:")) cancel(ctx, k.substring(2));
        }
    }

    public static void rescheduleAll(Context ctx) {
        long now = System.currentTimeMillis();
        for (java.util.Map.Entry<String, ?> e : prefs(ctx).getAll().entrySet()) {
            String k = e.getKey();
            if (!k.startsWith("r:")) continue;
            String v = String.valueOf(e.getValue());
            int idx = v.indexOf('|');
            if (idx <= 0) continue;
            try {
                long t = Long.parseLong(v.substring(0, idx));
                String text = v.substring(idx + 1);
                if (t > now) schedule(ctx, k.substring(2), text, t);
                else prefs(ctx).edit().remove(k).apply();
            } catch (Exception ignored) {}
        }
    }

    public static void scheduleFromJson(Context ctx, String json) {
        try {
            JSONObject o = new JSONObject(json);
            String id = o.optString("id", String.valueOf(o.optString("text").hashCode()));
            String text = o.optString("text", "تذكير");
            String due = o.optString("due_at", "");
            long t;
            if (o.has("time_ms")) {
                t = o.optLong("time_ms");
            } else {
                String iso = due.replace("Z", "").replace(" ", "T");
                if (iso.length() > 19) iso = iso.substring(0, 19);
                java.text.SimpleDateFormat f = new java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss", java.util.Locale.US);
                f.setTimeZone(java.util.TimeZone.getTimeZone("UTC"));
                t = f.parse(iso).getTime();
            }
            schedule(ctx, id, text, t);
        } catch (Throwable ignored) {}
    }
}
