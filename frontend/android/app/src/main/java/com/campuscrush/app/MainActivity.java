package com.campuscrush.app;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.res.Configuration;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.annotation.NonNull;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;
import java.net.URISyntaxException;

/**
 * The app, plus what a payment needs to finish inside it.
 *
 * Razorpay Checkout can't keep a bank's page on screen inside a WebView, so in
 * the app it runs in redirect mode (see src/hooks/usePlanPurchase.ts): it takes
 * the student to Razorpay, then to their bank, then posts the signed result to
 * the site's /v1/payments/callback, which sends them to their plan page.
 *
 * Capacitor sends any page outside the app's own site to Chrome. That's right
 * for a link, but here leaving the site is the point, and a step that landed in
 * Chrome would finish the payment there while the app sat on a bank page. So
 * once the app is off its own site, every web page stays in it until it's back.
 */
public class MainActivity extends BridgeActivity {

    /** Asks the page about Back; true when it took it (something called preventDefault()). */
    private static final String ASK_PAGE =
        "!window.dispatchEvent(new Event('campuscrush:back', { cancelable: true }))";

    /**
     * How long Back waits for the page's answer. A WebView whose renderer is
     * gone never answers, and Back must still do something then. Long enough
     * that a page merely busy for a moment answers first: if it then took Back
     * too, both would step back.
     */
    private static final long PAGE_ANSWER_MS = 2000;

