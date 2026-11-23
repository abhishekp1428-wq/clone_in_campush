package com.campuscrush.app;

import android.content.Context;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import com.getcapacitor.Plugin;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Android's "Remove animations" (Settings, Accessibility), handed to the site.
 *
 * Neither Android System WebView nor Chrome turns that setting into
 * `prefers-reduced-motion`, so a student who switched animations off would
 * still get every lift and stamp. Android keeps it as the animator duration
 * scale, and 0 means off. The site reads it synchronously, before its first
 * frame, from `window.CampusCrushMotion.reduceMotion()`
 * (src/lib/reducedMotion.ts), and reads it again on the `campuscrush:motion`
 * event sent whenever the app comes back to the front, since the setting can
 * only change while it's away.
 *
 * Registered before the WebView loads anything (Capacitor calls load() as it
 * registers the plugin), so the first page already has it. It answers every
 * page in the WebView, payment pages included; all it ever says is one
 * yes or no about animations.
 */
@CapacitorPlugin(name = "MotionSetting")
public class MotionSetting extends Plugin {

    static final String INTERFACE = "CampusCrushMotion";

    @Override
    public void load() {
        getBridge().getWebView().addJavascriptInterface(new Reader(getContext().getApplicationContext()), INTERFACE);
    }

    @Override
    protected void handleOnResume() {
        getBridge().getWebView().evaluateJavascript("window.dispatchEvent(new Event('campuscrush:motion'))", null);
    }

    /** Whether animations are off: the animator duration scale is 0. */
    static boolean reduce(Context context) {
        float scale = Settings.Global.getFloat(context.getContentResolver(), Settings.Global.ANIMATOR_DURATION_SCALE, 1f);
        return scale == 0f;
    }

    /** What the page calls. Only @JavascriptInterface methods are visible to it. */
    static final class Reader {

        private final Context context;

        Reader(Context context) {
            this.context = context;
        }

        @JavascriptInterface
        public boolean reduceMotion() {
            return reduce(context);
        }
    }
}
