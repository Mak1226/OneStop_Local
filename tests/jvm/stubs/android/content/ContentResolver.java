package android.content;
import android.net.Uri; import android.os.Bundle; import android.os.ParcelFileDescriptor;
import java.io.*;
/** Test stand-in: routes to the provider if it is "installed" (authority known), like Android would. */
public class ContentResolver {
    public ContentProvider provider; public String authority; public Context caller;
    private ContentProvider find(Uri uri) { if (provider == null || !uri.getAuthority().equals(authority)) throw new IllegalArgumentException("Unknown authority " + uri.getAuthority()); return provider; }
    private void enforce() { if (caller != null && caller.permission != 0) throw new SecurityException("Permission Denial"); }
    public Bundle call(Uri uri, String method, String arg, Bundle extras) {
        ContentProvider p = find(uri);
        Context pc = p.getContext(); int saved = pc.permission; if (caller != null) pc.permission = caller.permission;   // checkCallingOrSelf sees the caller
        try { return p.call(method, arg, extras); } finally { pc.permission = saved; }
    }
    public InputStream openInputStream(Uri uri) throws FileNotFoundException { enforce(); ParcelFileDescriptor f = find(uri).openFile(uri, "r"); return new FileInputStream(f.file); }
    public OutputStream openOutputStream(Uri uri, String mode) throws FileNotFoundException { enforce(); ParcelFileDescriptor f = find(uri).openFile(uri, mode); return new FileOutputStream(f.file); }
}
