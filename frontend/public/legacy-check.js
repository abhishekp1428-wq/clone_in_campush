// Dates the browser, before the app's own code runs. A browser older than the
// build target (Chrome and Edge 111, Firefox 114, Safari 16.4) cannot run the
// app and would show a blank page, which looks like Campus Crush is broken.
// color-mix() arrived in Chrome 111 and Firefox 113, and RegExp lookbehind in
// Safari 16.4, so between them they date a browser to that line.
//
// A file rather than an inline script, so the site's content security policy
// never has to allow inline script, which is the one thing that makes such a
// policy worth having. Plain script, so browsers that cannot read the app's
// own code still run it.
(function () {
  var modern = !!(window.CSS && CSS.supports && CSS.supports("color", "color-mix(in srgb, red, blue)"));
  try { new RegExp("(?<=a)b"); } catch (e) { modern = false; }
  if (modern) return;
  window.__campusCrushTooOld = true;
  document.addEventListener("DOMContentLoaded", function () {
    var android = /Android/i.test(navigator.userAgent);
    var root = document.getElementById("root");
    if (!root) return;
    root.innerHTML =
      '<main style="min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:32px 24px;text-align:center;background:#21071c;color:#ffefed;font:16px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif">' +
      '<h1 style="font-size:24px;margin:0 0 12px">This browser is too old for Campus Crush</h1>' +
      '<p style="max-width:22rem;margin:0 0 24px;color:#d5c0d0">' +
      (android
        ? "Update Chrome and Android System WebView from the Play Store, then open Campus Crush again."
        : "Update your browser (on iPhone, update to iOS 16.4 or later), then open Campus Crush again.") +
      "</p>" +
      (android
        ? '<a href="https://play.google.com/store/apps/details?id=com.google.android.webview" style="display:inline-block;min-height:48px;line-height:48px;padding:0 28px;border-radius:999px;background:#ffefed;color:#21071c;font-weight:600;text-decoration:none">Update Android System WebView</a>'
        : "") +
      "</main>";
  });
})();
