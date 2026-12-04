import { FilesetResolver, PoseLandmarker } from "@mediapipe/tasks-vision";
import simdLoader from "@mediapipe/tasks-vision/vision_wasm_internal.js?url";
import simdBinary from "@mediapipe/tasks-vision/vision_wasm_internal.wasm?url";
import basicLoader from "@mediapipe/tasks-vision/vision_wasm_nosimd_internal.js?url";
import basicBinary from "@mediapipe/tasks-vision/vision_wasm_nosimd_internal.wasm?url";

export async function openModel(delegate: "CPU" | "GPU", pushup = false) {
  const simd = await FilesetResolver.isSimdSupported();
  return PoseLandmarker.createFromOptions({
    wasmLoaderPath: new URL(simd ? simdLoader : basicLoader, document.baseURI).href,
    wasmBinaryPath: new URL(simd ? simdBinary : basicBinary, document.baseURI).href,
  }, {
    baseOptions: { modelAssetPath: new URL("./pose/pose_landmarker_lite.task", document.baseURI).href, delegate },
    runningMode: "VIDEO", numPoses: 2, outputSegmentationMasks: false,
    ...(pushup && { minPoseDetectionConfidence: .95, minPosePresenceConfidence: .6 }),
  });
}
