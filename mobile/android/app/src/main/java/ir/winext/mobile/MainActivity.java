package ir.winext.mobile;

import android.content.SharedPreferences;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import android.icu.util.Calendar;
import android.icu.util.TimeZone;
import android.icu.util.ULocale;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import io.flutter.embedding.android.FlutterActivity;
import io.flutter.embedding.engine.FlutterEngine;
import io.flutter.plugin.common.MethodChannel;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.Locale;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

public class MainActivity extends FlutterActivity {
    private static final String ALIAS = "winext.session.v1";

    private static final int PICK_AVATAR = 4107;
    private MethodChannel.Result photoResult;
    private static final int OPEN_PROGRESS = 4108;
    private MethodChannel.Result progressResult;

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == OPEN_PROGRESS && progressResult != null) {
            MethodChannel.Result target = progressResult;
            progressResult = null;
            target.success(resultCode == RESULT_OK && data != null ? data.getStringExtra("progressAction") : null);
            return;
        }
        if (requestCode != PICK_AVATAR || photoResult == null) return;
        MethodChannel.Result result = photoResult;
        photoResult = null;
        Uri uri = data == null ? null : data.getData();
        if (resultCode != RESULT_OK || uri == null) { result.success(null); return; }
        new Thread(() -> {
            try {
                String thumbnail = readThumbnail(uri);
                runOnUiThread(() -> result.success(thumbnail));
            } catch (Exception e) {
                runOnUiThread(() -> result.error("invalid_avatar", "Image unavailable", null));
            }
        }).start();
    }

    private String readThumbnail(Uri uri) throws Exception {
        BitmapFactory.Options options = new BitmapFactory.Options();
        options.inJustDecodeBounds = true;
        try (InputStream input = getContentResolver().openInputStream(uri)) {
            BitmapFactory.decodeStream(input, null, options);
        }
        if (options.outWidth < 1 || options.outHeight < 1) throw new IllegalArgumentException();
        options.inJustDecodeBounds = false;
        options.inSampleSize = 1;
        while (Math.max(options.outWidth, options.outHeight) / options.inSampleSize > 768) options.inSampleSize *= 2;
        Bitmap image;
        try (InputStream input = getContentResolver().openInputStream(uri)) {
            image = BitmapFactory.decodeStream(input, null, options);
        }
        if (image == null) throw new IllegalArgumentException();
        int side = Math.min(image.getWidth(), image.getHeight());
        Bitmap crop = Bitmap.createBitmap(image,(image.getWidth()-side)/2,(image.getHeight()-side)/2,side,side);
        Bitmap small = Bitmap.createScaledBitmap(crop,192,192,true);
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        small.compress(Bitmap.CompressFormat.JPEG,76,output);
        return encode(output.toByteArray());
    }

    @Override public void configureFlutterEngine(FlutterEngine engine) {
        super.configureFlutterEngine(engine);
        new MethodChannel(engine.getDartExecutor().getBinaryMessenger(), "ir.winext/account")
            .setMethodCallHandler((call, result) -> {
                SharedPreferences prefs = getSharedPreferences("account", MODE_PRIVATE);
                try {
                    switch (call.method) {
                        case "openProgress":
                            if (progressResult != null) { result.error("busy", "Progress open", null); break; }
                            Intent progressPage = new Intent(this, PracticeActivity.class).putExtra("progress", true);
                            if ("morning".equals(call.arguments) || "demoHome".equals(call.arguments))
                                progressPage.putExtra("progressEntry", (String) call.arguments);
                            startActivityForResult(progressPage, OPEN_PROGRESS);
                            progressResult = result;
                            break;
                        case "openSampleAccount":
                            startActivity(new Intent(this, PracticeActivity.class).putExtra("sampleAccount", true));
                            result.success(null);
                            break;
                        case "openHelp":
                            if (!"tutorial".equals(call.arguments) && !"about".equals(call.arguments)) {
                                result.error("unknown_section", "Unknown help section", null);
                                break;
                            }
                            startActivity(new Intent(this, PracticeActivity.class).putExtra("help", (String) call.arguments));
                            result.success(null);
                            break;
                        case "openSport":
                            startActivity(new Intent(this, PracticeActivity.class).putExtra("sport", true));
                            result.success(null);
                            break;
                        case "openPractice":
                            startActivity(new Intent(this, PracticeActivity.class).putExtra("exercise",call.arguments instanceof String ? (String)call.arguments : ""));
                            result.success(null);
                            break;
                        case "pickAvatar":
                            if (photoResult != null) { result.error("busy","Picker open",null); break; }
                            Intent picker = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                            picker.setType("image/*");
                            picker.addCategory(Intent.CATEGORY_OPENABLE);
                            startActivityForResult(picker, PICK_AVATAR);
                            photoResult = result;
                            break;
                        case "readSession":
                            String saved = prefs.getString("session", null);
                            if (saved == null) { result.success(null); break; }
                            String[] parts = saved.split("\\.", 2);
                            Cipher decrypt = Cipher.getInstance("AES/GCM/NoPadding");
                            decrypt.init(Cipher.DECRYPT_MODE, sessionKey(), new GCMParameterSpec(128, decode(parts[0])));
                            result.success(new String(decrypt.doFinal(decode(parts[1])), StandardCharsets.UTF_8));
                            break;
                        case "writeSession":
                            Cipher encrypt = Cipher.getInstance("AES/GCM/NoPadding");
                            encrypt.init(Cipher.ENCRYPT_MODE, sessionKey());
                            String token = (String)call.arguments;
                            String value = encode(encrypt.getIV()) + "." + encode(encrypt.doFinal(token.getBytes(StandardCharsets.UTF_8)));
                            if (!prefs.edit().putString("session", value).commit()) throw new IllegalStateException();
                            result.success(null);
                            break;
                        case "clearSession":
                            prefs.edit().remove("session").apply(); result.success(null); break;
                        case "isoBirthDate":
                        case "persianDate":
                            result.success(convertDate((String)call.arguments, call.method.equals("isoBirthDate")));
                            break;
                        default: result.notImplemented();
                    }
                } catch (Exception e) {
                    if (call.method.equals("readSession")) {
                        prefs.edit().remove("session").apply();
                        result.success(null);
                    } else { result.error("account_operation", "Operation could not be completed", null); }
                }
            });
    }
    private static SecretKey sessionKey() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        SecretKey key = (SecretKey)store.getKey(ALIAS, null);
        if (key != null) return key;
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return generator.generateKey();
    }
    private static String encode(byte[] bytes) { return Base64.encodeToString(bytes, Base64.NO_WRAP); }
    private static byte[] decode(String text) { return Base64.decode(text, Base64.NO_WRAP); }
    static String convertDate(String input, boolean toIso) {
        if (input == null || !input.matches("[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}")) return null;
        String[] parts = input.split("[-/]");
        Calendar persian = Calendar.getInstance(TimeZone.getTimeZone("UTC"), new ULocale("fa_IR@calendar=persian"));
        Calendar gregorian = Calendar.getInstance(TimeZone.getTimeZone("UTC"), new ULocale("en_US@calendar=gregorian"));
        Calendar from = toIso ? persian : gregorian, to = toIso ? gregorian : persian;
        from.clear();
        from.setLenient(false);
        from.set(Integer.parseInt(parts[0]), Integer.parseInt(parts[1])-1, Integer.parseInt(parts[2]));
        try {
            long time = from.getTimeInMillis();
            if (toIso && time > System.currentTimeMillis()) return null;
            to.setTimeInMillis(time);
            return String.format(Locale.ROOT, toIso ? "%04d-%02d-%02d" : "%04d/%02d/%02d",
                to.get(Calendar.YEAR), to.get(Calendar.MONTH)+1, to.get(Calendar.DAY_OF_MONTH));
        } catch (IllegalArgumentException e) { return null; }
    }
}
