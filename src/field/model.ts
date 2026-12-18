export type HeadId = "structnet" | "obb" | "obm" | "sam2" | "ocr" | "gsplat";
export type DelegateId = "nnapi" | "dsp" | "gpu" | "cpu";
export type ViewId = "ground" | "survey" | "vault" | "atlas" | "brief";
export type StageViewMode = "iso" | "plan" | "profile" | "extrusion" | "orbit";

export type PlaneDef = {
  id: string;
  name: string;
  kind: "slope" | "hip" | "deck" | "gable";
  lockAt: number;
  ambiguous: boolean;
  areaSqFt: number;
};

export type FindingDef = {
  id: string;
  planeId: string;
  label: string;
  detail: string;
  showAt: number;
  confidence: number;
  u: number;
  v: number;
};

export type CaptureThumb = {
  seq: number;
  at: string;
  mode: "camera" | "plate";
  dataUrl: string;
  hashPrefix: string;
  pitchDeg: number | null;
  bearingDeg: number | null;
  lat: number | null;
  lon: number | null;
};

export type SitePhoto = {
  id: string;
  seq: number;
  at: string;
  source: "camera" | "plate" | "upload";
  filename: string;
  caption: string;
  dataUrl: string;
  sha256: string;
  pitchDeg: number | null;
  bearingDeg: number | null;
  lat: number | null;
  lon: number | null;
  planeId: string | null;
};

export type VoiceFinding = {
  id: string;
  planeId: string;
  label: string;
  detail: string;
  severity: "minor" | "moderate" | "severe";
  category: string;
  confidence: number;
  transcript: string;
  capturedAt: string;
  u: number;
  v: number;
};

export type PropertySystemKind = "roof" | "facade" | "hvac_mep" | "site_drainage" | "foundation";

export type PropertySystemAssessment = {
  id: string;
  kind: PropertySystemKind;
  label: string;
  conditionScore: number;
  remainingUsefulLifeYrs: number;
  replacementCostUsd: number;
  /** How the score was produced. Rule-of-thumb scores are estimates, not inspections. */
  basis: "rule-of-thumb estimate";
};

export type DriftBaseline = {
  baselineId: string;
  lockedAt: string;
  source: "carrier_scope" | "listing_url" | "prior_inspection" | "blueprint";
  claimedAreaSqFt: number;
  claimedMaterial: string;
  measuredAreaSqFt: number;
  areaDeltaPct: number;
  materialMismatch: boolean;
};

export type ExtractedDocType =
  | "shingle_wrapper"
  | "permit"
  | "insurance_dec"
  | "bol_manifest"
  | "warranty";

export type ExtractedDocument = {
  id: string;
  docType: ExtractedDocType;
  filename: string;
  rawText: string;
  structuredFields: Record<string, string | number>;
  confidence: number;
  sha256: string;
  sourceEngine: "gemini_vision" | "masternex_qwen_vl" | "tesseract_offline" | "offline_ocr_heuristic";
  extractedAt: string;
};

export type Job = {
  id: string;
  code: string;
  family: string;
  address: string;
  place: string;
  lat: number;
  lon: number;
  pay: number;
  distanceMi: number;
  roofClass: string;
  pitchLabel: string;
  pitchRise: number;
  waste: number;
  material: string;
  bundlesPerSquare: number;
  ridgeLf: number;
  hipLf: number;
  eaveLf: number;
  overhangFt: number;
  storyFt: number;
  needsMerge: boolean;
  frameTarget: number;
  misread: string;
  truthLabel: string;
  planes: PlaneDef[];
  findings: FindingDef[];
  footprint: { w: number; d: number };
  ridgeInset: number;
  storm: string;
  map: { x: number; y: number };
  structure: string;
  hazards?: string[];
  isCustom?: boolean;
  /**
   * How the job's coordinates were obtained. "unplaced" means the pin came from the offline
   * schematic map and is not a real-world location until a GNSS fix or geocode replaces it.
   */
  locationSource?: "map" | "gnss" | "geocoded" | "unplaced";
};

/**
 * Where a job's roof geometry comes from.
 * - demo: built-in sample book (FW-1841 etc.), illustrative only.
 * - estimated: a field-intake job whose footprint is a placeholder until measured.
 * - field-measured: operator entered a measured footprint for this walk.
 */
export type GeometrySource = "demo" | "estimated" | "open-data" | "field-measured";

export function geometrySource(job: Job, walk: Walk): GeometrySource {
  if (walk.measuredFootprint && walk.measuredFootprint.w > 0 && walk.measuredFootprint.d > 0) {
    return walk.footprintSource === "osm" ? "open-data" : "field-measured";
  }
  return job.isCustom ? "estimated" : "demo";
}

/** Plan area the takeoff should scale to: polygon area for open-data footprints, w x d for taped ones. */
export function footprintPlanArea(walk: Walk): number | null {
  const mf = walk.measuredFootprint;
  if (!mf || mf.w <= 0 || mf.d <= 0) return null;
  if (walk.footprintSource === "osm" && walk.footprintPlanAreaSqFt && walk.footprintPlanAreaSqFt > 0) return walk.footprintPlanAreaSqFt;
  return mf.w * mf.d;
}

export const GEOMETRY_SOURCE_LABEL: Record<GeometrySource, string> = {
  demo: "Demo sample — illustrative, not a field record",
  estimated: "Estimated placeholder — not measured",
  "open-data": "OpenStreetMap footprint — verify on site",
  "field-measured": "Field-measured footprint",
};

/** Material label as it should be shown or reported: never an invented label. */
export function materialLabel(job: Job, walk: Walk): string {
  if (walk.ocrConfirmed && job.truthLabel.trim()) return job.truthLabel;
  return job.misread.trim() ? `${job.misread} (unconfirmed)` : "No label confirmed";
}

export type PropertyAsset = Job & {
  apn?: string;
  propertyType: "residential" | "commercial" | "industrial" | "multifamily";
  yearBuilt?: number;
  systems: PropertySystemAssessment[];
};

export type DepthReliefAnalysis = {
  id: string;
  analyzedAt: string;
  engine: string;
  reliefScore: number;
  sagIndexPct: number;
  pondingRisk: "none" | "low" | "moderate" | "high";
  summary: string;
  photoSeq: number | null;
};

export type Walk = {
  frames: number;
  merged: boolean;
  ocrConfirmed: boolean;
  scaleFt: number | null;
  sam: { planeId: string; u: number; v: number }[];
  plumb: number;
  pitchMeasuredDeg?: number | null;
  compassBearingDeg?: number | null;
  fieldNotes?: string;
  captures?: CaptureThumb[];
  photos?: SitePhoto[];
  voiceFindings?: VoiceFinding[];
  extractedDocs?: ExtractedDocument[];
  driftBaseline?: DriftBaseline | null;
  depthRelief?: DepthReliefAnalysis | null;
  /** Operator-measured roof footprint (ft). Replaces the placeholder footprint in takeoff. */
  measuredFootprint?: { w: number; d: number } | null;
  /** tape = operator measured; osm = OpenStreetMap building polygon (ODbL). */
  footprintSource?: "tape" | "osm" | null;
  footprintPlanAreaSqFt?: number | null;
  osmFootprint?: { osmId: number; osmUrl: string; attribution: string; bearingDeg: number; perimeterFt: number } | null;
  /** Storm verification pulled from NOAA SPC for a date of loss. */
  stormCheck?: StormCheck | null;
  propertyMeta?: {
    apn?: string;
    propertyType?: PropertyAsset["propertyType"];
    yearBuilt?: number;
  };
};

export type StormCheck = {
  date: string;
  radiusMi: number;
  checkedAt: string;
  hailCount: number;
  windCount: number;
  tornadoCount: number;
  maxHailInches: number | null;
  maxWindMph: number | null;
  nearestMi: number | null;
  nearestLabel: string | null;
  complete: boolean;
  source: string;
};

