import { useEffect, useState } from "react";
import type { User } from "firebase/auth";
import { Cloud, LogIn, LogOut, RefreshCw } from "lucide-react";
import {
  loadCloudLedgerSummary,
  loadCustomParcelsFromFirestore,
  loadPropertyInsightsFromFirestore,
  signInWithGoogleAccount,
  signOutAccount,
  subscribeAuth,
  syncPacketToFirestore,
  syncParcelToFirestore,
  syncPropertyInsightToFirestore,
  testConnection,
  type CloudPacketSummary,
} from "@/field/firebase";
import { allJobs, emptyWalk, jobById, type Fix, type Walk } from "@/field/model";
import { useField } from "@/field/store";

export function AuthSyncCard({
  onOpenSettings,
}: {
  onOpenSettings?: (tab?: "profile" | "integrations" | "email") => void;
}) {
  const field = useField();
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [syncNote, setSyncNote] = useState("");
  const [cloudSummary, setCloudSummary] = useState<{
    packetCount: number;
    parcelCount: number;
    insightCount: number;
    packets: CloudPacketSummary[];
  } | null>(null);

  useEffect(() => {
    void testConnection();
    return subscribeAuth((nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
  }, []);

  useEffect(() => {
    if (!authReady || !user || !field.online) return;
    let active = true;
    void Promise.all([
      loadCloudLedgerSummary(user),
      loadCustomParcelsFromFirestore(user),
      loadPropertyInsightsFromFirestore(user),
    ])
      .then(([summary, remoteParcels, remoteInsights]) => {
        if (!active) return;
        setCloudSummary(summary);
        useField.getState().mergeCloudHydration({
          customJobs: remoteParcels,
          insights: remoteInsights,
        });
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load cloud ledger.");
      });
    return () => {
      active = false;
    };
  }, [authReady, user, field.online]);

  const handleSignIn = async () => {
    setBusy(true);
    setError("");
    setSyncNote("");
    try {
      await signInWithGoogleAccount();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Google sign-in failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleSyncAll = async () => {
    if (!user || !field.online) return;
    setBusy(true);
    setError("");
    setSyncNote("");
    try {
      const jobs = allJobs(field.customJobs);
      for (const customJob of field.customJobs) {
        await syncParcelToFirestore(user, customJob);
      }
      for (const packet of field.packets) {
        const job = jobById(packet.jobId, jobs);
        const walk: Walk = field.walks[job.id] ?? emptyWalk();
        const fix: Fix = field.fixes[job.id] ?? { mode: "none" };
        await syncPacketToFirestore(user, packet, walk.photos ?? [], job, fix);
      }
      for (const job of jobs) {
        const walk = field.walks[job.id] ?? emptyWalk();
        const packet = field.packets.find((p) => p.jobId === job.id) ?? null;
        const hasIntelligence =
          Boolean(packet) ||
          Boolean(walk.driftBaseline) ||
          Boolean(walk.depthRelief) ||
          Boolean(walk.propertyMeta?.apn) ||
          Boolean(walk.propertyMeta?.propertyType) ||
          Boolean(walk.propertyMeta?.yearBuilt) ||
          (walk.extractedDocs ?? []).length > 0 ||
          (walk.voiceFindings ?? []).length > 0 ||
          job.id === field.activeJobId;
        if (hasIntelligence) {
          await syncPropertyInsightToFirestore(user, {
            job,
            walk,
            packet,
            unitCostPerSquare: field.unitCostPerSquare,
            wasteOverride: job.id === field.activeJobId ? field.wasteOverride : null,
          });
        }
      }
      field.flushOutbox();
      if (field.integrationSettings.autoDispatchEmails) {
        await field.flushEmailOutbox();
      }
      const [summary, remoteParcels, remoteInsights] = await Promise.all([
        loadCloudLedgerSummary(user),
        loadCustomParcelsFromFirestore(user),
        loadPropertyInsightsFromFirestore(user),
      ]);
      useField.getState().mergeCloudHydration({
        customJobs: remoteParcels,
        insights: remoteInsights,
      });
      setCloudSummary(summary);
      setSyncNote(
        `Synced ${summary.packetCount} packet(s), ${summary.parcelCount} parcel(s), and ${summary.insightCount} property insight(s).`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Cloud sync failed.");
    } finally {
      setBusy(false);
    }
  };

  const queuedEmailCount = field.emailOutbox.filter((e) => e.status === "queued" || e.status === "error").length;

  return (
    <section className="border border-line p-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <p className="eyebrow flex items-center gap-1.5">
          <Cloud className="size-3.5" aria-hidden />
          <span>Inspector Cloud Ledger</span>
        </p>
        {user && (
          <button
            type="button"
            onClick={() => void signOutAccount()}
            className="inline-flex min-h-8 items-center gap-1 border border-line-strong px-2 text-xs text-sage"
          >
            <LogOut className="size-3" aria-hidden />
            <span>Sign out</span>
          </button>
        )}
      </div>

      {!user ? (
        <div className="space-y-2">
          <p className="text-xs text-sage">
            Sign in with Google to sync sealed Merkle packets, property insights, custom parcels, and paired Auctum.atlas templates.
          </p>
          <button
            type="button"
            disabled={!field.online || busy}
            onClick={() => void handleSignIn()}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 bg-ink px-3 text-xs font-medium text-paper disabled:opacity-40"
          >
            <LogIn className="size-3.5" aria-hidden />
            <span>{busy ? "Signing in..." : "Sign in with Google"}</span>
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-xs text-ink">
            <span className="font-medium">{user.displayName || user.email}</span>
          </p>
          {cloudSummary && (
            <p className="stat text-xs text-teal">
              Cloud vault: {cloudSummary.packetCount} packet{cloudSummary.packetCount === 1 ? "" : "s"} ·{" "}
              {cloudSummary.parcelCount} parcel{cloudSummary.parcelCount === 1 ? "" : "s"} ·{" "}
              {cloudSummary.insightCount} insight{cloudSummary.insightCount === 1 ? "" : "s"}
            </p>
          )}
          <button
            type="button"
            disabled={!field.online || busy}
            onClick={() => void handleSyncAll()}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 border border-ink bg-elevated px-3 text-xs font-medium text-ink disabled:opacity-40"
          >
            <RefreshCw className={`size-3.5 ${busy ? "animate-spin" : ""}`} aria-hidden />
            <span>{busy ? "Syncing..." : "Sync Vault & Property Insights to Firestore"}</span>
          </button>
          {syncNote && <p className="stat text-[11px] text-verified">{syncNote}</p>}
        </div>
      )}

      {onOpenSettings && (
        <div className="grid grid-cols-2 gap-1.5 border-t border-line pt-2">
          <button
            type="button"
            onClick={() => onOpenSettings("profile")}
            className="min-h-9 border border-line-strong bg-paper px-2 text-[11px] text-ink"
          >
            User &amp; Co. Settings
          </button>
          <button
            type="button"
            onClick={() => onOpenSettings("email")}
            className="min-h-9 border border-line-strong bg-paper px-2 text-[11px] text-ink"
          >
            Email Queue ({queuedEmailCount})
          </button>
        </div>
      )}

      {error && <p className="text-xs text-oxblood">{error}</p>}
    </section>
  );
}
