import test from "node:test";
import assert from "node:assert/strict";
import {
  filterToLocalDate,
  orientedBoundingBox,
  overpassBuildingQuery,
  parseSpcCsv,
  pickBuildingFootprint,
  polygonAreaM2,
  spcFileDatesForLocalDate,
  spcReportUrl,
  summarizeStorm,
  type OverpassElement,
} from "./openData";

const O = { lat: 32.75, lon: -97.33 };
const kx = 111_320 * Math.cos((O.lat * Math.PI) / 180);
// Build a lat/lon rectangle from metres, optionally rotated, centred at (cx, cy) metres from O.
function rect(cx: number, cy: number, w: number, h: number, rotDeg = 0) {
  const r = (rotDeg * Math.PI) / 180;
  const corners = [
    [-w / 2, -h / 2],
    [w / 2, -h / 2],
    [w / 2, h / 2],
    [-w / 2, h / 2],
    [-w / 2, -h / 2],
  ];
  return corners.map(([x, y]) => {
    const rx = x! * Math.cos(r) - y! * Math.sin(r) + cx;
    const ry = x! * Math.sin(r) + y! * Math.cos(r) + cy;
    return { lat: O.lat + ry / 111_320, lon: O.lon + rx / kx };
  });
}

test("polygon area and oriented box recover a rotated 20 x 12 m rectangle", () => {
  const pts = [
    { x: 0, y: 0 },
    { x: 20, y: 0 },
    { x: 20, y: 12 },
    { x: 0, y: 12 },
  ];
  assert.ok(Math.abs(polygonAreaM2(pts) - 240) < 1e-9);
  const r = 0.6;
  const rot = pts.map((p) => ({ x: p.x * Math.cos(r) - p.y * Math.sin(r), y: p.x * Math.sin(r) + p.y * Math.cos(r) }));
  const obb = orientedBoundingBox(rot);
  assert.ok(Math.abs(obb.lengthM - 20) < 1e-6);
  assert.ok(Math.abs(obb.widthM - 12) < 1e-6);
});

test("pickBuildingFootprint prefers the building containing the point and reports feet", () => {
  const els: OverpassElement[] = [
    { type: "way", id: 1, tags: { building: "house" }, geometry: rect(0, 0, 15, 10, 30) },
    { type: "way", id: 2, tags: { building: "garage" }, geometry: rect(25, 0, 6, 6) },
    { type: "way", id: 3, tags: { highway: "residential" }, geometry: rect(0, 0, 100, 2) },
  ];
  const fp = pickBuildingFootprint(els, O)!;
  assert.equal(fp.osmId, 1);
  assert.equal(fp.containsPoint, true);
  // 150 m2 = 1614.6 sq ft
  assert.ok(Math.abs(fp.planAreaSqFt - 1615) <= 2, String(fp.planAreaSqFt));
  assert.ok(Math.abs(fp.lengthFt - 49.2) < 0.3, String(fp.lengthFt));
  assert.ok(Math.abs(fp.widthFt - 32.8) < 0.3, String(fp.widthFt));
  assert.match(fp.attribution, /OpenStreetMap/);
});

test("pickBuildingFootprint returns null when nothing is near", () => {
  const els: OverpassElement[] = [{ type: "way", id: 9, tags: { building: "yes" }, geometry: rect(200, 200, 10, 10) }];
  assert.equal(pickBuildingFootprint(els, O, 40), null);
  assert.match(overpassBuildingQuery(O, 60), /around:60,32\.750000,-97\.330000/);
});

const HAIL_CSV = `Time,Size,Location,County,State,Lat,Lon,Comments
2215,175,2 N Fort Worth,Tarrant,TX,32.78,-97.33,Quarter to golf ball hail. (FWD)
0130,100,Arlington,Tarrant,TX,32.73,-97.11,"Hail covering ground, ""quarter"" size (FWD)"
2300,250,Far Away,Lubbock,TX,33.58,-101.85,Not near
`;

test("parseSpcCsv converts hundredths to inches, rolls pre-12Z times to next day, filters radius", () => {
  const rows = parseSpcCsv(HAIL_CSV, "hail", "2026-05-28", O, 25);
  assert.equal(rows.length, 2);
  assert.equal(rows[0]!.hailInches, 1.75);
  assert.equal(rows[0]!.timeUtc, "2026-05-28T22:15:00Z");
  assert.equal(rows[1]!.timeUtc, "2026-05-29T01:30:00Z");
  assert.match(rows[1]!.comments, /"quarter"/);
  assert.equal(spcReportUrl("2026-05-28", "tornado"), "https://www.spc.noaa.gov/climo/reports/260528_rpts_filtered_torn.csv");
});

test("local-date filtering keeps evening CST storms on the same calendar day", () => {
  const rows = parseSpcCsv(HAIL_CSV, "hail", "2026-05-28", O, 25);
  // 22:15Z = 17:15 CDT (UTC-5) on the 28th; 01:30Z on 29th = 20:30 CDT on the 28th
  const local = filterToLocalDate(rows, "2026-05-28", -300);
  assert.equal(local.length, 2);
  assert.deepEqual(spcFileDatesForLocalDate("2026-05-28"), ["2026-05-27", "2026-05-28"]);
  const s = summarizeStorm(local);
  assert.equal(s.maxHailInches, 1.75);
  assert.equal(s.hailCount, 2);
});
