import { getApp, getApps, initializeApp } from "firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from "firebase/auth";
import {
  collection,
  doc,
  getDoc,
  getDocFromCache,
  getDocFromServer,
  getDocs,
  getDocsFromCache,
  getFirestore,
  initializeFirestore,
  limit,
  persistentLocalCache,
  persistentMultipleTabManager,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Firestore,
} from "firebase/firestore";
import firebaseConfig from "../../firebase-applet-config.json";
import {
  buildCustomJob,
  takeoff,
  toPropertyAsset,
  type DriftBaseline,
  type Fix,
  type FormSubmission,
  type FormTemplate,
  type Job,
  type PropertyAsset,
  type SitePhoto,
  type UserCompanyProfile,
  type Walk,
} from "@/field/model";
import type { Packet } from "@/field/store";

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

function createFirestoreClient(): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        experimentalForceLongPolling: true,
        localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
      },
      firebaseConfig.firestoreDatabaseId,
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createFirestoreClient();
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

function isOfflineOrUnavailableError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = "code" in error ? String((error as { code?: unknown }).code ?? "") : "";
  const msg = error instanceof Error ? error.message : String(error);
  return (
    code === "unavailable" ||
    code === "failed-precondition" ||
    /client is offline|could not reach cloud firestore|network|unavailable/i.test(msg)
  );
}

export enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error("Firestore Error: ", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let testedOnce = false;
export async function testConnection(): Promise<void> {
  if (testedOnce) return;
  testedOnce = true;
  try {
    await getDocFromServer(doc(db, "test", "connection"));
  } catch (error) {
    if (error instanceof Error && error.message.includes("the client is offline")) {
      console.error("Please check your Firebase configuration.");
    }
  }
}

function sanitizeId(raw: string, fallback: string, maxLen = 64): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, maxLen);
  return cleaned.length > 0 ? cleaned : fallback;
}

function sanitizeCode(raw: string): string {
  const cleaned = raw.toUpperCase().replace(/[^A-Z0-9-]/g, "-").slice(0, 24);
  return cleaned.length >= 2 ? cleaned : "FW-SITE";
}

function sanitizeHex64(raw: string): string {
  const lower = raw.toLowerCase().replace(/[^a-f0-9]/g, "");
  return lower.padEnd(64, "0").slice(0, 64);
}

function clampStr(raw: string, fallback: string, maxLen: number): string {
  const trimmed = raw.trim().slice(0, maxLen);
  return trimmed.length > 0 ? trimmed : fallback;
}

export async function signInWithGoogleAccount(): Promise<User> {
  const cred = await signInWithPopup(auth, googleProvider);
  await ensureUserProfile(cred.user);
  return cred.user;
}

export async function signOutAccount(): Promise<void> {
  await signOut(auth);
}

export function subscribeAuth(cb: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, cb);
}

