package com.asg.duet;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.os.Handler;
import android.os.Looper;
import android.widget.ImageView;

import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

public class Img {
    private static final Handler UI = new Handler(Looper.getMainLooper());

    public static void load(final ImageView iv, final String url) {
        new Thread(new Runnable() {
            public void run() {
                try {
                    HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
                    c.setConnectTimeout(15000);
                    c.setReadTimeout(20000);
                    InputStream is = c.getInputStream();
                    final Bitmap b = BitmapFactory.decodeStream(is);
                    is.close();
                    if (b != null) UI.post(new Runnable() { public void run() { iv.setImageBitmap(b); } });
                } catch (Exception ignored) { }
            }
        }).start();
    }
}
