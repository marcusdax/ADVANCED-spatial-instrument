/**
 * Pure helpers for open-data sources used by the server and client:
 * - OpenStreetMap building footprints (Overpass API, ODbL)
 * - NOAA Storm Prediction Center local storm reports (public domain)
 *
 * No network calls here, so everything is unit-testable.
 */

export type LatLon = { lat: number; lon: number };

const M_PER_DEG_LAT = 111_320;
const FT_PER_M = 3.280839895;

/** Project lat/lon to local planar metres around an origin (equirectangular; fine at building scale). */
export function toLocalMeters(points: LatLon[], origin: LatLon): Array<{ x: number; y: number }> {
  const kx = M_PER_DEG_LAT * Math.cos((origin.lat * Math.PI) / 180);
  return points.map((p) => ({ x: (p.lon - origin.lon) * kx, y: (p.lat - origin.lat) * M_PER_DEG_LAT }));
}

function stripClosing<T extends { x: number; y: number }>(pts: T[]): T[] {
  if (pts.length > 1) {
    const a = pts[0]!;
    const b = pts[pts.length - 1]!;
    if (Math.abs(a.x - b.x) < 1e-9 && Math.abs(a.y - b.y) < 1e-9) return pts.slice(0, -1);
  }
  return pts;
}

/** Shoelace polygon area in square metres. */
export function polygonAreaM2(pts: Array<{ x: number; y: number }>): number {
  const p = stripClosing(pts);
  let sum = 0;
  for (let i = 0; i < p.length; i += 1) {
    const a = p[i]!;
    const b = p[(i + 1) % p.length]!;
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) / 2;
}

export function pointInPolygon(pt: { x: number; y: number }, poly: Array<{ x: number; y: number }>): boolean {
  const p = stripClosing(poly);
  let inside = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i, i += 1) {
    const a = p[i]!;
    const b = p[j]!;
    if (a.y > pt.y !== b.y > pt.y && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

function convexHull(pts: Array<{ x: number; y: number }>): Array<{ x: number; y: number }> {
  const p = [...pts].sort((a, b) => a.x - b.x || a.y - b.y);
  if (p.length < 3) return p;
  const cross = (o: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }) =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower: typeof p = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, q) <= 0) lower.pop();
    lower.push(q);
  }
  const upper: typeof p = [];
  for (let i = p.length - 1; i >= 0; i -= 1) {
    const q = p[i]!;
    while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, q) <= 0) upper.pop();
    upper.push(q);
  }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

/** Minimum-area oriented bounding rectangle (rotating hull edges). Returns long side, short side (m) and bearing. */
export function orientedBoundingBox(pts: Array<{ x: number; y: number }>): { lengthM: number; widthM: number; angleDeg: number } {
  const hull = convexHull(stripClosing(pts));
  if (hull.length < 3) return { lengthM: 0, widthM: 0, angleDeg: 0 };
  let best = { area: Infinity, a: 0, b: 0, ang: 0 };
  for (let i = 0; i < hull.length; i += 1) {
    const p0 = hull[i]!;
    const p1 = hull[(i + 1) % hull.length]!;
    const ang = Math.atan2(p1.y - p0.y, p1.x - p0.x);
    const c = Math.cos(-ang);
    const s = Math.sin(-ang);
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const q of hull) {
      const x = q.x * c - q.y * s;
      const y = q.x * s + q.y * c;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
    const a = maxX - minX;
    const b = maxY - minY;
    if (a * b < best.area) best = { area: a * b, a, b, ang };
  }
  const long = Math.max(best.a, best.b);
  const short = Math.min(best.a, best.b);
  return { lengthM: long, widthM: short, angleDeg: (((best.ang * 180) / Math.PI) % 180 + 180) % 180 };
}

export type OverpassElement = {
  type: string;
  id: number;
  geometry?: Array<{ lat: number; lon: number }>;
  tags?: Record<string, string>;
};

