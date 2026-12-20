package com.asg.duet;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;

import java.io.File;
import java.io.FileNotFoundException;

public class PdfProvider extends ContentProvider {
    public static final String AUTHORITY = "com.asg.duet.pdfs";

    public static Uri uriFor(String name) {
        return Uri.parse("content://" + AUTHORITY + "/" + name);
    }

    private File file(Uri uri) {
        String name = uri.getLastPathSegment();
        if (name == null) return null;
        return new File(Pdf.dir(getContext()), name);
    }

    public boolean onCreate() { return true; }

    public Cursor query(Uri uri, String[] projection, String sel, String[] args, String order) {
        File f = file(uri);
        MatrixCursor c = new MatrixCursor(new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE});
        if (f != null && f.exists()) c.addRow(new Object[]{f.getName(), f.length()});
        return c;
    }

    public String getType(Uri uri) { return "application/pdf"; }

    public Uri insert(Uri uri, ContentValues v) { return null; }

    public int delete(Uri uri, String s, String[] a) { return 0; }

    public int update(Uri uri, ContentValues v, String s, String[] a) { return 0; }

    public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        return ParcelFileDescriptor.open(file(uri), ParcelFileDescriptor.MODE_READ_ONLY);
    }
}
