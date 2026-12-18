import { digestHex } from "@/field/chain";
import type { AerialDefectMarker, DroneOrthoLayer } from "@/field/geotiff";
import { materialLabel,
  gates,
  liveFindings,
  takeoff,
  type DepthReliefAnalysis,
  type ExtractedDocType,
  type ExtractedDocument,
  type Fix,
  type Job,
  type VoiceFinding,
  type Walk,
} from "@/field/model";

export type EdgeEcosystem = "huggingface" | "google-edge" | "masternex" | "roboflow" | "xda-npu";

export type EdgeModelSpec = {
  id: string;
  repoId: string;
  title: string;
  ecosystem: EdgeEcosystem;
  runtime: string;
  sizeLabel: string;
  latencyLabel: string;
  offlineCapability: "browser-cache" | "android-litert" | "local-lan";
  runnableTask?: "asr" | "vision-defect" | "text-qa" | "depth";
  fieldValue: string;
  whenToUse: string;
  onlineValue: string;
  offlineValue: string;
  installUrl: string;
};

export const EDGE_MODELS: EdgeModelSpec[] = [
  {
    id: "gemma-3n-e2b",
    repoId: "google/gemma-3n-E2B-it-litert-lm",
    title: "Gemma 3n E2B Multimodal (LiteRT-LM)",
    ecosystem: "google-edge",
    runtime: "Google AI Edge Gallery · LiteRT NPU/GPU (.litertlm INT4)",
    sizeLabel: "1.9 GB",
    latencyLabel: "22–38 tok/s mobile NPU",
    offlineCapability: "android-litert",
    fieldValue:
      "Unifies camera inspection plates, audio dictation, and shingle warranty rules in a single Per-Layer Embedded (PLE) footprint that runs comfortably inside a 4–6 GB field phone.",
    whenToUse: "On-roof air-gapped Ask Image photo forensics & multi-paragraph adjuster narratives in rural hail corridors.",
    onlineValue: "Sends compact structured summaries + cropped defect regions instead of raw 4K video streams.",
    offlineValue: "100% air-gapped multimodal visual Q&A & voice note reasoning directly inside Android AI Edge Gallery.",
    installUrl: "https://huggingface.co/litert-community",
  },
  {
    id: "functiongemma-270m",
    repoId: "google/functiongemma-270m-it",
    title: "FunctionGemma 270M Schema Router",
    ecosystem: "google-edge",
    runtime: "Google AI Edge Gallery / MediaPipe Tasks (.task INT4)",
    sizeLabel: "260 MB",
    latencyLabel: "< 180 ms NPU/CPU",
    offlineCapability: "android-litert",
    fieldValue:
      "Micro action model tuned specifically for deterministic JSON function-calling: turns spoken 'cracked pipe boot west slope' directly into typed plane & severity mutations.",
    whenToUse: "Hands-free ladder & steep-slope voice-to-JSON extraction without risking hallucinations.",
    onlineValue: "Zero token cost for UI navigation, form field filling, and gate toggles.",
    offlineValue: "Instant offline speech-intent -> VoiceFinding JSON extraction with < 2% RAM footprint.",
    installUrl: "https://ai.google.dev/edge",
  },
  {
    id: "hf-whisper-tiny",
    repoId: "Xenova/whisper-tiny.en",
    title: "Whisper Tiny EN (ONNX q8)",
    ecosystem: "huggingface",
    runtime: "Hugging Face Transformers.js (WebGPU / WASM in PWA Cache)",
    sizeLabel: "41 MB",
    latencyLabel: "~1.4 s per 10s memo",
    offlineCapability: "browser-cache",
    runnableTask: "asr",
    fieldValue:
      "Runs real offline speech-to-text inside the Fieldwright browser tab once pre-cached before leaving cell range, feeding the offline JSON defect parser.",
    whenToUse: "No-signal attic, basement, or rural hail inspections where cloud streaming WebSockets cannot connect.",
    onlineValue: "Pre-warms into browser Cache Storage in one tap while still at dispatch HQ.",
    offlineValue: "True offline audio memo transcription inside Field AI -> Voice tab.",
    installUrl: "https://huggingface.co/Xenova/whisper-tiny.en",
  },
  {
    id: "hf-clip-roof",
    repoId: "Xenova/clip-vit-base-patch32",
    title: "CLIP ViT-B/32 Zero-Shot Defect Screener",
    ecosystem: "huggingface",
    runtime: "Hugging Face Transformers.js (WebGPU / WASM in PWA Cache)",
    sizeLabel: "145 MB",
    latencyLabel: "~420 ms / photo",
    offlineCapability: "browser-cache",
    runnableTask: "vision-defect",
    fieldValue:
      "Scores freshly snapped geotagged photos against domain labels (hail bruise, TPO ponding, lifted flashing, missing ridge cap, intact slope) with zero training upload.",
    whenToUse: "Immediate on-device sanity check of PhotoDrawer captures before climbing down the ladder.",
    onlineValue: "Prioritizes highest-defect photos for Gemini Decisions triage first.",
    offlineValue: "Zero-shot visual defect screening & plane confidence tagging right inside the browser offline.",
    installUrl: "https://huggingface.co/Xenova/clip-vit-base-patch32",
  },
  {
    id: "hf-lamini-t5",
    repoId: "Xenova/LaMini-Flan-T5-77M",
    title: "LaMini-Flan-T5 77M Field Advisor",
    ecosystem: "huggingface",
    runtime: "Hugging Face Transformers.js (WASM q8 in PWA Cache)",
    sizeLabel: "78 MB",
    latencyLabel: "~650 ms / answer",
    offlineCapability: "browser-cache",
    runnableTask: "text-qa",
    fieldValue:
      "Ultra-compact instruction-tuned seq2seq model that answers pitch/waste questions and condenses field notes directly in browser memory offline.",
    whenToUse: "Quick spec verification and summary drafting inside PWA when dead zones block Gemini 4.",
    onlineValue: "Lightweight offline warm standby behind Gemini 4 Hydrogen/Neon.",
    offlineValue: "In-browser cached NLP summarization + prompt answering paired with deterministic takeoff rules.",
    installUrl: "https://huggingface.co/Xenova/LaMini-Flan-T5-77M",
  },
  {
    id: "hf-depth-anything",
    repoId: "Xenova/depth-anything-small-hf",
    title: "Depth Anything V2 Small (Monocular Relief)",
    ecosystem: "huggingface",
    runtime: "Hugging Face Transformers.js (WebGPU / WebNN / WASM in PWA Cache)",
    sizeLabel: "49 MB",
    latencyLabel: "~290 ms / frame",
    offlineCapability: "browser-cache",
    runnableTask: "depth",
    fieldValue:
      "Generates relative surface depth & roof slope relief maps from a single RGB mobile photo—exposing sagging decking, ponding basins, and parapet offsets without LiDAR hardware.",
    whenToUse: "Verifying deck depression depth, pitch drop, or soffit offset on standard single-lens phones.",
    onlineValue: "Pre-caches quantized depth head into browser Cache Storage in seconds.",
    offlineValue: "True on-device monocular depth relief estimation completely inside the browser offline.",
    installUrl: "https://huggingface.co/Xenova/depth-anything-small-hf",
  },
  {
    id: "roboflow-rf-detr",
    repoId: "roboflow/rf-detr-nano-roof-hail",
    title: "Roboflow RF-DETR Nano (DINOv2 Roof Hail)",
    ecosystem: "roboflow",
    runtime: "ONNX Runtime WebGPU · Apache 2.0 (Tile-Sliced 4K)",
    sizeLabel: "36 MB",
    latencyLabel: "~18 ms / tile (WebGPU)",
    offlineCapability: "local-lan",
    fieldValue:
      "Detection transformer using DINOv2-with-registers for zero-anchor domain transfer on hail bruises, lifted flashing, and shingles. Outperforms older YOLO anchors on weathered grain.",
    whenToUse: "Automated tile-sliced bounding boxes over high-res shingle squares & storm hail claims.",
    onlineValue: "Syncs labeled Universe datasets & active-learning edge cases cleanly.",
    offlineValue: "Exports cleanly to quantized ONNX for browser WebGPU or Android NPU execution.",
    installUrl: "https://universe.roboflow.com/search?q=roof+hail+damage",
  },
  {
    id: "roboflow-thermal-sam2",
    repoId: "roboflow-universe/roof-thermal-sam2",
    title: "Roboflow Thermal IR + SAM 2 Moisture Mask",
    ecosystem: "roboflow",
    runtime: "Roboflow Inference / ONNX Edge + SAM 2 Decoder",
    sizeLabel: "92 MB",
    latencyLabel: "~110 ms / thermal frame",
    offlineCapability: "local-lan",
    fieldValue:
      "Chains thermal anomaly detection into SAM 2 instance masks to compute exact sq ft of trapped sub-membrane moisture pockets for insurance & Xactimate claims.",
    whenToUse: "Low-slope TPO/EPDM dusk/dawn thermal surveys with visible moisture pockets.",
    onlineValue: "Pushes polygon GeoJSON moisture zones directly into Atlas Packet.",
    offlineValue: "Runs inside local field truck node / Masternex.os container without LTE.",
    installUrl: "https://universe.roboflow.com/",
  },
  {
    id: "xda-hexagon-npu",
    repoId: "xda/hexagon-htp-termux-qnn",
    title: "XDA Snapdragon Hexagon HTP / WebNN Guard",
    ecosystem: "xda-npu",
    runtime: "Android Termux QNN FastRPC + WebNN NPU + WakeLock",
    sizeLabel: "Native / Browser API",
    latencyLabel: "4–8x faster than CPU",
    offlineCapability: "android-litert",
    fieldValue:
      "Bypasses slow CPU SIMD by routing quantized models through Snapdragon Hexagon NPU / WebNN (`navigator.ml`) while enforcing Screen WakeLock and battery-thermal stride pacing.",
    whenToUse: "Long roof climbs in heat where screen auto-lock or CPU thermal throttling interrupts capture.",
    onlineValue: "Reports live SoC thermal headroom & battery level to dispatch telemetry.",
    offlineValue: "Sustains full-day offline AI walks on Snapdragon Android phones with minimal battery draw.",
    installUrl: "https://www.xda-developers.com/",
  },
  {
    id: "masternex-qwen-vl",
    repoId: "masternex/qwen2.5-vl-7b-instruct-gguf",
    title: "Masternex.os Truck-Node Gateway (Qwen2.5-VL 7B)",
    ecosystem: "masternex",
    runtime: "Masternex.os Local OpenAI Gateway (Wi-Fi LAN / Termux loopback)",
    sizeLabel: "4.8 GB on node",
    latencyLabel: "~18 tok/s GPU truck rig",
    offlineCapability: "local-lan",
    fieldValue:
      "Offloads heavy multi-image forensics, IRC R905 code checks, and Xactimate-style line-item drafts from the phone onto a ruggedized truck node or handheld Termux runtime over local Wi-Fi.",
    whenToUse: "Multi-building commercial TPO surveys or adjuster re-inspections in disaster-recovery dead zones.",
    onlineValue: "Hybrid burst node that caches batch packets locally before syncing Auctum.atlas.",
    offlineValue: "Full 7B vision-language reasoning on battery-backed truck hardware with zero cellular dependency.",
    installUrl: "https://github.com/marcusdax",
  },
];

