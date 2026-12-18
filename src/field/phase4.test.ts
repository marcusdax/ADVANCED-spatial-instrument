import test from "node:test";
import assert from "node:assert/strict";
import {
  appendRecord,
  buildEvidenceBundle,
  buildStacFeatureObject,
  buildTakeoffCsv,
  merkleRoot,
  verifyExternalEvidenceBundle,
} from "./chain";
import {
  buildScopeCsv,
  buildScopeSchedule,
  computeDriftBaseline,
  emptyWalk,
  JOBS,
} from "./model";
import type { Packet } from "./store";

test("buildScopeSchedule produces itemized trade lines, O&P, ponding remediation, and carrier drift variance", () => {
  const job = JOBS[0]!;
  const drift = computeDriftBaseline({
    source: "carrier_scope",
    claimedAreaSqFt: 1800,
    claimedMaterial: "3-tab",
    measuredAreaSqFt: 2200,
    measuredMaterial: job.truthLabel,
  });
  const walk = {
    ...emptyWalk(),
    frames: 6,
    scaleFt: job.storyFt,
    ocrConfirmed: true,
    driftBaseline: drift,
    depthRelief: {
      id: "depth-1",
      analyzedAt: "2026-12-15T16:15:00.000Z",
      engine: "Depth Anything V2",
      reliefScore: 54,
      sagIndexPct: 21.4,
      pondingRisk: "high" as const,
      summary: "Basin sag detected.",
      photoSeq: 1,
    },
  };

  const withOp = buildScopeSchedule(job, walk, 150, 0.1, true);
  assert.ok(withOp.items.some((i) => i.code === "RFG TEAR"));
  assert.ok(withOp.items.some((i) => i.code === "RFG IWS"));
  assert.ok(withOp.items.some((i) => i.code === "RFG CRKT" && i.totalUsd === 1350));
  assert.equal(withOp.overheadProfitUsd, Math.round(withOp.subtotalUsd * 0.2));
  assert.equal(withOp.totalRcvUsd, withOp.subtotalUsd + withOp.overheadProfitUsd);
  assert.ok((withOp.carrierDriftVarianceUsd ?? 0) > 0);

  const withoutOp = buildScopeSchedule(job, walk, 150, 0.1, false);
  assert.equal(withoutOp.overheadProfitUsd, 0);
  assert.equal(withoutOp.totalRcvUsd, withoutOp.subtotalUsd);

  const csv = buildScopeCsv(job, withOp);
  assert.ok(csv.includes("RFG TEAR"));
  assert.ok(csv.includes("Total Replacement Cost Value (RCV)"));
});

test("DEPTH_RELIEF custody record seals cleanly and verifyExternalEvidenceBundle detects valid vs tampered bundles", async () => {
  const job = JOBS[0]!;
  const at = "2026-12-15T16:15:00.000Z";
  const walk = {
    ...emptyWalk(),
    frames: 6,
    scaleFt: job.storyFt,
    ocrConfirmed: true,
    depthRelief: {
      id: "depth-2",
      analyzedAt: at,
      engine: "Depth Anything V2",
      reliefScore: 88,
      sagIndexPct: 6.2,
      pondingRisk: "none" as const,
      summary: "Uniform plane relief.",
      photoSeq: 1,
    },
  };

  const r1 = await appendRecord(null, "CONSENT", { job: job.code }, at);
  const r2 = await appendRecord(
    r1,
    "DEPTH_RELIEF",
    {
      reliefScore: walk.depthRelief.reliefScore,
      sagIndexPct: walk.depthRelief.sagIndexPct,
      pondingRisk: walk.depthRelief.pondingRisk,
      engine: walk.depthRelief.engine,
      photoSeq: 1,
    },
    at,
  );
  const r3 = await appendRecord(r2, "SEAL", { tier: "Verified by AUCTUM" }, at);
  const records = [r1, r2, r3];
  const merkle = await merkleRoot(records.map((r) => r.hash));

  const packet: Packet = {
    id: "pkt-p4",
    jobId: job.id,
    code: job.code,
    address: job.address,
    sealedAt: at,
    merkle,
    records,
    tier: "Verified by AUCTUM",
    squares: 22.5,
    areaSqFt: 2250,
    pitch: job.pitchLabel,
    material: job.material,
    bundles: 68,
    atlasFiled: false,
    head: "structnet",
    delegate: "nnapi",
    stride: 2,
    label: job.truthLabel,
  };

  const fix = { mode: "manual" as const };
  const bundleJson = buildEvidenceBundle(packet, job, walk, fix, 155, 0.1);
  const auditValid = await verifyExternalEvidenceBundle(bundleJson);
  assert.equal(auditValid.ok, true);
  assert.equal(auditValid.merkleMatches, true);
  assert.equal(auditValid.recordCount, 3);

  const stac = buildStacFeatureObject(packet, job, fix, walk);
  assert.equal(stac.properties["auctum:relief_score"], 88);
  assert.equal(stac.properties["auctum:ponding_risk"], "none");

  const csv = buildTakeoffCsv(job, walk, 155, 0.1);
  assert.ok(csv.includes('"Depth Relief Score","88/100 (none ponding)"'));

  const tampered = JSON.parse(bundleJson) as { chain: Array<{ body: Record<string, unknown> }> };
  tampered.chain[1]!.body.reliefScore = 10;
  const auditTampered = await verifyExternalEvidenceBundle(JSON.stringify(tampered));
  assert.equal(auditTampered.ok, false);
  assert.equal(auditTampered.failedSeq, 2);
});