export type BuildingFootprint = {
  source: "openstreetmap";
  osmId: number;
  osmUrl: string;
  containsPoint: boolean;
  distanceM: number;
  planAreaSqFt: number;
  lengthFt: number;
  widthFt: number;
  perimeterFt: number;
  bearingDeg: number;
  buildingTag: string;
  levels: number | null;
  polygon: LatLon[];
  attribution: string;
};

/** Picks the building that contains the point, else the nearest centroid within maxDistanceM. */
export function pickBuildingFootprint(elements: OverpassElement[], at: LatLon, maxDistanceM = 40): BuildingFootprint | null {
  let best: { el: OverpassElement; contains: boolean; dist: number } | null = null;
  for (const el of elements) {
    if (el.type !== "way" || !el.geometry || el.geometry.length < 4) continue;
    if (!el.tags?.building) continue;
    const local = toLocalMeters(el.geometry, at);
    const contains = pointInPolygon({ x: 0, y: 0 }, local);
    const pts = stripClosing(local);
    const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
    const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
    const dist = contains ? 0 : Math.hypot(cx, cy);
    if (!contains && dist > maxDistanceM) continue;
    if (!best || (contains && !best.contains) || (contains === best.contains && dist < best.dist)) {
      best = { el, contains, dist };
    }
  }
  if (!best) return null;
  const local = toLocalMeters(best.el.geometry!, at);
  const pts = stripClosing(local);
  let perimeter = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    perimeter += Math.hypot(b.x - a.x, b.y - a.y);
  }
  const obb = orientedBoundingBox(local);
  const levelsRaw = Number(best.el.tags?.["building:levels"]);
  return {
    source: "openstreetmap",
    osmId: best.el.id,
    osmUrl: `https://www.openstreetmap.org/way/${best.el.id}`,
    containsPoint: best.contains,
    distanceM: Number(best.dist.toFixed(1)),
    planAreaSqFt: Math.round(polygonAreaM2(local) * FT_PER_M * FT_PER_M),
    lengthFt: Number((obb.lengthM * FT_PER_M).toFixed(1)),
    widthFt: Number((obb.widthM * FT_PER_M).toFixed(1)),
    perimeterFt: Math.round(perimeter * FT_PER_M),
    bearingDeg: Math.round(obb.angleDeg),
    buildingTag: best.el.tags?.building ?? "yes",
    levels: Number.isFinite(levelsRaw) && levelsRaw > 0 ? levelsRaw : null,
    polygon: best.el.geometry!.map((g) => ({ lat: g.lat, lon: g.lon })),
    attribution: "© OpenStreetMap contributors (ODbL)",
  };
}

export function overpassBuildingQuery(at: LatLon, radiusM = 60): string {
  const r = Math.max(5, Math.min(200, Math.round(radiusM)));
  return `[out:json][timeout:20];way["building"](around:${r},${at.lat.toFixed(6)},${at.lon.toFixed(6)});out geom tags;`;
}

/* ---------------- NOAA SPC storm reports ---------------- */

export type StormReportKind = "hail" | "wind" | "tornado";

export type StormReport = {
  kind: StormReportKind;
  timeUtc: string; // ISO
  magnitude: string; // hail inches, wind mph/UNK, tornado EF rating
  hailInches: number | null;
  windMph: number | null;
  location: string;
  county: string;
  state: string;
  lat: number;
  lon: number;
  comments: string;
  distanceMi: number;
  source: string;
};

/** SPC daily report file name stem for a convective day starting at 12Z on `ymd` (YYYY-MM-DD). */
export function spcFileStem(ymd: string): string {
  const [y, m, d] = ymd.split("-");
  return `${y!.slice(2)}${m}${d}`;
}

export function spcReportUrl(ymd: string, kind: StormReportKind): string {
  const file = kind === "tornado" ? "torn" : kind;
  return `https://www.spc.noaa.gov/climo/reports/${spcFileStem(ymd)}_rpts_filtered_${file}.csv`;
}