export type HardwareProbe = {
  webGpuAvailable: boolean;
  webNnNpu: boolean;
  webNnGpu: boolean;
  wasmSimd: boolean;
  deviceMemoryGb: number | null;
  cores: number | null;
  cacheSupported: boolean;
  recommendedTier: string;
};

export async function probeEdgeHardware(): Promise<HardwareProbe> {
  const nav =
    typeof navigator !== "undefined"
      ? (navigator as Navigator & {
          gpu?: { requestAdapter?: () => Promise<unknown> };
          ml?: { createContext?: (opts: { deviceType: string }) => Promise<unknown> };
          deviceMemory?: number;
        })
      : undefined;

  let webGpuAvailable = false;
  try {
    if (nav?.gpu?.requestAdapter) {
      const adapter = await nav.gpu.requestAdapter();
      webGpuAvailable = Boolean(adapter);
    }
  } catch {
    webGpuAvailable = false;
  }

  let webNnNpu = false;
  let webNnGpu = false;
  if (nav?.ml?.createContext) {
    try {
      const npuCtx = await nav.ml.createContext({ deviceType: "npu" });
      webNnNpu = Boolean(npuCtx);
    } catch {
      webNnNpu = false;
    }
    try {
      const gpuCtx = await nav.ml.createContext({ deviceType: "gpu" });
      webNnGpu = Boolean(gpuCtx);
    } catch {
      webNnGpu = false;
    }
  }

  const wasmSimd = typeof WebAssembly !== "undefined";
  const deviceMemoryGb = typeof nav?.deviceMemory === "number" ? nav.deviceMemory : null;
  const cores = typeof navigator !== "undefined" ? navigator.hardwareConcurrency ?? null : null;
  const cacheSupported = typeof caches !== "undefined";

  let recommendedTier = "WASM SIMD + Spatial Rule Engine";
  if (webNnNpu) {
    recommendedTier = "WebNN NPU Direct + WebGPU Ready";
  } else if (webGpuAvailable && (deviceMemoryGb == null || deviceMemoryGb >= 6)) {
    recommendedTier = "WebGPU + LiteRT NPU Ready";
  } else if (webGpuAvailable || webNnGpu) {
    recommendedTier = "WebGPU Quantized (4-bit/8-bit)";
  }

  return {
    webGpuAvailable,
    webNnNpu,
    webNnGpu,
    wasmSimd,
    deviceMemoryGb,
    cores,
    cacheSupported,
    recommendedTier,
  };
}

