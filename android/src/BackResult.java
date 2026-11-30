package __PKG__;

import android.webkit.ValueCallback;

/** (Raw ValueCallback: the bundled dexer cannot read generic class signatures.)
 * Answer from the web app's back handler: "yes" = handled inside the app, otherwise leave. */
@SuppressWarnings("rawtypes")
public class BackResult implements ValueCallback {
    private final MainActivity activity;

    BackResult(MainActivity activity) {
        this.activity = activity;
    }

    @Override
    public void onReceiveValue(Object value) {
        if (value == null || !String.valueOf(value).contains("yes")) activity.leave();
    }
}