export function stormCheckLine(c: StormCheck): string {
  const parts: string[] = [];
  if (c.hailCount) parts.push(`${c.hailCount} hail (max ${c.maxHailInches?.toFixed(2) ?? "?"} in)`);
  if (c.windCount) parts.push(`${c.windCount} wind${c.maxWindMph ? ` (max ${c.maxWindMph} mph)` : ""}`);
  if (c.tornadoCount) parts.push(`${c.tornadoCount} tornado`);
  const body = parts.length ? parts.join(", ") : "No reports";
  const near = c.nearestMi != null ? `; nearest ${c.nearestMi} mi${c.nearestLabel ? ` (${c.nearestLabel})` : ""}` : "";
  return `${body} within ${c.radiusMi} mi on ${c.date}${near}. NOAA SPC preliminary reports${c.complete ? "" : ", partial fetch"}.`;
}

/** Storm text for reports: NOAA check when run, else the job's note. */
export function stormNote(job: Job, walk: Walk): string {
  return walk.stormCheck ? stormCheckLine(walk.stormCheck) : job.storm;
}

export type Fix = {
  mode: "none" | "gnss" | "manual";
  lat?: number;
  lon?: number;
  accuracyM?: number;
};

export type LivePlane = PlaneDef & {
  locked: boolean;
  confidence: number;
  visible: boolean;
};

export type LiveFinding = FindingDef & { confidence: number; visible: boolean };

export type Takeoff = {
  calibrated: boolean;
  ratio: number;
  areaSqFt: number;
  squares: number;
  orderSquares: number;
  waste: number;
  bundles: number | null;
  ridgeLf: number;
  hipLf: number;
  eaveLf: number;
  pitchDeg: number;
  pitchLabel: string;
  material: string;
  geometry: GeometrySource;
};

export type Rig = {
  inferMs: number;
  thermal: number;
  captureFps: number;
  inferEvery: number;
  dropped: number;
  queue: number;
  normalConsistency: number;
  blur: number;
};

export type OutboxItem = {
  id: string;
  kind: "seal" | "atlas";
  jobCode: string;
  createdAt: string;
  bytes: number;
  status: "queued" | "synced";
  summary: string;
};

export const HEADS: { id: HeadId; short: string; name: string; cite: string; ms: number; heat: number }[] = [
  { id: "structnet", short: "Planes", name: "RoofStructNet", cite: "Wang et al., Expert Systems with Applications, 2026", ms: 34, heat: 1 },
  { id: "obb", short: "Edges", name: "YOLOv8-OBB", cite: "Mei, Bulatov, Iwaszczuk, VISAPP 2025", ms: 22, heat: 0.86 },
  { id: "obm", short: "Footprint", name: "OBMv2", cite: "Li et al., Hugging Face papers 2408.08645", ms: 29, heat: 0.94 },
  { id: "sam2", short: "Prompt", name: "SAM 2", cite: "APERTURE adapter · facebookresearch/sam2", ms: 48, heat: 1.18 },
  { id: "ocr", short: "Stamp", name: "PaddleOCR", cite: "APERTURE adapter · PaddleOCR", ms: 16, heat: 0.62 },
  { id: "gsplat", short: "Splats", name: "LiDAR-assist 3DGS", cite: "npj Heritage Science, 18 Nov 2026", ms: 61, heat: 1.32 },
];

export const DELEGATES: { id: DelegateId; label: string; cost: number; thermal: number; note: string }[] = [
  { id: "dsp", label: "DSP", cost: 0.58, thermal: 0.28, note: "Hexagon-class. Lowest heat." },
  { id: "nnapi", label: "NNAPI", cost: 0.52, thermal: 0.36, note: "Vendor NPU. Fastest seal path." },
  { id: "gpu", label: "GPU", cost: 0.74, thermal: 0.51, note: "OpenGL ES / Vulkan compute." },
  { id: "cpu", label: "CPU", cost: 1.65, thermal: 0.73, note: "XNNPACK fallback. Widens stride." },
];

export const STORM_SWATHS: {
  id: string;
  label: string;
  severity: string;
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  rot: number;
}[] = [
  { id: "ew14-core", label: "Demo swath EW-14 Core · illustrative", severity: "severe", cx: 0.36, cy: 0.43, rx: 0.22, ry: 0.14, rot: -0.35 },
  { id: "ew14-outer", label: "Demo swath EW-14 · illustrative", severity: "moderate", cx: 0.52, cy: 0.5, rx: 0.44, ry: 0.28, rot: -0.3 },
];

export const JOBS: Job[] = [
  {
    id: "fw-1841",
    code: "FW-1841",
    family: "Hail sweep",
    address: "1200 W Euless Blvd",
    place: "Euless, Texas",
    lat: 32.8371,
    lon: -97.0942,
    pay: 186,
    distanceMi: 1.4,
    roofClass: "Hip · architectural asphalt",
    pitchLabel: "6:12",
    pitchRise: 6,
    waste: 0.12,
    material: "Architectural asphalt",
    bundlesPerSquare: 3,
    ridgeLf: 22,
    hipLf: 48,
    eaveLf: 132,
    overhangFt: 1.25,
    storyFt: 9.6,
    needsMerge: true,
    frameTarget: 7,
    misread: "GAF Timberline HD2",
    truthLabel: "GAF Timberline HDZ",
    footprint: { w: 42, d: 28 },
    ridgeInset: 12,
    storm: "Demo cell EW-14 · 1.25 in hail · sample book, not a live NWS product",
    map: { x: 0.34, y: 0.42 },
    structure: "Eave fascia sight. No wall crack called.",
    hazards: ["East corner service drop clearance", "Chimney flashing step-up"],
    planes: [
      { id: "n", name: "North slope", kind: "slope", lockAt: 2, ambiguous: false, areaSqFt: 548 },
      { id: "s", name: "South slope", kind: "slope", lockAt: 3, ambiguous: false, areaSqFt: 548 },
      { id: "e", name: "East hip", kind: "hip", lockAt: 4, ambiguous: false, areaSqFt: 142 },
      { id: "w", name: "West hip", kind: "hip", lockAt: 5, ambiguous: false, areaSqFt: 138 },
      { id: "ghost", name: "False valley", kind: "hip", lockAt: 4, ambiguous: true, areaSqFt: 0 },
    ],
    findings: [
      {
        id: "f1",
        planeId: "n",
        label: "Hail bruise field",
        detail: "Granule loss, consistent strike density. Not a substitute for a test square.",
        showAt: 3,
        confidence: 0.86,
        u: 0.46,
        v: 0.42,
      },
      {
        id: "f2",
        planeId: "w",
        label: "Lifted step flashing",
        detail: "West hip against the chimney chase. Wind or impact, not settled.",
        showAt: 5,
        confidence: 0.71,
        u: 0.62,
        v: 0.48,
      },
    ],
  },
  {
    id: "fw-1842",
    code: "FW-1842",
    family: "Low-slope survey",
    address: "1100 W Airport Fwy",
    place: "Euless, Texas",
    lat: 32.8294,
    lon: -97.1018,
    pay: 164,
    distanceMi: 2.1,
    roofClass: "Low slope · TPO",
    pitchLabel: "1/4:12",
    pitchRise: 0.25,
    waste: 0.06,
    material: "60-mil TPO",
    bundlesPerSquare: 0,
    ridgeLf: 0,
    hipLf: 0,
    eaveLf: 210,
    overhangFt: 0.4,
    storyFt: 18,
    needsMerge: false,
    frameTarget: 6,
    misread: "Carlisle Sure-Weld 60",
    truthLabel: "Carlisle Sure-Weld 60-mil",
    footprint: { w: 78, d: 46 },
    ridgeInset: 0,
    storm: "Ponding after the same demo cell. No hail bruise on membrane.",
    map: { x: 0.62, y: 0.7 },
    structure: "North parapet out of plumb toward the deck.",
    hazards: ["Wet TPO slip surface near drain sump", "18 ft parapet ladder tie-off"],
    planes: [{ id: "deck", name: "Membrane deck", kind: "deck", lockAt: 2, ambiguous: false, areaSqFt: 3590 }],
    findings: [
      {
        id: "p1",
        planeId: "deck",
        label: "Ponding basin",
        detail: "Standing water stain inside the drain sump. Slope below 1/4:12 locally.",
        showAt: 3,
        confidence: 0.9,
        u: 0.58,
        v: 0.55,
      },
      {
        id: "p2",
        planeId: "deck",
        label: "Open lap",
        detail: "Probe-confirmed fishmouth on the west lap. SAM prompt tightens the mask.",
        showAt: 4,
        confidence: 0.74,
        u: 0.22,
        v: 0.4,
      },
    ],
  },
  {
    id: "fw-1847",
    code: "FW-1847",
    family: "Ridge-cap loss",
    address: "500 S Industrial Blvd",
    place: "Euless, Texas",
    lat: 32.8216,
    lon: -97.0784,
    pay: 96,
    distanceMi: 3.3,
    roofClass: "Gable · 3-tab",
    pitchLabel: "8:12",
    pitchRise: 8,
    waste: 0.08,
    material: "3-tab asphalt",
    bundlesPerSquare: 3,
    ridgeLf: 36,
    hipLf: 0,
    eaveLf: 108,
    overhangFt: 1,
    storyFt: 8.4,
    needsMerge: false,
    frameTarget: 6,
    misread: "Owens Corning Supreme",
    truthLabel: "Owens Corning Supreme 3-tab",
    footprint: { w: 36, d: 24 },
    ridgeInset: 0,
    storm: "Ridge cap missing on the west third. Field otherwise seated.",
    map: { x: 0.72, y: 0.28 },
    structure: "Gable end plumb within a quarter inch at the sight.",
    hazards: ["8:12 pitch steep-slope harness required", "Exposed felt along west ridge"],
    planes: [
      { id: "n", name: "North slope", kind: "slope", lockAt: 2, ambiguous: false, areaSqFt: 519 },
      { id: "s", name: "South slope", kind: "gable", lockAt: 3, ambiguous: false, areaSqFt: 519 },
    ],
    findings: [
      {
        id: "r1",
        planeId: "n",
        label: "Missing ridge cap",
        detail: "Underlayment exposed along 11 ft of ridge. Edge-first OBB holds the line.",
        showAt: 3,
        confidence: 0.93,
        u: 0.3,
        v: 0.92,
      },
    ],
  },
];