export async function listCachedHfModels(): Promise<Record<string, boolean>> {
  const result: Record<string, boolean> = {};
  for (const m of EDGE_MODELS) {
    result[m.repoId] = false;
  }
  if (typeof caches === "undefined") return result;
  try {
    const cacheNames = await caches.keys();
    const urls: string[] = [];
    for (const name of cacheNames) {
      if (!name.includes("transformers")) continue;
      const cache = await caches.open(name);
      const reqs = await cache.keys();
      for (const r of reqs) urls.push(r.url);
    }
    for (const m of EDGE_MODELS) {
      if (m.offlineCapability !== "browser-cache") continue;
      result[m.repoId] = urls.some((u) => u.includes(m.repoId));
    }
  } catch {
    // Cache inspection may fail in private tabs
  }
  return result;
}

const pipelineCache = new Map<string, Promise<unknown>>();

async function loadHfPipeline(
  task: "automatic-speech-recognition" | "zero-shot-image-classification" | "text2text-generation" | "depth-estimation",
  modelId: string,
  onProgress?: (pct: number, file?: string) => void,
) {
  const key = `${task}:${modelId}`;
  const existing = pipelineCache.get(key);
  if (existing) return existing;

  const loader = (async () => {
    const { env, pipeline } = await import("@huggingface/transformers");
    env.allowLocalModels = false;
    env.useBrowserCache = true;
    const pipe = await (pipeline as unknown as (
      t: string,
      m: string,
      opts?: Record<string, unknown>,
    ) => Promise<unknown>)(task, modelId, {
      progress_callback: (ev: { status?: string; progress?: number; file?: string }) => {
        if (typeof ev.progress === "number" && onProgress) {
          onProgress(Math.max(0, Math.min(100, Math.round(ev.progress))), ev.file);
        }
      },
    });
    return pipe;
  })();

  pipelineCache.set(key, loader);
  try {
    return await loader;
  } catch (err) {
    pipelineCache.delete(key);
    throw err;
  }
}

export async function preCacheHfModel(
  spec: EdgeModelSpec,
  onProgress?: (pct: number, file?: string) => void,
): Promise<void> {
  if (spec.runnableTask === "asr") {
    await loadHfPipeline("automatic-speech-recognition", spec.repoId, onProgress);
  } else if (spec.runnableTask === "vision-defect") {
    await loadHfPipeline("zero-shot-image-classification", spec.repoId, onProgress);
  } else if (spec.runnableTask === "text-qa") {
    await loadHfPipeline("text2text-generation", spec.repoId, onProgress);
  } else if (spec.runnableTask === "depth") {
    await loadHfPipeline("depth-estimation", spec.repoId, onProgress);
  }
}

const DEFECT_CANDIDATE_LABELS = [
  "hail impact bruising on asphalt shingles",
  "standing ponding water on flat membrane",
  "lifted flashing or open seam crack",
  "missing ridge cap or wind torn shingles",
  "intact undamaged roof assembly",
];

export type VisionScreenScore = {
  label: string;
  score: number;
};

export type VisionScreenResult = {
  engine: string;
  topDefect: string;
  scores: VisionScreenScore[];
};

export async function runOfflineDefectScreening(
  imageDataUrl: string,
  job: Job,
  allowDownload: boolean,
  onProgress?: (pct: number, file?: string) => void,
): Promise<VisionScreenResult> {
  const cachedMap = await listCachedHfModels();
  const isCached = cachedMap["Xenova/clip-vit-base-patch32"];

  if (isCached || allowDownload) {
    try {
      const classifier = (await loadHfPipeline(
        "zero-shot-image-classification",
        "Xenova/clip-vit-base-patch32",
        onProgress,
      )) as (img: string, labels: string[]) => Promise<Array<{ label: string; score: number }>>;
      const raw = await classifier(imageDataUrl, DEFECT_CANDIDATE_LABELS);
      const sorted = [...raw].sort((a, b) => b.score - a.score);
      return {
        engine: "Hugging Face CLIP ViT-B/32 (WebGPU/WASM)",
        topDefect: sorted[0]?.label ?? DEFECT_CANDIDATE_LABELS[0]!,
        scores: sorted.map((s) => ({ label: s.label, score: Number(s.score.toFixed(3)) })),
      };
    } catch {
      // Fall through to deterministic pixel/geometry edge analyzer if WASM/network unavailable
    }
  }

  // Zero-dependency on-device pixel contrast & roof-class analyzer when strictly air-gapped & uncached
  const heuristicScores = await analyzeImageHeuristic(imageDataUrl, job);
  return {
    engine: "Pixel heuristic — not a trained model (low confidence; CLIP not cached)",
    topDefect: heuristicScores[0]!.label,
    scores: heuristicScores,
  };
}

/**
 * Crops candidate defect tiles from a GeoTIFF orthomosaic and scores each tile
 * with Hugging Face CLIP ViT-B/32 (WebGPU/WASM) when cached or allowed to download.
 */
