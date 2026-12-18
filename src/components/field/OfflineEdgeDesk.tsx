import { useEffect, useRef, useState } from "react";
import {
  Building2,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Cpu,
  Download,
  FileScan,
  GitCompare,
  HardDrive,
  Layers,
  Network,
  Play,
  Sparkles,
  Trash2,
  Upload,
  WifiOff,
} from "lucide-react";
import { downloadTextFile } from "@/field/chain";
import {
  EDGE_MODELS,
  extractDocumentWithVisionOcr,
  ocrLabelOf,
  listCachedHfModels,
  preCacheHfModel,
  probeEdgeHardware,
  runOfflineDefectScreening,
  runOfflineDepthRelief,
  runOfflineOrLocalAdvisor,
  type EdgeEcosystem,
  type EdgeModelSpec,
  type HardwareProbe,
  type VisionScreenResult,
} from "@/field/edgeAi";
import { materialLabel,
  money,
  takeoff,
  toPropertyAsset,
  type DriftBaseline,
  type ExtractedDocType,
  type Fix,
  type Job,
  type VoiceFinding,
  type Walk,
} from "@/field/model";
import { useField } from "@/field/store";

export function OfflineEdgeDesk({
  job,
  walk,
  fix,
  online,
}: {
  job: Job;
  walk: Walk;
  fix: Fix;
  online: boolean;
}) {
  const field = useField();
  const [hw, setHw] = useState<HardwareProbe | null>(null);
  const [cachedMap, setCachedMap] = useState<Record<string, boolean>>({});
  const [filter, setFilter] = useState<"all" | EdgeEcosystem>("all");

  // Pre-cache state
  const [cachingId, setCachingId] = useState<string | null>(null);
  const [cachePct, setCachePct] = useState(0);
  const [cacheFile, setCacheFile] = useState("");
  const [cacheErr, setCacheErr] = useState("");

  // Offline Photo Screening
  const photos = walk.photos ?? [];
  const [selectedPhotoId, setSelectedPhotoId] = useState<string>(photos[photos.length - 1]?.id ?? "");
  const [visionBusy, setVisionBusy] = useState(false);
  const [visionResult, setVisionResult] = useState<VisionScreenResult | null>(null);
  const [attachedNote, setAttachedNote] = useState("");

  // Local / Masternex.os Advisor
  const [edgePrompt, setEdgePrompt] = useState(
    "Verify waste factor, ST-CoMerge valley status, and steep-slope harness requirements.",
  );
  const [preferMasternex, setPreferMasternex] = useState(true);
  const [edgeReply, setEdgeReply] = useState<{ text: string; engine: string } | null>(null);
  const [edgeBusy, setEdgeBusy] = useState(false);
  const [copiedHandoff, setCopiedHandoff] = useState(false);

  // Vision OCR Document Extractor
  const ocrFileRef = useRef<HTMLInputElement>(null);
  const [ocrDocType, setOcrDocType] = useState<ExtractedDocType>("shingle_wrapper");
  const [ocrSourceDataUrl, setOcrSourceDataUrl] = useState<string>("");
  const [ocrFilename, setOcrFilename] = useState<string>("");
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrErr, setOcrErr] = useState("");

  // Property Drift Baseline
  const currentSheet = takeoff(job, walk, field.wasteOverride);
  const nominalMeasuredArea = Math.round(
    currentSheet.areaSqFt > 0 ? currentSheet.areaSqFt : job.footprint.w * job.footprint.d,
  );
  const [driftSource, setDriftSource] = useState<DriftBaseline["source"]>("carrier_scope");
  const [claimedAreaInput, setClaimedAreaInput] = useState<string>(String(Math.round(nominalMeasuredArea * 0.92)));
  const [claimedMaterialInput, setClaimedMaterialInput] = useState<string>(job.misread);

  // Monocular Depth & Deck Relief
  const [depthBusy, setDepthBusy] = useState(false);
  const [depthAttachedNote, setDepthAttachedNote] = useState("");

  useEffect(() => {
    setClaimedAreaInput(String(Math.round(nominalMeasuredArea * 0.92)));
    setClaimedMaterialInput(job.misread);
  }, [job.id, job.misread, nominalMeasuredArea]);

  const refreshProbeAndCache = async () => {
    const [probe, cached] = await Promise.all([probeEdgeHardware(), listCachedHfModels()]);
    setHw(probe);
    setCachedMap(cached);
  };

  useEffect(() => {
    void refreshProbeAndCache();
  }, []);

  useEffect(() => {
    if (photos.length > 0 && !photos.some((p) => p.id === selectedPhotoId)) {
      setSelectedPhotoId(photos[photos.length - 1]!.id);
    }
  }, [photos, selectedPhotoId]);

  const activePhoto = photos.find((p) => p.id === selectedPhotoId) ?? photos[photos.length - 1] ?? null;

  const handlePreCache = async (spec: EdgeModelSpec) => {
    setCachingId(spec.id);
    setCachePct(0);
    setCacheFile("");
    setCacheErr("");
    try {
      await preCacheHfModel(spec, (pct, file) => {
        setCachePct(pct);
        if (file) setCacheFile(file.split("/").pop() ?? file);
      });
      await refreshProbeAndCache();
    } catch (err) {
      setCacheErr(err instanceof Error ? err.message : `Failed to cache ${spec.repoId}`);
    } finally {
      setCachingId(null);
    }
  };

  const handleScreenPhoto = async () => {
    setVisionBusy(true);
    setAttachedNote("");
    try {
      const targetUrl = activePhoto?.dataUrl ?? "";
      const result = await runOfflineDefectScreening(targetUrl, job, online, (pct, file) => {
        setCachePct(pct);
        if (file) setCacheFile(file.split("/").pop() ?? file);
      });
      setVisionResult(result);
      await refreshProbeAndCache();
    } finally {
      setVisionBusy(false);
    }
  };

  const handleAttachScreenedDefect = () => {
    if (!visionResult) return;
    const top = visionResult.scores[0];
    if (!top) return;
    const isIntact = /intact/i.test(top.label);
    const finding: VoiceFinding = {
      id: `edge-vis-${Date.now()}`,
      planeId: job.planes[0]?.id ?? "n",
      label: top.label.slice(0, 46),
      detail: `Screened via ${visionResult.engine} (${Math.round(top.score * 100)}% match)${
        activePhoto ? ` on Photo #${activePhoto.seq}` : ""
      }.`,
      severity: isIntact ? "minor" : top.score >= 0.55 ? "severe" : "moderate",
      category: /pond|membrane/i.test(top.label)
        ? "membrane"
        : /flash|seam/i.test(top.label)
          ? "flashing"
          : /ridge|wind/i.test(top.label)
            ? "wind"
            : "hail",
      confidence: Math.max(0.65, Math.min(0.96, top.score)),
      transcript: `Offline Edge Defect Scan (${visionResult.engine})`,
      capturedAt: new Date().toISOString(),
      u: 0.44,
      v: 0.48,
    };
    field.attachVoiceFindings([finding]);
    setAttachedNote(`Pinned "${finding.label}" directly to ${job.code} active survey findings.`);
  };

  const handleRunEdgeAdvisor = async () => {
    if (!edgePrompt.trim() || edgeBusy) return;
    setEdgeBusy(true);
    try {
      const res = await runOfflineOrLocalAdvisor({
        prompt: edgePrompt,
        job,
        walk,
        fix,
        masternexEndpointUrl: field.integrationSettings.masternexEndpointUrl,
        masternexModelId: field.integrationSettings.masternexModelId,
        preferMasternex,
        online,
      });
      setEdgeReply(res);
    } finally {
      setEdgeBusy(false);
    }
  };

  const handleOcrFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setOcrErr("");
    if (file.size > 5 * 1024 * 1024) {
      setOcrErr("Document image exceeds 5 MB limit.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setOcrSourceDataUrl(reader.result);
        setOcrFilename(file.name);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRunVisionOcr = async () => {
    if (ocrBusy) return;
    setOcrBusy(true);
    setOcrErr("");
    try {
      const targetUrl = ocrSourceDataUrl || activePhoto?.dataUrl || "";
      const targetName = ocrFilename || activePhoto?.filename || `${job.code.toLowerCase()}-${ocrDocType}.jpg`;
      const doc = await extractDocumentWithVisionOcr({
        imageDataUrl: targetUrl,
        filename: targetName,
        docType: ocrDocType,
        job,
        online,
        masternexEndpointUrl: field.integrationSettings.masternexEndpointUrl,
        masternexModelId: field.integrationSettings.masternexModelId,
      });
      field.attachExtractedDoc(doc);
    } catch (err) {
      setOcrErr(err instanceof Error ? err.message : "Vision OCR extraction failed.");
    } finally {
      setOcrBusy(false);
    }
  };

  const propertyAsset = toPropertyAsset(job, walk, field.unitCostPerSquare);
  const extractedDocs = walk.extractedDocs ?? [];
  const depthRelief = walk.depthRelief ?? null;

  const handleRunDepthRelief = async () => {
    if (depthBusy) return;
    setDepthBusy(true);
    setDepthAttachedNote("");
    try {
      const targetUrl = activePhoto?.dataUrl ?? "";
      const res = await runOfflineDepthRelief(
        targetUrl,
        job,
        online,
        activePhoto?.seq ?? null,
        (pct, file) => {
          setCachePct(pct);
          if (file) setCacheFile(file.split("/").pop() ?? file);
        },
      );
      field.setDepthRelief(res);
      await refreshProbeAndCache();
    } catch (err) {
      setDepthAttachedNote(err instanceof Error ? err.message : "Relief analysis failed.");
    } finally {
      setDepthBusy(false);
    }
  };

  const handlePinDepthReliefFinding = () => {
    if (!depthRelief) return;
    const isLowSlope = job.pitchRise < 2;
    const finding: VoiceFinding = {
      id: `edge-depth-${Date.now()}`,
      planeId: job.planes[0]?.id ?? "n",
      label: isLowSlope ? "Ponding basin / deck depression" : "Decking deflection / sag anomaly",
      detail: `${depthRelief.summary} (${depthRelief.engine}${
        depthRelief.photoSeq ? `, Plate #${depthRelief.photoSeq}` : ""
      }).`,
      severity:
        depthRelief.pondingRisk === "high"
          ? "severe"
          : depthRelief.pondingRisk === "moderate"
            ? "moderate"
            : "minor",
      category: isLowSlope ? "membrane" : "structural",
      confidence: Number(Math.max(0.68, Math.min(0.94, depthRelief.reliefScore / 100)).toFixed(2)),
      transcript: `Monocular Depth Relief Scan (${depthRelief.pondingRisk} risk)`,
      capturedAt: depthRelief.analyzedAt,
      u: 0.52,
      v: 0.54,
    };
    field.attachVoiceFindings([finding]);
    setDepthAttachedNote(`Pinned "${finding.label}" directly to ${job.code} active survey findings.`);
  };

  const buildGemmaGalleryHandoff = () => {
    const prompt = [
      `FIELDWRIGHT -> GOOGLE AI EDGE GALLERY (Gemma 3n E2B / FunctionGemma 270M)`,
      `Parcel: ${job.code} · ${job.address}, ${job.place}`,
      `Roof Assembly: ${job.roofClass} · Pitch ${job.pitchLabel} · Material ${materialLabel(job, walk)}`,
      `Attached Survey Plates: ${photos.length} · Notes: ${walk.fieldNotes || "None"}`,
      `Task: Inspect the attached roof photo offline. Return JSON fields { planeId, defectLabel, category, severity: "minor"|"moderate"|"severe", repairAction } and check for hail bruising, lifted flashing, or standing water.`,
    ].join("\n");
    return prompt;
  };

  const filteredModels =
    filter === "all" ? EDGE_MODELS : EDGE_MODELS.filter((m) => m.ecosystem === filter);

  const cachedCount = Object.values(cachedMap).filter(Boolean).length;

  return (
    <div className="space-y-4">
      {/* Device & Runtime Telemetry */}
      <section className="border border-ink bg-paper-warm p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="eyebrow text-oxblood">Hybrid Edge AI Architecture · On &amp; Offline</p>
            <h3 className="wordmark text-lg text-ink">
              Google Edge Gallery · Hugging Face WebAI · Masternex.os
            </h3>
          </div>
          <span className={`stamp ${online ? "text-verified" : "text-teal"}`}>
            {online ? "Online · Pre-Cache Ready" : "Air-Gapped · Edge Only"}
          </span>
        </div>

        <div className="mt-2.5 grid gap-2 sm:grid-cols-4 text-xs">
          <div className="border border-line bg-paper p-2">
            <span className="eyebrow block text-[10px]">Browser Accelerator</span>
            <span className={`stat font-medium ${hw?.webNnNpu || hw?.webGpuAvailable ? "text-verified" : "text-ink"}`}>
              {hw
                ? hw.webNnNpu
                  ? "WebNN NPU Direct"
                  : hw.webGpuAvailable
                    ? "WebGPU Active"
                    : "WASM SIMD CPU"
                : "Probing..."}
            </span>
          </div>
          <div className="border border-line bg-paper p-2">
            <span className="eyebrow block text-[10px]">Hardware Budget</span>
            <span className="stat text-ink">
              {hw?.deviceMemoryGb ? `${hw.deviceMemoryGb} GB RAM` : "Mobile PWA"}
              {hw?.cores ? ` · ${hw.cores}c` : ""}
            </span>
          </div>
          <div className="border border-line bg-paper p-2">
            <span className="eyebrow block text-[10px]">Offline Cached Weights</span>
            <span className="stat text-teal">
              {cachedCount} / {EDGE_MODELS.filter((m) => m.offlineCapability === "browser-cache").length} HF Models
            </span>
          </div>
          <div className="border border-line bg-paper p-2">
            <span className="eyebrow block text-[10px]">Truck / LAN Gateway</span>
            <span className="stat truncate block text-ink">
              {field.integrationSettings.masternexEndpointUrl ? "Masternex.os Configured" : "Not Set"}
            </span>
          </div>
        </div>

        {/* 3-Tier Value Conceptualization */}
        <div className="mt-3 grid gap-2 border-t border-line pt-2.5 text-[11px] sm:grid-cols-3">
          <div className="border border-line bg-elevated p-2">
            <p className="stat font-semibold text-ink">1. On-Roof (Zero Cell)</p>
            <p className="mt-0.5 text-sage">
              HF Whisper-Tiny (41 MB) + CLIP ViT-B/32 (145 MB) cached in browser + Gemma 3n / FunctionGemma in Edge Gallery keep dictation &amp; defect tags live with zero signal.
            </p>
          </div>
          <div className="border border-line bg-elevated p-2">
            <p className="stat font-semibold text-ink">2. Truck Node (Local Wi-Fi)</p>
            <p className="mt-0.5 text-sage">
              Masternex.os local OpenAI gateway runs Qwen2.5-VL-7B on vehicle/Termux hardware for full IRC R905 code checks &amp; multi-photo narratives offline.
            </p>
          </div>
          <div className="border border-line bg-elevated p-2">
            <p className="stat font-semibold text-ink">3. Connected Dispatch</p>
            <p className="mt-0.5 text-sage">
              Gemini Decisions + Maps Grounding run calibrated carrier rubrics when signal returns, consuming compact pre-screened Edge outputs.
            </p>
          </div>
        </div>
      </section>

      {/* Interactive Workbench 1: Offline Photo Defect Screener */}
      <section className="border border-line bg-elevated p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Camera className="size-4 text-teal" aria-hidden />
            <p className="eyebrow">1. On-Device Photo Defect Screener (Offline Capable)</p>
          </div>
          <span className="stat text-[11px] text-sage">
            {cachedMap["Xenova/clip-vit-base-patch32"] ? "CLIP Cached Locally" : "Texture Engine Ready"}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {photos.length > 0 ? (
            <select
              value={activePhoto?.id ?? ""}
              onChange={(e) => setSelectedPhotoId(e.target.value)}
              className="min-h-10 flex-1 border border-line-strong bg-paper px-2.5 text-xs text-ink"
            >
              {photos.map((p) => (
                <option key={p.id} value={p.id}>
                  Plate #{p.seq} — {p.filename} ({p.caption || "unlabeled"})
                </option>
              ))}
            </select>
          ) : (
            <p className="flex-1 text-xs text-sage">
              No survey photo attached yet — will evaluate {job.code} roof assembly heuristic ({job.roofClass}).
            </p>
          )}
          <button
            type="button"
            disabled={visionBusy}
            onClick={() => void handleScreenPhoto()}
            className="inline-flex min-h-10 items-center gap-1.5 bg-ink px-3 text-xs font-medium text-paper disabled:opacity-40"
          >
            <Play className="size-3.5" aria-hidden />
            <span>{visionBusy ? "Analyzing..." : "Screen Defects Offline"}</span>
          </button>
        </div>

        {visionResult && (
          <div className="border border-line bg-paper p-2.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="stat text-[11px] text-teal">{visionResult.engine}</span>
              <button
                type="button"
                onClick={handleAttachScreenedDefect}
                className="inline-flex min-h-8 items-center gap-1 border border-ink bg-elevated px-2.5 text-[11px] font-medium text-ink"
              >
                <Sparkles className="size-3" aria-hidden />
                <span>Attach Top Defect to Survey</span>
              </button>
            </div>
            <div className="space-y-1.5">
              {visionResult.scores.slice(0, 4).map((sc) => (
                <div key={sc.label} className="flex items-center gap-2 text-xs">
                  <span className="w-48 truncate text-ink">{sc.label}</span>
                  <div className="h-2 flex-1 bg-paper-deep">
                    <div className="h-full bg-teal" style={{ width: `${Math.round(sc.score * 100)}%` }} />
                  </div>
                  <span className="stat w-10 text-right text-ink">{Math.round(sc.score * 100)}%</span>
                </div>
              ))}
            </div>
            {attachedNote && <p className="stat text-xs text-verified">{attachedNote}</p>}
          </div>
        )}
      </section>

      {/* Interactive Workbench 2: Local Edge Advisor & Masternex.os Gateway */}
      <section className="border border-line p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Network className="size-4 text-oxblood" aria-hidden />
            <p className="eyebrow">2. Local Field Advisor &amp; Masternex.os Node Relay</p>
          </div>
          <label className="flex items-center gap-1.5 text-[11px] text-ink">
            <input
              type="checkbox"
              checked={preferMasternex}
              onChange={(e) => setPreferMasternex(e.target.checked)}
              className="accent-ink"
            />
            <span>Try Masternex LAN first</span>
          </label>
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          <label className="block text-[11px] text-sage">
            Masternex.os Local Endpoint URL
            <input
              type="url"
              value={field.integrationSettings.masternexEndpointUrl}
              onChange={(e) => field.updateIntegrationSettings({ masternexEndpointUrl: e.target.value })}
              placeholder="http://127.0.0.1:11434/v1"
              className="mt-1 min-h-9 w-full border border-line-strong bg-paper px-2 text-xs text-ink"
            />
          </label>
          <label className="block text-[11px] text-sage">
            Node Model ID (GGUF / LiteRT)
            <input
              type="text"
              value={field.integrationSettings.masternexModelId}
              onChange={(e) => field.updateIntegrationSettings({ masternexModelId: e.target.value })}
              placeholder="qwen2.5-vl-7b-instruct"
              className="mt-1 min-h-9 w-full border border-line-strong bg-paper px-2 text-xs text-ink"
            />
          </label>
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            value={edgePrompt}
            onChange={(e) => setEdgePrompt(e.target.value)}
            className="min-h-10 flex-1 border border-line-strong bg-paper px-2.5 text-xs text-ink"
          />
          <button
            type="button"
            disabled={edgeBusy}
            onClick={() => void handleRunEdgeAdvisor()}
            className="inline-flex min-h-10 items-center gap-1.5 bg-ink px-3 text-xs font-medium text-paper disabled:opacity-40"
          >
            <Cpu className="size-3.5" aria-hidden />
            <span>{edgeBusy ? "Running..." : "Run Offline"}</span>
          </button>
        </div>

        {edgeReply && (
          <div className="border border-line bg-elevated p-2.5">
            <p className="stat text-[11px] text-teal">{edgeReply.engine}</p>
            <pre className="mt-1 whitespace-pre-wrap font-sans text-xs text-ink">{edgeReply.text}</pre>
          </div>
        )}

        {/* Google AI Edge Gallery Handoff */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2.5 text-xs">
          <span className="text-sage">Sideload to Android Google AI Edge Gallery (Gemma 3n E2B):</span>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(buildGemmaGalleryHandoff()).then(() => {
                  setCopiedHandoff(true);
                  setTimeout(() => setCopiedHandoff(false), 2000);
                });
              }}
              className="inline-flex min-h-8 items-center gap-1 border border-line-strong bg-elevated px-2.5 text-[11px] text-ink"
            >
              {copiedHandoff ? <ClipboardCheck className="size-3 text-verified" /> : <Copy className="size-3" />}
              <span>{copiedHandoff ? "Copied Gemma 3n Prompt" : "Copy Edge Gallery Prompt"}</span>
            </button>
            <button
              type="button"
              onClick={() =>
                downloadTextFile(
                  `${job.code.toLowerCase()}-edge-kit-manifest.json`,
                  JSON.stringify(
                    {
                      generatedAt: new Date().toISOString(),
                      parcel: { code: job.code, address: job.address, roofClass: job.roofClass, pitch: job.pitchLabel },
                      masternexNode: {
                        endpoint: field.integrationSettings.masternexEndpointUrl,
                        model: field.integrationSettings.masternexModelId,
                      },
                      edgeGalleryPrompt: buildGemmaGalleryHandoff(),
                      recommendedModels: EDGE_MODELS,
                    },
                    null,
                    2,
                  ),
                  "application/json",
                )
              }
              className="inline-flex min-h-8 items-center gap-1 border border-ink bg-paper px-2.5 text-[11px] text-ink"
            >
              <Download className="size-3" aria-hidden />
              <span>Export Edge Kit JSON</span>
            </button>
          </div>
        </div>
      </section>

      {/* Interactive Workbench 3: Vision OCR Document & Material Label Extractor */}
      <section className="border border-line bg-elevated p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <FileScan className="size-4 text-teal" aria-hidden />
            <p className="eyebrow">3. Vision OCR Document &amp; Wrapper Extractor</p>
          </div>
          <span className="stat text-[11px] text-sage">
            {extractedDocs.length} record{extractedDocs.length === 1 ? "" : "s"} linked
          </span>
        </div>

        <div className="grid gap-2 sm:grid-cols-3">
          <label className="block text-[11px] text-sage">
            Document Schema
            <select
              value={ocrDocType}
              onChange={(e) => setOcrDocType(e.target.value as ExtractedDocType)}
              className="mt-1 min-h-9 w-full border border-line-strong bg-paper px-2 text-xs text-ink"
            >
              <option value="shingle_wrapper">Shingle / Membrane Wrapper</option>
              <option value="insurance_dec">Insurance Loss Scope / Dec</option>
              <option value="permit">Municipal Building Permit</option>
              <option value="bol_manifest">Material BOL / Delivery Manifest</option>
              <option value="warranty">Manufacturer Warranty Cert</option>
            </select>
          </label>

          <div className="flex flex-col justify-end">
            <input
              ref={ocrFileRef}
              type="file"
              accept="image/*"
              onChange={handleOcrFileUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => ocrFileRef.current?.click()}
              className="inline-flex min-h-9 w-full items-center justify-center gap-1.5 border border-line-strong bg-paper px-2.5 text-xs text-ink"
            >
              <Upload className="size-3.5" aria-hidden />
              <span className="truncate">
                {ocrFilename ? ocrFilename : activePhoto ? `Using Plate #${activePhoto.seq}` : "Upload Doc Image"}
              </span>
            </button>
          </div>

          <div className="flex flex-col justify-end">
            <button
              type="button"
              disabled={ocrBusy}
              onClick={() => void handleRunVisionOcr()}
              className="inline-flex min-h-9 w-full items-center justify-center gap-1.5 bg-ink px-3 text-xs font-medium text-paper disabled:opacity-40"
            >
              <FileScan className="size-3.5" aria-hidden />
              <span>{ocrBusy ? "Extracting Fields..." : "Extract Structured OCR"}</span>
            </button>
          </div>
        </div>

        {ocrErr && <p className="text-xs text-oxblood">{ocrErr}</p>}

        {extractedDocs.length > 0 && (
          <div className="space-y-2 border-t border-line pt-2">
            {extractedDocs.map((doc) => (
              <article key={doc.id} className="border border-line bg-paper p-2.5 text-xs space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="stamp text-teal">{doc.docType.replace("_", " ")}</span>
                    <span className="stat font-semibold text-ink">{doc.filename}</span>
                    <span className="stat text-[11px] text-sage">
                      {doc.sourceEngine} · {Math.round(doc.confidence * 100)}% conf
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {doc.docType === "shingle_wrapper" && !walk.ocrConfirmed && ocrLabelOf(doc) && (
                      <button
                        type="button"
                        title={`Confirm “${ocrLabelOf(doc)}” as the material label`}
                        onClick={() => field.confirmLabel(ocrLabelOf(doc))}
                        className="inline-flex min-h-7 items-center gap-1 border border-verified bg-elevated px-2 text-[11px] font-medium text-verified"
                      >
                        <CheckCircle2 className="size-3" aria-hidden />
                        <span>Confirm Label</span>
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label={`Remove extracted document ${doc.filename}`}
                      onClick={() => field.removeExtractedDoc(doc.id)}
                      className="inline-flex min-h-7 min-w-7 items-center justify-center border border-line-strong bg-elevated text-sage hover:text-oxblood"
                    >
                      <Trash2 className="size-3" aria-hidden />
                    </button>
                  </div>
                </div>
                <div className="grid gap-1 sm:grid-cols-2 text-[11px]">
                  {Object.entries(doc.structuredFields).map(([k, v]) => (
                    <div key={k} className="border border-line bg-paper-warm px-2 py-1">
                      <span className="eyebrow text-[9px] text-sage">{k}: </span>
                      <span className="stat text-ink">{String(v)}</span>
                    </div>
                  ))}
                </div>
                <p className="stat text-[10px] text-sage">SHA-256 {doc.sha256.slice(0, 16)}...</p>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Interactive Workbench 4: Property Asset Systems & Drift Baseline */}
      <section className="border border-line bg-paper-warm p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Building2 className="size-4 text-oxblood" aria-hidden />
            <p className="eyebrow">4. Property Asset Systems &amp; Drift Baseline</p>
          </div>
          <span className="stamp text-ink">{propertyAsset.propertyType}</span>
        </div>

        <div className="grid gap-2 sm:grid-cols-3 text-xs">
          {propertyAsset.systems.map((sys) => (
            <div key={sys.id} className="border border-line bg-paper p-2">
              <div className="flex items-center justify-between">
                <span className="eyebrow text-[10px] text-sage">{sys.kind.replace("_", " ")}</span>
                <span
                  className={`stat font-semibold ${
                    sys.conditionScore >= 75 ? "text-verified" : sys.conditionScore >= 60 ? "text-teal" : "text-oxblood"
                  }`}
                >
                  {sys.conditionScore}/100
                </span>
              </div>
              <p className="mt-0.5 truncate font-medium text-ink">{sys.label}</p>
              <p className="stat mt-0.5 text-[11px] text-sage">
                RUL {sys.remainingUsefulLifeYrs} yr · CapEx {money(sys.replacementCostUsd)}
              </p>
            </div>
          ))}
        </div>

        <div className="border-t border-line pt-2.5 space-y-2">
          <div className="grid gap-2 sm:grid-cols-4 text-xs">
            <label className="block text-[11px] text-sage">
              Baseline Source
              <select
                value={driftSource}
                onChange={(e) => setDriftSource(e.target.value as DriftBaseline["source"])}
                className="mt-1 min-h-9 w-full border border-line-strong bg-paper px-2 text-xs text-ink"
              >
                <option value="carrier_scope">Carrier Scope</option>
                <option value="listing_url">Property Listing</option>
                <option value="prior_inspection">Prior Inspection</option>
                <option value="blueprint">Permit Blueprint</option>
              </select>
            </label>
            <label className="block text-[11px] text-sage">
              Claimed Area (sq ft)
              <input
                type="number"
                min={100}
                value={claimedAreaInput}
                onChange={(e) => setClaimedAreaInput(e.target.value)}
                className="mt-1 min-h-9 w-full border border-line-strong bg-paper px-2 text-xs text-ink"
              />
            </label>
            <label className="block text-[11px] text-sage">
              Claimed Material Spec
              <input
                type="text"
                value={claimedMaterialInput}
                onChange={(e) => setClaimedMaterialInput(e.target.value)}
                className="mt-1 min-h-9 w-full border border-line-strong bg-paper px-2 text-xs text-ink"
              />
            </label>
            <div className="flex items-end gap-1.5">
              <button
                type="button"
                onClick={() =>
                  field.lockDriftBaseline({
                    source: driftSource,
                    claimedAreaSqFt: Number(claimedAreaInput) || nominalMeasuredArea,
                    claimedMaterial: claimedMaterialInput,
                  })
                }
                className="inline-flex min-h-9 flex-1 items-center justify-center gap-1 border border-ink bg-ink px-2.5 text-xs font-medium text-paper"
              >
                <GitCompare className="size-3.5" aria-hidden />
                <span>Lock Baseline</span>
              </button>
              {walk.driftBaseline && (
                <button
                  type="button"
                  onClick={() => field.clearDriftBaseline()}
                  className="inline-flex min-h-9 items-center border border-line-strong bg-paper px-2 text-xs text-sage hover:text-oxblood"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {walk.driftBaseline && (
            <div className="flex flex-wrap items-center justify-between gap-2 border border-line bg-paper px-2.5 py-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="stamp text-teal">{walk.driftBaseline.source.replace("_", " ")}</span>
                <span className="stat text-ink">
                  Measured {walk.driftBaseline.measuredAreaSqFt} vs Claimed {walk.driftBaseline.claimedAreaSqFt} sq ft
                </span>
                <span
                  className={`stat font-semibold ${
                    Math.abs(walk.driftBaseline.areaDeltaPct) >= 5 ? "text-oxblood" : "text-verified"
                  }`}
                >
                  {walk.driftBaseline.areaDeltaPct >= 0 ? "+" : ""}
                  {walk.driftBaseline.areaDeltaPct}% area drift
                </span>
              </div>
              <span className={`stat text-[11px] ${walk.driftBaseline.materialMismatch ? "text-oxblood" : "text-verified"}`}>
                {walk.driftBaseline.materialMismatch ? "Material Spec Mismatch" : "Material Spec Aligned"}
              </span>
            </div>
          )}
        </div>
      </section>

      {/* Interactive Workbench 5: Monocular Slope & Deck Relief Analyzer */}
      <section className="border border-line bg-elevated p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Layers className="size-4 text-teal" aria-hidden />
            <p className="eyebrow">5. Monocular Slope &amp; Deck Relief (Depth Anything V2)</p>
          </div>
          <span className="stat text-[11px] text-sage">
            {cachedMap["Xenova/depth-anything-small-hf"] ? "Depth V2 Cached Locally" : "Luminance Relief Ready"}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <p className="flex-1 text-xs text-sage">
            {activePhoto
              ? `Target Plate #${activePhoto.seq} (${activePhoto.filename}) for deck sag, parapet offset, and ponding relief.`
              : `No survey plate selected — evaluates ${job.code} structural planar relief fallback.`}
          </p>
          <button
            type="button"
            disabled={depthBusy}
            onClick={() => void handleRunDepthRelief()}
            className="inline-flex min-h-10 items-center gap-1.5 bg-ink px-3 text-xs font-medium text-paper disabled:opacity-40"
          >
            <Layers className="size-3.5" aria-hidden />
            <span>{depthBusy ? "Computing Relief..." : "Run Deck Relief Scan"}</span>
          </button>
        </div>

        {depthRelief && (
          <div className="border border-line bg-paper p-2.5 space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="stat text-[11px] text-teal">{depthRelief.engine}</span>
              <div className="flex items-center gap-2">
                {depthRelief.pondingRisk !== "none" && (
                  <button
                    type="button"
                    onClick={handlePinDepthReliefFinding}
                    className="inline-flex min-h-8 items-center gap-1 border border-ink bg-elevated px-2.5 text-[11px] font-medium text-ink"
                  >
                    <Sparkles className="size-3" aria-hidden />
                    <span>Pin Relief Risk to Survey</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => field.setDepthRelief(null)}
                  className="inline-flex min-h-8 items-center border border-line-strong bg-paper px-2 text-[11px] text-sage hover:text-oxblood"
                >
                  Clear
                </button>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="border border-line bg-paper-warm p-2">
                <span className="eyebrow block text-[9px] text-sage">Relief Score</span>
                <span className={`stat font-semibold ${depthRelief.reliefScore >= 75 ? "text-verified" : depthRelief.reliefScore >= 55 ? "text-teal" : "text-oxblood"}`}>
                  {depthRelief.reliefScore} / 100
                </span>
              </div>
              <div className="border border-line bg-paper-warm p-2">
                <span className="eyebrow block text-[9px] text-sage">Sag Index</span>
                <span className="stat font-semibold text-ink">{depthRelief.sagIndexPct}%</span>
              </div>
              <div className="border border-line bg-paper-warm p-2">
                <span className="eyebrow block text-[9px] text-sage">Ponding Risk</span>
                <span
                  className={`stat font-semibold uppercase ${
                    depthRelief.pondingRisk === "high"
                      ? "text-oxblood"
                      : depthRelief.pondingRisk === "moderate"
                        ? "text-review"
                        : depthRelief.pondingRisk === "low"
                          ? "text-teal"
                          : "text-verified"
                  }`}
                >
                  {depthRelief.pondingRisk}
                </span>
              </div>
            </div>
            <p className="text-ink">{depthRelief.summary}</p>
            {depthAttachedNote && <p className="stat text-xs text-verified">{depthAttachedNote}</p>}
          </div>
        )}
      </section>

      {/* Researched Field Model Matrix */}
      <section className="border border-line p-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="eyebrow">Researched Edge AI Stack &amp; Offline Pre-Cache</p>
            <p className="text-xs text-sage">
              Pre-cache browser Transformers.js weights while online to unlock zero-signal inference in the field.
            </p>
          </div>
          <div className="flex flex-wrap gap-1">
            {(
              [
                { id: "all", label: `All (${EDGE_MODELS.length})` },
                { id: "huggingface", label: "Hugging Face" },
                { id: "google-edge", label: "Google Edge" },
                { id: "roboflow", label: "Roboflow" },
                { id: "xda-npu", label: "XDA NPU" },
                { id: "masternex", label: "Masternex.os" },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={`min-h-8 border px-2 text-[11px] ${filter === f.id ? "border-ink bg-ink text-paper" : "border-line-strong bg-elevated text-ink"}`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {cachingId && (
          <div className="border border-teal bg-elevated p-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="stat text-teal">Downloading to Cache Storage{cacheFile ? ` (${cacheFile})` : ""}...</span>
              <span className="stat font-semibold text-ink">{cachePct}%</span>
            </div>
            <div className="mt-1 h-2 w-full bg-paper-deep">
              <div className="h-full bg-teal transition-all" style={{ width: `${cachePct}%` }} />
            </div>
          </div>
        )}
        {cacheErr && <p className="text-xs text-oxblood">{cacheErr}</p>}

        <div className="space-y-2.5">
          {filteredModels.map((m) => {
            const isCached = Boolean(cachedMap[m.repoId]);
            return (
              <article key={m.id} className="border border-line bg-paper-warm p-3 text-xs space-y-1.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="stamp text-oxblood">
                        {m.ecosystem === "huggingface"
                          ? "Hugging Face"
                          : m.ecosystem === "google-edge"
                            ? "Google Edge Gallery"
                            : m.ecosystem === "roboflow"
                              ? "Roboflow Edge"
                              : m.ecosystem === "xda-npu"
                                ? "XDA / Hexagon NPU"
                                : "Masternex.os"}
                      </span>
                      <span className="stat text-[11px] text-sage">{m.sizeLabel} · {m.latencyLabel}</span>
                    </div>
                    <h4 className="wordmark mt-0.5 text-base text-ink">{m.title}</h4>
                    <p className="font-mono text-[11px] text-teal">{m.repoId}</p>
                  </div>

                  {m.offlineCapability === "browser-cache" ? (
                    isCached ? (
                      <span className="inline-flex items-center gap-1 border border-verified bg-elevated px-2 py-1 text-[11px] font-medium text-verified">
                        <CheckCircle2 className="size-3.5" aria-hidden />
                        <span>Cached Offline</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={!online || cachingId !== null}
                        onClick={() => void handlePreCache(m)}
                        className="inline-flex min-h-9 items-center gap-1.5 border border-ink bg-ink px-2.5 text-[11px] font-medium text-paper disabled:opacity-40"
                      >
                        {online ? <HardDrive className="size-3.5" /> : <WifiOff className="size-3.5" />}
                        <span>{online ? "Pre-cache for Offline" : "Connect to Cache"}</span>
                      </button>
                    )
                  ) : (
                    <a
                      href={m.installUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-8 items-center border border-line-strong bg-elevated px-2.5 text-[11px] text-ink"
                    >
                      {m.offlineCapability === "android-litert" ? "LiteRT Bundle Guide" : "Node Setup"}
                    </a>
                  )}
                </div>

                <p className="text-ink">{m.fieldValue}</p>
                <div className="grid gap-1.5 border-t border-line pt-1.5 text-[11px] sm:grid-cols-2">
                  <p className="text-sage">
                    <strong className="text-ink">Offline win:</strong> {m.offlineValue}
                  </p>
                  <p className="text-sage">
                    <strong className="text-ink">Online role:</strong> {m.onlineValue}
                  </p>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