/** Splits one CSV line honouring double quotes. */
function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i]!;
    if (ch === '"') {
      if (q && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else q = !q;
    } else if (ch === "," && !q) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

export function haversineMi(a: LatLon, b: LatLon): number {
  const R = 3958.8;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLon = ((b.lon - a.lon) * Math.PI) / 180;
  const s =
    Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

function addDays(ymd: string, n: number): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/**
 * Parses an SPC filtered report CSV for the convective day starting 12Z on `fileYmd`.
 * HHMM >= 1200 belongs to fileYmd, earlier times to the next UTC day.
 * Hail "Size" is in hundredths of an inch (e.g. 175 = 1.75 in).
 */
export function parseSpcCsv(csv: string, kind: StormReportKind, fileYmd: string, at: LatLon, radiusMi: number): StormReport[] {
  const lines = csv.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];
  const header = splitCsvLine(lines[0]!).map((h) => h.toLowerCase());
  const idx = (name: string) => header.indexOf(name);
  const iTime = idx("time");
  const iMag = header.findIndex((h) => h === "size" || h === "speed" || h === "f_scale");
  const iLoc = idx("location");
  const iCounty = idx("county");
  const iState = idx("state");
  const iLat = idx("lat");
  const iLon = idx("lon");
  const iCom = idx("comments");
  if (iTime < 0 || iLat < 0 || iLon < 0) return [];
  const out: StormReport[] = [];
  for (const line of lines.slice(1)) {
    const c = splitCsvLine(line);
    // Some SPC files repeat a header row mid-file between categories.
    if ((c[iTime] ?? "").toLowerCase() === "time") continue;
    const lat = Number(c[iLat]);
    const lon = Number(c[iLon]);
    const hhmm = (c[iTime] ?? "").padStart(4, "0");
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || !/^\d{4}$/.test(hhmm)) continue;
    const dist = haversineMi(at, { lat, lon });
    if (dist > radiusMi) continue;
    const hh = Number(hhmm.slice(0, 2));
    const day = hh >= 12 ? fileYmd : addDays(fileYmd, 1);
    const mag = c[iMag] ?? "";
    const magNum = Number(mag);
    out.push({
      kind,
      timeUtc: `${day}T${hhmm.slice(0, 2)}:${hhmm.slice(2)}:00Z`,
      magnitude: kind === "hail" && Number.isFinite(magNum) ? `${(magNum / 100).toFixed(2)} in` : mag,
      hailInches: kind === "hail" && Number.isFinite(magNum) ? Number((magNum / 100).toFixed(2)) : null,
      windMph: kind === "wind" && Number.isFinite(magNum) ? magNum : null,
      location: c[iLoc] ?? "",
      county: c[iCounty] ?? "",
      state: c[iState] ?? "",
      lat,
      lon,
      comments: c[iCom] ?? "",
      distanceMi: Number(dist.toFixed(1)),
      source: "NOAA Storm Prediction Center preliminary local storm reports",
    });
  }
  return out;
}

/** SPC files that can hold reports for a local calendar date (two convective days overlap it). */
export function spcFileDatesForLocalDate(ymd: string): string[] {
  return [addDays(ymd, -1), ymd];
}

/** Keeps reports whose local time (given UTC offset in minutes, e.g. -360 for CST) falls on `ymd`. */
export function filterToLocalDate(reports: StormReport[], ymd: string, utcOffsetMin: number): StormReport[] {
  return reports.filter((r) => {
    const local = new Date(Date.parse(r.timeUtc) + utcOffsetMin * 60_000).toISOString().slice(0, 10);
    return local === ymd;
  });
}

export function summarizeStorm(reports: StormReport[]) {
  const hail = reports.filter((r) => r.kind === "hail");
  const wind = reports.filter((r) => r.kind === "wind");
  const torn = reports.filter((r) => r.kind === "tornado");
  const maxHail = hail.reduce<number | null>((m, r) => (r.hailInches != null && (m == null || r.hailInches > m) ? r.hailInches : m), null);
  const maxWind = wind.reduce<number | null>((m, r) => (r.windMph != null && (m == null || r.windMph > m) ? r.windMph : m), null);
  const nearest = [...reports].sort((a, b) => a.distanceMi - b.distanceMi)[0] ?? null;
  return { hailCount: hail.length, windCount: wind.length, tornadoCount: torn.length, maxHailInches: maxHail, maxWindMph: maxWind, nearest };
}
