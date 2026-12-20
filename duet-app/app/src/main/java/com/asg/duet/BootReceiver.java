package com.asg.duet;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context ctx, Intent intent) {
        ReminderScheduler.createChannel(ctx);
        ReminderScheduler.rescheduleAll(ctx);
    }
}
