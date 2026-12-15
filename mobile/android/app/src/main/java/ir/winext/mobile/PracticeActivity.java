package ir.winext.mobile;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.webkit.GeolocationPermissions;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.graphics.Insets;
import android.os.Build;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.os.Bundle;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Arrays;
import java.util.Collections;

public final class PracticeActivity extends Activity {
    private static final String ORIGIN = "https://appassets.androidplatform.net";
    private static final int CAMERA_REQUEST = 83;
    private static final int LOCATION_REQUEST = 84;
    private GeolocationPermissions.Callback locationPrompt;
    private String locationOrigin;
    private boolean sport;
    private boolean progress;
    private String medalAsset;
    private static final int EXPORT_MEDAL = 85;
    private boolean help;
    private ProfileActions profile;
    private WebView web;
    private PermissionRequest pending;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        String helpSection = getIntent().getStringExtra("help");
        help = "tutorial".equals(helpSection) || "about".equals(helpSection);
        boolean sampleAccount = getIntent().getBooleanExtra("sampleAccount", false);
        progress = getIntent().getBooleanExtra("progress", false);
        sport = !help && !sampleAccount && getIntent().getBooleanExtra("sport", false);
        web = new WebView(this);
        if (sampleAccount || progress) {
            showProfileContent();
        } else {
            setContentView(web);
        }
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(sport || sampleAccount || progress);
        web.getSettings().setGeolocationEnabled(sport);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(false);
        if (sampleAccount || progress) {
            profile = new ProfileActions(this, web);
            web.addJavascriptInterface(profile, "WinextInvite");
        }
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                Uri uri = req.getUrl();
                if (!req.isForMainFrame() || !localOrigin(uri)) return true;
                if ("/".equals(uri.getPath())) finish();
                if (progress && "GET".equals(req.getMethod())) {
                    if ("/progress.html".equals(uri.getPath())) return false;
                    if ("/sports.html".equals(uri.getPath())) {
                        startActivity(new Intent(PracticeActivity.this, PracticeActivity.class).putExtra("sport", true));
                        return true;
                    }
                    if ("/save-medal".equals(uri.getPath())) {
                        String file = uri.getQueryParameter("asset");
                        if (file != null && file.matches("/assets/medal-(?:1|10)-[A-Za-z0-9_-]+[.]webp") && medalAsset == null) {
                            try {
                                startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).setType("image/webp")
                                    .addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_TITLE, "WINEXT-medal.webp"), EXPORT_MEDAL);
                                medalAsset = "practice" + file;
                            } catch (android.content.ActivityNotFoundException e) { showNotice("ذخیرهٔ فایل در دسترس نیست."); }
                        }
                    }
                    if ("/online-achievements".equals(uri.getPath())) {
                        String next = uri.getQueryParameter("view");
                        if ("records".equals(next) || "companions".equals(next)) {
                            Uri login = Uri.parse("https://winext.app/").buildUpon()
                                .appendQueryParameter("view", "account").appendQueryParameter("next", next).build();
                            try { startActivity(new Intent(Intent.ACTION_VIEW, login)); }
                            catch (android.content.ActivityNotFoundException e) { showNotice("مرورگر در دسترس نیست."); }
                        }
                        return true;
                    }
                    if ("/native-duels".equals(uri.getPath())) {
                        setResult(RESULT_OK, new Intent().putExtra("progressAction", uri.getEncodedQuery()));
                        finish();
                    }
                    if ("/native-coach".equals(uri.getPath())) {
                        String member = uri.getQueryParameter("member");
                        if (member != null && member.matches("(?i)[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}")) {
                            setResult(RESULT_OK, new Intent().putExtra("progressAction", "coachMember=" + member));
                            finish();
                        }
                    }
                }
                if (sport && "/sports.html".equals(uri.getPath()) && "GET".equals(req.getMethod())) return false;
                if (sport && "GET".equals(req.getMethod()) && "/progress.html".equals(uri.getPath())
                        && "intro".equals(uri.getQueryParameter("screen")) && "domino".equals(uri.getQueryParameter("item"))) {
                    startActivity(new Intent(PracticeActivity.this, PracticeActivity.class)
                        .putExtra("progress", true).putExtra("dominoIntro", true));
                    return true;
                }
                if ((sport || progress) && "/practice.html".equals(uri.getPath())) startActivity(new Intent(PracticeActivity.this, PracticeActivity.class)
                    .putExtra("exercise", uri.getQueryParameter("exercise")));
                return true;
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                Uri uri = req.getUrl();
                String path = uri.getPath();
                if (localOrigin(uri) && "GET".equals(req.getMethod()) && path != null
                        && path.matches("/(?:[A-Za-z0-9_-]+/)*[A-Za-z0-9_.-]+") && !path.contains("..")) {
                    try {
                        return new WebResourceResponse(mime(path), null, getAssets().open("practice" + path));
                    } catch (IOException ignored) { }
                }
                return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found",
                        Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, android.webkit.ValueCallback<Uri[]> callback,
                                                        FileChooserParams params) {
                if (profile == null) return false;
                boolean video = progress && Arrays.asList(params.getAcceptTypes()).contains("video/*");
                profile.pickMedia(callback, video);
                return true;
            }
            @Override public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
                if (!sport || !localOrigin(Uri.parse(origin)) || locationPrompt != null) {
                    callback.invoke(origin, false, false);
                } else if (hasLocation()) {
                    callback.invoke(origin, true, false);
                } else {
                    locationPrompt = callback;
                    locationOrigin = origin;
                    requestPermissions(new String[] { Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION }, LOCATION_REQUEST);
                }
            }
            @Override public void onPermissionRequest(PermissionRequest request) {
                if (sport || help || profile != null || !localOrigin(request.getOrigin()) || !Arrays.asList(request.getResources()).contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE)) {
                    request.deny();
                } else if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                    request.grant(new String[] { PermissionRequest.RESOURCE_VIDEO_CAPTURE });
                } else if (pending == null) {
                    pending = request;
                    requestPermissions(new String[] { Manifest.permission.CAMERA }, CAMERA_REQUEST);
                } else request.deny();
            }
            @Override public void onPermissionRequestCanceled(PermissionRequest request) {
                if (request == pending) pending = null;
            }
        });
        String page = progress ? "/progress.html" : sampleAccount ? "/profile.html" : help ? "/help.html?help=" + helpSection : sport ? "/sports.html" : "/practice.html";
        String exercise = getIntent().getStringExtra("exercise");
        if (progress && getIntent().getBooleanExtra("dominoIntro", false)) page += "?screen=intro&item=domino&section=sport";
        else if (progress && "morning".equals(getIntent().getStringExtra("progressEntry"))) page += "?screen=day&item=morning";
        else if (progress && "demoHome".equals(getIntent().getStringExtra("progressEntry"))) page += "?view=home";
        if (page.equals("/practice.html") && ("plank".equals(exercise) || "squat".equals(exercise) || "pushup".equals(exercise)))
            page += "?exercise=" + exercise;
        web.loadUrl(ORIGIN + page);
    }
    private void showProfileContent() {
        getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) {
            // The decorated window already reserves the system bars on these releases.
            setContentView(web);
            return;
        }
        getWindow().setDecorFitsSystemWindows(false);
        FrameLayout bounds = new FrameLayout(this);
        bounds.setBackgroundColor(0xff020913);
        bounds.addView(web, new FrameLayout.LayoutParams(-1, -1));
        bounds.setOnApplyWindowInsetsListener((view, insets) -> {
            Insets safe = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
            view.setPadding(safe.left, safe.top, safe.right, safe.bottom);
            return WindowInsets.CONSUMED;
        });
        setContentView(bounds);
        bounds.requestApplyInsets();
    }

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == EXPORT_MEDAL && medalAsset != null) {
            final String asset = medalAsset;
            medalAsset = null;
            final Uri target = data == null ? null : data.getData();
            if (resultCode != RESULT_OK || target == null || !"content".equals(target.getScheme())) return;
            new Thread(() -> {
                try (java.io.InputStream in = getAssets().open(asset); java.io.OutputStream out = getContentResolver().openOutputStream(target)) {
                    if (out == null) throw new IOException();
                    byte[] buf = new byte[8192];
                    for (int n; (n = in.read(buf)) != -1;) out.write(buf, 0, n);
                } catch (IOException | SecurityException e) { runOnUiThread(() -> showNotice("ذخیرهٔ نشان ممکن نشد.")); }
            }).start();
            return;
        }
        if (profile != null) profile.onResult(requestCode, resultCode, data);
    }
    private void showNotice(String message) { android.widget.Toast.makeText(this, message, android.widget.Toast.LENGTH_SHORT).show(); }
    private boolean hasLocation() {
        return checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
            || checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }
    @Override public void onBackPressed() {
        if ((sport || profile != null) && web.canGoBack()) web.goBack(); else super.onBackPressed();
    }
    private static boolean localOrigin(Uri uri) {
        return "https".equals(uri.getScheme()) && "appassets.androidplatform.net".equals(uri.getEncodedAuthority());
    }
    private static String mime(String path) {
        if (path.endsWith(".html")) return "text/html";
        if (path.endsWith(".js")) return "application/javascript";
        if (path.endsWith(".css")) return "text/css";
        if (path.endsWith(".wasm")) return "application/wasm";
        if (path.endsWith(".svg")) return "image/svg+xml";
        if (path.endsWith(".mp4")) return "video/mp4";
        if (path.endsWith(".mp3")) return "audio/mpeg";
        if (path.endsWith(".m4a")) return "audio/mp4";
        if (path.endsWith(".ogg")) return "audio/ogg";
        if (path.endsWith(".webp")) return "image/webp";
        if (path.endsWith(".woff2")) return "font/woff2";
        return "application/octet-stream";
    }
    @Override public void onRequestPermissionsResult(int code, String[] permissions, int[] grants) {
        super.onRequestPermissionsResult(code, permissions, grants);
        if (code == LOCATION_REQUEST && locationPrompt != null) {
            locationPrompt.invoke(locationOrigin, hasLocation(), false);
            locationPrompt = null;
            return;
        }
        if (code != CAMERA_REQUEST || pending == null) return;
        if (grants.length > 0 && grants[0] == PackageManager.PERMISSION_GRANTED) {
            pending.grant(new String[] { PermissionRequest.RESOURCE_VIDEO_CAPTURE });
        } else pending.deny();
        pending = null;
    }
    @Override protected void onStop() {
        web.evaluateJavascript("window.dispatchEvent(new Event('pagehide'))", null);
        super.onStop();
    }
    @Override protected void onDestroy() {
        if (pending != null) { pending.deny(); pending = null; }
        if (locationPrompt != null) { locationPrompt.invoke(locationOrigin, false, false); locationPrompt = null; }
        if (profile != null) { profile.close(); web.removeJavascriptInterface("WinextInvite"); }
        web.destroy();
        super.onDestroy();
    }
}
