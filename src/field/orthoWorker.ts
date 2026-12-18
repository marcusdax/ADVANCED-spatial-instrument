export type OrthoTileBounds = {
  north: number;
  south: number;
  east: number;
  west: number;
};

export type WorkerTileCandidate = {
  u: number;
  v: number;
  lat: number;
  lon: number;
  contrast: number;
  warmBias: number;
  coolMoisture: number;
  darkHail: number;
  score: number;
  tileIndex: number;
};

export type WorkerScanRequest = {
  id: string;
  rgbaBuffer: ArrayBuffer;
  width: number;
  height: number;
  bounds: OrthoTileBounds;
  pitchRise: number;
};

export type WorkerScanResponse = {
  id: string;
  candidates: WorkerTileCandidate[];
  tileCount: number;
  durationMs: number;
};

function uvToLatLonWorker(u: number, v: number, bounds: OrthoTileBounds): { lat: number; lon: number } {
  return {
    lon: Number((bounds.west + u * (bounds.east - bounds.west)).toFixed(6)),
    lat: Number((bounds.north - v * (bounds.north - bounds.south)).toFixed(6)),
  };
}

/**
 * Overlapping 16x12 tile-grid scanner that computes spectral moisture, exposed felt,
 * and hail-bruise contrast descriptors across orthomosaic tiles with NMS deduplication.
 */
export function scanRgbaTileGrid(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  bounds: OrthoTileBounds,
): { candidates: WorkerTileCandidate[]; tileCount: number; durationMs: number } {
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const cols = 16;
  const rows = 12;
  const cellStats: Array<WorkerTileCandidate & { opacityFrac: number }> = [];
  let tileCount = 0;

  for (let gy = 1; gy < rows - 1; gy += 1) {
    for (let gx = 1; gx < cols - 1; gx += 1) {
      // 15% tile overlap across neighbors to avoid splitting defects on tile seams
      const x0 = Math.max(0, Math.floor(((gx - 0.15) / cols) * width));
      const x1 = Math.min(width, Math.floor(((gx + 1.15) / cols) * width));
      const y0 = Math.max(0, Math.floor(((gy - 0.15) / rows) * height));
      const y1 = Math.min(height, Math.floor(((gy + 1.15) / rows) * height));
      tileCount += 1;

      let count = 0;
      let opaque = 0;
      let sumLum = 0;
      let sumLumSq = 0;
      let warmCount = 0;
      let coolMoistureCount = 0;
      let darkHailCount = 0;

      for (let py = y0; py < y1; py += 1) {
        for (let px = x0; px < x1; px += 1) {
          const idx = (py * width + px) * 4;
          const r = rgba[idx] ?? 0;
          const g = rgba[idx + 1] ?? 0;
          const b = rgba[idx + 2] ?? 0;
          const a = rgba[idx + 3] ?? 0;
          count += 1;
          if (a < 32) continue;
          opaque += 1;
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          sumLum += lum;
          sumLumSq += lum * lum;
          if (r - b > 36 && r > 125) warmCount += 1;
          if (b - r > 18 && lum < 140) coolMoistureCount += 1;
          if (lum < 56 && Math.abs(r - b) < 16) darkHailCount += 1;
        }
      }

      if (opaque < 4) continue;
      const mean = sumLum / opaque;
      const variance = Math.max(0, sumLumSq / opaque - mean * mean);
      const contrast = Math.sqrt(variance);
      const u = (gx + 0.5) / cols;
      const v = (gy + 0.5) / rows;
      const warmBias = warmCount / opaque;
      const coolMoisture = coolMoistureCount / opaque;
      const darkHail = darkHailCount / opaque;
      const opacityFrac = opaque / Math.max(1, count);

      if (opacityFrac > 0.65 && u >= 0.25 && u <= 0.75 && v >= 0.24 && v <= 0.7) {
        const pos = uvToLatLonWorker(u, v, bounds);
        cellStats.push({
          u,
          v,
          lat: pos.lat,
          lon: pos.lon,
          contrast,
          warmBias,
          coolMoisture,
          darkHail,
          opacityFrac,
          tileIndex: tileCount,
          score: contrast * 0.65 + warmBias * 55 + coolMoisture * 52 + darkHail * 48,
        });
      }
    }
  }

  cellStats.sort((a, b) => b.score - a.score);
  const selected: WorkerTileCandidate[] = [];
  for (const cand of cellStats) {
    if (selected.length >= 4) break;
    const tooClose = selected.some((s) => Math.hypot(s.u - cand.u, s.v - cand.v) < 0.14);
    if (!tooClose) {
      const { opacityFrac: _omit, ...rest } = cand;
      selected.push(rest);
    }
  }

  const t1 = typeof performance !== "undefined" ? performance.now() : Date.now();
  return {
    candidates: selected,
    tileCount,
    durationMs: Math.max(1, Math.round(t1 - t0)),
  };
}

// Web Worker message handler (only binds inside DedicatedWorkerGlobalScope)
const workerScope = typeof self !== "undefined" && typeof window === "undefined" ? (self as unknown as {
  onmessage: ((ev: MessageEvent<WorkerScanRequest>) => void) | null;
  postMessage: (msg: WorkerScanResponse) => void;
}) : null;

if (workerScope) {
  workerScope.onmessage = (ev: MessageEvent<WorkerScanRequest>) => {
    const { id, rgbaBuffer, width, height, bounds } = ev.data;
    const rgba = new Uint8ClampedArray(rgbaBuffer);
    const result = scanRgbaTileGrid(rgba, width, height, bounds);
    workerScope.postMessage({
      id,
      ...result,
    });
  };
}