export function emptyWalk(): Walk {
  return {
    frames: 0,
    merged: false,
    ocrConfirmed: false,
    scaleFt: null,
    sam: [],
    plumb: 0.35,
    pitchMeasuredDeg: null,
    compassBearingDeg: null,
    fieldNotes: "",
    captures: [],
    photos: [],
    voiceFindings: [],
    extractedDocs: [],
    driftBaseline: null,
    depthRelief: null,
  };
}

export function computeDriftBaseline(input: {
  source: DriftBaseline["source"];
  claimedAreaSqFt: number;
  claimedMaterial: string;
  measuredAreaSqFt: number;
  measuredMaterial: string;
}): DriftBaseline {
  const claimed = Math.max(1, Number(input.claimedAreaSqFt) || 1);
  const measured = Math.max(0, Number(input.measuredAreaSqFt) || 0);
  const deltaPct = Number((((measured - claimed) / claimed) * 100).toFixed(1));
  const normClaimed = input.claimedMaterial.trim().toLowerCase();
  const normMeasured = input.measuredMaterial.trim().toLowerCase();
  const materialMismatch =
    normClaimed.length > 0 &&
    normMeasured.length > 0 &&
    !normMeasured.includes(normClaimed) &&
    !normClaimed.includes(normMeasured);

  return {
    baselineId: `base-${Date.now().toString(36)}`,
    lockedAt: new Date().toISOString(),
    source: input.source,
    claimedAreaSqFt: Math.round(claimed),
    claimedMaterial: input.claimedMaterial.trim(),
    measuredAreaSqFt: Math.round(measured),
    areaDeltaPct: deltaPct,
    materialMismatch,
  };
}

export function toPropertyAsset(job: Job, walk: Walk, unitCostPerSquare = 145): PropertyAsset {
  const isCommercial = job.pitchRise < 2 || job.footprint.w >= 60;
  const propertyType: PropertyAsset["propertyType"] =
    walk.propertyMeta?.propertyType ?? (isCommercial ? "commercial" : "residential");
  const sheet = takeoff(job, walk, null);
  const findingPenalty = (walk.voiceFindings ?? []).length * 8 + job.findings.length * 6;
  const roofCondition = Math.max(25, Math.min(96, 88 - findingPenalty));
  const roofSquares = sheet.orderSquares > 0 ? sheet.orderSquares : Math.max(12, (job.footprint.w * job.footprint.d) / 100);
  const roofCapex = Math.round(roofSquares * unitCostPerSquare * 2.4);

  return {
    ...job,
    apn: walk.propertyMeta?.apn,
    propertyType,
    yearBuilt: walk.propertyMeta?.yearBuilt,
    systems: [
      {
        id: `${job.id}-roof`,
        kind: "roof",
        label: job.roofClass,
        conditionScore: roofCondition,
        remainingUsefulLifeYrs: roofCondition >= 75 ? 14 : roofCondition >= 55 ? 6 : 2,
        replacementCostUsd: roofCapex,
        basis: "rule-of-thumb estimate",
      },
      {
        id: `${job.id}-drainage`,
        kind: "site_drainage",
        label: isCommercial ? "Parapet Sump & Membrane Drainage" : "Eave & Fascia Runoff",
        conditionScore: job.pitchRise < 2 ? 58 : 82,
        remainingUsefulLifeYrs: job.pitchRise < 2 ? 5 : 12,
        replacementCostUsd: isCommercial ? 6800 : 2400,
        basis: "rule-of-thumb estimate",
      },
      {
        id: `${job.id}-facade`,
        kind: "facade",
        label: job.structure,
        conditionScore: Math.max(40, Math.round(92 - Math.abs(walk.plumb) * 12)),
        remainingUsefulLifeYrs: 16,
        replacementCostUsd: isCommercial ? 14500 : 5200,
        basis: "rule-of-thumb estimate",
      },
    ],
  };
}

export function allJobs(customJobs: Job[] = []): Job[] {
  return [...JOBS, ...customJobs];
}

export function jobById(id: string, customJobs: Job[] = []): Job {
  const list = allJobs(customJobs);
  return list.find((j) => j.id === id) ?? JOBS[0]!;
}

