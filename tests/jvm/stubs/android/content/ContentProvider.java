package android.content;
import android.database.Cursor; import android.net.Uri; import android.os.Bundle; import android.os.ParcelFileDescriptor;
import java.io.FileNotFoundException;
public abstract class ContentProvider {
    private Context ctx;
    public void attachForTest(Context c) { ctx = c; onCreate(); }
    public Context getContext() { return ctx; }
    public abstract boolean onCreate();
    public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException { throw new FileNotFoundException(); }
    public Bundle call(String method, String arg, Bundle extras) { return null; }
    public abstract Cursor query(Uri uri, String[] p, String s, String[] a, String o);
    public abstract String getType(Uri uri);
    public abstract Uri insert(Uri uri, ContentValues v);
    public abstract int delete(Uri uri, String s, String[] a);
    public abstract int update(Uri uri, ContentValues v, String s, String[] a);
}
