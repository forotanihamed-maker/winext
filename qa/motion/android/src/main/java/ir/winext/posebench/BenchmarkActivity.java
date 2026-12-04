package ir.winext.posebench;

import android.app.Activity;
import android.content.res.AssetFileDescriptor;
import android.graphics.Bitmap;
import android.media.MediaMetadataRetriever;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.widget.TextView;
import com.google.mediapipe.framework.image.BitmapImageBuilder;
import com.google.mediapipe.framework.image.MPImage;
import com.google.mediapipe.tasks.core.BaseOptions;
import com.google.mediapipe.tasks.vision.core.RunningMode;
import com.google.mediapipe.tasks.vision.poselandmarker.PoseLandmarker;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Scanner;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class BenchmarkActivity extends Activity {
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private TextView status;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        status = new TextView(this);
        setContentView(status);
        int fps = getIntent().getIntExtra("fps", 10);
        if (fps != 5 && fps != 10) { status.setText("Supported Hz: 5 or 10"); return; }
        worker.submit(() -> runBenchmark(fps));
    }

    private void runBenchmark(int fps) {
        JSONObject report = new JSONObject();
        JSONArray rows = new JSONArray();
        try {
            report.put("device", Build.MODEL).put("android", Build.VERSION.RELEASE)
                  .put("sdk", "0.10.35").put("delegate", "CPU").put("fps", fps).put("results", rows);
            try (InputStream input = getAssets().open("cases.json");
                 Scanner scanner = new Scanner(input, "UTF-8").useDelimiter("\\A")) {
                JSONArray cases = new JSONObject(scanner.next()).getJSONArray("cases");
                for (int i = 0; i < cases.length(); i++) {
                    if (Thread.currentThread().isInterrupted()) return;
                    JSONObject item = cases.getJSONObject(i);
                    show(item.getString("id"));
                    rows.put(runClip(item, fps));
                }
            }
            report.put("outcome", "complete");
        } catch (Exception e) {
            try { report.put("outcome", "failed").put("error", e.toString()); }
            catch (Exception ignored) { }
        }
        try {
            File dest = new File(getFilesDir(), "report-" + fps + ".json");
            File tmp = File.createTempFile("report", ".tmp", getFilesDir());
            try (FileOutputStream out = new FileOutputStream(tmp)) {
                out.write(report.toString(2).getBytes(StandardCharsets.UTF_8));
            }
            android.system.Os.rename(tmp.getPath(), dest.getPath());
            show(report.optString("outcome") + " · " + rows.length() + " clips");
        } catch (Exception e) { show(e.toString()); }
    }

    private JSONObject runClip(JSONObject item, int fps) throws Exception {
        String id = item.getString("id");
        int sourceFps = item.getInt("fps");
        int frames = item.getInt("durationMs") * sourceFps / 1000;
        var options = PoseLandmarker.PoseLandmarkerOptions.builder()
            .setBaseOptions(BaseOptions.builder().setModelAssetPath("pose_landmarker_lite.task").build())
            .setRunningMode(RunningMode.VIDEO).setNumPoses(2).build();
        var times = new ArrayList<Double>();
        int detected = 0;
        MediaMetadataRetriever reader = new MediaMetadataRetriever();
        try (AssetFileDescriptor fd = getAssets().openFd("clips/" + id + ".mp4");
             PoseLandmarker model = PoseLandmarker.createFromOptions(this, options)) {
            reader.setDataSource(fd.getFileDescriptor(), fd.getStartOffset(), fd.getLength());
            var bitmapParams = new MediaMetadataRetriever.BitmapParams();
            bitmapParams.setPreferredConfig(Bitmap.Config.ARGB_8888);
            for (int frame = 0; frame < frames; frame += sourceFps / fps) {
                if (Thread.currentThread().isInterrupted()) throw new InterruptedException();
                Bitmap bmp = reader.getFrameAtIndex(frame, bitmapParams);
                if (bmp == null) throw new IllegalStateException("Frame unavailable: " + frame);
                MPImage image = new BitmapImageBuilder(bmp).build();
                try {
                    long start = SystemClock.elapsedRealtimeNanos();
                    var result = model.detectForVideo(image, frame * 1000L / sourceFps);
                    times.add((SystemClock.elapsedRealtimeNanos() - start) / 1e6);
                    if (!result.landmarks().isEmpty()) detected++;
                } finally { image.close(); bmp.recycle(); }
            }
        } finally { reader.release(); }
        Collections.sort(times);
        return new JSONObject().put("id", id).put("samples", times.size()).put("detected", detected)
            .put("p50Ms", times.get((int)Math.ceil(times.size() * .5) - 1))
            .put("p95Ms", times.get((int)Math.ceil(times.size() * .95) - 1));
    }

    private void show(String message) { runOnUiThread(() -> status.setText(message)); }
    @Override public void onDestroy() { worker.shutdownNow(); super.onDestroy(); }
}