export function buildCustomJob(input: {
  address: string;
  roofArchetype: "hip" | "gable" | "deck" | "metal" | "tile";
  pitchRise: number;
  storyFt: number;
  mapX: number;
  mapY: number;
  lat?: number;
  lon?: number;
  locationSource?: Job["locationSource"];
  count: number;
}): Job {
  const num = 1850 + input.count;
  const id = `fw-${num}`;
  const code = `FW-${num}`;
  const w = input.roofArchetype === "deck" ? 64 : 40;
  const d = input.roofArchetype === "deck" ? 40 : 28;
  const rise = Math.max(0.25, Math.min(14, input.pitchRise));
  const pitchLabel = rise < 1 ? `${rise}:12` : `${Math.round(rise)}:12`;
  const sec = Math.sqrt(1 + (rise / 12) ** 2);
  const planes: PlaneDef[] =
    input.roofArchetype === "deck"
      ? [{ id: "deck", name: "Membrane deck", kind: "deck", lockAt: 2, ambiguous: false, areaSqFt: Math.round(w * d * sec) }]
      : input.roofArchetype === "hip"
        ? [
            { id: "n", name: "North slope", kind: "slope", lockAt: 2, ambiguous: false, areaSqFt: Math.round((w * d * 0.38) * sec) },
            { id: "s", name: "South slope", kind: "slope", lockAt: 3, ambiguous: false, areaSqFt: Math.round((w * d * 0.38) * sec) },
            { id: "e", name: "East hip", kind: "hip", lockAt: 4, ambiguous: false, areaSqFt: Math.round((w * d * 0.12) * sec) },
            { id: "w", name: "West hip", kind: "hip", lockAt: 5, ambiguous: false, areaSqFt: Math.round((w * d * 0.12) * sec) },
          ]
        : [
            { id: "n", name: "North slope", kind: "slope", lockAt: 2, ambiguous: false, areaSqFt: Math.round((w * d * 0.5) * sec) },
            { id: "s", name: "South slope", kind: "gable", lockAt: 3, ambiguous: false, areaSqFt: Math.round((w * d * 0.5) * sec) },
          ];

  const lat = input.lat ?? Number((32.837 - (input.mapY - 0.5) * 0.03).toFixed(4));
  const lon = input.lon ?? Number((-97.094 + (input.mapX - 0.5) * 0.04).toFixed(4));
  const isDeck = input.roofArchetype === "deck";
  const isMetal = input.roofArchetype === "metal";
  const isTile = input.roofArchetype === "tile";

  const roofClass = isDeck
    ? "Low slope · TPO"
    : isMetal
      ? "Standing Seam Metal (24-gauge Galvalume)"
      : isTile
        ? "Concrete / Clay Spanish Tile"
        : input.roofArchetype === "hip"
          ? "Hip · architectural asphalt"
          : "Gable · architectural asphalt";

  const wasteDefault = isDeck ? 0.06 : isMetal ? 0.12 : isTile ? 0.15 : input.roofArchetype === "hip" ? 0.12 : 0.08;
  const materialDefault = isDeck ? "60-mil TPO" : isMetal ? "Standing seam Galvalume" : isTile ? "Spanish concrete tile" : "Architectural asphalt";

  return {
    id,
    code,
    family: "Offline field intake",
    address: input.address.trim() || `Field Pin ${code}`,
    place: "Field intake",
    lat,
    lon,
    pay: 0,
    distanceMi: 0,
    roofClass,
    pitchLabel,
    pitchRise: rise,
    waste: wasteDefault,
    material: materialDefault,
    bundlesPerSquare: isDeck || isMetal || isTile ? 0 : 3,
    ridgeLf: isDeck ? 0 : input.roofArchetype === "hip" ? 20 : w,
    hipLf: input.roofArchetype === "hip" ? 44 : 0,
    eaveLf: (w + d) * 2,
    overhangFt: isDeck ? 0.4 : 1.1,
    storyFt: input.storyFt,
    needsMerge: false,
    frameTarget: 6,
    // No label is read until the operator enters it from the wrapper, label or photo.
    misread: "",
    truthLabel: "",
    footprint: { w, d },
    ridgeInset: input.roofArchetype === "hip" ? 10 : 0,
    storm: "No storm data linked to this job",
    map: { x: Math.max(0.08, Math.min(0.92, input.mapX)), y: Math.max(0.1, Math.min(0.88, input.mapY)) },
    structure: "Not assessed",
    hazards: rise >= 7 ? ["Steep-slope harness advisory", "Verify perimeter drop before climb"] : ["Field intake — confirm drop & ladder footing"],
    isCustom: true,
    locationSource: input.locationSource ?? (input.lat != null && input.lon != null ? "map" : "unplaced"),
    planes,
    // Findings come only from the operator (photos, voice, prompts); none are pre-seeded.
    findings: [],
  };
}

export function scaleRatio(job: Job, walk: Walk): number {
  if (walk.scaleFt == null) return 1;
  return walk.scaleFt / job.storyFt;
}

export function riseOverTwelveLabel(deg: number): string {
  const clamped = Math.max(0.5, Math.min(55, Math.abs(deg)));
  const rise = Math.tan((clamped * Math.PI) / 180) * 12;
  if (rise < 1) return `${rise.toFixed(2)}:12`;
  return `${rise.toFixed(1)}:12`;
}

export function effectivePitchDeg(job: Job, walk: Walk): number {
  if (walk.pitchMeasuredDeg != null && Number.isFinite(walk.pitchMeasuredDeg)) {
    return walk.pitchMeasuredDeg;
  }
  return (Math.atan(job.pitchRise / 12) * 180) / Math.PI;
}

export function livePlanes(job: Job, walk: Walk): LivePlane[] {
  const fp = job.footprint;
  const plan = footprintPlanArea(walk);
  const areaFactor = plan != null && fp.w > 0 && fp.d > 0 ? plan / (fp.w * fp.d) : 1;
  return job.planes
    .filter((p) => !(p.ambiguous && walk.merged))
    .map((p) => {
      const locked = walk.frames >= p.lockAt && !(p.ambiguous && !walk.merged);
      let confidence = Math.min(0.62, 0.18 + walk.frames * 0.08);
      if (walk.frames >= p.lockAt) {
        confidence = Math.min(0.97, 0.78 + (walk.frames - p.lockAt) * 0.04);
      }
      if (p.ambiguous && !walk.merged) confidence = 0.41;
      if (p.id === "e" && job.needsMerge && !walk.merged && walk.frames >= 4) confidence = 0.55;
      const prompted = walk.sam.some((s) => s.planeId === p.id);
      if (prompted && locked) confidence = Math.min(0.98, confidence + 0.04);
      return {
        ...p,
        areaSqFt: Math.round(p.areaSqFt * areaFactor),
        locked,
        confidence,
        visible: walk.frames >= Math.max(1, p.lockAt - 1) || walk.frames >= 1,
      };
    });
}

export function liveFindings(job: Job, walk: Walk): LiveFinding[] {
  const base = job.findings.map((f) => {
    const prompted = walk.sam.some((s) => s.planeId === f.planeId);
    const confidence = Math.min(0.98, f.confidence + (prompted ? 0.05 : 0));
    return { ...f, confidence, visible: walk.frames >= f.showAt };
  });
  const voice = (walk.voiceFindings ?? []).map((vf) => ({
    id: vf.id,
    planeId: vf.planeId,
    label: `${vf.label} [${vf.category === "photo-detection" ? "PHOTO" : "VOICE"} · ${vf.severity.toUpperCase()}]`,
    detail: vf.detail,
    showAt: 0,
    confidence: vf.confidence,
    u: vf.u,
    v: vf.v,
    visible: true,
  }));
  return [...base, ...voice];
}

export function pitchDeg(job: Job): number {
  return (Math.atan(job.pitchRise / 12) * 180) / Math.PI;
}

export function takeoff(job: Job, walk: Walk, wasteOverride: number | null = null): Takeoff {
  const planes = livePlanes(job, walk).filter((p) => p.locked && !p.ambiguous);
  const areaNominal = planes.reduce((sum, p) => sum + p.areaSqFt, 0);
  const ratio = scaleRatio(job, walk);
  const deg = effectivePitchDeg(job, walk);
  const baseDeg = pitchDeg(job);
  const pitchFactor = Math.cos((baseDeg * Math.PI) / 180) / Math.max(0.45, Math.cos((deg * Math.PI) / 180));
  const mf = walk.measuredFootprint;
  const fp = job.footprint;
  const lfFactor = mf && mf.w > 0 && mf.d > 0 && fp.w + fp.d > 0 ? (mf.w + mf.d) / (fp.w + fp.d) : 1;
  // livePlanes already applies the measured-footprint area factor.
  const area = areaNominal * ratio * ratio * (walk.pitchMeasuredDeg != null ? pitchFactor : 1);
  const squares = area / 100;
  const waste = wasteOverride != null ? wasteOverride : job.waste;
  const orderSquares = squares * (1 + waste);
  const pitchLabel = walk.pitchMeasuredDeg != null ? riseOverTwelveLabel(deg) : job.pitchLabel;
  return {
    calibrated: walk.scaleFt != null,
    ratio,
    areaSqFt: area,
    squares,
    orderSquares,
    waste,
    bundles: job.bundlesPerSquare > 0 ? Math.ceil(orderSquares * job.bundlesPerSquare) : null,
    ridgeLf: job.ridgeLf * ratio * lfFactor,
    hipLf: job.needsMerge && !walk.merged ? 0 : job.hipLf * ratio * lfFactor,
    eaveLf: job.eaveLf * ratio * lfFactor,
    pitchDeg: deg,
    pitchLabel,
    material: job.material,
    geometry: geometrySource(job, walk),
  };
}

