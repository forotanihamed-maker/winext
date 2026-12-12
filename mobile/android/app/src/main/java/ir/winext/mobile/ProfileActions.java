package ir.winext.mobile;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.webkit.WebView;
import java.io.ByteArrayOutputStream;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.widget.Toast;
import java.io.IOException;
import java.io.OutputStream;

// Available only to the profile page packaged in the app. No account token crosses this bridge.
public final class ProfileActions {
    private static final int PICK_PHOTO = 1201;
    private static final int SAVE_IMAGE = 1202;
    private final Activity activity;
    private final WebView web;
    private ValueCallback<Uri[]> photoResult;
    private byte[] pendingPng;

    ProfileActions(Activity activity, WebView web) { this.activity = activity; this.web = web; }

    void pickMedia(ValueCallback<Uri[]> callback, boolean video) {
        if (photoResult != null) { callback.onReceiveValue(null); return; }
        Intent picker = new Intent(Intent.ACTION_OPEN_DOCUMENT).setType(video ? "video/*" : "image/*")
                .addCategory(Intent.CATEGORY_OPENABLE);
        if (!video) picker.putExtra(Intent.EXTRA_MIME_TYPES, new String[] { "image/jpeg", "image/png", "image/webp" });
        photoResult = callback;
        try { activity.startActivityForResult(picker, PICK_PHOTO); }
        catch (ActivityNotFoundException e) { photoResult = null; callback.onReceiveValue(null); notice("انتخاب تصویر در دسترس نیست."); }
    }

    @JavascriptInterface public void share(String url) {
        if (url == null || url.length() > 2048) return;
        Uri uri = Uri.parse(url);
        if (!"https".equals(uri.getScheme()) || uri.getHost() == null || uri.getUserInfo() != null
                || uri.getFragment() != null || uri.getEncodedQuery() == null
                || !uri.getEncodedQuery().matches("invitation=sample-[a-f0-9]{32}")) return;
        activity.runOnUiThread(() -> {
            Intent send = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, url);
            try { activity.startActivity(Intent.createChooser(send, "ارسال دعوت‌نامه")); }
            catch (ActivityNotFoundException e) { notice("اشتراک‌گذاری روی این دستگاه در دسترس نیست."); }
        });
    }

    @JavascriptInterface public void saveQr(String base64) {
        if (base64 == null || base64.length() > 256000) return;
        byte[] png;
        try { png = Base64.decode(base64, Base64.NO_WRAP); }
        catch (IllegalArgumentException e) { return; }
        if (png.length < 24 || png[0] != (byte)0x89 || png[1] != 'P' || png[2] != 'N' || png[3] != 'G') return;
        activity.runOnUiThread(() -> saveImage(png, "WINEXT-invitation.png"));
    }

    @JavascriptInterface public void captureProfile() {
        activity.runOnUiThread(() -> {
            int w = web.getWidth(), h = web.getHeight();
            if (w <= 0 || h <= 0 || pendingPng != null) return;
            float scale = Math.min(1f, 1600f / Math.max(w, h));
            Bitmap image = Bitmap.createBitmap(Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale)), Bitmap.Config.ARGB_8888);
            Canvas canvas = new Canvas(image);
            canvas.scale(scale, scale);
            web.draw(canvas);
            new Thread(() -> {
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                boolean ok = image.compress(Bitmap.CompressFormat.PNG, 100, out);
                image.recycle();
                activity.runOnUiThread(() -> {
                    if (activity.isDestroyed() || activity.isFinishing()) return;
                    if (ok) saveImage(out.toByteArray(), "WINEXT-profile.png");
                    else notice("ذخیرهٔ تصویر انجام نشد.");
                });
            }).start();
        });
    }

    private void saveImage(byte[] png, String name) {
        if (pendingPng != null) return;
        pendingPng = png;
        Intent save = new Intent(Intent.ACTION_CREATE_DOCUMENT).setType("image/png")
                .addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_TITLE, name);
        try { activity.startActivityForResult(save, SAVE_IMAGE); }
        catch (ActivityNotFoundException e) { pendingPng = null; notice("ذخیرهٔ فایل در دسترس نیست."); }
    }

    void onResult(int requestCode, int resultCode, Intent data) {
        Uri uri = resultCode == Activity.RESULT_OK && data != null ? data.getData() : null;
        if (uri != null && !"content".equals(uri.getScheme())) uri = null;
        if (requestCode == PICK_PHOTO && photoResult != null) {
            ValueCallback<Uri[]> callback = photoResult;
            photoResult = null;
            callback.onReceiveValue(uri == null ? null : new Uri[] { uri });
        } else if (requestCode == SAVE_IMAGE && pendingPng != null) {
            byte[] bytes = pendingPng;
            pendingPng = null;
            if (uri == null) return;
            final Uri target = uri;
            new Thread(() -> {
                try (OutputStream out = activity.getContentResolver().openOutputStream(target)) {
                    if (out == null) throw new IOException();
                    out.write(bytes);
                } catch (IOException | SecurityException e) { activity.runOnUiThread(() -> notice("ذخیرهٔ تصویر انجام نشد.")); }
            }).start();
        }
    }

    void close() {
        if (photoResult != null) { photoResult.onReceiveValue(null); photoResult = null; }
        pendingPng = null;
    }
    private void notice(String message) { Toast.makeText(activity, message, Toast.LENGTH_SHORT).show(); }
}
