import test from "node:test";
import assert from "node:assert/strict";
import { runOfflineDepthRelief, summarizeDepthField } from "./edgeAi";
import { emptyWalk, JOBS, toPropertyAsset } from "./model";
import { assertDirtyDozenSpec, DIRTY_DOZEN_PAYLOADS } from "../../firestore.rules.test";

test("summarizeDepthField flags high ponding risk for basin sag on low-slope assemblies", () => {
  const lowSlopeJob = JOBS.find((j) => j.pitchRise < 2) ?? JOBS[0]!;
  const w = 16;
  const h = 16;
  const basin = new Float32Array(w * h);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const dx = (x / w - 0.5) * 2;
      const dy = (y / h - 0.5) * 2;
      basin[y * w + x] = 0.85 - 0.65 * Math.exp(-(dx * dx + dy * dy) * 2.5);
    }
  }

  const res = summarizeDepthField(basin, w, h, lowSlopeJob, "Depth Anything V2 Test", 1);
  assert.ok(res.sagIndexPct >= 18, `expected high sag index, got ${res.sagIndexPct}`);
  assert.equal(res.pondingRisk, "high");
  assert.equal(res.photoSeq, 1);
  assert.ok(res.reliefScore >= 20 && res.reliefScore <= 98);
});

test("summarizeDepthField scores uniform planar relief as low/none ponding risk", () => {
  const steepJob = JOBS.find((j) => j.pitchRise >= 6) ?? JOBS[0]!;
  const w = 16;
  const h = 16;
  const flat = new Float32Array(w * h).fill(0.5);

  const res = summarizeDepthField(flat, w, h, steepJob, "Depth Anything V2 Test", null);
  assert.equal(res.sagIndexPct, 1.5);
  assert.equal(res.pondingRisk, "none");
  assert.equal(res.reliefScore, 98);
});

test("runOfflineDepthRelief produces deterministic offline depth relief without DOM or downloads", async () => {
  const lowSlopeJob = JOBS.find((j) => j.pitchRise < 2) ?? JOBS[0]!;
  const res = await runOfflineDepthRelief("", lowSlopeJob, false, 2);

  assert.equal(res.engine, "On-Device Luminance Relief Fallback (Uncached Offline)");
  assert.equal(res.photoSeq, 2);
  assert.ok(res.sagIndexPct > 10);
  assert.ok(res.pondingRisk === "moderate" || res.pondingRisk === "high");
  assert.ok(res.summary.length > 10);
});

test("emptyWalk initializes depthRelief as null and toPropertyAsset computes systems cleanly", () => {
  const walk = emptyWalk();
  assert.equal(walk.depthRelief, null);

  const asset = toPropertyAsset(JOBS[0]!, walk, 150);
  assert.equal(asset.id, JOBS[0]!.id);
  assert.equal(asset.code, JOBS[0]!.code);
  assert.equal(asset.systems.length, 3);
  assert.ok(asset.systems.reduce((sum, s) => sum + s.replacementCostUsd, 0) > 0);
});

test("Dirty Dozen Firestore security TDD payload matrix is complete", () => {
  assert.equal(DIRTY_DOZEN_PAYLOADS.length, 12);
  assert.equal(assertDirtyDozenSpec(), true);
});