export function rig(head: HeadId, delegate: DelegateId, stride: 1 | 2 | 4, frames: number): Rig {
  const h = HEADS.find((x) => x.id === head) ?? HEADS[0]!;
  const d = DELEGATES.find((x) => x.id === delegate) ?? DELEGATES[0]!;
  const inferMs = Math.round(h.ms * d.cost * (stride === 1 ? 1 : stride === 2 ? 1.12 : 1.24));
  let thermal = d.thermal * h.heat * (1 / stride) * 1.15;
  thermal = Math.max(0.12, Math.min(0.96, thermal));
  const captureFps = thermal > 0.66 ? 18 : 30;
  const dropped = 30 - captureFps;
  const queue = stride === 1 && thermal > 0.6 ? 3 : stride === 1 ? 1 : 0;
  const normalConsistency = Math.min(0.96, 0.48 + frames * 0.07);
  const blur = Math.min(0.97, 0.35 + frames * 0.09);
  return { inferMs, thermal, captureFps, inferEvery: stride, dropped, queue, normalConsistency, blur };
}

export type RadarAxis = {
  id: string;
  label: string;
  value: number;
  threshold: number;
};

export function calibrationProfile(
  job: Job,
  walk: Walk,
  consented: boolean,
  fix: Fix,
  head: HeadId,
  delegate: DelegateId,
  stride: 1 | 2 | 4,
): RadarAxis[] {
  const r = rig(head, delegate, stride, walk.frames);
  const frameProgress = Math.min(1, walk.frames / Math.max(1, job.frameTarget));
  const topoVal = !job.needsMerge ? 1 : walk.merged ? 0.96 : walk.frames >= 4 ? 0.38 : 0.65;
  const thermalHeadroom = Math.max(0.1, Math.min(1, 1 - r.thermal + 0.25));
  return [
    { id: "normals", label: "NORM", value: r.normalConsistency, threshold: 0.85 },
    { id: "blur", label: "SHARP", value: r.blur, threshold: 0.75 },
    { id: "frames", label: "FRAMES", value: frameProgress, threshold: 0.85 },
    { id: "topo", label: "TOPO", value: topoVal, threshold: 0.85 },
    { id: "scale", label: "SCALE", value: walk.scaleFt != null ? 0.95 : 0.35, threshold: 0.85 },
    { id: "label", label: "OCR", value: walk.ocrConfirmed ? 0.98 : 0.42, threshold: 0.85 },
    { id: "site", label: "GNSS", value: fix.mode === "gnss" ? 0.96 : fix.mode === "manual" ? 0.84 : 0.2, threshold: 0.8 },
    { id: "thermal", label: "THERM", value: consented ? thermalHeadroom : 0.25, threshold: 0.55 },
  ];
}

export function thermalCurve(head: HeadId, delegate: DelegateId) {
  return ([1, 2, 4] as const).map((stride) => {
    const r = rig(head, delegate, stride, 5);
    return {
      stride,
      label: `1/${stride}`,
      inferMs: r.inferMs,
      thermal: r.thermal,
      captureFps: r.captureFps,
      dropped: r.dropped,
    };
  });
}

export type Gate = { id: string; label: string; detail: string; ok: boolean; flag?: boolean };

export function gates(job: Job, walk: Walk, consented: boolean, fix: Fix): Gate[] {
  const r = rig("structnet", "nnapi", 2, walk.frames);
  const conflict = job.needsMerge && !walk.merged && walk.frames >= 4;
  return [
    {
      id: "consent",
      label: "Consent",
      detail: consented ? "Scope recorded. Faces and plates are not kept." : "Required before a frame is kept.",
      ok: consented,
    },
    {
      id: "frames",
      label: "Keyframes",
      detail: `${walk.frames} of ${job.frameTarget} kept. Sparse cloud only.`,
      ok: walk.frames >= job.frameTarget,
    },
    {
      id: "topo",
      label: "Topology",
      detail: !job.needsMerge
        ? "No hip/valley conflict on this roof class."
        : walk.merged
          ? "ST-CoMerge dropped the false valley."
          : walk.frames >= 4
            ? "East hip fights a false valley."
            : "Conflict appears after the east pass.",
      ok: !job.needsMerge || walk.merged,
      flag: conflict,
    },
    {
      id: "label",
      label: "Label",
      detail: walk.ocrConfirmed && job.truthLabel.trim()
        ? job.truthLabel
        : job.misread.trim()
          ? `Reader offers “${job.misread}”.`
          : "No label read. Enter the material label from the wrapper or photo.",
      ok: walk.ocrConfirmed && job.truthLabel.trim().length > 0,
    },
    {
      id: "geometry",
      label: "Geometry",
      detail:
        geometrySource(job, walk) === "estimated"
          ? "Footprint is a placeholder. Enter the measured footprint before sealing."
          : GEOMETRY_SOURCE_LABEL[geometrySource(job, walk)],
      ok: geometrySource(job, walk) !== "estimated",
    },
    {
      id: "scale",
      label: "Scale",
      detail:
        walk.scaleFt == null
          ? `Monocular. Suggested eave ${job.storyFt.toFixed(1)} ft.`
          : `Eave reference ${walk.scaleFt.toFixed(1)} ft.`,
      ok: walk.scaleFt != null,
    },
    {
      id: "site",
      label: "Site",
      detail:
        fix.mode === "gnss"
          ? `GNSS ±${Math.round(fix.accuracyM ?? 0)} m`
          : job.locationSource === "unplaced"
            ? "Pin is on the offline schematic, not a real location. Lock GNSS on site or look up the address."
            : fix.mode === "manual"
              ? `Manual parcel lock at ${job.locationSource ?? "sample"} coordinates. GNSS refused or unavailable.`
              : "No site fix yet.",
      ok: fix.mode === "gnss" || (fix.mode === "manual" && job.locationSource !== "unplaced"),
    },
    {
      id: "normals",
      label: "Normals",
      detail: `Modelled ${r.normalConsistency.toFixed(2)} from keyframe count (no image-quality model runs). Gate 0.85.`,
      ok: r.normalConsistency >= 0.85,
    },
    {
      id: "blur",
      label: "Sharpness",
      detail: `Modelled ${r.blur.toFixed(2)} from keyframe count (no blur detector runs). Gate 0.75.`,
      ok: r.blur >= 0.75,
    },
  ];
}

export function nextBlockers(list: Gate[]): string[] {
  return list.filter((g) => !g.ok).map((g) => g.label);
}

export function tierName(sealed: boolean, consented: boolean, frames: number, source?: GeometrySource): string {
  if (sealed) return source === "demo" ? "Demo packet · not a field record" : "Operator-sealed · AUCTUM chain";
  if (consented && frames > 0) return "Field captured";
  if (consented) return "Consented";
  return "Reported";
}

export function money(n: number): string {
  return n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
}

export function feet(n: number): string {
  return `${n.toFixed(n >= 20 ? 0 : 1)} ft`;
}

