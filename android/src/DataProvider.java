package __PKG__;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.os.ParcelFileDescriptor;

import java.io.File;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.util.List;

/**
 * Lives in the Customer app. Holds the one shared OneStop Local data file for both apps.
 * Reads: content://com.onestoplocal.data/state. Writes go to a private temp file, then call("commit")
 * swaps it in atomically and bumps the version the apps poll. Only apps signed with the same key
 * (holding com.onestoplocal.permission.SHARED_DATA) can use it.
 */
public class DataProvider extends ContentProvider {
    static final String PERMISSION = "com.onestoplocal.permission.SHARED_DATA";
    private static final Object LOCK = new Object();

    @Override
    public boolean onCreate() {
        return true;
    }

    private File dir() {
        File d = new File(getContext().getFilesDir(), "shared");
        if (!d.exists()) d.mkdirs();
        return d;
    }

    private File stateFile() {
        return new File(dir(), "state.json");
    }

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences("onestop_shared", 0);
    }

    private static boolean validToken(String t) {
        if (t == null || t.length() < 8 || t.length() > 64) return false;
        for (int i = 0; i < t.length(); i++) {
            char c = t.charAt(i);
            if (!((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f'))) return false;
        }
        return true;
    }

    @Override
    public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        List<String> seg = uri.getPathSegments();
        if (seg.size() == 1 && "state".equals(seg.get(0))) {
            if (!"r".equals(mode)) throw new FileNotFoundException("state is read-only");
            File f;
            synchronized (LOCK) {
                f = stateFile();
                if (!f.exists()) {
                    try {
                        f.createNewFile();
                    } catch (IOException e) {
                        throw new FileNotFoundException(e.getMessage());
                    }
                }
            }
            return ParcelFileDescriptor.open(f, ParcelFileDescriptor.MODE_READ_ONLY);
        }
        if (seg.size() == 2 && "tmp".equals(seg.get(0)) && validToken(seg.get(1))) {
            File t = new File(dir(), "tmp-" + seg.get(1));
            return ParcelFileDescriptor.open(t, ParcelFileDescriptor.MODE_WRITE_ONLY
                    | ParcelFileDescriptor.MODE_CREATE | ParcelFileDescriptor.MODE_TRUNCATE);
        }
        throw new FileNotFoundException(uri.toString());
    }

    @Override
    public Bundle call(String method, String arg, Bundle extras) {
        if (getContext().checkCallingOrSelfPermission(PERMISSION) != PackageManager.PERMISSION_GRANTED) {
            throw new SecurityException("Not allowed");
        }
        Bundle out = new Bundle();
        if ("version".equals(method)) {
            synchronized (LOCK) {
                out.putString("v", String.valueOf(prefs().getLong("v", 0L)));
            }
            return out;
        }
        if ("commit".equals(method)) {
            boolean ok = false;
            String expect = extras == null ? null : extras.getString("expect");
            if (validToken(arg)) {
                synchronized (LOCK) {
                    File t = new File(dir(), "tmp-" + arg);
                    long current = prefs().getLong("v", 0L);
                    if (expect != null && expect.length() > 0 && !expect.equals(String.valueOf(current))) {
                        // Someone saved after the caller read the data: refuse, the caller re-reads and redoes it.
                        t.delete();
                        out.putBoolean("ok", false);
                        out.putBoolean("conflict", true);
                        out.putString("v", String.valueOf(current));
                        return out;
                    }
                    if (t.exists() && t.renameTo(stateFile())) {
                        long v = prefs().getLong("v", 0L) + 1;
                        prefs().edit().putLong("v", v).commit();
                        out.putString("v", String.valueOf(v));
                        ok = true;
                    } else if (t.exists()) {
                        t.delete();
                    }
                }
            }
            out.putBoolean("ok", ok);
            return out;
        }
        return null;
    }

    @Override
    public Cursor query(Uri uri, String[] projection, String selection, String[] selectionArgs, String sortOrder) {
        return null;
    }

    @Override
    public String getType(Uri uri) {
        return "application/json";
    }

    @Override
    public Uri insert(Uri uri, ContentValues values) {
        return null;
    }

    @Override
    public int delete(Uri uri, String selection, String[] selectionArgs) {
        return 0;
    }

    @Override
    public int update(Uri uri, ContentValues values, String selection, String[] selectionArgs) {
        return 0;
    }
}
