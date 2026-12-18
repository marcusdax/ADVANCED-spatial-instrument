import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_DAMAGE_MODELS, damageKind, normalizeRoboflowDetections, parseModelList } from "./vision";

test("normalizes Roboflow centre boxes to 0..1 corners and filters by confidence", () => {
  // Real response shape from roof-hail-damage/5 on a 640x640 shingle photo.
  const resp = {
    image: { width: 640, height: 640 },
    predictions: [
      { x: 228.5, y: 572.5, width: 151, height: 135, confidence: 0.825, class: "hail-damage", detection_id: "a" },
      { x: 584.5, y: 442.5, width: 111, height: 123, confidence: 0.815, class: "hail-damage", detection_id: "b" },
      { x: 10, y: 10, width: 20, height: 20, confidence: 0.2, class: "hail-damage" },
    ],
  };
  const d = normalizeRoboflowDetections(resp, "roof-hail-damage/5", 0.4);
  assert.equal(d.length, 2);
  assert.equal(d[0]!.kind, "hail");
  assert.ok(Math.abs(d[0]!.box.x0 - (228.5 - 75.5) / 640) < 1e-9);
  assert.ok(Math.abs(d[0]!.box.y1 - 1) < 1e-9); // 572.5 + 67.5 = 640
  assert.ok(d[1]!.box.x1 <= 1);
});

test("rejects responses without image size and parses model lists safely", () => {
  assert.deepEqual(normalizeRoboflowDetections({ predictions: [] }, "m/1"), []);
  assert.deepEqual(parseModelList(undefined), DEFAULT_DAMAGE_MODELS);
  assert.deepEqual(parseModelList("acme-roof/3, bad model, ../x/1,other/12"), ["acme-roof/3", "other/12"]);
  assert.equal(damageKind("Hail Impact"), "hail");
  assert.equal(damageKind("wind-damage"), "wind");
  assert.equal(damageKind("Blister"), "other");
});