export const K_DENSE_ADAPTERS: {
  head: string;
  model: string;
  role: string;
  budgetTarget: string;
  gateLink: string;
}[] = [
  { head: "Planes", model: "RoofStructNet + ST-CoMerge", role: "Plane graph & false-valley pruning", budgetTarget: "34 ms INT8 / NNAPI", gateLink: "Topology" },
  { head: "Edges", model: "YOLOv8-OBB", role: "Oriented eave, ridge, and hip polygonization", budgetTarget: "22 ms INT8 / DSP", gateLink: "Sharpness" },
  { head: "Footprint", model: "OBMv2 + U-Net Quantized", role: "Off-nadir roof vs. wall overhang ring", budgetTarget: "29 ms INT8 / NNAPI", gateLink: "Scale" },
  { head: "Prompt", model: "SAM 2 Mobile", role: "On-device tap mask for hail/flashing bounds", budgetTarget: "48 ms / GPU-NPU", gateLink: "Condition" },
  { head: "Stamp", model: "PaddleOCR Mobile", role: "Shingle / membrane label verification", budgetTarget: "16 ms / CPU-DSP", gateLink: "Label" },
  { head: "Splats", model: "SAViT-NeRF + LiDAR-3DGS", role: "Cross-view normal consistency & damage field", budgetTarget: "61 ms / Stride 1/2", gateLink: "Normals" },
];

export type UserCompanyProfile = {
  inspectorName: string;
  inspectorTitle: string;
  licenseId: string;
  inspectorPhone: string;
  replyToEmail: string;
  companyName: string;
  companyAddress: string;
  companyPhone: string;
  companyEmail: string;
  companyWebsite: string;
  reportDisclaimer: string;
};

// Empty by default: reports must never print an invented inspector, license, phone or address.
export const DEFAULT_USER_COMPANY_PROFILE: UserCompanyProfile = {
  inspectorName: "",
  inspectorTitle: "",
  licenseId: "",
  inspectorPhone: "",
  replyToEmail: "",
  companyName: "",
  companyAddress: "",
  companyPhone: "",
  companyEmail: "",
  companyWebsite: "",
  reportDisclaimer:
    "Values marked estimated or demo were not field-measured. Condition scores are rule-of-thumb estimates, not engineering assessments.",
};

export type IntegrationSettings = {
  atlasWorkspaceId: string;
  pairedDeviceTag: string;
  atlasEndpointUrl: string;
  autoSyncOnOnline: boolean;
  autoDispatchEmails: boolean;
  hapticSoundEnabled: boolean;
  masternexEndpointUrl: string;
  masternexModelId: string;
};

export const DEFAULT_INTEGRATION_SETTINGS: IntegrationSettings = {
  atlasWorkspaceId: "AUCTUM-DFW-01",
  pairedDeviceTag: "FIELDWRIGHT-HANDSET-01",
  atlasEndpointUrl: "",
  autoSyncOnOnline: true,
  autoDispatchEmails: true,
  hapticSoundEnabled: true,
  masternexEndpointUrl: "http://127.0.0.1:11434/v1",
  masternexModelId: "qwen2.5-vl-7b-instruct",
};

export type QueuedEmail = {
  id: string;
  to: string;
  cc: string;
  subject: string;
  body: string;
  jobCode: string;
  attachmentKind: "pdf-summary" | "populated-form" | "evidence-bundle" | "general";
  attachmentNames: string[];
  createdAt: string;
  sentAt: string | null;
  status: "queued" | "dispatched" | "prepared_eml" | "error";
  dispatchDetail?: string;
  emlContent?: string;
};

export type FormFieldType = "text" | "textarea" | "number" | "select" | "checkbox" | "date";

export type FormAutoBind =
  | "none"
  | "job.code"
  | "job.address"
  | "job.place"
  | "job.roofClass"
  | "job.storm"
  | "takeoff.pitch"
  | "takeoff.area"
  | "takeoff.squares"
  | "takeoff.orderSquares"
  | "takeoff.ridgeLf"
  | "takeoff.hipLf"
  | "takeoff.eaveLf"
  | "takeoff.material"
  | "takeoff.estCost"
  | "walk.scaleFt"
  | "walk.plumb"
  | "walk.fieldNotes"
  | "findings.summary"
  | "packet.merkle"
  | "user.name"
  | "user.license"
  | "user.email"
  | "company.name"
  | "company.address"
  | "ocr.docSummary"
  | "property.driftPct";

export const FORM_BIND_LABELS: Record<FormAutoBind, string> = {
  none: "Manual entry (no auto-fill)",
  "job.code": "Parcel / Job Code",
  "job.address": "Property Street Address",
  "job.place": "City / State",
  "job.roofClass": "Roof Class / Archetype",
  "job.storm": "Storm Event Note",
  "takeoff.pitch": "Pitch Ratio & Slope Deg",
  "takeoff.area": "Net Roof Area (sq ft)",
  "takeoff.squares": "Net Roof Squares",
  "takeoff.orderSquares": "Order Squares (+Waste)",
  "takeoff.ridgeLf": "Ridge Length (lf)",
  "takeoff.hipLf": "Hip Length (lf)",
  "takeoff.eaveLf": "Eave Length (lf)",
  "takeoff.material": "Material Spec / OCR Truth",
  "takeoff.estCost": "Est. Material Cost ($)",
  "walk.scaleFt": "Eave Scale Datum (ft)",
  "walk.plumb": "Clinometer Lean (deg)",
  "walk.fieldNotes": "Inspector Field Memo",
  "findings.summary": "Defect & Voice Findings Summary",
  "packet.merkle": "Sealed Merkle Root",
  "user.name": "Inspector Full Name",
  "user.license": "Inspector License ID",
  "user.email": "Inspector Email",
  "company.name": "Company Name",
  "company.address": "Company Address",
  "ocr.docSummary": "Extracted OCR Documents Summary",
  "property.driftPct": "Baseline Area Drift (%)",
};

export type FormFieldDef = {
  id: string;
  label: string;
  type: FormFieldType;
  required?: boolean;
  options?: string[];
  autoBind: FormAutoBind;
  defaultValue?: string;
};

export type FormTemplate = {
  id: string;
  code: string;
  title: string;
  category: string;
  description: string;
  source: "auctum.atlas" | "fieldwright";
  version: number;
  updatedAt: string;
  transferredToField: boolean;
  pairedDeviceTag: string;
  includeSurveyImages: boolean;
  fields: FormFieldDef[];
};

export type FormSubmission = {
  id: string;
  templateId: string;
  templateTitle: string;
  jobId: string;
  jobCode: string;
  submittedAt: string;
  inspectorName: string;
  companyName: string;
  values: Record<string, string | boolean>;
  attachedPhotoIds: string[];
  status: "draft" | "submitted";
};

