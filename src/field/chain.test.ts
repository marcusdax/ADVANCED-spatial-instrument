import test from "node:test";
import assert from "node:assert/strict";
import {
  appendRecord,
  buildEvidenceBundle,
  buildStacFeatureObject,
  buildTakeoffCsv,
  merkleRoot,
  simulateTamperCheck,
  verifyChain,
} from "./chain";
import { computeDriftBaseline, emptyWalk, JOBS } from "./model";
import type { Packet } from "./store";

test("SHA-256 chain accepts OCR_DOC and DRIFT_BASELINE records and detects tampering", async () => {
  const at = "2026-12-15T16:00:00.000Z";
  let rec = await appendRecord(null, "CONSENT", { job: "FW-1841", faces: false }, at);
  const r1 = rec;
  rec = await appendRecord(
    rec,
    "OCR_DOC",
    {
      docId: "ocr-1",
      docType: "shingle_wrapper",
      filename: "wrapper.jpg",
      sha256: "a".repeat(64),
      sourceEngine: "masternex_qwen_vl",
      confidence: 0.92,
    },
    at,
  );
  const r2 = rec;
  rec = await appendRecord(
    rec,
    "DRIFT_BASELINE",
    {
      baselineId: "base-1",
      source: "carrier_scope",
      claimedAreaSqFt: 2000,
      measuredAreaSqFt: 2240,
      areaDeltaPct: 12,
      materialMismatch: false,
    },
    at,
  );
  const r3 = rec;
  rec = await appendRecord(rec, "ATTEST", { squares: 22.4, area: 2240 }, at);
  const r4 = rec;

  const chain = [r1, r2, r3, r4];
  const check = await verifyChain(chain);
  assert.equal(check.ok, true);

  const tampered = await simulateTamperCheck(chain);
  assert.equal(tampered.ok, false);
  assert.equal(tampered.failedSeq, 4);
});

test("Evidence JSON, STAC GeoJSON, and Takeoff CSV include property intelligence, drift, and OCR docs", async () => {
  const job = JOBS[0]!;
  const drift = computeDriftBaseline({
    source: "carrier_scope",
    claimedAreaSqFt: 1800,
    claimedMaterial: "3-tab",
    measuredAreaSqFt: 2050,
    measuredMaterial: job.truthLabel,
  });
  const walk = {
    ...emptyWalk(),
    frames: 6,
    scaleFt: job.storyFt,
    ocrConfirmed: true,
    driftBaseline: drift,
    propertyMeta: {
      apn: "TAR-9011",
      propertyType: "commercial" as const,
      yearBuilt: 2018,
    },
    extractedDocs: [
      {
        id: "ocr-test",
        docType: "shingle_wrapper" as const,
        filename: "label.jpg",
        rawText: "GAF Timberline HDZ",
        structuredFields: { materialSpec: job.truthLabel },
        confidence: 0.91,
        sha256: "b".repeat(64),
        sourceEngine: "gemini_vision" as const,
        extractedAt: "2026-12-15T16:00:00.000Z",
      },
    ],
  };

  const r1 = await appendRecord(null, "CONSENT", { job: job.code }, "2026-12-15T16:00:00.000Z");
  const merkle = await merkleRoot([r1.hash]);
  const packet: Packet = {
    id: "pkt-test",
    jobId: job.id,
    code: job.code,
    address: job.address,
    sealedAt: "2026-12-15T16:00:00.000Z",
    merkle,
    records: [r1],
    tier: "Verified by AUCTUM",
    squares: 20.5,
    areaSqFt: 2050,
    pitch: job.pitchLabel,
    material: job.material,
    bundles: 62,
    atlasFiled: false,
    head: "structnet",
    delegate: "nnapi",
    stride: 2,
    label: job.truthLabel,
  };

  const fix = { mode: "manual" as const };
  const bundle = JSON.parse(buildEvidenceBundle(packet, job, walk, fix)) as {
    rig: { extractedDocs: unknown[] };
    propertyIntelligence: { asset: { propertyType: string; apn?: string }; driftBaseline: { areaDeltaPct: number } };
  };
  assert.equal(bundle.rig.extractedDocs.length, 1);
  assert.equal(bundle.propertyIntelligence.asset.propertyType, "commercial");
  assert.equal(bundle.propertyIntelligence.asset.apn, "TAR-9011");
  assert.equal(bundle.propertyIntelligence.driftBaseline.areaDeltaPct, drift.areaDeltaPct);

  const stac = buildStacFeatureObject(packet, job, fix, walk);
  assert.equal(stac.properties["auctum:property_type"], "commercial");
  assert.equal(stac.properties["auctum:drift_pct"], drift.areaDeltaPct);

  const csv = buildTakeoffCsv(job, walk, 150, null);
  assert.ok(csv.includes('"Property Type","commercial"'));
  assert.ok(csv.includes('"APN","TAR-9011"'));
  assert.ok(csv.includes('"OCR Docs Linked","1"'));
});
