package android.net;
import java.util.*;
public class Uri {
    private final java.net.URI u;
    private Uri(java.net.URI u) { this.u = u; }
    public static Uri parse(String s) { return new Uri(java.net.URI.create(s)); }
    public String getAuthority() { return u.getAuthority(); }
    public List<String> getPathSegments() { List<String> out = new ArrayList<String>(); for (String p : (u.getRawPath() == null ? "" : u.getRawPath()).split("/")) if (p.length() > 0) out.add(p); return out; }
    public String toString() { return u.toString(); }
}
