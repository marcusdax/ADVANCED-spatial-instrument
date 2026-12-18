import { useRef, useState } from "react";
import { Camera, Check, ImagePlus, MapPin, ScanSearch, ShieldCheck, Trash2, X } from "lucide-react";
import { digestBytesHex } from "@/field/chain";
import type { Fix, Job, SitePhoto, VoiceFinding, Walk } from "@/field/model";
import type { DamageDetection } from "@/field/vision";

type ScreenState = {
  busy: boolean;
  error: string;
  detections: DamageDetection[];
  decided: Record<string, "accepted" | "rejected">;
  models: string[];
};

async function compressSiteImage(file: File): Promise<{ dataUrl: string; sha256: string }> {
  const bitmap = await createImageBitmap(file);
  const maxDim = 960;
  const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    throw new Error("Could not initialize image canvas.");
  }
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const dataUrl = canvas.toDataURL("image/jpeg", 0.78);
  const b64 = dataUrl.split(",")[1] ?? "";
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  const sha256 = await digestBytesHex(bytes);
  return { dataUrl, sha256 };
}

function readCurrentGnss(): Promise<{ lat: number; lon: number } | null> {
  if (typeof navigator === "undefined" || !navigator.geolocation) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: Number(pos.coords.latitude.toFixed(6)), lon: Number(pos.coords.longitude.toFixed(6)) }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 2500, maximumAge: 30000 },
    );
  });
}

