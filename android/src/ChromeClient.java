package __PKG__;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebView;

/** Lets the app's image upload buttons open the phone's photo picker; keeps alert/confirm dialogs. */
public class ChromeClient extends WebChromeClient {
    private final MainActivity activity;

    ChromeClient(MainActivity activity) {
        this.activity = activity;
    }

    @Override
    public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
        if (activity.fileCallback != null) activity.fileCallback.onReceiveValue(null);
        activity.fileCallback = callback;
        Intent intent;
        try {
            intent = params.createIntent();
        } catch (Exception e) {
            intent = null;
        }
        if (intent == null) {
            intent = new Intent(Intent.ACTION_GET_CONTENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType("image/*");
        }
        try {
            activity.startActivityForResult(intent, MainActivity.FILE_REQUEST);
        } catch (ActivityNotFoundException e) {
            activity.fileCallback = null;
            callback.onReceiveValue(null);
        }
        return true;
    }
}
