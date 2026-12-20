package com.asg.duet;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

public class ReminderReceiver extends BroadcastReceiver {
    public void onReceive(Context ctx, Intent intent) {
        String text = intent.getStringExtra("text");
        String id = intent.getStringExtra("id");
        if (text == null || text.isEmpty()) text = "تذكير";
        ReminderScheduler.createChannel(ctx);
        Intent open = new Intent(ctx, ChatActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        PendingIntent pi = PendingIntent.getActivity(ctx, 10, open, flags);
        Notification.Builder b;
        if (Build.VERSION.SDK_INT >= 26) b = new Notification.Builder(ctx, ReminderScheduler.CHANNEL_ID);
        else b = new Notification.Builder(ctx);
        b.setContentTitle("ASG — تذكير")
                .setContentText(text)
                .setStyle(new Notification.BigTextStyle().bigText(text))
                .setSmallIcon(android.R.drawable.ic_popup_reminder)
                .setAutoCancel(true)
                .setContentIntent(pi)
                .setDefaults(Notification.DEFAULT_ALL);
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        int nid = id == null ? (int) System.currentTimeMillis() : Math.abs(id.hashCode());
        if (nm != null) nm.notify(nid, b.build());
        ReminderScheduler.cancel(ctx, id == null ? "" : id);
    }
}