export async function classifyOrthoTilesWithClip(
  layer: DroneOrthoLayer,
  allowDownload: boolean,
  onProgress?: (pct: number, file?: string) => void,
): Promise<{
  defects: AerialDefectMarker[];
  engine: string;
  tilesEvaluated: number;
  durationMs: number;
}> {
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const cachedMap = await listCachedHfModels();
  const isCached = cachedMap["Xenova/clip-vit-base-patch32"];

  if ((!isCached && !allowDownload) || typeof document === "undefined" || !layer.dataUrl) {
    return {
      defects: layer.defects,
      engine: layer.scanEngine || "Ortho Tile Worker",
      tilesEvaluated: layer.tileCount ?? 0,
      durationMs: 1,
    };
  }

  try {
    const classifier = (await loadHfPipeline(
      "zero-shot-image-classification",
      "Xenova/clip-vit-base-patch32",
      onProgress,
    )) as (img: string, labels: string[]) => Promise<Array<{ label: string; score: number }>>;

    const img = new Image();
    img.src = layer.dataUrl;
    await new Promise<void>((res, rej) => {
      img.onload = () => res();
      img.onerror = () => rej(new Error("Ortho decode failed"));
    });

    const cropCanvas = document.createElement("canvas");
    cropCanvas.width = 192;
    cropCanvas.height = 192;
    const cropCtx = cropCanvas.getContext("2d");
    if (!cropCtx) {
      throw new Error("Canvas 2D context unavailable");
    }

    const updated: AerialDefectMarker[] = [];
    for (const marker of layer.defects) {
      const tileW = Math.max(48, Math.round(img.naturalWidth * 0.24));
      const tileH = Math.max(48, Math.round(img.naturalHeight * 0.24));
      const sx = Math.max(0, Math.min(img.naturalWidth - tileW, Math.round(marker.u * img.naturalWidth - tileW / 2)));
      const sy = Math.max(0, Math.min(img.naturalHeight - tileH, Math.round(marker.v * img.naturalHeight - tileH / 2)));

      cropCtx.clearRect(0, 0, 192, 192);
      cropCtx.drawImage(img, sx, sy, tileW, tileH, 0, 0, 192, 192);
      const tileDataUrl = cropCanvas.toDataURL("image/jpeg", 0.88);
      const raw = await classifier(tileDataUrl, DEFECT_CANDIDATE_LABELS);
      const top = [...raw].sort((a, b) => b.score - a.score)[0];

      if (top) {
        const isIntact = /intact/i.test(top.label);
        updated.push({
          ...marker,
          label: isIntact ? marker.label : top.label.slice(0, 44),
          severity: isIntact ? "minor" : top.score >= 0.45 ? "severe" : "moderate",
          confidence: Number(Math.max(marker.confidence, Math.min(0.98, top.score + 0.25)).toFixed(2)),
          note: `${marker.note} CLIP tile score: ${(top.score * 100).toFixed(0)}% (${top.label.slice(0, 32)}).`,
        });
      } else {
        updated.push(marker);
      }
    }

    const t1 = typeof performance !== "undefined" ? performance.now() : Date.now();
    return {
      defects: updated,
      engine: "Ortho Tile Worker + HF CLIP ViT-B/32",
      tilesEvaluated: layer.defects.length,
      durationMs: Math.max(1, Math.round(t1 - t0)),
    };
  } catch {
    return {
      defects: layer.defects,
      engine: layer.scanEngine || "Ortho Tile Worker (CLIP fallback)",
      tilesEvaluated: layer.tileCount ?? 0,
      durationMs: 1,
    };
  }
}

async function analyzeImageHeuristic(dataUrl: string, job: Job): Promise<VisionScreenScore[]> {
  let darkRatio = 0.25;
  let variance = 0.25;

  if (typeof document !== "undefined" && dataUrl) {
    try {
      const img = new Image();
      img.src = dataUrl;
      await new Promise<void>((res, rej) => {
        img.onload = () => res();
        img.onerror = () => rej(new Error("decode fail"));
      });
      const canvas = document.createElement("canvas");
      canvas.width = 48;
      canvas.height = 48;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.drawImage(img, 0, 0, 48, 48);
        const px = ctx.getImageData(0, 0, 48, 48).data;
        let sum = 0;
        let darkCount = 0;
        const lums: number[] = [];
        for (let i = 0; i < px.length; i += 4) {
          const lum = (0.299 * px[i]! + 0.587 * px[i + 1]! + 0.114 * px[i + 2]!) / 255;
          sum += lum;
          if (lum < 0.32) darkCount += 1;
          lums.push(lum);
        }
        const mean = sum / Math.max(1, lums.length);
        let varSum = 0;
        for (const l of lums) varSum += (l - mean) ** 2;
        darkRatio = darkCount / Math.max(1, lums.length);
        variance = Math.min(1, Math.sqrt(varSum / Math.max(1, lums.length)) * 3);
      }
    } catch {
      // keep defaults
    }
  }

  const isLowSlope = job.pitchRise < 2;
  const scores: VisionScreenScore[] = [
    {
      label: DEFECT_CANDIDATE_LABELS[0]!,
      score: isLowSlope ? 0.12 : Number(Math.min(0.88, 0.28 + variance * 0.48).toFixed(3)),
    },
    {
      label: DEFECT_CANDIDATE_LABELS[1]!,
      score: isLowSlope ? Number(Math.min(0.86, 0.35 + (1 - variance) * 0.42).toFixed(3)) : 0.11,
    },
    {
      label: DEFECT_CANDIDATE_LABELS[2]!,
      score: Number(Math.min(0.79, 0.2 + darkRatio * 0.5).toFixed(3)),
    },
    {
      label: DEFECT_CANDIDATE_LABELS[3]!,
      score: Number(Math.min(0.75, 0.16 + variance * 0.32).toFixed(3)),
    },
    {
      label: DEFECT_CANDIDATE_LABELS[4]!,
      score: Number(Math.max(0.08, 0.38 - variance * 0.25).toFixed(3)),
    },
  ];
  return scores.sort((a, b) => b.score - a.score);
}

