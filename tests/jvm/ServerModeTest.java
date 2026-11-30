package com.onestoplocal.customer;

import android.content.ContentResolver;
import android.content.Context;

import java.io.File;
import java.util.ArrayList;
import java.util.List;

/** The real Java bridge in server mode, talking HTTP to the real onestop_server.py. */
public class ServerModeTest {
    static int pass = 0, fail = 0;
    static void check(boolean ok, String name, String detail) {
        if (ok) { pass++; System.out.println("PASS  " + name); }
        else { fail++; System.out.println("FAIL  " + name + "  — " + detail); }
    }
    static String body(String v) { int i = v.indexOf('\n'); return i < 0 ? null : v.substring(i + 1); }
    static String ver(String v) { int i = v.indexOf('\n'); return i < 0 ? null : v.substring(0, i); }

    static NativeBridge app(File root, String name) {
        Context c = new Context(new File(root, name));
        c.resolver = new ContentResolver();      // no Customer-app provider in these tests
        return new NativeBridge(c);
    }

    public static void main(String[] a) throws Exception {
        File root = new File(a[0]);
        String url = a[1], dead = a[2];
        NativeBridge phone = app(root, "customer"), shop = app(root, "business"), lost = app(root, "lost");

        check("http://100.84.148.45:8787".equals(phone.getServer()) && "yes".equals(phone.available()), "1. A fresh install uses the built-in server 100.84.148.45:8787", phone.getServer());
        check("no".equals(phone.checkServer(dead)), "2. A wrong address is reported as not answering", "");
        check("yes".equals(phone.checkServer(url + "/")), "3. The laptop server answers (trailing / is fine)", "");
        phone.setServer(url); shop.setServer(url);
        check("yes".equals(phone.available()) && "online".equals(phone.status()) && phone.serverLabel().endsWith(":" + url.replaceAll(".*:", "")),
              "4. After connecting: shared data on, status online", phone.status() + " " + phone.serverLabel());

        String g0 = phone.getVersioned();
        check(g0.indexOf('\n') > 0, "5. Reads version + data from the server", g0.length() > 40 ? g0.substring(0, 40) : g0);
        String r1 = phone.setIf("{\"who\":\"phone\",\"n\":1}", ver(g0));
        check(r1.startsWith("yes:"), "6. Customer app save is accepted", r1);
        String g1 = shop.getVersioned();
        check("{\"who\":\"phone\",\"n\":1}".equals(body(g1)), "7. Business app reads the customer's save", g1);
        String warm = phone.getVersioned();                              // phone now holds a cached copy
        shop.setIf("{\"who\":\"shop\",\"n\":2}", ver(shop.getVersioned()));
        check(body(phone.getVersioned()).contains("shop"), "7b. A cached copy is refreshed as soon as the other app saves", body(phone.getVersioned()));
        phone.setIf("{\"who\":\"phone\",\"n\":1}", ver(phone.getVersioned()));
        check("conflict".equals(phone.setIf("{\"stale\":true}", ver(g0))), "8. A save on old data is refused", "");
        check("{\"who\":\"phone\",\"n\":1}".equals(body(shop.getVersioned())), "9. ...and changed nothing", "");

        Thread.sleep(1600);
        check(ver(shop.getVersioned()).equals(phone.version()), "10. Background check keeps the version current", phone.version());

        String uni = "{\"name\":\"शर्मा इलेक्ट्रिकल्स\",\"price\":\"₹149\"}";
        phone.setIf(uni, ver(phone.getVersioned()));
        check(uni.equals(body(shop.getVersioned())), "11. Hindi text and ₹ survive the trip to the laptop", body(shop.getVersioned()));

        StringBuilder big = new StringBuilder("{\"blob\":\"");
        for (int i = 0; i < 3_000_000; i++) big.append((char) ('a' + i % 26));
        big.append("\"}");
        String rb = shop.setIf(big.toString(), ver(shop.getVersioned()));
        check(rb.startsWith("yes:") && big.toString().equals(body(phone.getVersioned())), "12. 3 MB (lots of photos) round-trips intact", rb);

        phone.setIf("{\"n\":0}", "");
        final NativeBridge[] bs = { phone, shop };
        final List<String> errs = new ArrayList<String>();
        final int[] conflicts = { 0 };
        Thread[] ts = new Thread[2];
        for (int t = 0; t < 2; t++) {
            final NativeBridge b = bs[t];
            ts[t] = new Thread(new Runnable() { public void run() {
                for (int i = 0; i < 60; i++) {
                    while (true) {
                        String g = b.getVersioned();
                        if (body(g) == null) continue;
                        int n = Integer.parseInt(body(g).replaceAll("\\D", ""));
                        String r = b.setIf("{\"n\":" + (n + 1) + "}", ver(g));
                        if (r.startsWith("yes:")) break;
                        if (!"conflict".equals(r)) { synchronized (errs) { errs.add(r); } return; }
                        synchronized (conflicts) { conflicts[0]++; }
                    }
                }
            }});
        }
        for (Thread t : ts) t.start();
        for (Thread t : ts) t.join();
        check(errs.isEmpty() && "{\"n\":120}".equals(body(phone.getVersioned())), "13. Both apps saving 60 times each at once over the network: nothing lost",
              body(phone.getVersioned()) + " " + errs);
        System.out.println("      (" + conflicts[0] + " saves refused and redone)");

        lost.setServer(dead);
        long t0 = System.currentTimeMillis();
        String gl = lost.getVersioned();
        long first = System.currentTimeMillis() - t0;
        t0 = System.currentTimeMillis();
        String gl2 = lost.getVersioned(); String sl = lost.setIf("{}", "");
        long again = System.currentTimeMillis() - t0;
        check("".equals(gl) && "offline".equals(lost.status()) && "".equals(lost.version()) && "no".equals(sl),
              "14. Server unreachable: reads and saves fail cleanly, status offline", lost.status());
        check(again < 200, "15. While offline the app doesn't wait on the network again (" + again + " ms, first try " + first + " ms)", "");

        lost.setServer("local");
        check("local".equals(lost.status()) && "no".equals(lost.available()), "16. \"Use on this phone only\" switches server mode off", lost.status());

        System.out.println("\n" + pass + "/" + (pass + fail) + " server-mode tests passed");
        System.exit(fail == 0 ? 0 : 1);
    }
}