export function PhotoDrawer({
  open,
  onClose,
  job,
  walk,
  fix,
  sealed,
  selectedPlane,
  onAddPhoto,
  onAppendSealedPhoto,
  onUpdateCaption,
  onRemovePhoto,
  online = true,
  onAcceptFindings,
}: {
  open: boolean;
  online?: boolean;
  onAcceptFindings?: (findings: VoiceFinding[]) => void;
  onClose: () => void;
  job: Job;
  walk: Walk;
  fix: Fix;
  sealed: boolean;
  selectedPlane: string | null;
  onAddPhoto: (photo: SitePhoto) => void;
  onAppendSealedPhoto: (photo: SitePhoto) => Promise<void>;
  onUpdateCaption: (photoId: string, caption: string) => void;
  onRemovePhoto: (photoId: string) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [statusNote, setStatusNote] = useState("");
  const [defaultCaption, setDefaultCaption] = useState("");
  const [screens, setScreens] = useState<Record<string, ScreenState>>({});

  if (!open) return null;

  const screenPhoto = async (photo: SitePhoto) => {
    setScreens((m) => ({ ...m, [photo.id]: { busy: true, error: "", detections: [], decided: {}, models: [] } }));
    try {
      const resp = await fetch("/api/vision/roof-damage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageBase64: photo.dataUrl }),
      });
      const body = (await resp.json()) as {
        detections?: DamageDetection[];
        models?: Array<{ modelId: string; ok: boolean }>;
        error?: string;
      };
      if (!resp.ok) throw new Error(body.error || `Detection failed (${resp.status}).`);
      setScreens((m) => ({
        ...m,
        [photo.id]: {
          busy: false,
          error: "",
          detections: body.detections ?? [],
          decided: {},
          models: (body.models ?? []).filter((x) => x.ok).map((x) => x.modelId),
        },
      }));
    } catch (err) {
      setScreens((m) => ({
        ...m,
        [photo.id]: { busy: false, error: err instanceof Error ? err.message : "Detection failed.", detections: [], decided: {}, models: [] },
      }));
    }
  };

  const decide = (photo: SitePhoto, det: DamageDetection, verdict: "accepted" | "rejected") => {
    setScreens((m) => {
      const cur = m[photo.id];
      if (!cur) return m;
      return { ...m, [photo.id]: { ...cur, decided: { ...cur.decided, [det.id]: verdict } } };
    });
    if (verdict !== "accepted" || !onAcceptFindings) return;
    const idx = (screens[photo.id]?.detections ?? []).findIndex((d) => d.id === det.id) + 1;
    const kindLabel = det.kind === "hail" ? "Hail damage" : det.kind === "wind" ? "Wind damage" : det.className;
    onAcceptFindings([
      {
        id: `cv-${photo.id}-${det.id}`,
        planeId: photo.planeId ?? job.planes[0]?.id ?? "n",
        label: `${kindLabel} (photo #${photo.seq}, mark ${idx})`,
        detail: `Operator-confirmed ${det.className} suggested by ${det.modelId} at ${Math.round(det.confidence * 100)}% on photo #${photo.seq} (SHA ${photo.sha256.slice(0, 12)}).`,
        severity: det.kind === "other" ? "minor" : "moderate",
        category: "photo-detection",
        confidence: det.confidence,
        transcript: "",
        capturedAt: new Date().toISOString(),
        u: (det.box.x0 + det.box.x1) / 2,
        v: (det.box.y0 + det.box.y1) / 2,
      },
    ]);
  };

  const photos = walk.photos ?? [];

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0 || busy) return;
    setBusy(true);
    setStatusNote("");
    try {
      const liveCoords =
        fix.mode === "gnss" && fix.lat != null && fix.lon != null
          ? { lat: fix.lat, lon: fix.lon }
          : (await readCurrentGnss()) ??
            // Never stamp a schematic (unplaced) pin as the photo's location.
            (job.locationSource === "unplaced" ? { lat: null, lon: null } : { lat: job.lat, lon: job.lon });

      let seq = photos.length + 1;
      for (const file of Array.from(files).slice(0, 6)) {
        const { dataUrl, sha256 } = await compressSiteImage(file);
        const at = new Date().toISOString();
        const photo: SitePhoto = {
          id: `ph-${Date.now()}-${seq}`,
          seq,
          at,
          source: "upload",
          filename: file.name || `site-${seq}.jpg`,
          caption: defaultCaption.trim() || `${job.code} site inspection frame #${seq}`,
          dataUrl,
          sha256,
          pitchDeg: walk.pitchMeasuredDeg ?? null,
          bearingDeg: walk.compassBearingDeg ?? null,
          lat: liveCoords.lat,
          lon: liveCoords.lon,
          planeId: selectedPlane,
        };
        if (sealed) {
          await onAppendSealedPhoto(photo);
        } else {
          onAddPhoto(photo);
        }
        seq += 1;
      }
      setDefaultCaption("");
      setStatusNote(
        sealed
          ? "Photo hashed and appended directly into the sealed packet record chain."
          : "Photo geotagged, hashed (SHA-256), and queued for packet seal.",
      );
    } catch (err) {
      setStatusNote(err instanceof Error ? err.message : "Failed to process site photo.");
    } finally {
      setBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
      if (cameraInputRef.current) cameraInputRef.current.value = "";
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-ink/40"
      role="dialog"
      aria-modal="true"
      aria-label="Site Photo Attachment Drawer"
    >
      <div className="flex h-full w-full max-w-lg flex-col border-l border-line-strong bg-paper text-ink">
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
          <div>
            <p className="eyebrow">{job.code} · Evidentiary photo drawer</p>
            <h2 className="wordmark text-xl">Site photo attachments ({photos.length})</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close photo drawer"
            className="inline-flex min-h-11 min-w-11 items-center justify-center border border-line-strong bg-elevated text-ink"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="border-b border-line bg-elevated px-4 py-3 space-y-2.5">
          <label className="block text-xs text-sage">
            Attachment label or plane note (optional)
            <input
              type="text"
              maxLength={180}
              value={defaultCaption}
              onChange={(e) => setDefaultCaption(e.target.value)}
              placeholder={`e.g. ${selectedPlane ? `Plane ${selectedPlane.toUpperCase()} hail chalk square` : "Ridge cap / chimney flashing"}`}
              className="mt-1 min-h-11 w-full border border-line-strong bg-paper px-3 text-sm text-ink"
            />
          </label>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => cameraInputRef.current?.click()}
              className="inline-flex min-h-11 items-center justify-center gap-2 bg-ink px-3 text-xs font-medium text-paper disabled:opacity-40"
            >
              <Camera className="size-4" aria-hidden />
              <span>{busy ? "Hashing..." : "Take site photo"}</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex min-h-11 items-center justify-center gap-2 border border-ink bg-paper px-3 text-xs font-medium text-ink disabled:opacity-40"
            >
              <ImagePlus className="size-4" aria-hidden />
              <span>{busy ? "Processing..." : "Upload from device"}</span>
            </button>
          </div>

          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => void handleFiles(e.target.files)}
          />
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => void handleFiles(e.target.files)}
          />

          <p className="text-xs text-sage">
            {sealed
              ? "Packet already sealed: new photos append directly as chained PHOTO records and refresh the Merkle root."
              : "Every photo is stamped with UTC timestamp, GNSS coordinates, and SHA-256 digest before entering the packet chain."}
          </p>
          {statusNote && <p className="stat text-xs text-verified">{statusNote}</p>}
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-3">
          {photos.length === 0 ? (
            <div className="border border-line px-3 py-6 text-center text-sm text-sage">
              No site photos attached to {job.code} yet. Capture with rear camera or upload an inspection image above.
            </div>
          ) : (
            <ul className="space-y-3">
              {photos.map((photo) => (
                <li key={photo.id} className="border border-line bg-paper p-2.5">
                  <div className="flex gap-3">
                    <img
                      src={photo.dataUrl}
                      alt={photo.caption || photo.filename}
                      className="h-20 w-24 shrink-0 border border-line object-cover"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="stat text-xs font-medium text-ink">
                          #{photo.seq} · {photo.source.toUpperCase()}
                        </span>
                        <span className="stat text-[11px] text-sage">
                          {new Date(photo.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
                        </span>
                      </div>
                      <p className="truncate text-xs text-sage">{photo.filename}</p>
                      <p className="stat flex items-center gap-1 text-[11px] text-teal">
                        <MapPin className="size-3 shrink-0" aria-hidden />
                        <span>
                          {photo.lat != null && photo.lon != null
                            ? `${photo.lat.toFixed(5)}, ${photo.lon.toFixed(5)}`
                            : "No GNSS fix for this photo"}
                        </span>
                      </p>
                      <p className="stat flex items-center gap-1 text-[11px] text-verified">
                        <ShieldCheck className="size-3 shrink-0" aria-hidden />
                        <span>SHA {photo.sha256.slice(0, 18)}…</span>
                      </p>
                    </div>
                  </div>
                  {!sealed && onAcceptFindings && (
                    <div className="mt-2">
                      <button
                        type="button"
                        disabled={!online || screens[photo.id]?.busy}
                        onClick={() => void screenPhoto(photo)}
                        className="inline-flex min-h-9 items-center gap-1.5 border border-line-strong bg-elevated px-2.5 text-xs text-ink disabled:opacity-40"
                      >
                        <ScanSearch className="size-3.5" aria-hidden />
                        {screens[photo.id]?.busy ? "Screening…" : "Screen for hail / wind damage"}
                      </button>
                      {screens[photo.id] && !screens[photo.id]!.busy && (
                        <div className="mt-2 border border-line p-2">
                          {screens[photo.id]!.error ? (
                            <p className="text-xs text-oxblood">{screens[photo.id]!.error}</p>
                          ) : (
                            <>
                              <div className="relative">
                                <img src={photo.dataUrl} alt={`Photo ${photo.seq} with suggested damage marks`} className="w-full border border-line" />
                                {screens[photo.id]!.detections.map((d, i) => (
                                  <div
                                    key={d.id}
                                    className={`absolute border-2 ${
                                      screens[photo.id]!.decided[d.id] === "rejected"
                                        ? "border-sage/40"
                                        : screens[photo.id]!.decided[d.id] === "accepted"
                                          ? "border-verified"
                                          : "border-oxblood"
                                    }`}
                                    style={{
                                      left: `${d.box.x0 * 100}%`,
                                      top: `${d.box.y0 * 100}%`,
                                      width: `${(d.box.x1 - d.box.x0) * 100}%`,
                                      height: `${(d.box.y1 - d.box.y0) * 100}%`,
                                    }}
                                  >
                                    <span className="absolute -top-4 left-0 bg-ink px-1 text-[10px] text-paper">{i + 1}</span>
                                  </div>
                                ))}
                              </div>
                              {screens[photo.id]!.detections.length === 0 ? (
                                <p className="mt-1 text-xs text-sage">
                                  No marks suggested by {screens[photo.id]!.models.join(", ") || "the models"}. That does not rule damage out.
                                </p>
                              ) : (
                                <ul className="mt-1 space-y-1">
                                  {screens[photo.id]!.detections.map((d, i) => (
                                    <li key={d.id} className="flex items-center justify-between gap-2 text-xs">
                                      <span>
                                        {i + 1}. {d.className} · {Math.round(d.confidence * 100)}% · <span className="text-sage">{d.modelId}</span>
                                      </span>
                                      {screens[photo.id]!.decided[d.id] ? (
                                        <span className={screens[photo.id]!.decided[d.id] === "accepted" ? "text-verified" : "text-sage"}>
                                          {screens[photo.id]!.decided[d.id]}
                                        </span>
                                      ) : (
                                        <span className="flex gap-1">
                                          <button
                                            type="button"
                                            onClick={() => decide(photo, d, "accepted")}
                                            className="inline-flex min-h-8 items-center gap-1 border border-verified px-2 text-verified"
                                          >
                                            <Check className="size-3" aria-hidden /> Confirm
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => decide(photo, d, "rejected")}
                                            className="min-h-8 border border-line-strong px-2 text-sage"
                                          >
                                            Reject
                                          </button>
                                        </span>
                                      )}
                                    </li>
                                  ))}
                                </ul>
                              )}
                              <p className="mt-1 text-[10px] text-sage">
                                Suggestions only. Confirm a mark only after checking it on the roof; confirmed marks become findings.
                              </p>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                  <div className="mt-2 flex items-center gap-2">
                    <input
                      type="text"
                      maxLength={240}
                      value={photo.caption}
                      disabled={sealed}
                      onChange={(e) => onUpdateCaption(photo.id, e.target.value)}
                      aria-label={`Caption for photo ${photo.seq}`}
                      className="min-h-9 flex-1 border border-line bg-elevated px-2 text-xs text-ink disabled:opacity-70"
                    />
                    {!sealed && (
                      <button
                        type="button"
                        onClick={() => onRemovePhoto(photo.id)}
                        aria-label={`Remove photo ${photo.seq}`}
                        className="inline-flex min-h-9 min-w-9 items-center justify-center border border-oxblood text-oxblood"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