export function summarizeDepthField(
  values: ArrayLike<number>,
  width: number,
  height: number,
  job: Job,
  engine: string,
  photoSeq: number | null,
): DepthReliefAnalysis {
  const len = values.length;
  let min = Infinity;
  let max = -Infinity;
  let sum = 0;
  let centerSum = 0;
  let centerCount = 0;
  let rimSum = 0;
  let rimCount = 0;

  for (let i = 0; i < len; i += 1) {
    const v = Number(values[i]) || 0;
    if (v < min) min = v;
    if (v > max) max = v;
    sum += v;

    if (width > 0 && height > 0) {
      const y = Math.floor(i / width);
      const x = i % width;
      const nx = x / width;
      const ny = y / height;
      if (nx >= 0.28 && nx <= 0.72 && ny >= 0.28 && ny <= 0.72) {
        centerSum += v;
        centerCount += 1;
      } else {
        rimSum += v;
        rimCount += 1;
      }
    }
  }

  const safeLen = Math.max(1, len);
  const span = Math.max(1e-5, max - min);
  const mean = sum / safeLen;
  let varSum = 0;
  for (let i = 0; i < len; i += 1) {
    const norm = ((Number(values[i]) || 0) - mean) / span;
    varSum += norm * norm;
  }
  const stdNorm = Math.sqrt(varSum / safeLen);
  const centerMean = centerCount > 0 ? centerSum / centerCount : mean;
  const rimMean = rimCount > 0 ? rimSum / rimCount : mean;
  const depressionRatio = Math.abs(centerMean - rimMean) / span;

  const sagIndexPct = Number(Math.max(1.5, Math.min(48, stdNorm * 42 + depressionRatio * 34)).toFixed(1));
  const reliefScore = Math.max(20, Math.min(98, Math.round(100 - sagIndexPct * 1.45)));
  const isLowSlope = job.pitchRise < 2;

  const pondingRisk: DepthReliefAnalysis["pondingRisk"] =
    isLowSlope && sagIndexPct >= 18
      ? "high"
      : isLowSlope && sagIndexPct >= 11
        ? "moderate"
        : sagIndexPct >= 22
          ? "moderate"
          : sagIndexPct >= 9
            ? "low"
            : "none";

  const summary =
    pondingRisk === "high"
      ? `Basin sag index ${sagIndexPct}% on low-slope assembly (${job.pitchLabel}) — inspect drain sump & insulation core for ponding.`
      : pondingRisk === "moderate"
        ? `Localized relief variance (${sagIndexPct}%) detected; verify decking planar continuity and flashing transitions.`
        : `Uniform plane relief (${reliefScore}/100) with minimal deflection (${sagIndexPct}% sag index).`;

  return {
    id: `depth-${Date.now()}`,
    analyzedAt: new Date().toISOString(),
    engine,
    reliefScore,
    sagIndexPct,
    pondingRisk,
    summary,
    photoSeq,
  };
}

export async function runOfflineDepthRelief(
  imageDataUrl: string,
  job: Job,
  allowDownload: boolean,
  photoSeq: number | null = null,
  onProgress?: (pct: number, file?: string) => void,
): Promise<DepthReliefAnalysis> {
  const cachedMap = await listCachedHfModels();
  const isCached = cachedMap["Xenova/depth-anything-small-hf"];

  if ((isCached || allowDownload) && imageDataUrl && typeof document !== "undefined") {
    try {
      const depthPipe = (await loadHfPipeline(
        "depth-estimation",
        "Xenova/depth-anything-small-hf",
        onProgress,
      )) as (
        img: string,
      ) => Promise<{
        predicted_depth?: { data?: ArrayLike<number>; dims?: number[] };
      }>;
      const out = await depthPipe(imageDataUrl);
      const data = out?.predicted_depth?.data;
      const dims = out?.predicted_depth?.dims ?? [];
      const h = dims[dims.length - 2] ?? 0;
      const w = dims[dims.length - 1] ?? 0;
      if (data && data.length > 0) {
        return summarizeDepthField(
          data,
          w,
          h,
          job,
          "Hugging Face Depth Anything V2 Small (WebGPU/WASM)",
          photoSeq,
        );
      }
    } catch {
      // Fall through cleanly to local gradient relief fallback
    }
  }

  // Deterministic luminance relief grid fallback when offline & uncached or no photo attached
  const gridW = 32;
  const gridH = 32;
  const grid = new Float32Array(gridW * gridH);
  let loadedFromCanvas = false;

  if (typeof document !== "undefined" && imageDataUrl) {
    try {
      const img = new Image();
      img.src = imageDataUrl;
      await new Promise<void>((res, rej) => {
        img.onload = () => res();
        img.onerror = () => rej(new Error("decode fail"));
      });
      const canvas = document.createElement("canvas");
      canvas.width = gridW;
      canvas.height = gridH;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.drawImage(img, 0, 0, gridW, gridH);
        const px = ctx.getImageData(0, 0, gridW, gridH).data;
        for (let i = 0; i < gridW * gridH; i += 1) {
          const idx = i * 4;
          grid[i] = (0.299 * px[idx]! + 0.587 * px[idx + 1]! + 0.114 * px[idx + 2]!) / 255;
        }
        loadedFromCanvas = true;
      }
    } catch {
      // Fall through to synthetic geometry relief grid
    }
  }

  if (!loadedFromCanvas) {
    // No synthetic relief: without a decodable photo there is nothing to analyse.
    throw new Error("No photo could be decoded for relief analysis. Capture or attach a roof photo first.");
  }

  return summarizeDepthField(
    grid,
    gridW,
    gridH,
    job,
    "Luminance heuristic — brightness, not depth (low confidence; depth model not cached)",
    photoSeq,
  );
}

/**
 * Decodes a MediaRecorder audio blob (webm/mp4/ogg) into a mono 16kHz Float32Array for Whisper.
 */
async function decodeAudioBlobTo16kHz(blob: Blob): Promise<Float32Array> {
  const buf = await blob.arrayBuffer();
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx({ sampleRate: 16000 });
  try {
    const decoded = await ctx.decodeAudioData(buf.slice(0));
    if (decoded.sampleRate === 16000 && decoded.numberOfChannels === 1) {
      return new Float32Array(decoded.getChannelData(0));
    }
    const targetLen = Math.max(1, Math.ceil(decoded.duration * 16000));
    const offline = new OfflineAudioContext(1, targetLen, 16000);
    const src = offline.createBufferSource();
    src.buffer = decoded;
    src.connect(offline.destination);
    src.start(0);
    const rendered = await offline.startRendering();
    return new Float32Array(rendered.getChannelData(0));
  } finally {
    await ctx.close().catch(() => {});
  }
}

