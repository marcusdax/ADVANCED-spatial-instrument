// Masternex edge / federated / recorder client for Field Wright.
//
// P2-B (edge/IoT pilot): enroll this device with the Masternex edge registry, attest identity,
// stream telemetry + anomaly summaries, and attest on-device inferences with a digest-only record.
//
// P3 (federated AVM/roof-model learning): submit a differentially-private PRINCE local update
// (no raw photos leave the device — Firestore already forbids base64 blobs, and PRINCE keeps raw
// gradients local).
//
// All calls route through the server's SSRF-safe relay (`/api/v1/masternex/relay`), which only
// forwards to an allowlisted set of Masternex `/v1/*` paths and only to the configured gateway.
//
// Field names below match Masternex's actual request schemas (verified against the gateway):
// enroll = {device_id, public_key, model, firmware_hash, capabilities, tenant_id, proof};
// recorder = {engine, action, input_digest, output_digest, status, latency_ms, metadata, agent_id};
// ingest takes a free-form `summary` dict keyed by `device_id`.

export interface MasternexRelayEnvelope<T> {
  status: number;
  data: T | null;
  error?: string;
}

async function masternexFetch<T>(
  path: string,
  method: 'GET' | 'POST' = 'POST',
  body?: unknown,
  apiKey?: string,
  token?: string,
): Promise<T> {
  const res = await fetch('/api/v1/masternex/relay', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path, method, body, apiKey, token }),
  });
  const json = (await res.json().catch(() => null)) as MasternexRelayEnvelope<T> | null;
  if (!res.ok || !json || json.error) {
    throw new Error(json?.error || `Masternex relay HTTP ${res.status}`);
  }
  return json.data as T;
}

// ---- P2-B: edge device identity, attestation, telemetry ----

export interface EnrollEdgeDeviceInput {
  deviceId: string; // "fw-device-01"
  publicKey: Record<string, unknown>; // device attestation public key (JWK or PEM-dict)
  model: string; // device model string
  firmwareHash: string; // 64-hex firmware/build hash
  proof: string; // signed enrollment proof (covers the requested tenant)
  capabilities?: Record<string, unknown>;
  tenantId?: string;
}

export interface EnrollEdgeDeviceResult {
  certificate?: Record<string, unknown>;
  [key: string]: unknown;
}

export function enrollEdgeDevice(input: EnrollEdgeDeviceInput, apiKey?: string, token?: string) {
  return masternexFetch<EnrollEdgeDeviceResult>(
    '/v1/edge/devices/enroll',
    'POST',
    {
      device_id: input.deviceId,
      public_key: input.publicKey,
      model: input.model,
      firmware_hash: input.firmwareHash,
      capabilities: input.capabilities ?? {},
      tenant_id: input.tenantId,
      proof: input.proof,
    },
    apiKey,
    token,
  );
}

/** Two-step attestation. Call with no `response` to get a challenge; call again with the signed response. */
export function attestEdgeDevice(
  deviceId: string,
  response?: Record<string, unknown>,
  apiKey?: string,
  token?: string,
) {
  return masternexFetch<{ challenge?: string; ok?: boolean; [key: string]: unknown }>(
    `/v1/edge/devices/${encodeURIComponent(deviceId)}/attest`,
    'POST',
    response ? { response } : {},
    apiKey,
    token,
  );
}

export interface EdgeSensorSample {
  kind: string; // "wbgt" | "thermal" | "battery" | "gps" | "imu" | "barometer" ...
  value: number;
  unit: string;
}

export interface EdgeAnomaly {
  rule: string; // e.g. "wbgt_exceeded" | "thermal_delta" | "roof_slope_outlier"
  score: number; // 0..1
  detail: string;
}

export interface EdgeTelemetryInput {
  deviceId: string;
  ts: string; // ISO-8601
  gps?: { lat: number; lng: number; altMeters?: number };
  sensors: EdgeSensorSample[];
  anomalies?: EdgeAnomaly[];
  jobCode?: string;
  [key: string]: unknown;
}

export function ingestEdgeTelemetry(input: EdgeTelemetryInput, apiKey?: string, token?: string) {
  const { deviceId, ...rest } = input;
  return masternexFetch<{ accepted?: number; status?: string; [key: string]: unknown }>(
    '/v1/edge/ingest',
    'POST',
    { device_id: deviceId, ...rest },
    apiKey,
    token,
  );
}

// ---- P0-A parity: digest-only attestation of an on-device model call ----

export interface RecordInferenceInput {
  engine: string; // e.g. "roofstructnet" | "yolov8-obb" | "sam2" | "paddleocr"
  action?: string; // default "call"
  inputDigest?: string; // SHA-256 hex
  outputDigest?: string; // SHA-256 hex
  status?: 'ok' | 'error';
  latencyMs?: number;
  metadata?: Record<string, unknown>;
  agentId?: string;
}

export function recordInference(input: RecordInferenceInput, apiKey?: string, token?: string) {
  return masternexFetch<{ eventId?: string; seq?: number; packetId?: string; [key: string]: unknown }>(
    '/v1/recorder/events',
    'POST',
    {
      engine: input.engine,
      action: input.action ?? 'call',
      input_digest: input.inputDigest,
      output_digest: input.outputDigest,
      status: input.status ?? 'ok',
      latency_ms: input.latencyMs,
      metadata: input.metadata ?? {},
      agent_id: input.agentId,
    },
    apiKey,
    token,
  );
}

// ---- P3: PRINCE federated learning ----
// NOTE: the exact `/v1/prince/rounds` request body is the PRINCE client-runtime protocol; confirm
// field names against your gateway's OpenAPI before relying on it in production.

export interface FederatedRoundInput {
  clientId: string;
  round: number;
  modelKey: string; // e.g. "roof-defect-detector"
  update: {
    weightsDigest: string; // SHA-256 of the clipped/noised local update
    numSamples: number;
    epsilon: number; // DP budget consumed
    delta: number;
  };
}

export function submitFederatedRound(input: FederatedRoundInput, apiKey?: string, token?: string) {
  return masternexFetch<{ accepted: boolean; round?: number; payoutMicro?: number }>(
    '/v1/prince/rounds',
    'POST',
    input,
    apiKey,
    token,
  );
}

// ---- Ledger verification (offline audit) ----

export function verifyMasternexLedger(apiKey?: string, token?: string) {
  return masternexFetch<{ ok?: boolean; records?: number; head?: string }>(
    '/v1/ledger/verify',
    'GET',
    undefined,
    apiKey,
    token,
  );
}

// ---- Gateway reachability (server-side status probe) ----

export interface MasternexFleetStatus {
  reachable: boolean;
  status?: number;
  error?: string;
  data?: unknown;
}

export async function fetchMasternexFleetStatus(): Promise<MasternexFleetStatus> {
  const res = await fetch('/api/v1/masternex/status');
  return (await res.json()) as MasternexFleetStatus;
}

/**
 * Enroll + request an attestation challenge for the current device. The actual enrollment proof
 * (`EnrollEdgeDeviceInput.proof`) and the challenge response must be produced by the device's
 * secure-element / key store, so a one-shot bootstrap is intentionally not provided here.
 */
export async function bootstrapEdgeDevice(
  input: EnrollEdgeDeviceInput,
  apiKey?: string,
  token?: string,
): Promise<{ enrolled: EnrollEdgeDeviceResult; challenge?: string }> {
  const enrolled = await enrollEdgeDevice(input, apiKey, token);
  const att = await attestEdgeDevice(input.deviceId, undefined, apiKey, token);
  return { enrolled, challenge: att.challenge };
}
