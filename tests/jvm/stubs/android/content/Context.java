package android.content;
import java.io.File;
/** Test stand-in: one app's context, with its files folder, preferences and permission answer. */
public class Context {
    public final File filesDir; public int permission = 0; public ContentResolver resolver;
    private final java.util.HashMap<String, Object> prefs = new java.util.HashMap<String, Object>();
    public Context(File filesDir) { this.filesDir = filesDir; filesDir.mkdirs(); }
    public File getFilesDir() { return filesDir; }
    public Context getApplicationContext() { return this; }
    public ContentResolver getContentResolver() { return resolver; }
    public int checkCallingOrSelfPermission(String p) { return permission; }
    public SharedPreferences getSharedPreferences(String name, int mode) {
        final java.util.HashMap<String, Object> m = prefs;
        return new SharedPreferences() {
            public long getLong(String k, long d) { synchronized (m) { Object v = m.get(name + "/" + k); return v instanceof Long ? (Long) v : d; } }
            public String getString(String k, String d) { synchronized (m) { Object v = m.get(name + "/" + k); return v instanceof String ? (String) v : d; } }
            public Editor edit() { final java.util.HashMap<String, Object> pend = new java.util.HashMap<String, Object>(); return new Editor() {
                public Editor putLong(String k, long v) { pend.put(name + "/" + k, v); return this; }
                public Editor putString(String k, String v) { pend.put(name + "/" + k, v); return this; }
                public boolean commit() { synchronized (m) { m.putAll(pend); } return true; } }; }
        };
    }
}
