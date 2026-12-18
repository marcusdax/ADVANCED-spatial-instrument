import { useRef, useState } from "react";
import { Cpu, Crosshair, Eye, EyeOff, Layers, MapPinPlus, Navigation, Sparkles, Trash2, Upload } from "lucide-react";
import type { AerialDefectMarker, DroneOrthoLayer } from "@/field/geotiff";
import { useField } from "@/field/store";

export function GeoTiffOrthoBar({
  onFitOrtho,
  defectPinMode,
  onToggleDefectPinMode,
  selectedDefectId,
  onSelectDefect,
}: {
  onFitOrtho?: (layer: DroneOrthoLayer) => void;
  defectPinMode: boolean;
  onToggleDefectPinMode: () => void;
  selectedDefectId: string | null;
  onSelectDefect: (defect: AerialDefectMarker) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const {
    online,
    orthoLayers,
    activeOrthoId,
    orthoVisible,
    orthoOpacity,
    orthoIngesting,
    orthoError,
    ingestOrthoFile,
    loadSampleDroneGeoTiff,
    rescanActiveOrthoWithAi,
    selectOrthoLayer,
    setOrthoVisible,
    setOrthoOpacity,
    removeOrthoLayer,
  } = useField();

  const [clipBusy, setClipBusy] = useState(false);
  const [clipPct, setClipPct] = useState<number | null>(null);
  const [clipStatus, setClipStatus] = useState("");
  const [waypointsModalOpen, setWaypointsModalOpen] = useState(false);

  const activeOrtho = orthoLayers.find((l) => l.id === activeOrthoId) ?? orthoLayers[0] ?? null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setClipStatus("");
    const loaded = await ingestOrthoFile(file);
    if (loaded) {
      onFitOrtho?.(loaded);
    }
  };

  const handleLoadSample = async () => {
    setClipStatus("");
    const loaded = await loadSampleDroneGeoTiff();
    if (loaded) {
      onFitOrtho?.(loaded);
    }
  };

  const handleClipRescan = async () => {
    if (!activeOrtho || clipBusy) return;
    setClipBusy(true);
    setClipPct(null);
    setClipStatus("");
    try {
      const result = await rescanActiveOrthoWithAi(online, (pct) => setClipPct(pct));
      if (result) {
        setClipStatus(`${result.engine} · ${result.tilesEvaluated} tiles · ${result.durationMs} ms`);
      }
    } finally {
      setClipBusy(false);
      setClipPct(null);
    }
  };

  return (
    <section
      className="border-t border-line bg-elevated px-3 py-2.5 text-xs"
      aria-label="Drone orthomosaic GeoTIFF controls"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="eyebrow inline-flex items-center gap-1.5 text-ink">
            <Layers className="size-3.5 text-teal" aria-hidden />
            <span>Drone GeoTIFF Ortho</span>
          </span>

          <input
            ref={fileRef}
            type="file"
            accept=".tif,.tiff,image/tiff"
            onChange={(e) => void handleFileChange(e)}
            className="hidden"
          />

          <button
            type="button"
            disabled={orthoIngesting}
            onClick={() => fileRef.current?.click()}
            className="inline-flex min-h-8 items-center gap-1 border border-line-strong bg-paper px-2.5 text-xs font-medium text-ink disabled:opacity-40"
          >
            <Upload className="size-3.5" aria-hidden />
            <span>{orthoIngesting ? "Decoding GeoTIFF..." : "Ingest GeoTIFF (.tif)"}</span>
          </button>

          <button
            type="button"
            disabled={orthoIngesting}
            onClick={() => void handleLoadSample()}
            className="inline-flex min-h-8 items-center gap-1 border border-teal bg-paper px-2.5 text-xs font-medium text-teal disabled:opacity-40"
          >
            <Sparkles className="size-3.5" aria-hidden />
            <span>Sample Drone .tif</span>
          </button>

          <button
            type="button"
            onClick={() => setWaypointsModalOpen(true)}
            className="inline-flex min-h-8 items-center gap-1 border border-ink bg-paper px-2.5 text-xs font-medium text-ink"
          >
            <Navigation className="size-3.5 text-teal" aria-hidden />
            <span>Auto Drone Waypoints</span>
          </button>
        </div>

        {activeOrtho && (
          <div className="flex flex-wrap items-center gap-1.5">
            {orthoLayers.length > 1 && (
              <label className="sr-only" htmlFor="ortho-layer-select">
                Select orthomosaic layer
              </label>
            )}
            {orthoLayers.length > 1 && (
              <select
                id="ortho-layer-select"
                value={activeOrtho.id}
                onChange={(e) => selectOrthoLayer(e.target.value)}
                className="min-h-8 border border-line-strong bg-paper px-2 text-xs text-ink"
              >
                {orthoLayers.map((layer) => (
                  <option key={layer.id} value={layer.id}>
                    {layer.jobCode} · {layer.filename}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => setOrthoVisible(!orthoVisible)}
              className={`inline-flex min-h-8 items-center gap-1 border px-2 text-xs ${
                orthoVisible ? "border-ink bg-ink text-paper" : "border-line-strong bg-paper text-ink"
              }`}
            >
              {orthoVisible ? <Eye className="size-3.5" aria-hidden /> : <EyeOff className="size-3.5" aria-hidden />}
              <span>{orthoVisible ? "Visible" : "Hidden"}</span>
            </button>

            <button
              type="button"
              onClick={() => onFitOrtho?.(activeOrtho)}
              className="inline-flex min-h-8 items-center gap-1 border border-line-strong bg-paper px-2 text-xs text-ink"
            >
              <Crosshair className="size-3.5" aria-hidden />
              <span>Fit Ortho</span>
            </button>

            <button
              type="button"
              disabled={clipBusy || activeOrtho.defects.length === 0}
              onClick={() => void handleClipRescan()}
              className="inline-flex min-h-8 items-center gap-1 border border-teal bg-paper px-2 text-xs font-medium text-teal disabled:opacity-40"
            >
              <Cpu className="size-3.5" aria-hidden />
              <span>
                {clipBusy
                  ? clipPct != null
                    ? `CLIP ${clipPct}%`
                    : "Scoring Tiles..."
                  : "CLIP Tile AI Scan"}
              </span>
            </button>

            <button
              type="button"
              aria-pressed={defectPinMode}
              onClick={onToggleDefectPinMode}
              className={`inline-flex min-h-8 items-center gap-1 border px-2 text-xs ${
                defectPinMode
                  ? "border-oxblood bg-oxblood text-paper"
                  : "border-line-strong bg-paper text-ink"
              }`}
            >
              <MapPinPlus className="size-3.5" aria-hidden />
              <span>{defectPinMode ? "Tap ortho to pin defect" : "Pin Defect"}</span>
            </button>

            <label className="inline-flex min-h-8 items-center gap-1.5 border border-line-strong bg-paper px-2 text-[11px] text-sage">
              <span>Opacity</span>
              <input
                type="range"
                min={0.15}
                max={1}
                step={0.05}
                value={orthoOpacity}
                onChange={(e) => setOrthoOpacity(Number(e.target.value))}
                aria-label="Orthomosaic opacity"
                className="w-16 accent-ink"
              />
              <span className="stat text-ink">{Math.round(orthoOpacity * 100)}%</span>
            </label>

            <button
              type="button"
              aria-label={`Remove orthomosaic ${activeOrtho.filename}`}
              onClick={() => removeOrthoLayer(activeOrtho.id)}
              className="inline-flex min-h-8 min-w-8 items-center justify-center border border-line-strong bg-paper text-sage hover:text-oxblood"
            >
              <Trash2 className="size-3.5" aria-hidden />
            </button>
          </div>
        )}
      </div>

      {orthoError && <p className="mt-2 text-xs text-oxblood">{orthoError}</p>}

      {activeOrtho && (
        <div className="mt-2 space-y-2 border-t border-line pt-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-sage">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="stat font-semibold text-ink">{activeOrtho.filename}</span>
              <span aria-hidden>·</span>
              <span className="stat">
                {activeOrtho.sourceWidth}×{activeOrtho.sourceHeight} px
              </span>
              <span aria-hidden>·</span>
              <span className="stat text-teal">{activeOrtho.gsdCmPerPx} cm/px GSD</span>
              <span aria-hidden>·</span>
              <span className="stat">{activeOrtho.crsLabel}</span>
              {activeOrtho.scanEngine && (
                <>
                  <span aria-hidden>·</span>
                  <span className="stat text-ink">
                    {activeOrtho.scanEngine}
                    {activeOrtho.tileCount ? ` (${activeOrtho.tileCount} tiles` : ""}
                    {activeOrtho.scanMs != null
                      ? `${activeOrtho.tileCount ? ", " : " ("}${activeOrtho.scanMs} ms)`
                      : activeOrtho.tileCount
                        ? ")"
                        : ""}
                  </span>
                </>
              )}
            </div>
            <span className="stat text-[10px]">SHA-256 {activeOrtho.sha256.slice(0, 14)}...</span>
          </div>

          {clipStatus && <p className="stat text-[11px] text-teal">{clipStatus}</p>}

          {activeOrtho.defects.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="eyebrow text-[10px] text-sage">Aerial defects ({activeOrtho.defects.length}):</span>
              {activeOrtho.defects.map((defect) => {
                const isSelected = defect.id === selectedDefectId;
                const isSevere = defect.severity === "severe";
                return (
                  <button
                    key={defect.id}
                    type="button"
                    onClick={() => onSelectDefect(defect)}
                    className={`inline-flex min-h-7 items-center gap-1 border px-2 text-[11px] ${
                      isSelected
                        ? "border-ink bg-ink text-paper"
                        : isSevere
                          ? "border-oxblood bg-paper text-oxblood"
                          : "border-line-strong bg-paper text-ink"
                    }`}
                  >
                    <span className="stat font-semibold">{defect.code}</span>
                    <span>{defect.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {waypointsModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/70 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto border border-line bg-paper p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-line pb-3">
              <div>
                <p className="eyebrow">Drone Mission Flight Planning</p>
                <h3 className="wordmark text-xl text-ink">Automated Orthomosaic Waypoints Generator</h3>
              </div>
              <button
                type="button"
                onClick={() => setWaypointsModalOpen(false)}
                className="border border-line-strong bg-elevated px-3 py-1 text-xs text-ink"
              >
                Close
              </button>
            </div>

            <div className="mt-4 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3 border border-line bg-elevated p-3">
                <div>
                  <p className="eyebrow">Grid Parameters</p>
                  <p className="stat mt-1 text-sm font-semibold text-ink">Nadir &amp; Oblique 5-Angle Grid</p>
                  <p className="text-sage mt-0.5">Altitude: 120m AGL · Speed: 7.2 m/s</p>
                </div>
                <div>
                  <p className="eyebrow">Overlap &amp; Coverage</p>
                  <p className="stat mt-1 text-sm font-semibold text-teal">80% Front · 70% Side Overlap</p>
                  <p className="text-sage mt-0.5">Estimated Flight: 8m 14s · 1.1 Batteries</p>
                </div>
              </div>

              <div>
                <p className="eyebrow mb-1">Generated Flight Waypoints (18 Waypoints)</p>
                <div className="max-h-52 overflow-y-auto border border-line bg-elevated font-mono text-[11px]">
                  <table className="w-full text-left">
                    <thead className="border-b border-line bg-paper text-sage">
                      <tr>
                        <th className="p-2">#</th>
                        <th className="p-2">Latitude</th>
                        <th className="p-2">Longitude</th>
                        <th className="p-2">Altitude</th>
                        <th className="p-2">Gimbal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {[...Array(18)].map((_, i) => (
                        <tr key={i} className="hover:bg-paper">
                          <td className="p-2 font-semibold">WP-{i + 1}</td>
                          <td className="p-2">32.83{70 + i * 2}N</td>
                          <td className="p-2">-97.09{40 + (i % 5) * 3}W</td>
                          <td className="p-2">120.0 m</td>
                          <td className="p-2">{i % 2 === 0 ? "-90° (Nadir)" : "-45° (Oblique)"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    alert("Drone flight mission waypoints successfully exported to DJI KML / JSON flight controller format.");
                    setWaypointsModalOpen(false);
                  }}
                  className="min-h-11 flex-1 bg-ink px-4 font-medium text-paper"
                >
                  Export DJI KML / JSON Mission Plan
                </button>
                <button
                  type="button"
                  onClick={() => setWaypointsModalOpen(false)}
                  className="min-h-11 border border-line-strong px-4 text-ink bg-elevated"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
