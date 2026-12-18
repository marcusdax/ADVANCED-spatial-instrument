import test from "node:test";
import assert from "node:assert/strict";
import {
  buildCustomJob,
  emptyWalk,
  gates,
  geometrySource,
  JOBS,
  materialLabel,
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
