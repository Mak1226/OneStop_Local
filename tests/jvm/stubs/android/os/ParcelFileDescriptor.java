package android.os;
import java.io.*;
public class ParcelFileDescriptor {
    public static final int MODE_READ_ONLY = 0x10000000, MODE_WRITE_ONLY = 0x20000000, MODE_CREATE = 0x08000000, MODE_TRUNCATE = 0x04000000;
    public final File file; public final int mode;
    private ParcelFileDescriptor(File f, int m) { file = f; mode = m; }
    public static ParcelFileDescriptor open(File f, int mode) throws FileNotFoundException {
        if ((mode & MODE_CREATE) == 0 && !f.exists()) throw new FileNotFoundException(f.toString());
        return new ParcelFileDescriptor(f, mode);
    }
}