export const DEFAULT_FORM_TEMPLATES: FormTemplate[] = [
  {
    id: "tpl-hail-claim-01",
    code: "ATLAS-HAIL-01",
    title: "Insurance Hail & Wind Roof Claim Form",
    category: "Claims / Insurance",
    description:
      "Carrier-ready loss verification form auto-populated from perimeter normals, takeoff measurements, voice defects, and SHA-256 photo plates.",
    source: "auctum.atlas",
    version: 1,
    updatedAt: "2026-12-09T09:00:00.000Z",
    transferredToField: true,
    pairedDeviceTag: "FIELDWRIGHT-HANDSET-01",
    includeSurveyImages: true,
    fields: [
      { id: "f-parcel", label: "Parcel ID", type: "text", required: true, autoBind: "job.code" },
      { id: "f-addr", label: "Loss Property Address", type: "text", required: true, autoBind: "job.address" },
      { id: "f-city", label: "Municipality / State", type: "text", autoBind: "job.place" },
      { id: "f-storm", label: "Storm Event / Swath", type: "text", autoBind: "job.storm" },
      { id: "f-class", label: "Roof Assembly & Class", type: "text", autoBind: "job.roofClass" },
      { id: "f-pitch", label: "Verified Pitch / Slope", type: "text", autoBind: "takeoff.pitch" },
      { id: "f-squares", label: "Order Squares (+Waste)", type: "text", autoBind: "takeoff.orderSquares" },
      { id: "f-findings", label: "Damages & Voice Findings", type: "textarea", autoBind: "findings.summary" },
      { id: "f-merkle", label: "AUCTUM Merkle Root", type: "text", autoBind: "packet.merkle" },
      { id: "f-company", label: "Inspecting Company", type: "text", autoBind: "company.name" },
      { id: "f-inspector", label: "Inspector & License", type: "text", autoBind: "user.name" },
      {
        id: "f-disposition",
        label: "Carrier Recommendation",
        type: "select",
        options: ["Full Slope Replacement", "Targeted Flashing/Seam Repair", "Temporary Emergency Tarp", "No Storm Breach"],
        autoBind: "none",
        defaultValue: "Full Slope Replacement",
      },
      { id: "f-homeowner-ok", label: "Homeowner / Authorized Rep Signed Consent", type: "checkbox", autoBind: "none" },
    ],
  },
  {
    id: "tpl-scope-02",
    code: "ATLAS-SCOPE-02",
    title: "Contractor Scope & Material Work Order",
    category: "Production / Takeoff",
    description:
      "Transfers linear ridge/hip/eave quantities, verified shingle/membrane label truth, and allowance cost directly to crew dispatch.",
    source: "auctum.atlas",
    version: 1,
    updatedAt: "2026-12-09T09:00:00.000Z",
    transferredToField: true,
    pairedDeviceTag: "FIELDWRIGHT-HANDSET-01",
    includeSurveyImages: true,
    fields: [
      { id: "s-addr", label: "Jobsite Address", type: "text", required: true, autoBind: "job.address" },
      { id: "s-mat", label: "Material Truth Label", type: "text", autoBind: "takeoff.material" },
      { id: "s-area", label: "Net Area (sq ft)", type: "text", autoBind: "takeoff.area" },
      { id: "s-ridge", label: "Ridge Linear Feet", type: "text", autoBind: "takeoff.ridgeLf" },
      { id: "s-hip", label: "Hip Linear Feet", type: "text", autoBind: "takeoff.hipLf" },
      { id: "s-eave", label: "Eave Linear Feet", type: "text", autoBind: "takeoff.eaveLf" },
      { id: "s-cost", label: "Estimated Material Allowance", type: "text", autoBind: "takeoff.estCost" },
      { id: "s-notes", label: "Crew Access & Field Memo", type: "textarea", autoBind: "walk.fieldNotes" },
      { id: "s-date", label: "Target Crew Start Date", type: "date", autoBind: "none" },
    ],
  },
  {
    id: "tpl-muni-03",
    code: "ATLAS-MUNI-03",
    title: "Municipal Steep-Slope & Structural Compliance",
    category: "Engineering / Permit",
    description:
      "Draft template on Auctum.atlas ready for customization and transfer to paired Fieldwright field devices.",
    source: "auctum.atlas",
    version: 1,
    updatedAt: "2026-12-09T09:00:00.000Z",
    transferredToField: false,
    pairedDeviceTag: "FIELDWRIGHT-HANDSET-01",
    includeSurveyImages: true,
    fields: [
      { id: "m-code", label: "Permit Parcel Tag", type: "text", required: true, autoBind: "job.code" },
      { id: "m-addr", label: "Structure Address", type: "text", required: true, autoBind: "job.address" },
      { id: "m-scale", label: "Verified Eave Height (ft)", type: "text", autoBind: "walk.scaleFt" },
      { id: "m-plumb", label: "Sighted Wall / Structure Lean", type: "text", autoBind: "walk.plumb" },
      { id: "m-license", label: "Certifying License ID", type: "text", autoBind: "user.license" },
      { id: "m-harness", label: "Steep-Slope Tie-Off Verified (>= 7:12)", type: "checkbox", autoBind: "none" },
    ],
  },
];

export function resolveAutoPopulatedValues(
  template: FormTemplate,
  ctx: {
    job: Job;
    walk: Walk;
    unitCostPerSquare: number;
    wasteOverride: number | null;
    merkleRootHex?: string;
    profile: UserCompanyProfile;
    authEmail?: string | null;
  },
): Record<string, string | boolean> {
  const sheet = takeoff(ctx.job, ctx.walk, ctx.wasteOverride);
  const visibleFindings = liveFindings(ctx.job, ctx.walk).filter((f) => f.visible);
  const findingsSummary =
    visibleFindings.length > 0
      ? visibleFindings
          .map(
            (f) =>
              `[${f.planeId.toUpperCase()}] ${f.label} (${f.confidence.toFixed(2)} conf): ${f.detail}`,
          )
          .join("\n")
      : "No structural or storm defects recorded.";

  const bindMap: Record<Exclude<FormAutoBind, "none">, string> = {
    "job.code": ctx.job.code,
    "job.address": ctx.job.address,
    "job.place": ctx.job.place,
    "job.roofClass": ctx.job.roofClass,
    "job.storm": stormNote(ctx.job, ctx.walk),
    "takeoff.pitch": `${sheet.pitchLabel} (${sheet.pitchDeg.toFixed(1)} deg)`,
    "takeoff.area": `${Math.round(sheet.areaSqFt)} sq ft`,
    "takeoff.squares": `${sheet.squares.toFixed(2)} sq`,
    "takeoff.orderSquares": `${sheet.orderSquares.toFixed(2)} sq (${Math.round(sheet.waste * 100)}% waste)`,
    "takeoff.ridgeLf": feet(sheet.ridgeLf),
    "takeoff.hipLf": feet(sheet.hipLf),
    "takeoff.eaveLf": feet(sheet.eaveLf),
    "takeoff.material": materialLabel(ctx.job, ctx.walk),
    "takeoff.estCost": money(sheet.orderSquares * ctx.unitCostPerSquare),
    "walk.scaleFt": ctx.walk.scaleFt != null ? `${ctx.walk.scaleFt.toFixed(1)} ft` : `${ctx.job.storyFt.toFixed(1)} ft nominal`,
    "walk.plumb": `${ctx.walk.plumb.toFixed(2)} deg`,
    "walk.fieldNotes": ctx.walk.fieldNotes?.trim() || "No additional field remarks.",
    "findings.summary": findingsSummary,
    "packet.merkle": ctx.merkleRootHex || "PROVISIONAL (unsealed)",
    "user.name": ctx.profile.inspectorName || "Fieldwright Inspector",
    "user.license": ctx.profile.licenseId || "Pending",
    "user.email": ctx.profile.replyToEmail || ctx.authEmail || ctx.profile.companyEmail || "",
    "company.name": ctx.profile.companyName || "Auctum Fieldwright",
    "company.address": ctx.profile.companyAddress || "",
    "ocr.docSummary":
      (ctx.walk.extractedDocs ?? []).length > 0
        ? (ctx.walk.extractedDocs ?? [])
            .map((d) => `[${d.docType.toUpperCase()}] ${Object.entries(d.structuredFields).map(([k, v]) => `${k}: ${v}`).join(", ")}`)
            .join("\n")
        : "No OCR documents extracted.",
    "property.driftPct": ctx.walk.driftBaseline
      ? `${ctx.walk.driftBaseline.areaDeltaPct >= 0 ? "+" : ""}${ctx.walk.driftBaseline.areaDeltaPct}% vs ${ctx.walk.driftBaseline.source}`
      : "No drift baseline locked.",
  };

  const out: Record<string, string | boolean> = {};
  for (const field of template.fields) {
    if (field.type === "checkbox") {
      out[field.id] = field.defaultValue === "true";
    } else if (field.autoBind !== "none") {
      out[field.id] = bindMap[field.autoBind] ?? "";
    } else if (field.defaultValue != null) {
      out[field.id] = field.defaultValue;
    } else if (field.type === "date") {
      out[field.id] = new Date().toISOString().slice(0, 10);
    } else {
      out[field.id] = "";
    }
  }
  return out;
}

export type ScopeLineItem = {
  code: string;
  description: string;
  category: "Removal" | "Underlayment" | "Primary" | "Trim" | "Remediation";
  qty: number;
  unit: "SQ" | "LF" | "EA";
  unitRateUsd: number;
  totalUsd: number;
  sourceNote: string;
};

