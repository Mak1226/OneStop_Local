package __PKG__;

/** Asks the OneStop server for its data version about once a second while the app is open. */
public class VersionPoller extends Thread {
    private final NativeBridge bridge;
    volatile boolean paused = false;

    VersionPoller(NativeBridge bridge) {
        this.bridge = bridge;
        setDaemon(true);
        setName("OneStopVersionPoller");
    }

    @Override
    public void run() {
        while (true) {
            if (!paused) bridge.pollOnce();
            try {
                Thread.sleep(paused ? 5000 : 1000);
            } catch (InterruptedException e) {
                // resume() wakes us up to check straight away
            }
        }
    }
}
