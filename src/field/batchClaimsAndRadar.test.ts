import test from "node:test";
import assert from "node:assert/strict";
import { computeDriftBaseline, emptyWalk, JOBS, takeoff } from "./model";
import { generateBatchClaimsPdf, summarizeBatchClaims } from "./batchClaimsPdf";
import { stepRadarValues } from "./radarMath";
import type { Packet } from "./store";

function buildMockPacket(jobIndex: number): Packet {
  const job = JOBS[jobIndex]!;
  const sheet = takeoff(job, emptyWalk(), null);
  return {
    id: `pkt-${job.id}`,
    jobId: job.id,
    code: job.code,
    address: job.address,
    sealedAt: "2026-12-15T12:00:00.000Z",
    merkle: `${(jobIndex + 1).toString(16).repeat(64)}`.slice(0, 64),
    records: [
      {
        seq: 0,
        kind: "CONSENT",
        at: "2026-12-15T11:55:00.000Z",
        prev: "0".repeat(64),
        hash: "a".repeat(64),
        body: { code: job.code },
      },
      {
        seq: 1,
        kind: "SEAL",
        at: "2026-12-15T12:00:00.000Z",
        prev: "a".repeat(64),
        hash: "b".repeat(64),
        body: { parcel: job.id },
      },
    ],
    tier: "sealed",
    squares: Number(sheet.orderSquares.toFixed(2)),
    areaSqFt: Math.round(sheet.areaSqFt),
    pitch: `${job.pitchRise}/12`,
    material: job.truthLabel,
    bundles: sheet.bundles,
    atlasFiled: false,
    head: "structnet",
    delegate: "nnapi",
    stride: 2,
    label: job.truthLabel,
  };
}

test("summarizeBatchClaims aggregates multi-parcel squares, RCV, and drift variance", () => {
  const j0 = JOBS[0]!;
  const j1 = JOBS[1]!;
  const walk0Draft = {
    ...emptyWalk(),
    frames: j0.frameTarget,
    merged: true,
    ocrConfirmed: true,
    scaleFt: j0.storyFt,
  };
  const measuredArea = takeoff(j0, walk0Draft, null).areaSqFt;
  const driftBaseline = computeDriftBaseline({
    source: "carrier_scope",
    claimedAreaSqFt: Math.max(400, Math.round(measuredArea - 320)),
    claimedMaterial: "3-Tab 25-yr",
    measuredAreaSqFt: measuredArea,
    measuredMaterial: j0.truthLabel,
  });
  const walk0 = {
    ...walk0Draft,
    driftBaseline,
  };
  const walk1 = {
    ...emptyWalk(),
    frames: j1.frameTarget,
    merged: true,
    ocrConfirmed: true,
    scaleFt: j1.storyFt,
  };

  const summary = summarizeBatchClaims({
    packets: [buildMockPacket(0), buildMockPacket(1)],
    jobs: JOBS,
    walks: { [j0.id]: walk0, [j1.id]: walk1 },
    fixes: {},
    unitCostPerSquare: 145,
  });

  assert.equal(summary.sealedCount, 2);
  assert.equal(summary.driftAlertCount, 1);
  assert.equal(summary.totalRecordsCount, 4);
  assert.ok(summary.totalOrderSquares > 20);
  assert.ok(summary.totalFieldRcvUsd > 10000);
  assert.ok(summary.totalCarrierVarianceUsd !== 0);
});

test("generateBatchClaimsPdf outputs multi-page PDF bytes covering cover index and all sealed dossiers", () => {
  const j0 = JOBS[0]!;
  const j1 = JOBS[1]!;
  const result = generateBatchClaimsPdf({
    packets: [buildMockPacket(0), buildMockPacket(1)],
    jobs: JOBS,
    walks: {
      [j0.id]: { ...emptyWalk(), frames: j0.frameTarget, merged: true, ocrConfirmed: true },
      [j1.id]: { ...emptyWalk(), frames: j1.frameTarget, merged: true, ocrConfirmed: true },
    },
    fixes: {},
    unitCostPerSquare: 145,
    regionLabel: "DFW-SOUTH-CLAIMS",
    save: false,
  });

  assert.equal(result.packetCount, 2);
  assert.ok(result.pageCount >= 3, "expected cover page + at least one page per sealed parcel");
  assert.match(result.filename, /^fieldwright-regional-claims-batch-\d{8}\.pdf$/);
  const header = new TextDecoder().decode(result.pdfBytes.slice(0, 5));
  assert.equal(header, "%PDF-");
});

test("stepRadarValues interpolates smoothly toward target and snaps cleanly", () => {
  const start = [0.2, 0.4, 0.8];
  const target = [0.9, 0.4, 0.5];

  const unchanged = stepRadarValues(start, target, 0);
  assert.deepEqual(unchanged, start);

  const mid = stepRadarValues(start, target, 0.5);
  assert.ok(Math.abs(mid[0]! - 0.55) < 1e-6);
  assert.equal(mid[1], 0.4);
  assert.ok(Math.abs(mid[2]! - 0.65) < 1e-6);

  const snapped = stepRadarValues([0.8998, 0.4, 0.5001], target, 0.8);
  assert.deepEqual(snapped, target);
});