export async function transcribeAudioOffline(
  blob: Blob,
  allowDownload: boolean,
  onProgress?: (pct: number, file?: string) => void,
): Promise<{ transcript: string; engine: string }> {
  const cachedMap = await listCachedHfModels();
  const isCached = cachedMap["Xenova/whisper-tiny.en"];
  if (!isCached && !allowDownload) {
    throw new Error(
      "Offline ASR weights (Xenova/whisper-tiny.en) are not yet cached on this device. Pre-cache once while online or dictate via keyboard/offline parser.",
    );
  }
  const pcm16k = await decodeAudioBlobTo16kHz(blob);
  const asr = (await loadHfPipeline(
    "automatic-speech-recognition",
    "Xenova/whisper-tiny.en",
    onProgress,
  )) as (audio: Float32Array) => Promise<{ text?: string }>;
  const out = await asr(pcm16k);
  return {
    transcript: (out?.text ?? "").trim(),
    engine: "Hugging Face Whisper-Tiny.en (On-Device ONNX)",
  };
}

/**
 * Deterministic FunctionGemma-inspired offline transcript parser that extracts typed VoiceFinding JSON
 * with zero network connection.
 */
export function parseTranscriptToVoiceFindingsOffline(transcript: string, job: Job): VoiceFinding[] {
  const clean = transcript.trim();
  if (!clean) return [];

  const clauses = clean
    .split(/[.!?\n]+|(?:\band also\b|\band then\b)/i)
    .map((s) => s.trim())
    .filter((s) => s.length >= 6);

  const findings: VoiceFinding[] = [];
  const planes = job.planes;
  const now = new Date().toISOString();

  const rules: Array<{ re: RegExp; category: string; severity: "minor" | "moderate" | "severe"; label: string }> = [
    { re: /hail|bruis|granule|pock|spatter|impact/i, category: "hail", severity: "moderate", label: "Hail bruise & granule loss" },
    { re: /missing|torn|creased|blown|ridge\s*cap/i, category: "wind", severity: "severe", label: "Missing / wind-torn shingle or ridge" },
    { re: /flash|boot|chimney|step|counter|pipe|collar/i, category: "flashing", severity: "moderate", label: "Lifted or split flashing detail" },
    { re: /pond|standing\s*water|drain|sump|blister|fishmouth|seam|lap/i, category: "membrane", severity: "severe", label: "Membrane ponding / open seam" },
    { re: /rot|decking|soft|sag|crack|fascia|soffit/i, category: "structural", severity: "severe", label: "Structural decking or fascia fault" },
    { re: /leak|moisture|stain|wet|drip/i, category: "moisture", severity: "moderate", label: "Active moisture intrusion signature" },
  ];

  for (let i = 0; i < clauses.length; i += 1) {
    const clause = clauses[i]!;
    const matchedPlane =
      planes.find((p) => {
        const words = p.name.toLowerCase().split(/\s+/);
        return words.some((w) => w.length > 2 && clause.toLowerCase().includes(w)) || clause.toLowerCase().includes(p.id.toLowerCase());
      }) ?? planes[0];

    const matchedRule = rules.find((r) => r.re.test(clause));
    const sevOverride: "minor" | "moderate" | "severe" | null = /severe|critical|hole|exposed|major|missing/i.test(clause)
      ? "severe"
      : /minor|cosmetic|light|small/i.test(clause)
        ? "minor"
        : null;

    findings.push({
      id: `edge-vf-${Date.now()}-${i}`,
      planeId: matchedPlane?.id ?? "n",
      label: matchedRule?.label ?? clause.slice(0, 42),
      detail: `${clause} (parsed offline via Edge JSON Schema)`,
      severity: sevOverride ?? matchedRule?.severity ?? "moderate",
      category: matchedRule?.category ?? "general",
      confidence: matchedRule ? 0.84 : 0.72,
      transcript: clean,
      capturedAt: now,
      u: Number((0.28 + ((i * 0.23) % 0.45)).toFixed(2)),
      v: Number((0.35 + ((i * 0.19) % 0.4)).toFixed(2)),
    });
  }

  return findings;
}

/**
 * Deterministic On-Device Field Engineering & Spatial Advisor (zero dependencies, 0ms latency offline fallback)
 */
