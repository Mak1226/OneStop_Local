package android.content;
public interface SharedPreferences {
    long getLong(String k, long d);
    String getString(String k, String d);
    Editor edit();
    interface Editor { Editor putLong(String k, long v); Editor putString(String k, String v); boolean commit(); }
}