    /** Tells the page the text size changed (src/hooks/useNarrowerThanText.ts). */
    private static final String TEXT_ZOOMED = "window.dispatchEvent(new Event('campuscrush:textzoom'))";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Before super: Capacitor builds the bridge, and loads the site, in there.
        registerPlugin(MotionSetting.class);
        super.onCreate(savedInstanceState);
        getBridge().setWebViewClient(new PaymentJourney());
        getOnBackPressedDispatcher().addCallback(this, new BackThroughTheApp());
        padClearOfSystemBars();
    }

    /**
     * Keeps the page clear of the status bar, the camera cutout, the gesture
     * bar and an open keyboard, from Android's own measurements, on every
     * phone. The app draws edge to edge (Android 15 insists), and leaving the
     * page to pad itself with env(safe-area-inset-*) put it under the clock
     * on phones whose WebView reports a smaller inset than the bar really is.
     * So the window is padded instead (the strips show the theme's window
     * background, the board), and the WebView is told its insets are 0, so
     * nothing is counted twice. Set to 0 rather than consumed: consuming them
     * stops the WebView recalculating its insets (crbug.com/461332423).
     * Capacitor's own handling is off (SystemBars insetsHandling "disable").
     */
    private void padClearOfSystemBars() {
        int sides = WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout();
        ViewCompat.setOnApplyWindowInsetsListener(getWindow().getDecorView(), (view, insets) -> {
            Insets bars = insets.getInsets(sides);
            // The keyboard covers the gesture bar when it's docked; a floating
            // keyboard is "visible" with no height, and the gesture bar stays.
            int keyboard = insets.getInsets(WindowInsetsCompat.Type.ime()).bottom;
            view.setPadding(bars.left, bars.top, bars.right, Math.max(keyboard, bars.bottom));
            return new WindowInsetsCompat.Builder(insets).setInsets(sides, Insets.NONE).build();
        });
        ViewCompat.requestApplyInsets(getWindow().getDecorView());
    }

    /**
     * The system font size changed while the app was open. The manifest keeps
     * the activity (and the page, and whatever game was on it) through that
     * rather than restarting the site at its first screen; the WebView only
     * reads the font size as it's created, so it's handed the new one here.
     * Then the page is told, so what it measured against the old size (which
     * layouts stack, how the masthead's name fits) is measured again: a
     * larger text size doesn't resize the boxes those measures watch.
     */
    @Override
    public void onConfigurationChanged(@NonNull Configuration config) {
        super.onConfigurationChanged(config);
        if (getBridge() != null) {
            WebView web = getBridge().getWebView();
            web.getSettings().setTextZoom(Math.round(config.fontScale * 100));
            web.evaluateJavascript(TEXT_ZOOMED, null);
        }
    }

    /**
     * Back (the button or the edge swipe) steps back through the app's own
     * screens, the way it does in a browser tab. Without this Capacitor leaves
     * it to the activity, which closes the app from whatever screen it's on.
     * On the first screen there is nothing to go back to, so Android closes
     * the app as it would any other.
     *
     * The page is asked first, with a cancelable `campuscrush:back` event: a
     * screen that leaves with its own motion (a game's cover sending its
     * drawing home to its row, as its × does) takes it and steps back itself
     * when that's done. Nothing on the page takes it, or there's no page
     * (the offline shell), and it's history as before.
     */
    private class BackThroughTheApp extends OnBackPressedCallback {

        BackThroughTheApp() {
            super(true);
        }

        @Override
        public void handleOnBackPressed() {
            WebView web = getBridge().getWebView();
            // Whichever comes first: the page's answer, or no answer in time.
            boolean[] settled = { false };
            Runnable unanswered = () -> {
                if (settled[0]) return;
                settled[0] = true;
                goBack(web);
            };
            web.postDelayed(unanswered, PAGE_ANSWER_MS);
            web.evaluateJavascript(ASK_PAGE, (handled) -> {
                if (settled[0]) return;
                settled[0] = true;
                web.removeCallbacks(unanswered);
                if (!"true".equals(handled)) {
                    goBack(web);
                }
            });
        }

        private void goBack(WebView web) {
            if (web.canGoBack()) {
                web.goBack();
                return;
            }
            // Out of the way for one Back, so Android closes the app (on 12 and
            // newer it only goes to the background, and this same activity
            // comes back), then always on again for the next Back.
            setEnabled(false);
            try {
                getOnBackPressedDispatcher().onBackPressed();
            } finally {
                setEnabled(true);
            }
        }
    }

    private class PaymentJourney extends BridgeWebViewClient {

        PaymentJourney() {
            super(getBridge());
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            String scheme = url.getScheme();
            if ("intent".equals(scheme)) {
                // How a page opens a UPI app (GPay, PhonePe…) by package. Capacitor's
                // generic handler can't read this form, so the payment would stall.
                openIntent(url);
                return true;
            }
            boolean web = "http".equals(scheme) || "https".equals(scheme);
            if (web && !onOwnSite(view.getUrl())) {
                return false;
            }
            return super.shouldOverrideUrlLoading(view, request);
        }

        private boolean onOwnSite(String current) {
            if (current == null) {
                return true;
            }
            Uri page = Uri.parse(current);
            Uri site = Uri.parse(getBridge().getAppUrl());
            return site.getHost() != null && site.getHost().equals(page.getHost()) && site.getPort() == page.getPort();
        }
    }

    private void openIntent(Uri url) {
        try {
            Intent intent = Intent.parseUri(url.toString(), Intent.URI_INTENT_SCHEME);
            // This came from a web page, so it may only do what a browser link can:
            // reach an app that accepts links, never a chosen component, and never
            // be handed access to this app's own files.
            intent.addCategory(Intent.CATEGORY_BROWSABLE);
            intent.setComponent(null);
            intent.setSelector(null);
            intent.setClipData(null);
            intent.setFlags(
                intent.getFlags()
                    & ~(Intent.FLAG_GRANT_READ_URI_PERMISSION
                        | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                        | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
                        | Intent.FLAG_GRANT_PREFIX_URI_PERMISSION)
            );
            try {
                startActivity(intent);
            } catch (ActivityNotFoundException missing) {
                // The app isn't installed: follow the page's own fallback, if it gave one.
                String fallback = intent.getStringExtra("browser_fallback_url");
                if (fallback != null && "https".equals(Uri.parse(fallback).getScheme())) {
                    getBridge().getWebView().loadUrl(fallback);
                }
            }
        } catch (URISyntaxException malformed) {
            // Not a link anything can open; the page stays as it was.
        }
    }
}