export async function ensureUserProfile(user: User): Promise<void> {
  if (!user.emailVerified) return;
  const uid = sanitizeId(user.uid, "inspector", 128);
  const path = `users/${uid}`;
  const ref = doc(db, "users", uid);
  const displayName = clampStr(user.displayName || user.email || "Field Inspector", "Field Inspector", 120);
  const email = clampStr(user.email || "inspector@fieldwright.local", "inspector@fieldwright.local", 180);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid,
        displayName,
        email,
        role: "inspector",
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (snap.data()?.displayName !== displayName) {
      await updateDoc(ref, {
        displayName,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncParcelToFirestore(user: User, job: Job): Promise<void> {
  if (!user.emailVerified) return;
  await ensureUserProfile(user);
  const uid = sanitizeId(user.uid, "inspector", 128);
  const parcelId = sanitizeId(job.id, "parcel", 64);
  const path = `users/${uid}/parcels/${parcelId}`;
  const ref = doc(db, "users", uid, "parcels", parcelId);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        id: parcelId,
        ownerId: uid,
        code: sanitizeCode(job.code),
        address: clampStr(job.address, parcelId, 180),
        roofClass: clampStr(job.roofClass, "Roof system", 80),
        pitchLabel: clampStr(job.pitchLabel, "6:12", 24),
        lat: Math.max(-90, Math.min(90, Number(job.lat) || 0)),
        lon: Math.max(-180, Math.min(180, Number(job.lon) || 0)),
        storyFt: Math.max(4, Math.min(120, Number(job.storyFt) || 10)),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        address: clampStr(job.address, parcelId, 180),
        pitchLabel: clampStr(job.pitchLabel, "6:12", 24),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncPacketToFirestore(
  user: User,
  packet: Packet,
  photos: SitePhoto[],
  job: Job,
  fix: Fix,
): Promise<void> {
  if (!user.emailVerified) return;
  const uid = sanitizeId(user.uid, "inspector", 128);
  const packetId = sanitizeId(packet.id, "pkt", 64);
  const packetPath = `users/${uid}/packets/${packetId}`;
  const packetRef = doc(db, "users", uid, "packets", packetId);

  try {
    const snap = await getDoc(packetRef);
    if (!snap.exists()) {
      await setDoc(packetRef, {
        id: packetId,
        ownerId: uid,
        jobId: sanitizeId(packet.jobId, "job", 64),
        code: sanitizeCode(packet.code),
        address: clampStr(packet.address, packetId, 180),
        sealedAt: clampStr(packet.sealedAt, new Date().toISOString(), 40),
        merkle: sanitizeHex64(packet.merkle),
        tier: clampStr(packet.tier, "Operator-sealed · AUCTUM chain", 64),
        squares: Math.max(0, Math.min(5000, Number(packet.squares.toFixed(2)) || 0)),
        areaSqFt: Math.max(0, Math.min(500000, Math.round(packet.areaSqFt) || 0)),
        pitch: clampStr(packet.pitch, "6:12", 24),
        material: clampStr(packet.material, "Roof material", 80),
        label: clampStr(packet.label, "Verified label", 120),
        atlasFiled: Boolean(packet.atlasFiled),
        recordCount: Math.max(1, Math.min(200, packet.records.length)),
        photoCount: Math.max(0, Math.min(100, photos.length)),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (snap.data()?.atlasFiled === false) {
      if (packet.atlasFiled) {
        await updateDoc(packetRef, {
          atlasFiled: true,
          updatedAt: serverTimestamp(),
        });
      } else if (photos.length > Number(snap.data()?.photoCount ?? 0)) {
        await updateDoc(packetRef, {
          photoCount: Math.max(0, Math.min(100, photos.length)),
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, packetPath);
  }

  for (const photo of photos) {
    const photoId = sanitizeId(photo.id, `ph-${photo.seq}`, 64);
    const photoPath = `users/${uid}/packets/${packetId}/photos/${photoId}`;
    const photoRef = doc(db, "users", uid, "packets", packetId, "photos", photoId);
    try {
      const existing = await getDoc(photoRef);
      if (!existing.exists()) {
        const lat = photo.lat ?? (fix.mode === "gnss" ? fix.lat : null) ?? job.lat;
        const lon = photo.lon ?? (fix.mode === "gnss" ? fix.lon : null) ?? job.lon;
        await setDoc(photoRef, {
          id: photoId,
          ownerId: uid,
          packetId,
          sha256: sanitizeHex64(photo.sha256),
          capturedAt: clampStr(photo.at, new Date().toISOString(), 40),
          source: photo.source,
          filename: clampStr(photo.filename, `photo-${photo.seq}.jpg`, 140),
          caption: (photo.caption || "").trim().slice(0, 240),
          lat: Math.max(-90, Math.min(90, Number(lat) || 0)),
          lon: Math.max(-180, Math.min(180, Number(lon) || 0)),
          pitchDeg: Math.max(-90, Math.min(90, Number(photo.pitchDeg ?? 0))),
          bearingDeg: Math.max(0, Math.min(360, Number(photo.bearingDeg ?? 0))),
          createdAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, photoPath);
    }
  }
}

export type CloudPacketSummary = {
  id: string;
  code: string;
  address: string;
  merkle: string;
  squares: number;
  atlasFiled: boolean;
  photoCount: number;
  sealedAt: string;
};

export type CloudPropertyInsightRecord = {
  id: string;
  ownerId: string;
  jobId: string;
  code: string;
  propertyType: PropertyAsset["propertyType"];
  apn: string;
  yearBuilt: number;
  meanCondition: number;
  totalCapexUsd: number;
  hasDriftBaseline: boolean;
  driftSource: "none" | DriftBaseline["source"];
  claimedAreaSqFt: number;
  measuredAreaSqFt: number;
  areaDeltaPct: number;
  claimedMaterial: string;
  materialMismatch: boolean;
  ocrDocCount: number;
  ocrDocSummaries: string[];
  depthReliefScore: number;
  pondingRisk: "none" | "low" | "moderate" | "high";
  voiceFindingsCount: number;
  sealedMerkle: string;
};

export function buildPropertyInsightPayload(params: {
  ownerId: string;
  job: Job;
  walk: Walk;
  packet?: Packet | null;
  unitCostPerSquare: number;
  wasteOverride: number | null;
}): CloudPropertyInsightRecord {
  const uid = sanitizeId(params.ownerId, "inspector", 128);
  const jobId = sanitizeId(params.job.id, "parcel", 64);
  const asset = toPropertyAsset(params.job, params.walk, params.unitCostPerSquare);
  const sheet = takeoff(params.job, params.walk, params.wasteOverride);
  const totalCapexUsd = Math.max(
    0,
    Math.min(50000000, Math.round(asset.systems.reduce((sum, s) => sum + s.replacementCostUsd, 0))),
  );
  const meanCondition = Math.max(
    0,
    Math.min(
      100,
      Math.round(asset.systems.reduce((sum, s) => sum + s.conditionScore, 0) / Math.max(1, asset.systems.length)),
    ),
  );
  const drift = params.walk.driftBaseline ?? null;
  const yearRaw = Number(asset.yearBuilt ?? 0);
  const yearBuilt = Number.isInteger(yearRaw) && yearRaw >= 1850 && yearRaw <= 2030 ? yearRaw : 0;
  const docs = params.walk.extractedDocs ?? [];
  const ocrDocSummaries = docs.slice(0, 16).map((d) =>
    `${d.docType}|${d.filename}|${d.sourceEngine}|${d.sha256.slice(0, 12)}`.slice(0, 160),
  );
  const measuredAreaDefault = Math.max(
    0,
    Math.min(500000, Math.round(sheet.areaSqFt > 0 ? sheet.areaSqFt : params.job.footprint.w * params.job.footprint.d)),
  );
  const merkleRaw = params.packet?.merkle ?? "";
  const sealedMerkle = /^[a-f0-9]{64}$/i.test(merkleRaw) ? merkleRaw.toLowerCase() : "";

  return {
    id: jobId,
    ownerId: uid,
    jobId,
    code: sanitizeCode(params.job.code),
    propertyType: asset.propertyType,
    apn: (asset.apn ?? "").trim().slice(0, 40),
    yearBuilt,
    meanCondition,
    totalCapexUsd,
    hasDriftBaseline: Boolean(drift),
    driftSource: drift ? drift.source : "none",
    claimedAreaSqFt: drift ? Math.max(0, Math.min(500000, Number(drift.claimedAreaSqFt) || 0)) : 0,
    measuredAreaSqFt: drift ? Math.max(0, Math.min(500000, Number(drift.measuredAreaSqFt) || 0)) : measuredAreaDefault,
    areaDeltaPct: drift ? Math.max(-100, Math.min(5000, Number(drift.areaDeltaPct) || 0)) : 0,
    claimedMaterial: drift ? drift.claimedMaterial.trim().slice(0, 120) : "",
    materialMismatch: Boolean(drift?.materialMismatch),
    ocrDocCount: Math.max(0, Math.min(50, docs.length)),
    ocrDocSummaries,
    depthReliefScore: Math.max(0, Math.min(100, Math.round(params.walk.depthRelief?.reliefScore ?? 0))),
    pondingRisk: params.walk.depthRelief?.pondingRisk ?? "none",
    voiceFindingsCount: Math.max(0, Math.min(50, (params.walk.voiceFindings ?? []).length)),
    sealedMerkle,
  };
}

export async function syncPropertyInsightToFirestore(
  user: User,
  params: {
    job: Job;
    walk: Walk;
    packet?: Packet | null;
    unitCostPerSquare: number;
    wasteOverride: number | null;
  },
): Promise<void> {
  if (!user.emailVerified) return;
  await ensureUserProfile(user);
  const uid = sanitizeId(user.uid, "inspector", 128);
  const payload = buildPropertyInsightPayload({ ownerId: uid, ...params });
  const path = `users/${uid}/propertyInsights/${payload.jobId}`;
  const ref = doc(db, "users", uid, "propertyInsights", payload.jobId);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        propertyType: payload.propertyType,
        apn: payload.apn,
        yearBuilt: payload.yearBuilt,
        meanCondition: payload.meanCondition,
        totalCapexUsd: payload.totalCapexUsd,
        hasDriftBaseline: payload.hasDriftBaseline,
        driftSource: payload.driftSource,
        claimedAreaSqFt: payload.claimedAreaSqFt,
        measuredAreaSqFt: payload.measuredAreaSqFt,
        areaDeltaPct: payload.areaDeltaPct,
        claimedMaterial: payload.claimedMaterial,
        materialMismatch: payload.materialMismatch,
        ocrDocCount: payload.ocrDocCount,
        ocrDocSummaries: payload.ocrDocSummaries,
        depthReliefScore: payload.depthReliefScore,
        pondingRisk: payload.pondingRisk,
        voiceFindingsCount: payload.voiceFindingsCount,
        sealedMerkle: payload.sealedMerkle,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadPropertyInsightsFromFirestore(user: User): Promise<CloudPropertyInsightRecord[]> {
  if (!user.emailVerified) return [];
  const uid = sanitizeId(user.uid, "inspector", 128);
  const path = `users/${uid}/propertyInsights`;

  const mapDocs = (docs: Array<{ id: string; data: () => Record<string, unknown> }>): CloudPropertyInsightRecord[] =>
    docs.map((d) => {
      const data = d.data();
      const rawType = String(data.propertyType ?? "residential");
      const propertyType: PropertyAsset["propertyType"] =
        rawType === "commercial" || rawType === "industrial" || rawType === "multifamily"
          ? rawType
          : "residential";
      const rawDrift = String(data.driftSource ?? "none");
      const driftSource: CloudPropertyInsightRecord["driftSource"] =
        rawDrift === "carrier_scope" ||
        rawDrift === "listing_url" ||
        rawDrift === "prior_inspection" ||
        rawDrift === "blueprint"
          ? rawDrift
          : "none";
      const rawPonding = String(data.pondingRisk ?? "none");
      const pondingRisk: CloudPropertyInsightRecord["pondingRisk"] =
        rawPonding === "low" || rawPonding === "moderate" || rawPonding === "high" ? rawPonding : "none";

      return {
        id: String(data.id ?? d.id),
        ownerId: String(data.ownerId ?? uid),
        jobId: String(data.jobId ?? d.id),
        code: String(data.code ?? "FW-SITE"),
        propertyType,
        apn: String(data.apn ?? ""),
        yearBuilt: Number(data.yearBuilt ?? 0),
        meanCondition: Number(data.meanCondition ?? 80),
        totalCapexUsd: Number(data.totalCapexUsd ?? 0),
        hasDriftBaseline: Boolean(data.hasDriftBaseline),
        driftSource,
        claimedAreaSqFt: Number(data.claimedAreaSqFt ?? 0),
        measuredAreaSqFt: Number(data.measuredAreaSqFt ?? 0),
        areaDeltaPct: Number(data.areaDeltaPct ?? 0),
        claimedMaterial: String(data.claimedMaterial ?? ""),
        materialMismatch: Boolean(data.materialMismatch),
        ocrDocCount: Number(data.ocrDocCount ?? 0),
        ocrDocSummaries: Array.isArray(data.ocrDocSummaries) ? data.ocrDocSummaries.map(String) : [],
        depthReliefScore: Number(data.depthReliefScore ?? 0),
        pondingRisk,
        voiceFindingsCount: Number(data.voiceFindingsCount ?? 0),
        sealedMerkle: String(data.sealedMerkle ?? ""),
      };
    });

  try {
    const q = query(
      collection(db, "users", uid, "propertyInsights"),
      where("ownerId", "==", uid),
      limit(50),
    );
    const snap = await getDocs(q);
    return mapDocs(snap.docs);
  } catch (error) {
    if (isOfflineOrUnavailableError(error)) {
      try {
        const cached = await getDocsFromCache(
          query(collection(db, "users", uid, "propertyInsights"), where("ownerId", "==", uid), limit(50)),
        );
        return mapDocs(cached.docs);
      } catch {
        return [];
      }
    }
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function loadCustomParcelsFromFirestore(user: User): Promise<Job[]> {
  if (!user.emailVerified) return [];
  const uid = sanitizeId(user.uid, "inspector", 128);
  const path = `users/${uid}/parcels`;

  const mapParcels = (docs: Array<{ id: string; data: () => Record<string, unknown> }>): Job[] =>
    docs.map((d, idx) => {
      const data = d.data();
      const roofClass = String(data.roofClass ?? "Hip · architectural asphalt");
      const pitchLabel = String(data.pitchLabel ?? "6:12");
      const roofArchetype: "hip" | "gable" | "deck" = /low slope|tpo|deck/i.test(roofClass)
        ? "deck"
        : /gable/i.test(roofClass)
          ? "gable"
          : "hip";
      const [risePart] = pitchLabel.split(":");
      const pitchRise = risePart === "1/4" ? 0.25 : Math.max(0.25, Math.min(14, Number(risePart) || 6));
      const lat = Number(data.lat ?? 32.837);
      const lon = Number(data.lon ?? -97.094);
      const mapX = Math.max(0.08, Math.min(0.92, 0.5 + (lon - -97.094) / 0.04));
      const mapY = Math.max(0.1, Math.min(0.88, 0.5 - (lat - 32.837) / 0.03));
      const base = buildCustomJob({
        address: String(data.address ?? d.id),
        roofArchetype,
        pitchRise,
        storyFt: Number(data.storyFt ?? 10),
        mapX,
        mapY,
        lat,
        lon,
        count: idx,
      });
      return {
        ...base,
        id: String(data.id ?? d.id),
        code: String(data.code ?? base.code),
        roofClass,
        pitchLabel,
      };
    });

  try {
    const q = query(collection(db, "users", uid, "parcels"), where("ownerId", "==", uid), limit(50));
    const snap = await getDocs(q);
    return mapParcels(snap.docs);
  } catch (error) {
    if (isOfflineOrUnavailableError(error)) {
      try {
        const cached = await getDocsFromCache(
          query(collection(db, "users", uid, "parcels"), where("ownerId", "==", uid), limit(50)),
        );
        return mapParcels(cached.docs);
      } catch {
        return [];
      }
    }
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function loadCloudLedgerSummary(user: User): Promise<{
  packetCount: number;
  parcelCount: number;
  insightCount: number;
  packets: CloudPacketSummary[];
}> {
  if (!user.emailVerified) {
    return { packetCount: 0, parcelCount: 0, insightCount: 0, packets: [] };
  }
  const uid = sanitizeId(user.uid, "inspector", 128);
  const packetsPath = `users/${uid}/packets`;
  const parcelsPath = `users/${uid}/parcels`;
  const insightsPath = `users/${uid}/propertyInsights`;

  let packets: CloudPacketSummary[] = [];
  let parcelCount = 0;
  let insightCount = 0;

  try {
    const pq = query(
      collection(db, "users", uid, "packets"),
      where("ownerId", "==", uid),
      limit(50),
    );
    const pSnap = await getDocs(pq);
    packets = pSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id ?? d.id),
        code: String(data.code ?? ""),
        address: String(data.address ?? ""),
        merkle: String(data.merkle ?? ""),
        squares: Number(data.squares ?? 0),
        atlasFiled: Boolean(data.atlasFiled),
        photoCount: Number(data.photoCount ?? 0),
        sealedAt: String(data.sealedAt ?? ""),
      };
    });
  } catch (error) {
    if (isOfflineOrUnavailableError(error)) {
      try {
        const cached = await getDocsFromCache(
          query(collection(db, "users", uid, "packets"), where("ownerId", "==", uid), limit(50)),
        );
        packets = cached.docs.map((d) => {
          const data = d.data();
          return {
            id: String(data.id ?? d.id),
            code: String(data.code ?? ""),
            address: String(data.address ?? ""),
            merkle: String(data.merkle ?? ""),
            squares: Number(data.squares ?? 0),
            atlasFiled: Boolean(data.atlasFiled),
            photoCount: Number(data.photoCount ?? 0),
            sealedAt: String(data.sealedAt ?? ""),
          };
        });
      } catch {
        packets = [];
      }
    } else {
      handleFirestoreError(error, OperationType.LIST, packetsPath);
    }
  }

  try {
    const cq = query(
      collection(db, "users", uid, "parcels"),
      where("ownerId", "==", uid),
      limit(50),
    );
    const cSnap = await getDocs(cq);
    parcelCount = cSnap.size;
  } catch (error) {
    if (isOfflineOrUnavailableError(error)) {
      try {
        const cachedParcels = await getDocsFromCache(
          query(collection(db, "users", uid, "parcels"), where("ownerId", "==", uid), limit(50)),
        );
        parcelCount = cachedParcels.size;
      } catch {
        parcelCount = 0;
      }
    } else {
      handleFirestoreError(error, OperationType.LIST, parcelsPath);
    }
  }

  try {
    const iq = query(
      collection(db, "users", uid, "propertyInsights"),
      where("ownerId", "==", uid),
      limit(50),
    );
    const iSnap = await getDocs(iq);
    insightCount = iSnap.size;
  } catch (error) {
    if (isOfflineOrUnavailableError(error)) {
      try {
        const cachedInsights = await getDocsFromCache(
          query(collection(db, "users", uid, "propertyInsights"), where("ownerId", "==", uid), limit(50)),
        );
        insightCount = cachedInsights.size;
      } catch {
        insightCount = 0;
      }
    } else {
      handleFirestoreError(error, OperationType.LIST, insightsPath);
    }
  }

  return {
    packetCount: packets.length,
    parcelCount,
    insightCount,
    packets,
  };
}

export async function syncUserCompanyProfileToFirestore(
  user: User,
  profile: UserCompanyProfile,
): Promise<void> {
  if (!user.emailVerified) return;
  await ensureUserProfile(user);
  const uid = sanitizeId(user.uid, "inspector", 128);
  const path = `users/${uid}/settings/profile`;
  const ref = doc(db, "users", uid, "settings", "profile");

  const payload = {
    inspectorName: profile.inspectorName.trim().slice(0, 120),
    inspectorTitle: profile.inspectorTitle.trim().slice(0, 120),
    licenseId: profile.licenseId.trim().slice(0, 80),
    inspectorPhone: profile.inspectorPhone.trim().slice(0, 40),
    replyToEmail: profile.replyToEmail.trim().slice(0, 180),
    companyName: profile.companyName.trim().slice(0, 120),
    companyAddress: profile.companyAddress.trim().slice(0, 200),
    companyPhone: profile.companyPhone.trim().slice(0, 40),
    companyEmail: profile.companyEmail.trim().slice(0, 180),
    companyWebsite: profile.companyWebsite.trim().slice(0, 180),
    reportDisclaimer: profile.reportDisclaimer.trim().slice(0, 600),
  };

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        id: "profile",
        ownerId: uid,
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadUserCompanyProfileFromFirestore(
  user: User,
): Promise<Partial<UserCompanyProfile> | null> {
  if (!user.emailVerified) return null;
  const uid = sanitizeId(user.uid, "inspector", 128);
  const path = `users/${uid}/settings/profile`;
  const ref = doc(db, "users", uid, "settings", "profile");

  const mapProfile = (d: Record<string, unknown>): Partial<UserCompanyProfile> => ({
    inspectorName: String(d.inspectorName ?? ""),
    inspectorTitle: String(d.inspectorTitle ?? ""),
    licenseId: String(d.licenseId ?? ""),
    inspectorPhone: String(d.inspectorPhone ?? ""),
    replyToEmail: String(d.replyToEmail ?? ""),
    companyName: String(d.companyName ?? ""),
    companyAddress: String(d.companyAddress ?? ""),
    companyPhone: String(d.companyPhone ?? ""),
    companyEmail: String(d.companyEmail ?? ""),
    companyWebsite: String(d.companyWebsite ?? ""),
    reportDisclaimer: String(d.reportDisclaimer ?? ""),
  });

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    return mapProfile(snap.data());
  } catch (error) {
    if (isOfflineOrUnavailableError(error)) {
      try {
        const cached = await getDocFromCache(ref);
        return cached.exists() ? mapProfile(cached.data()) : null;
      } catch {
        return null;
      }
    }
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function syncFormTemplateToFirestore(
  user: User,
  template: FormTemplate,
): Promise<void> {
  if (!user.emailVerified) return;
  await ensureUserProfile(user);
  const uid = sanitizeId(user.uid, "inspector", 128);
  const templateId = sanitizeId(template.id, "tpl-atlas", 64);
  const path = `users/${uid}/formTemplates/${templateId}`;
  const ref = doc(db, "users", uid, "formTemplates", templateId);

  const fieldsJson = JSON.stringify(template.fields).slice(0, 19900);
  const shared = {
    code: clampStr(template.code, "ATLAS-FORM", 40),
    title: clampStr(template.title, "Untitled Template", 140),
    category: clampStr(template.category, "Field Inspection", 80),
    description: template.description.trim().slice(0, 400),
    version: Math.max(1, Math.min(10000, Math.round(template.version) || 1)),
    transferredToField: Boolean(template.transferredToField),
    pairedDeviceTag: template.pairedDeviceTag.trim().slice(0, 80),
    includeSurveyImages: Boolean(template.includeSurveyImages),
    fieldsJson,
  };

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        id: templateId,
        ownerId: uid,
        source: template.source,
        ...shared,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...shared,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadFormTemplatesFromFirestore(user: User): Promise<FormTemplate[]> {
  if (!user.emailVerified) return [];
  const uid = sanitizeId(user.uid, "inspector", 128);
  const path = `users/${uid}/formTemplates`;
  const mapTemplates = (docs: Array<{ id: string; data: () => Record<string, unknown> }>): FormTemplate[] =>
    docs.map((d) => {
      const data = d.data();
      let parsedFields: FormTemplate["fields"] = [];
      try {
        const raw = JSON.parse(String(data.fieldsJson ?? "[]"));
        if (Array.isArray(raw)) parsedFields = raw;
      } catch {
        parsedFields = [];
      }
      return {
        id: String(data.id ?? d.id),
        code: String(data.code ?? "ATLAS"),
        title: String(data.title ?? "Form Template"),
        category: String(data.category ?? "Field Inspection"),
        description: String(data.description ?? ""),
        source: data.source === "fieldwright" ? "fieldwright" : "auctum.atlas",
        version: Number(data.version ?? 1),
        updatedAt: new Date().toISOString(),
        transferredToField: Boolean(data.transferredToField),
        pairedDeviceTag: String(data.pairedDeviceTag ?? "FIELDWRIGHT-HANDSET-01"),
        includeSurveyImages: Boolean(data.includeSurveyImages),
        fields: parsedFields,
      };
    });

  try {
    const q = query(
      collection(db, "users", uid, "formTemplates"),
      where("ownerId", "==", uid),
      limit(50),
    );
    const snap = await getDocs(q);
    return mapTemplates(snap.docs);
  } catch (error) {
    if (isOfflineOrUnavailableError(error)) {
      try {
        const cached = await getDocsFromCache(
          query(collection(db, "users", uid, "formTemplates"), where("ownerId", "==", uid), limit(50)),
        );
        return mapTemplates(cached.docs);
      } catch {
        return [];
      }
    }
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function syncFormSubmissionToFirestore(
  user: User,
  submission: FormSubmission,
): Promise<void> {
  if (!user.emailVerified) return;
  await ensureUserProfile(user);
  const uid = sanitizeId(user.uid, "inspector", 128);
  const subId = sanitizeId(submission.id, `sub-${Date.now()}`, 64);
  const path = `users/${uid}/formSubmissions/${subId}`;
  const ref = doc(db, "users", uid, "formSubmissions", subId);
  const valuesJson = JSON.stringify(submission.values).slice(0, 19900);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        id: subId,
        ownerId: uid,
        templateId: sanitizeId(submission.templateId, "tpl", 64),
        templateTitle: clampStr(submission.templateTitle, "Form Submission", 140),
        jobId: sanitizeId(submission.jobId, "job", 64),
        jobCode: clampStr(submission.jobCode, "FW-SITE", 32),
        submittedAt: clampStr(submission.submittedAt, new Date().toISOString(), 40),
        inspectorName: submission.inspectorName.trim().slice(0, 120),
        companyName: submission.companyName.trim().slice(0, 120),
        valuesJson,
        photoCount: Math.max(0, Math.min(100, submission.attachedPhotoIds.length)),
        status: submission.status === "submitted" ? "submitted" : "draft",
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        submittedAt: clampStr(submission.submittedAt, new Date().toISOString(), 40),
        inspectorName: submission.inspectorName.trim().slice(0, 120),
        companyName: submission.companyName.trim().slice(0, 120),
        valuesJson,
        photoCount: Math.max(0, Math.min(100, submission.attachedPhotoIds.length)),
        status: submission.status === "submitted" ? "submitted" : "draft",
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