export function runOfflineSpatialAdvisor(prompt: string, job: Job, walk: Walk, fix: Fix): string {
  const sheet = takeoff(job, walk, null);
  const gateList = gates(job, walk, true, fix);
  const openGates = gateList.filter((g) => !g.ok).map((g) => g.label);
  const findings = liveFindings(job, walk).filter((f) => f.visible);
  const lower = prompt.toLowerCase();

  if (/waste|takeoff|square|bundle|ridge|hip|eave|material|cost/.test(lower)) {
    return [
      `[OFFLINE EDGE TAKEOFF · ${job.code}]`,
      `• Net Measured Area: ${Math.round(sheet.areaSqFt)} sq ft (${sheet.squares.toFixed(2)} sq) at ${sheet.pitchLabel} (${sheet.pitchDeg.toFixed(1)}°).`,
      `• Recommended Order: ${sheet.orderSquares.toFixed(2)} sq including ${Math.round(sheet.waste * 100)}% waste${sheet.bundles != null ? ` (${sheet.bundles} bundles)` : ""}.`,
      `• Linear Spec: Ridge ${Math.round(sheet.ridgeLf)} lf · Hip ${Math.round(sheet.hipLf)} lf · Eave ${Math.round(sheet.eaveLf)} lf.`,
      `• Material Spec: ${walk.ocrConfirmed ? materialLabel(job, walk) : `${materialLabel(job, walk)} — confirm label before seal`}.`,
    ].join("\n");
  }

  if (/st-comerge|merge|valley|hip|topology|plane|ghost/.test(lower)) {
    return [
      `[OFFLINE TOPOLOGY CHECK · ${job.code}]`,
      job.needsMerge
        ? walk.merged
          ? "• ST-CoMerge COMPLETED: Ambiguous ghost valley pruned cleanly; East hip locked without area double-counting."
          : `• ACTION REQUIRED: ${walk.frames}/4 keyframes captured. Once >=4 passes are recorded around the east corner, run ST-CoMerge to prune the false valley.`
        : `• ${job.roofClass} has no ambiguous valley conflicts; all planar constraints are consistent.`,
    ].join("\n");
  }

  if (/safe|harness|climb|pitch|steep|hazard|plumb/.test(lower)) {
    const steep = sheet.pitchDeg >= 30.25;
    return [
      `[OFFLINE SAFETY & RIGGING BRIEF · ${job.code}]`,
      `• Measured Pitch: ${sheet.pitchLabel} (${sheet.pitchDeg.toFixed(1)}°) — ${steep ? "HARNESS MANDATORY (>= 7:12 steep-slope threshold)" : "Standard perimeter caution (< 7:12)"}.`,
      `• Eave Story Datum: ${(walk.scaleFt ?? job.storyFt).toFixed(1)} ft · Sighted Lean: ${walk.plumb.toFixed(2)}°.`,
      ...(job.hazards ?? []).map((h) => `• Site Advisory: ${h}`),
    ].join("\n");
  }

  return [
    `[OFFLINE EDGE SUMMARY · ${job.code} · ${job.address}]`,
    `• Assembly: ${job.roofClass} · Pitch ${sheet.pitchLabel} · Order ${sheet.orderSquares.toFixed(2)} sq`,
    `• Active Visible Defects (${findings.length}): ${findings.map((f) => `${f.planeId.toUpperCase()}: ${f.label}`).join("; ") || "None locked yet"}`,
    `• Gate Status: ${openGates.length === 0 ? "All inspection gates passed — ready to Seal" : `Pending gates: ${openGates.join(", ")}`}`,
    `• Photos Attached: ${(walk.photos ?? []).length} geotagged plate(s) · GNSS Fix: ${fix.mode.toUpperCase()}`,
  ].join("\n");
}

/**
 * Calls a user-configured Masternex.os OpenAI-compatible local gateway (e.g. truck LAN node or on-device Termux llama.cpp server),
 * or runs Hugging Face LaMini-Flan-T5-77M in-browser cache if cached, falling back cleanly to the spatial advisor.
 */
function isLoopbackUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.hostname === "127.0.0.1" || u.hostname === "localhost" || u.hostname === "::1";
  } catch {
    return false;
  }
}

export async function runOfflineOrLocalAdvisor(opts: {
  prompt: string;
  job: Job;
  walk: Walk;
  fix: Fix;
  masternexEndpointUrl: string;
  masternexModelId: string;
  preferMasternex?: boolean;
  online?: boolean;
}): Promise<{ text: string; engine: string }> {
  const contextText = `Parcel ${opts.job.code} (${opts.job.address}), ${opts.job.roofClass}, pitch ${opts.job.pitchLabel}, notes: ${opts.walk.fieldNotes || "none"}. Question: ${opts.prompt}`;
  const latestPhoto = (opts.walk.photos ?? []).slice(-1)[0] ?? null;

  // 1. Try Masternex.os Gateway (browser direct for loopback/LAN, or server proxy for public HTTPS)
  if (opts.preferMasternex && opts.masternexEndpointUrl.trim()) {
    const trimmed = opts.masternexEndpointUrl.trim();
    if (isLoopbackUrl(trimmed) || !opts.online) {
      try {
        const endpoint = trimmed.replace(/\/$/, "");
        const url = endpoint.endsWith("/chat/completions") ? endpoint : `${endpoint}/chat/completions`;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        const userContent: unknown = latestPhoto?.dataUrl
          ? [
              { type: "text", text: contextText },
              { type: "image_url", image_url: { url: latestPhoto.dataUrl } },
            ]
          : contextText;
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            model: opts.masternexModelId || "qwen2.5-vl-7b-instruct",
            temperature: 0.2,
            messages: [
              {
                role: "system",
                content:
                  "You are Masternex.os Fieldwright Node, an offline roof and structural survey engineering assistant. Reply concisely using field metrics.",
              },
              { role: "user", content: userContent },
            ],
          }),
        });
        clearTimeout(timer);
        if (res.ok) {
          const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
          const reply = json.choices?.[0]?.message?.content?.trim();
          if (reply) {
            return {
              text: reply,
              engine: `Masternex.os Local Node (${opts.masternexModelId})`,
            };
          }
        }
      } catch {
        // Node unreachable — continue gracefully
      }
    } else if (opts.online) {
      try {
        const proxyResp = await fetch("/api/v1/masternex/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            endpointUrl: trimmed,
            model: opts.masternexModelId || "qwen2.5-vl-7b-instruct",
            prompt: opts.prompt,
            parcelContext: {
              code: opts.job.code,
              address: opts.job.address,
              roofClass: opts.job.roofClass,
              pitchLabel: opts.job.pitchLabel,
              notes: opts.walk.fieldNotes ?? "",
            },
            ...(latestPhoto?.dataUrl ? { imageBase64: latestPhoto.dataUrl, imageMimeType: "image/jpeg" } : {}),
          }),
        });
        if (proxyResp.ok) {
          const data = (await proxyResp.json()) as { text?: string; engine?: string };
          if (data.text) {
            return {
              text: data.text,
              engine: data.engine || `Masternex.os Proxy (${opts.masternexModelId})`,
            };
          }
        }
      } catch {
        // Fall through to HF / deterministic engine
      }
    }
  }

  // 2. Try cached Hugging Face text2text model
  const cachedMap = await listCachedHfModels();
  if (cachedMap["Xenova/LaMini-Flan-T5-77M"]) {
    try {
      const gen = (await loadHfPipeline("text2text-generation", "Xenova/LaMini-Flan-T5-77M")) as (
        input: string,
        opts?: Record<string, unknown>,
      ) => Promise<Array<{ generated_text?: string }>>;
      const deterministicContext = runOfflineSpatialAdvisor(opts.prompt, opts.job, opts.walk, opts.fix);
      const out = await gen(`Summarize concisely for a field inspector:\n${contextText}\nFacts:\n${deterministicContext}`, {
        max_new_tokens: 140,
      });
      const generated = out?.[0]?.generated_text?.trim();
      if (generated) {
        return {
          text: `${generated}\n\n${deterministicContext}`,
          engine: "Hugging Face LaMini-Flan-T5-77M (Cached WASM)",
        };
      }
    } catch {
      // Fallback gracefully
    }
  }

  // 3. Deterministic instant spatial calculation fallback
  return {
    text: runOfflineSpatialAdvisor(opts.prompt, opts.job, opts.walk, opts.fix),
    engine: "On-Device Spatial Rule Engine (Instant Offline)",
  };
}

