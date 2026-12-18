import test from "node:test";
import assert from "node:assert/strict";
import { computeDriftBaseline, emptyWalk, JOBS, toPropertyAsset } from "./model";
import { scanRgbaTileGrid } from "./orthoWorker";

test("computeDriftBaseline computes percentage area delta and material mismatch flags", () => {
  const baseline = computeDriftBaseline({
    source: "carrier_scope",
    claimedAreaSqFt: 2000,
    claimedMaterial: "3-tab fiberglass",
    measuredAreaSqFt: 2300,
    measuredMaterial: "GAF Timberline HDZ",
  });

  assert.equal(baseline.areaDeltaPct, 15);
  assert.equal(baseline.materialMismatch, true);
  assert.equal(baseline.claimedAreaSqFt, 2000);
  assert.equal(baseline.measuredAreaSqFt, 2300);

  const aligned = computeDriftBaseline({
    source: "prior_inspection",
    claimedAreaSqFt: 2000,
    claimedMaterial: "GAF Timberline",
    measuredAreaSqFt: 2000,
    measuredMaterial: "GAF Timberline HDZ",
  });
  assert.equal(aligned.areaDeltaPct, 0);
  assert.equal(aligned.materialMismatch, false);
});

test("toPropertyAsset projects Job and Walk into multi-system asset health metrics", () => {
  const job = JOBS[0]!;
  const walk = {
    ...emptyWalk(),
    frames: 6,
    scaleFt: job.storyFt,
    propertyMeta: {
      apn: "TAR-88412",
      propertyType: "residential" as const,
      yearBuilt: 2016,
    },
  };

  const asset = toPropertyAsset(job, walk, 150);
  assert.equal(asset.apn, "TAR-88412");
  assert.equal(asset.propertyType, "residential");
  assert.equal(asset.systems.length, 3);
  assert.ok(asset.systems.some((s) => s.kind === "roof" && s.replacementCostUsd > 0));
  assert.ok(asset.systems.some((s) => s.kind === "site_drainage"));
  assert.ok(asset.systems.some((s) => s.kind === "facade"));
});

test("scanRgbaTileGrid slices 16x12 overlapping tiles and surfaces spectral anomaly candidates", () => {
  const w = 128;
  const h = 96;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const idx = (y * w + x) * 4;
      // Neutral gray roof with a bright dark hail/warm spot
      const isHotSpot = x > 48 && x < 64 && y > 36 && y < 48;
      rgba[idx] = isHotSpot ? 175 : 105;
      rgba[idx + 1] = isHotSpot ? 115 : 106;
      rgba[idx + 2] = isHotSpot ? 85 : 108;
      rgba[idx + 3] = 255;
    }
  }

  const res = scanRgbaTileGrid(rgba, w, h, {
    north: 32.84,
    south: 32.83,
    east: -97.09,
    west: -97.1,
  });

  assert.equal(res.tileCount, 140); // (16-2)*(12-2)
  assert.ok(res.candidates.length >= 1, "expected at least one anomaly tile");
});
