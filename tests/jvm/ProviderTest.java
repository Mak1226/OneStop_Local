package com.onestoplocal.customer;

import android.content.ContentResolver;
import android.content.Context;
import android.net.Uri;

import java.io.File;
import java.io.FileNotFoundException;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;

/** Unit tests for DataProvider + NativeBridge on the JVM, with small Android stand-ins. */
public class ProviderTest {
    static int pass = 0, fail = 0;
    static void check(boolean ok, String name, String detail) {
        if (ok) { pass++; System.out.println("PASS  " + name); }
        else { fail++; System.out.println("FAIL  " + name + "  — " + detail); }
    }

    static File root;
    static DataProvider provider;
    static Context customerCtx, businessCtx;

    static NativeBridge bridgeFor(Context app) {
        ContentResolver r = new ContentResolver();
        r.provider = provider; r.authority = NativeBridge.AUTHORITY; r.caller = app;
        app.resolver = r;
        NativeBridge b = new NativeBridge(app);
        b.setServer("local");   // these tests cover phone mode (the Customer app's provider)
        return b;
    }

    static String body(String versioned) { int i = versioned.indexOf('\n'); return i < 0 ? null : versioned.substring(i + 1); }
    static String ver(String versioned) { int i = versioned.indexOf('\n'); return i < 0 ? null : versioned.substring(0, i); }
    static int tmpFiles() { File[] fs = new File(root, "customer/shared").listFiles(); int n = 0; if (fs != null) for (File f : fs) if (f.getName().startsWith("tmp-")) n++; return n; }

    public static void main(String[] a) throws Exception {
        root = new File(a[0]);
        customerCtx = new Context(new File(root, "customer"));
        businessCtx = new Context(new File(root, "business"));
        provider = new DataProvider();
        provider.attachForTest(customerCtx);
        NativeBridge cust = bridgeFor(customerCtx);
        NativeBridge biz = bridgeFor(businessCtx);

        check("yes".equals(cust.available()) && "yes".equals(biz.available()), "1. Both apps find the shared store", cust.available() + "/" + biz.available());
        String v0 = cust.getVersioned();
        check("0".equals(ver(v0)) && "".equals(body(v0)), "2. A new phone starts empty at version 0", v0);

        String r1 = cust.setIf("{\"rev\":1}", "");
        check("yes:1".equals(r1), "3. First save is accepted as version 1", r1);
        String g1 = biz.getVersioned();
        check("1".equals(ver(g1)) && "{\"rev\":1}".equals(body(g1)), "4. The other app reads exactly what was saved", g1);

        String r2 = biz.setIf("{\"rev\":2}", "1");
        check("yes:2".equals(r2), "5. Save based on the latest version is accepted", r2);

        String r3 = cust.setIf("{\"rev\":99,\"stale\":true}", "1");
        check("conflict".equals(r3) && "{\"rev\":2}".equals(body(cust.getVersioned())), "6. Save based on an old version is refused and changes nothing", r3 + " / " + cust.getVersioned());
        check("conflict".equals(cust.setIf("{}", "x")), "7. Save after a failed read is refused", "");
        check(tmpFiles() == 0, "8. Refused saves leave no temporary files", tmpFiles() + " left");

        StringBuilder big = new StringBuilder("{\"blob\":\"");
        for (int i = 0; i < 2_000_000; i++) big.append((char) ('a' + i % 26));
        big.append("\"}");
        String rb = biz.setIf(big.toString(), "2");
        String gb = cust.getVersioned();
        check(rb.startsWith("yes:") && big.toString().equals(body(gb)), "9. 2 MB of data round-trips intact (photos)", rb + ", read " + (body(gb) == null ? -1 : body(gb).length()));

        String uni = "{\"name\":\"शर्मा इलेक्ट्रिकल्स\",\"price\":\"₹149\",\"note\":\"line1\\nline2\"}";
        cust.setIf(uni, ver(cust.getVersioned()));
        check(uni.equals(body(biz.getVersioned())), "10. Hindi text and ₹ survive the round trip", body(biz.getVersioned()));

        // permission: an app signed with another key
        Context stranger = new Context(new File(root, "stranger"));
        stranger.permission = -1;
        NativeBridge evil = bridgeFor(stranger);
        String before = cust.getVersioned();
        check("no".equals(evil.available()) && "".equals(evil.version()) && "no".equals(evil.setIf("{\"hacked\":true}", "")) && "".equals(evil.get()),
              "11. An app without the OneStop signing key cannot read or write", evil.available() + "/" + evil.version());
        check(before.equals(cust.getVersioned()), "12. ...and the data is unchanged", "");

        // Customer app not installed
        ContentResolver none = new ContentResolver();
        Context lonely = new Context(new File(root, "lonely")); lonely.resolver = none;
        NativeBridge alone = new NativeBridge(lonely); alone.setServer("local");
        check("no".equals(alone.available()) && "".equals(alone.getVersioned()) && "no".equals(alone.set("{}")),
              "13. Without the Customer app the Business app falls back cleanly", alone.available());

        // bad paths
        boolean refusedTraversal = false, refusedWriteState = false;
        try { provider.openFile(Uri.parse("content://com.onestoplocal.data/tmp/..%2F..%2Fdatabases"), "w"); } catch (FileNotFoundException e) { refusedTraversal = true; }
        try { provider.openFile(Uri.parse("content://com.onestoplocal.data/state"), "w"); } catch (FileNotFoundException e) { refusedWriteState = true; }
        check(refusedTraversal && refusedWriteState, "14. Bad file paths and direct writes to the data file are refused", refusedTraversal + "/" + refusedWriteState);

        // two apps hammering the same counter with read-modify-write + retry
        cust.setIf("{\"n\":0}", "");
        final AtomicInteger conflicts = new AtomicInteger(), failedReads = new AtomicInteger();
        final List<Throwable> errs = new ArrayList<Throwable>();
        Thread[] ts = new Thread[2];
        final NativeBridge[] bs = { cust, biz };
        for (int t = 0; t < 2; t++) {
            final NativeBridge b = bs[t];
            ts[t] = new Thread(new Runnable() { public void run() {
                try {
                    for (int i = 0; i < 100; i++) {
                        while (true) {
                            String g = b.getVersioned();
                            if (body(g) == null) { failedReads.incrementAndGet(); continue; }   // like the app: read again
                            int n = Integer.parseInt(body(g).replaceAll("\\D", ""));
                            String r = b.setIf("{\"n\":" + (n + 1) + "}", ver(g));
                            if (r.startsWith("yes:")) break;
                            if (!"conflict".equals(r)) throw new RuntimeException("save failed: " + r);
                            conflicts.incrementAndGet();
                        }
                    }
                } catch (Throwable e) { synchronized (errs) { errs.add(e); } }
            }});
        }
        for (Thread t : ts) t.start();
        for (Thread t : ts) t.join();
        String fin = body(cust.getVersioned());
        check(errs.isEmpty() && "{\"n\":200}".equals(fin), "15. Two apps saving 100 times each at full speed: no update lost",
              "final " + fin + ", errors " + errs);
        System.out.println("      (" + conflicts.get() + " saves refused and redone, " + failedReads.get() + " reads retried)");
        check(tmpFiles() == 0, "16. No temporary files left behind", tmpFiles() + " left");

        System.out.println("\n" + pass + "/" + (pass + fail) + " provider unit tests passed");
        System.exit(fail == 0 ? 0 : 1);
    }
}