export type ScopeSchedule = {
  items: ScopeLineItem[];
  subtotalUsd: number;
  overheadProfitUsd: number;
  totalRcvUsd: number;
  includeOp: boolean;
  carrierDriftVarianceUsd: number | null;
  carrierClaimedTotalEstUsd: number | null;
};

export function buildScopeSchedule(
  job: Job,
  walk: Walk,
  unitCostPerSquare: number,
  wasteOverride: number | null = null,
  includeOp = true,
): ScopeSchedule {
  const sheet = takeoff(job, walk, wasteOverride);
  const findings = liveFindings(job, walk).filter((f) => f.visible);
  const isMembrane = job.bundlesPerSquare === 0 || job.pitchRise < 2;
  const safeNetSq = Math.max(0.5, Number(sheet.squares.toFixed(2)));
  const safeOrderSq = Math.max(0.5, Number(sheet.orderSquares.toFixed(2)));
  const safeEaveLf = Math.max(10, Math.round(sheet.eaveLf));
  const safeRidgeHipLf = Math.round(sheet.ridgeLf + sheet.hipLf);
  const materialLabel = walk.ocrConfirmed && job.truthLabel.trim() ? job.truthLabel : `${job.material} (provisional)`;

  const items: ScopeLineItem[] = [
    {
      code: "RFG TEAR",
      description: isMembrane
        ? "Remove & dispose existing low-slope membrane assembly"
        : "Tear-off & haul-away existing composition / roof covering",
      category: "Removal",
      qty: safeNetSq,
      unit: "SQ",
      unitRateUsd: isMembrane ? 78 : 62.5,
      totalUsd: Math.round(safeNetSq * (isMembrane ? 78 : 62.5)),
      sourceNote: `${Math.round(sheet.areaSqFt)} net sq ft`,
    },
    {
      code: isMembrane ? "RFG ISO" : "RFG FELT",
      description: isMembrane
        ? "High-density polyiso coverboard / thermal barrier"
        : "Synthetic deck underlayment (ASTM D226 / D4869)",
      category: "Underlayment",
      qty: safeOrderSq,
      unit: "SQ",
      unitRateUsd: isMembrane ? 44 : 26,
      totalUsd: Math.round(safeOrderSq * (isMembrane ? 44 : 26)),
      sourceNote: `${Math.round(sheet.waste * 100)}% waste applied`,
    },
    {
      code: "RFG IWS",
      description: "Self-adhering ice & water barrier at eaves / transitions",
      category: "Underlayment",
      qty: safeEaveLf,
      unit: "LF",
      unitRateUsd: 4.85,
      totalUsd: Math.round(safeEaveLf * 4.85),
      sourceNote: "IRC R905.1.2 perimeter guard",
    },
    {
      code: "RFG DRIP",
      description: "Painted galvanized / aluminum drip edge perimeter flashing",
      category: "Trim",
      qty: safeEaveLf,
      unit: "LF",
      unitRateUsd: 3.9,
      totalUsd: Math.round(safeEaveLf * 3.9),
      sourceNote: `Eave datum ${safeEaveLf} lf`,
    },
    {
      code: isMembrane ? "RFG MEMB" : "RFG SHNG",
      description: `Install primary covering: ${materialLabel}`,
      category: "Primary",
      qty: safeOrderSq,
      unit: "SQ",
      unitRateUsd: unitCostPerSquare,
      totalUsd: Math.round(safeOrderSq * unitCostPerSquare),
      sourceNote: sheet.bundles != null ? `${sheet.bundles} bundles` : "Roll membrane system",
    },
  ];

  if (safeRidgeHipLf > 0) {
    items.push({
      code: "RFG RIDG",
      description: "Hip & ridge cap system with high-wind fastening",
      category: "Trim",
      qty: safeRidgeHipLf,
      unit: "LF",
      unitRateUsd: 7.4,
      totalUsd: Math.round(safeRidgeHipLf * 7.4),
      sourceNote: `Ridge ${Math.round(sheet.ridgeLf)} lf + Hip ${Math.round(sheet.hipLf)} lf`,
    });
  }

  findings.forEach((f, idx) => {
    const isVoice = f.id.startsWith("vf-") || f.id.startsWith("edge-");
    const isSevere = /severe|pond|rot|structural|missing/i.test(f.label);
    const rate = isSevere ? 480 : isVoice ? 310 : 245;
    items.push({
      code: `RFG REM${idx + 1}`,
      description: `${f.planeId.toUpperCase()} plane remediation: ${f.label.replace(/\s*\[VOICE[^\]]*\]/i, "").slice(0, 62)}`,
      category: "Remediation",
      qty: 1,
      unit: "EA",
      unitRateUsd: rate,
      totalUsd: rate,
      sourceNote: `${Math.round(f.confidence * 100)}% conf`,
    });
  });

  if (walk.depthRelief && (walk.depthRelief.pondingRisk === "high" || walk.depthRelief.pondingRisk === "moderate")) {
    const rate = walk.depthRelief.pondingRisk === "high" ? 1350 : 780;
    items.push({
      code: "RFG CRKT",
      description: `Tapered deck leveling / drainage cricket (${walk.depthRelief.pondingRisk} ponding risk)`,
      category: "Remediation",
      qty: 1,
      unit: "EA",
      unitRateUsd: rate,
      totalUsd: rate,
      sourceNote: `Sag index ${walk.depthRelief.sagIndexPct}%`,
    });
  }

  const subtotalUsd = items.reduce((sum, item) => sum + item.totalUsd, 0);
  const overheadProfitUsd = includeOp ? Math.round(subtotalUsd * 0.2) : 0;
  const totalRcvUsd = subtotalUsd + overheadProfitUsd;

  let carrierDriftVarianceUsd: number | null = null;
  let carrierClaimedTotalEstUsd: number | null = null;
  if (walk.driftBaseline) {
    const deltaSq = ((walk.driftBaseline.measuredAreaSqFt - walk.driftBaseline.claimedAreaSqFt) / 100) * (1 + sheet.waste);
    const perSqAllIn = unitCostPerSquare + (isMembrane ? 122 : 88.5);
    const rawVar = Math.round(deltaSq * perSqAllIn * (includeOp ? 1.2 : 1));
    carrierDriftVarianceUsd = rawVar;
    carrierClaimedTotalEstUsd = Math.max(0, totalRcvUsd - rawVar);
  }

  return {
    items,
    subtotalUsd,
    overheadProfitUsd,
    totalRcvUsd,
    includeOp,
    carrierDriftVarianceUsd,
    carrierClaimedTotalEstUsd,
  };
}

export function buildScopeCsv(job: Job, schedule: ScopeSchedule): string {
  const rows: string[][] = [
    ["Line", "Code", "Category", "Description", "Qty", "Unit", "UnitRateUSD", "TotalUSD", "Source"],
    ...schedule.items.map((item, idx) => [
      String(idx + 1),
      item.code,
      item.category,
      item.description,
      item.qty.toFixed(item.unit === "SQ" ? 2 : 0),
      item.unit,
      item.unitRateUsd.toFixed(2),
      item.totalUsd.toFixed(2),
      item.sourceNote,
    ]),
    ["", "", "", "Subtotal", "", "", "", schedule.subtotalUsd.toFixed(2), job.code],
    ["", "", "", "Overhead & Profit (10% + 10%)", "", "", "", schedule.overheadProfitUsd.toFixed(2), schedule.includeOp ? "Enabled" : "Excluded"],
    ["", "", "", "Total Replacement Cost Value (RCV)", "", "", "", schedule.totalRcvUsd.toFixed(2), job.address],
  ];
  if (schedule.carrierDriftVarianceUsd != null) {
    rows.push([
      "",
      "DRIFT",
      "Variance",
      "Carrier Baseline vs Measured Field Variance",
      "",
      "",
      "",
      schedule.carrierDriftVarianceUsd.toFixed(2),
      "Area drift reconciliation",
    ]);
  }
  return rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
}


