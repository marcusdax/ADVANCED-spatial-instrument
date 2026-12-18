import test from "node:test";
import assert from "node:assert/strict";
import {
  buildCustomJob,
  emptyWalk,
  footprintPlanArea,
  gates,
  geometrySource,
  JOBS,
  materialLabel,
  stormCheckLine,
  stormNote,
  takeoff,
  tierName,
  toPropertyAsset,
} from "./model";

const intake = () =>
  buildCustomJob({ address: "123 Main St", roofArchetype: "hip", pitchRise: 6, storyFt: 9, mapX: 0.5, mapY: 0.5, count: 0 });

test("field-intake jobs carry no invented findings, labels or pay", () => {
  const job = intake();
  assert.equal(job.findings.length, 0);
  assert.equal(job.truthLabel, "");
  assert.equal(job.misread, "");
  assert.equal(job.pay, 0);
  assert.equal(materialLabel(job, emptyWalk()), "No label confirmed");
});

test("geometry source distinguishes demo, estimated and field-measured", () => {
  const job = intake();
  assert.equal(geometrySource(JOBS[0]!, emptyWalk()), "demo");
  assert.equal(geometrySource(job, emptyWalk()), "estimated");
  assert.equal(geometrySource(job, { ...emptyWalk(), measuredFootprint: { w: 50, d: 30 } }), "field-measured");
});

test("estimated geometry and unread labels block sealing", () => {
  const job = intake();
  const walk = { ...emptyWalk(), ocrConfirmed: true };
  const list = gates(job, walk, true, { mode: "gnss", accuracyM: 4 });
  assert.equal(list.find((g) => g.id === "geometry")?.ok, false);
  // ocrConfirmed without an operator-entered label must not pass
  assert.equal(list.find((g) => g.id === "label")?.ok, false);

  const measured = gates({ ...job, truthLabel: "Owens Corning Duration" }, { ...walk, measuredFootprint: { w: 50, d: 30 } }, true, {
    mode: "manual",
  });
  assert.equal(measured.find((g) => g.id === "geometry")?.ok, true);
  assert.equal(measured.find((g) => g.id === "label")?.ok, true);
});

test("measured footprint rescales area and linear edges", () => {
  const job = intake(); // placeholder 40 x 28
  const base = takeoff(job, { ...emptyWalk(), frames: 10 });
  const doubled = takeoff(job, { ...emptyWalk(), frames: 10, measuredFootprint: { w: 80, d: 56 } });
  assert.equal(base.geometry, "estimated");
  assert.equal(doubled.geometry, "field-measured");
  assert.ok(Math.abs(doubled.areaSqFt / base.areaSqFt - 4) < 1e-9);
  assert.ok(Math.abs(doubled.eaveLf / base.eaveLf - 2) < 1e-9);
});

test("seal tiers never claim third-party verification", () => {
  assert.equal(tierName(true, true, 7, "demo"), "Demo packet · not a field record");
  assert.match(tierName(true, true, 7, "field-measured"), /Operator-sealed/);
  for (const s of toPropertyAsset(JOBS[0]!, emptyWalk()).systems) assert.equal(s.basis, "rule-of-thumb estimate");
});

test("schematic (unplaced) intake pins need a GNSS fix; real pins accept manual lock", () => {
  const unplaced = buildCustomJob({ address: "1 A St", roofArchetype: "gable", pitchRise: 6, storyFt: 9, mapX: 0.4, mapY: 0.4, count: 1 });
  assert.equal(unplaced.locationSource, "unplaced");
  const site = (job: typeof unplaced, fix: Parameters<typeof gates>[3]) => gates(job, emptyWalk(), true, fix).find((g) => g.id === "site")!;
  assert.equal(site(unplaced, { mode: "manual" }).ok, false);
  assert.equal(site(unplaced, { mode: "gnss", lat: 32.7, lon: -97.3, accuracyM: 5 }).ok, true);
  const geocoded = buildCustomJob({
    address: "1 A St", roofArchetype: "gable", pitchRise: 6, storyFt: 9, mapX: 0.4, mapY: 0.4, count: 2,
    lat: 32.75, lon: -97.33, locationSource: "geocoded",
  });
  assert.equal(site(geocoded, { mode: "manual" }).ok, true);
});

test("OpenStreetMap footprints are labelled open-data and scale by polygon plan area", () => {
  const job = intake(); // placeholder 40 x 28 = 1120 sq ft plan
  const osmWalk = {
    ...emptyWalk(),
    frames: 10,
    measuredFootprint: { w: 50, d: 30 },
    footprintSource: "osm" as const,
    footprintPlanAreaSqFt: 1400, // L-shaped: less than the 1500 bounding box
  };
  assert.equal(geometrySource(job, osmWalk), "open-data");
  assert.equal(footprintPlanArea(osmWalk), 1400);
  const base = takeoff(job, { ...emptyWalk(), frames: 10 });
  const osm = takeoff(job, osmWalk);
  assert.ok(Math.abs(osm.areaSqFt / base.areaSqFt - 1400 / 1120) < 0.01);
  assert.equal(gates(job, osmWalk, true, { mode: "manual" }).find((g) => g.id === "geometry")?.ok, true);
});

test("storm note prefers the NOAA check over the job note", () => {
  const job = intake();
  assert.equal(stormNote(job, emptyWalk()), "No storm data linked to this job");
  const line = stormNote(job, {
    ...emptyWalk(),
    stormCheck: {
      date: "2026-05-28", radiusMi: 10, checkedAt: "2026-05-29T00:00:00Z", hailCount: 2, windCount: 0, tornadoCount: 0,
      maxHailInches: 1.75, maxWindMph: null, nearestMi: 2.1, nearestLabel: "1.75 in hail, 2 N Fort Worth", complete: true,
      source: "NOAA SPC",
    },
  });
  assert.match(line, /2 hail \(max 1\.75 in\) within 10 mi on 2026-05-28; nearest 2\.1 mi/);
  assert.equal(stormCheckLine({
    date: "2026-05-28", radiusMi: 5, checkedAt: "", hailCount: 0, windCount: 0, tornadoCount: 0, maxHailInches: null,
    maxWindMph: null, nearestMi: null, nearestLabel: null, complete: false, source: "",
  }), "No reports within 5 mi on 2026-05-28. NOAA SPC preliminary reports, partial fetch.");
});
