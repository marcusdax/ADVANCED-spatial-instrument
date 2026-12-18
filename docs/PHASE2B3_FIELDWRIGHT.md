# Field Wright — P2-B (edge/IoT pilot) & P3 (federated learning)

This documents the edge/federated integration layer added to the Field Wright spatial instrument,
mapping the two remaining roadmap phases onto the Masternex.os engines and the on-device model stack.

## What Field Wright already has (the foundation)

- **On-device inference** (`src/field/edgeAi.ts`) via `@huggingface/transformers` — RoofStructNet,
  YOLOv8-OBB, OBMv2, SAM 2, PaddleOCR, 3DGS, CLIP tile classification, plus offline OCR/transcription.
  `EdgeEcosystem` already enumerates `huggingface | google-edge | masternex | roboflow | xda-npu`.
- **Consent-to-seal chain** (`src/field/chain.ts`) — RFC SHA-256 `digestHex` / `appendRecord` /
  `merkleRoot` / `verifyChain`, STAC-compliant evidence bundles.
- **Firestore immutability** (`security_spec.md`) — sealed packets are append-only, no base64 blobs,
  strict ownership, temporal integrity.
- **Masternex chat/OCR relay** (`server.ts` `/api/v1/masternex/chat`, `/api/v1/ocr/extract`) with an
  SSRF guard and `MASTERNEX_GATEWAY_URL`.

## What was added (this change)

| Artifact | Purpose |
|---|---|
| `src/field/masternex.ts` | Typed client for **edge identity/attestation/telemetry** (P2-B), **digest-only recorder** (P0-A parity), and **PRINCE federated rounds** (P3). |
| `server.ts` → `POST /api/v1/masternex/relay` | SSRF-safe, **allowlist-only** forward to `MASTERNEX_GATEWAY_URL` for a fixed set of `/v1/*` paths (never arbitrary URLs). |
| `server.ts` → `GET /api/v1/masternex/status` | Gateway reachability probe for the fleet desk. |

### P2-B — Edge/IoT pilot

`masternex.ts` exposes:

- `enrollEdgeDevice` → `POST /v1/edge/devices/enroll` — register this phone/tablet as an attested edge node.
- `attestEdgeDevice` → `POST /v1/edge/devices/{id}/attest` — prove identity by signing a challenge nonce.
- `ingestEdgeTelemetry` → `POST /v1/edge/ingest` — stream WBGT/thermal/battery/GPS samples and
  **anomaly summaries** (e.g. `wbgt_exceeded`, `thermal_delta`, `roof_slope_outlier`).
- `bootstrapEdgeDevice` — enroll + attest + (WebCrypto ECDSA P-256) sign the nonce in one call.

This turns the offline-first field instrument into a **registered, attested fleet node** whose
safety/anomaly telemetry is ledgered — the "property/roof IoT pilot" without shipping separate hardware:
the phone's own sensors (WBGT, thermal, camera, IMU) are the instrument.

### P3 — Federated learning (PRINCE)

- `submitFederatedRound` → `POST /v1/prince/rounds` — submit a **differentially-private** local update
  (weights digest + sample count + ε/δ), so roof-defect/segmentation models improve across crews and
  insurers **without pooling raw photos** — a direct answer to the Firestore "no base64 blobs" rule.
- `recordInference` → `POST /v1/recorder/events` — digest-only attestation of each on-device model call.

## Relay security posture

- Base URL comes **only** from server env `MASTERNEX_GATEWAY_URL` (http/https), never from the client.
- Path must be in the allowlist or match the two device-id templates; no `..`, no query, length-capped.
- Requests carry an optional `X-API-Key`; timeouts are bounded (`AbortSignal.timeout`).
- The existing user-supplied chat/OCR endpoint URL path keeps its stricter public-HTTPS guard.

## Pilot plan

1. **P2-B (90 days):** one crew, 5–10 devices. Enroll each device, stream WBGT/thermal/battery telemetry
   plus anomaly summaries; measure alert precision, false-alarm rate, and audit-request turnaround.
   Ships once `MASTERNEX_GATEWAY_URL` points at a running Masternex gateway (`/v1/edge/*`, `/v1/recorder/*`).
2. **P3 (quarter 2+):** fine-tune a small roof-defect head per crew on consenting, on-device data;
   aggregate via PRINCE with enforced ε budget; ledger each round. Start with a synthetic/eval baseline
   against a centrally-trained model before inviting a carrier.

## Vision model training path (Roboflow → HF)

For a task-specific on-device roof model (e.g. hail-bruise vs. intact shingle):

1. Label exterior/roof imagery in **Roboflow** (classes: intact, hail-bruise, wind-crease, ponding, flashing).
2. Train with the `huggingface-vision-trainer` skill (MobileNetV3 / YOLOv8 / ViT) on HF Jobs (GPU).
3. Export to a format `@huggingface/transformers` can load on-device (ONNX/GGUF), or run via HF Inference.
4. Swap into `edgeAi.ts` `EDGE_MODELS` / `runOfflineDefectScreening`, and begin PRINCE rounds for it.

## Verification status (this session)

- **Sidecar up:** `pip install -e ".[dev,mcp]"` then `python -m masternex.cli serve --port 8787`
  (port 8080 is Windows-reserved here). `/health` 200; `/v1/*` requires a Bearer token or `X-API-Key`.
- **Auth:** dev tokens mint via `POST /v1/auth/token` (29 scopes); the gateway warns it is using the
  insecure dev JWT secret until `MASTERNEX_JWT_SECRET` is set.
- **Loop closed:** Field Wright → `/api/v1/masternex/relay` → Masternex performed a real ledger write:
  `POST /v1/recorder/events` returned `{seq:1, record_hash}` and `GET /v1/ledger/verify` went
  `records:0 → 1` with a matching head hash.
- **Client corrected:** `masternex.ts` field names now match Masternex's actual schemas
  (`engine` not `model`; `device_id`/`public_key`/`firmware_hash`/`proof` for enroll; free-form
  `summary` for ingest; two-step challenge for attest).
- **MCP connector already built:** `python -m masternex.mcp_server` exposes **17 read-only tools**
  (`status_matrix`, `nade_eval`, `pipeline_demo`, `audit_verify`, `compliance_audit`,
  `byok_attested_infer`, `academic_federated_search` (Nature/OpenAlex/arXiv/PubMed), `pwa_edge_bundle`,
  `auctum_suite_eval`, `fulcrum_report`, `tlog_checkpoint`, …). Register `.mcp.json` in a host to use them.

Remaining (not yet verified): the exact `/v1/prince/rounds` federated body (PRINCE client-runtime
protocol) and the full enroll→attest signing ceremony, which requires the device's secure-element key
(see `docs/DEVICE_PLANE.md`).