/**
 * Vision OCR Logistics Pipeline: extracts structured material, permit, insurance dec,
 * or delivery manifest fields via local Masternex Qwen2.5-VL, server /api/v1/ocr/extract,
 * or deterministic offline fallback.
 */
/** Label text an operator can confirm from an OCR result (never invented). */
export function ocrLabelOf(doc: { structuredFields: Record<string, string | number> }): string {
  const f = doc.structuredFields;
  const parts = [f.manufacturerOrIssuer, f.materialSpec].filter((v) => typeof v === "string" && v.trim()) as string[];
  const joined = parts.join(" ").trim();
  if (joined) return joined.slice(0, 120);
  return typeof f.suggestedLabelLine === "string" ? f.suggestedLabelLine.slice(0, 120) : "";
}

export async function extractDocumentWithVisionOcr(opts: {
  imageDataUrl: string;
  filename: string;
  docType: ExtractedDocType;
  job: Job;
  online: boolean;
  masternexEndpointUrl: string;
  masternexModelId: string;
}): Promise<ExtractedDocument> {
  const sha = await digestHex(`${opts.filename}:${opts.docType}:${opts.imageDataUrl.slice(0, 512)}`);
  const endpoint = opts.masternexEndpointUrl.trim();

  // 1. Direct local loopback Masternex Qwen2.5-VL call when running on truck/Termux node
  if (endpoint && isLoopbackUrl(endpoint)) {
    try {
      const url = endpoint.replace(/\/$/, "").endsWith("/chat/completions")
        ? endpoint.replace(/\/$/, "")
        : `${endpoint.replace(/\/$/, "")}/chat/completions`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          model: opts.masternexModelId || "qwen2.5-vl-7b-instruct",
          temperature: 0.1,
          messages: [
            {
              role: "user",
              content: [
                {
                  type: "text",
                  text: `Extract JSON { rawText, manufacturerOrIssuer, productOrPermitId, statedAreaSqFt, materialSpec, effectiveDate, coverageOrAmount, confidence } from this ${opts.docType} document for ${opts.job.code}.`,
                },
                { type: "image_url", image_url: { url: opts.imageDataUrl } },
              ],
            },
          ],
        }),
      });
      clearTimeout(timer);
      if (res.ok) {
        const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
        const raw = data.choices?.[0]?.message?.content?.trim() ?? "";
        const cleaned = raw.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
        const parsed = JSON.parse(cleaned) as Record<string, unknown>;
        const structuredFields: Record<string, string | number> = {};
        for (const k of [
          "manufacturerOrIssuer",
          "productOrPermitId",
          "statedAreaSqFt",
          "materialSpec",
          "effectiveDate",
          "coverageOrAmount",
        ]) {
          const val = parsed[k];
          if (typeof val === "string" && val.trim()) structuredFields[k] = val.trim();
          else if (typeof val === "number" && Number.isFinite(val) && val > 0) structuredFields[k] = val;
        }
        return {
          id: `ocr-${Date.now()}`,
          docType: opts.docType,
          filename: opts.filename,
          rawText: String(parsed.rawText || raw).slice(0, 1600),
          structuredFields,
          confidence: Math.max(0.55, Math.min(0.99, Number(parsed.confidence) || 0.87)),
          sha256: sha,
          sourceEngine: "masternex_qwen_vl",
          extractedAt: new Date().toISOString(),
        };
      }
    } catch {
      // Fall through cleanly
    }
  }

  // 2. Server-side Vision OCR proxy (/api/v1/ocr/extract -> Masternex HTTPS or Gemini Vision)
  if (opts.online && opts.imageDataUrl.length > 32) {
    try {
      const resp = await fetch("/api/v1/ocr/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageBase64: opts.imageDataUrl,
          imageMimeType: opts.imageDataUrl.startsWith("data:image/png") ? "image/png" : "image/jpeg",
          docType: opts.docType,
          filename: opts.filename,
          jobCode: opts.job.code,
          roofClass: opts.job.roofClass,
          masternexEndpointUrl: endpoint,
          masternexModelId: opts.masternexModelId,
        }),
      });
      if (resp.ok) {
        const json = (await resp.json()) as { doc?: ExtractedDocument };
        if (json.doc) {
          return {
            ...json.doc,
            sha256: sha,
          };
        }
      }
    } catch {
      // Fall through to offline heuristic
    }
  }

  // 3. Offline OCR with Tesseract.js (WASM). Reads only the text actually in the image:
  // no structured fields are invented. First use downloads the English model (~10 MB).
  try {
    const { recognize } = await import("tesseract.js");
    const result = await recognize(opts.imageDataUrl, "eng");
    const rawText = (result.data.text ?? "").replace(/[ \t]+\n/g, "\n").trim();
    if (!rawText) throw new Error("No readable text found in the photo.");
    // Manufacturer and product usually sit on the first two text lines of a wrapper.
    const firstLine = rawText
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.length >= 3)
      .slice(0, 2)
      .join(" ");
    return {
      id: `ocr-${Date.now()}`,
      docType: opts.docType,
      filename: opts.filename,
      rawText: rawText.slice(0, 4000),
      // Only a suggested label line; the operator confirms or edits it.
      structuredFields: firstLine ? { suggestedLabelLine: firstLine.slice(0, 120) } : {},
      confidence: Math.max(0, Math.min(1, (result.data.confidence ?? 0) / 100)),
      sha256: sha,
      sourceEngine: "tesseract_offline",
      extractedAt: new Date().toISOString(),
    };
  } catch (err) {
    throw new Error(
      err instanceof Error && err.message.startsWith("No readable")
        ? err.message
        : "OCR unavailable: no vision service reachable and the offline text reader could not load. Type the label instead.",
    );
  }
}
