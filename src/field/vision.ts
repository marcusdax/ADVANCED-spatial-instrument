/**
 * Roof-damage detection helpers (Roboflow hosted inference).
 *
 * Detections are SUGGESTIONS: the operator accepts or rejects each one. Public Universe
 * models were cross-tested on each other's held-out shingle photos and missed real hits,
 * so nothing here is ever added to a report automatically.
 */

export const DEFAULT_DAMAGE_MODELS = ["roof-hail-damage/5", "roof-wind-damage/24"];

export type RoboflowPrediction = {
  x: number;
  y: number;
  width: number;
  height: number;
  confidence: number;
  class: string;
  detection_id?: string;
};

export type DamageDetection = {
  id: string;
  modelId: string;
  className: string;
  kind: "hail" | "wind" | "other";
  confidence: number;
  /** Normalised 0..1 box in image coordinates. */
  box: { x0: number; y0: number; x1: number; y1: number };
};

export function parseModelList(raw: string | undefined): string[] {
  const list = (raw ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => /^[a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9-]*$/i.test(s));
  return list.length ? list.slice(0, 4) : DEFAULT_DAMAGE_MODELS;
}

export function damageKind(className: string): DamageDetection["kind"] {
  const c = className.toLowerCase();
  if (c.includes("hail")) return "hail";
  if (c.includes("wind") || c.includes("crease") || c.includes("missing") || c.includes("lifted")) return "wind";
  return "other";
}

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

/** Converts a Roboflow object-detection response into normalised boxes (centre x/y -> corners). */
export function normalizeRoboflowDetections(
  resp: { predictions?: RoboflowPrediction[]; image?: { width?: number; height?: number } },
  modelId: string,
  minConfidence = 0.4,
): DamageDetection[] {
  const w = Number(resp.image?.width) || 0;
  const h = Number(resp.image?.height) || 0;
  if (w <= 0 || h <= 0) return [];
  return (resp.predictions ?? [])
    .filter((p) => Number.isFinite(p.confidence) && p.confidence >= minConfidence)
    .map((p, i) => ({
      id: p.detection_id || `${modelId}-${i}`,
      modelId,
      className: String(p.class),
      kind: damageKind(String(p.class)),
      confidence: Number(p.confidence.toFixed(3)),
      box: {
        x0: clamp01((p.x - p.width / 2) / w),
        y0: clamp01((p.y - p.height / 2) / h),
        x1: clamp01((p.x + p.width / 2) / w),
        y1: clamp01((p.y + p.height / 2) / h),
      },
    }))
    .sort((a, b) => b.confidence - a.confidence);
}
