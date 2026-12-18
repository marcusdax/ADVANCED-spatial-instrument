import { useEffect, useMemo, useState } from "react";
import type { User } from "firebase/auth";
import { Building2, Cloud, Download, FileDown, FileSpreadsheet, GitCompare, Search, ShieldCheck } from "lucide-react";
import { downloadTextFile } from "@/field/chain";
import {
  loadPropertyInsightsFromFirestore,
  subscribeAuth,
  syncPropertyInsightToFirestore,
} from "@/field/firebase";
import {
  allJobs,
  emptyWalk,
  money,
  takeoff,
  toPropertyAsset,
  type PropertyAsset,
} from "@/field/model";
import { useField } from "@/field/store";
import { generateBatchClaimsPdf } from "@/components/field/AtlasPdfReport";
import { PortfolioHealthChart, type PortfolioChartRow } from "@/components/field/FieldCharts";

type PortfolioFilter = "all" | "drift" | "sealed" | "commercial";

export function PropertyInsightsPanel({
  onOpenParcelSurvey,
  onOpenEdgeAi,
}: {
  onOpenParcelSurvey: (jobId: string) => void;
  onOpenEdgeAi: () => void;
}) {
  const field = useField();
  const [filter, setFilter] = useState<PortfolioFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncMessage, setSyncMessage] = useState("");

  useEffect(() => {
    return subscribeAuth((u) => setAuthUser(u));
  }, []);

  const jobs = allJobs(field.customJobs);
  const activeJob = jobs.find((j) => j.id === field.activeJobId) ?? jobs[0]!;
  const activeWalk = field.walks[activeJob.id] ?? emptyWalk();
  const activeAsset = toPropertyAsset(activeJob, activeWalk, field.unitCostPerSquare);

  const portfolioRows = useMemo(() => {
    return jobs.map((job) => {
      const walk = field.walks[job.id] ?? emptyWalk();
      const asset = toPropertyAsset(job, walk, field.unitCostPerSquare);
      const sheet = takeoff(job, walk, job.id === activeJob.id ? field.wasteOverride : null);
      const packet = field.packets.find((p) => p.jobId === job.id) ?? null;
      const roofSys = asset.systems.find((s) => s.kind === "roof");
      const drainageSys = asset.systems.find((s) => s.kind === "site_drainage");
      const facadeSys = asset.systems.find((s) => s.kind === "facade");
      const totalCapexUsd = asset.systems.reduce((sum, s) => sum + s.replacementCostUsd, 0);
      const meanCondition = Math.round(
        asset.systems.reduce((sum, s) => sum + s.conditionScore, 0) / Math.max(1, asset.systems.length),
      );
      const drift = walk.driftBaseline ?? null;
      const hasDriftAlert = Boolean(
        drift && (Math.abs(drift.areaDeltaPct) >= 5 || drift.materialMismatch),
      );
      const depthRelief = walk.depthRelief ?? null;

      return {
        job,
        walk,
        asset,
        sheet,
        packet,
        roofScore: roofSys?.conditionScore ?? 80,
        drainageScore: drainageSys?.conditionScore ?? 80,
        facadeScore: facadeSys?.conditionScore ?? 80,
        meanCondition,
        totalCapexUsd,
        drift,
        depthRelief,
        hasDriftAlert,
        ocrDocsCount: (walk.extractedDocs ?? []).length,
      };
    });
  }, [activeJob.id, field.packets, field.unitCostPerSquare, field.walks, field.wasteOverride, jobs]);

  const filteredRows = useMemo(() => {
    let base = portfolioRows;
    if (filter === "drift") base = base.filter((r) => r.hasDriftAlert || !r.walk.ocrConfirmed);
    else if (filter === "sealed") base = base.filter((r) => Boolean(r.packet));
    else if (filter === "commercial") {
      base = base.filter(
        (r) => r.asset.propertyType === "commercial" || r.asset.propertyType === "industrial",
      );
    }
    const q = searchQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (r) =>
        r.job.code.toLowerCase().includes(q) ||
        r.job.address.toLowerCase().includes(q) ||
        (r.asset.apn ?? "").toLowerCase().includes(q) ||
        r.job.truthLabel.toLowerCase().includes(q),
    );
  }, [filter, portfolioRows, searchQuery]);

  const portfolioTotals = useMemo(() => {
    const totalCapex = portfolioRows.reduce((s, r) => s + r.totalCapexUsd, 0);
    const avgCondition = Math.round(
      portfolioRows.reduce((s, r) => s + r.meanCondition, 0) / Math.max(1, portfolioRows.length),
    );
    const driftAlerts = portfolioRows.filter((r) => r.hasDriftAlert).length;
    const totalOcrDocs = portfolioRows.reduce((s, r) => s + r.ocrDocsCount, 0);
    const sealedCount = portfolioRows.filter((r) => Boolean(r.packet)).length;
    return { totalCapex, avgCondition, driftAlerts, totalOcrDocs, sealedCount };
  }, [portfolioRows]);

  const chartRows: PortfolioChartRow[] = filteredRows.map((r) => ({
    id: r.job.id,
    code: r.job.code,
    address: r.job.address,
    propertyType: r.asset.propertyType,
    roofScore: r.roofScore,
    drainageScore: r.drainageScore,
    facadeScore: r.facadeScore,
    totalCapexUsd: r.totalCapexUsd,
    areaDeltaPct: r.drift ? r.drift.areaDeltaPct : null,
    sealed: Boolean(r.packet),
  }));

  const handleCloudPortfolioSync = async () => {
    if (!authUser?.emailVerified || !field.online || syncBusy) return;
    setSyncBusy(true);
    setSyncMessage("");
    try {
      for (const r of portfolioRows) {
        await syncPropertyInsightToFirestore(authUser, {
          job: r.job,
          walk: r.walk,
          packet: r.packet,
          unitCostPerSquare: field.unitCostPerSquare,
          wasteOverride: r.job.id === activeJob.id ? field.wasteOverride : null,
        });
      }
      const remoteInsights = await loadPropertyInsightsFromFirestore(authUser);
      field.mergeCloudHydration({ insights: remoteInsights });
      setSyncMessage(`Synced ${remoteInsights.length} asset insight record(s) to Firestore.`);
    } catch (err) {
      setSyncMessage(err instanceof Error ? err.message : "Cloud property insight sync failed.");
    } finally {
      setSyncBusy(false);
    }
  };

  const exportPortfolioCsv = () => {
    const header = [
      "Code",
      "Address",
      "PropertyType",
      "APN",
      "YearBuilt",
      "ConditionScore",
      "CapExReserveUSD",
      "OrderSquares",
      "MaterialTruth",
      "DriftPct",
      "MaterialMismatch",
      "ReliefScore",
      "PondingRisk",
      "OcrDocs",
      "Sealed",
    ];
    const lines = portfolioRows.map((r) => [
      r.job.code,
      `${r.job.address}, ${r.job.place}`,
      r.asset.propertyType,
      r.asset.apn ?? "",
      r.asset.yearBuilt ?? "",
      r.meanCondition,
      r.totalCapexUsd,
      r.sheet.orderSquares.toFixed(2),
      r.walk.ocrConfirmed ? r.job.truthLabel : `${r.job.misread} (unconfirmed)`,
      r.drift ? r.drift.areaDeltaPct : "",
      r.drift ? r.drift.materialMismatch : "",
      r.depthRelief ? r.depthRelief.reliefScore : "",
      r.depthRelief ? r.depthRelief.pondingRisk : "",
      r.ocrDocsCount,
      r.packet ? "Sealed" : "Open",
    ]);
    const csv = [header, ...lines]
      .map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    downloadTextFile("auctum-property-insights-portfolio.csv", csv, "text/csv;charset=utf-8");
  };

  const exportPortfolioJson = () => {
    const payload = {
      schema: "auctum.propertyinsights.portfolio.v1",
      exportedAt: new Date().toISOString(),
      summary: portfolioTotals,
      assets: portfolioRows.map((r) => ({
        asset: r.asset,
        measuredSquares: Number(r.sheet.orderSquares.toFixed(2)),
        driftBaseline: r.drift,
        depthRelief: r.depthRelief,
        ocrDocs: (r.walk.extractedDocs ?? []).map((d) => ({
          id: d.id,
          docType: d.docType,
          filename: d.filename,
          sha256: d.sha256,
          structuredFields: d.structuredFields,
        })),
        sealedMerkle: r.packet?.merkle ?? null,
      })),
    };
    downloadTextFile(
      "auctum-property-insights-portfolio.json",
      JSON.stringify(payload, null, 2),
      "application/json",
    );
  };

  const handleExportBatchClaimsPdf = () => {
    if (field.packets.length === 0) {
      setSyncMessage("Seal at least one parcel in Vault before exporting a regional claims batch PDF.");
      return;
    }
    const result = generateBatchClaimsPdf({
      packets: field.packets,
      jobs,
      walks: field.walks,
      fixes: field.fixes,
      unitCostPerSquare: field.unitCostPerSquare,
      wasteOverride: field.wasteOverride,
      profile: field.userCompanyProfile,
      regionLabel: field.integrationSettings.atlasWorkspaceId || "Regional Claims Portfolio",
    });
    setSyncMessage(
      `Generated ${result.filename} (${result.packetCount} sealed parcel(s), ${result.pageCount} pages, Field RCV ${money(result.totalRcvUsd)}).`,
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow text-oxblood">AUCTUM.propertyINSIGHTS · Portfolio Ledger</p>
          <h2 className="wordmark mt-1 text-3xl">Asset Health &amp; Drift Intelligence</h2>
          <p className="mt-1 max-w-2xl text-sm text-sage">
            Cross-parcel system condition scoring, multi-year replacement CapEx exposure, baseline drift verification, monocular deck relief, and linked Vision OCR records.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {authUser?.emailVerified && (
            <button
              type="button"
              disabled={!field.online || syncBusy}
              onClick={() => void handleCloudPortfolioSync()}
              className="inline-flex min-h-11 items-center gap-1.5 border border-teal bg-paper px-3.5 text-xs font-medium text-teal disabled:opacity-40 whitespace-nowrap"
            >
              <Cloud className="size-3.5" aria-hidden />
              <span>{syncBusy ? "Syncing Cloud..." : "Sync Portfolio to Cloud"}</span>
            </button>
          )}
          <button
            type="button"
            disabled={field.packets.length === 0}
            onClick={handleExportBatchClaimsPdf}
            className="inline-flex min-h-11 items-center gap-1.5 border border-line-strong bg-paper px-3.5 text-xs font-medium text-ink disabled:opacity-40 whitespace-nowrap"
          >
            <FileDown className="size-3.5 text-oxblood" aria-hidden />
            <span>Batch Claims PDF ({field.packets.length})</span>
          </button>
          <button
            type="button"
            onClick={exportPortfolioCsv}
            className="inline-flex min-h-11 items-center gap-1.5 border border-line-strong bg-elevated px-3.5 text-xs font-medium text-ink whitespace-nowrap"
          >
            <FileSpreadsheet className="size-3.5" aria-hidden />
            <span>Export Portfolio CSV</span>
          </button>
          <button
            type="button"
            onClick={exportPortfolioJson}
            className="inline-flex min-h-11 items-center gap-1.5 bg-ink px-3.5 text-xs font-medium text-paper whitespace-nowrap"
          >
            <Download className="size-3.5" aria-hidden />
            <span>Export Insights JSON</span>
          </button>
        </div>
      </div>

      {syncMessage && <p className="stat text-xs text-teal">{syncMessage}</p>}

      {/* Portfolio KPI Summary */}
      <div className="grid grid-cols-2 gap-px border border-line bg-line sm:grid-cols-4">
        <div className="bg-paper px-3 py-2.5">
          <p className="eyebrow">Portfolio CapEx Reserve</p>
          <p className="stat mt-1 text-xl text-ink">{money(portfolioTotals.totalCapex)}</p>
        </div>
        <div className="bg-paper px-3 py-2.5">
          <p className="eyebrow">Mean Asset Condition</p>
          <p className="stat mt-1 text-xl text-teal">{portfolioTotals.avgCondition} / 100</p>
        </div>
        <div className="bg-paper px-3 py-2.5">
          <p className="eyebrow">Drift / Scope Alerts</p>
          <p className={`stat mt-1 text-xl ${portfolioTotals.driftAlerts > 0 ? "text-oxblood" : "text-verified"}`}>
            {portfolioTotals.driftAlerts} parcel{portfolioTotals.driftAlerts === 1 ? "" : "s"}
          </p>
        </div>
        <div className="bg-paper px-3 py-2.5">
          <p className="eyebrow">Sealed Custody &amp; OCR</p>
          <p className="stat mt-1 text-xl text-ink">
            {portfolioTotals.sealedCount}/{portfolioRows.length} · {portfolioTotals.totalOcrDocs} OCR
          </p>
        </div>
      </div>

      {/* Active Parcel Asset Profile Editor */}
      <section className="border border-line bg-paper-warm p-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Building2 className="size-4 text-teal" aria-hidden />
            <p className="eyebrow">Active Asset Profile · {activeJob.code} · {activeJob.address}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onOpenEdgeAi}
              className="inline-flex min-h-9 items-center gap-1.5 border border-line-strong bg-paper px-3 text-xs text-ink"
            >
              <GitCompare className="size-3.5" aria-hidden />
              <span>OCR, Drift &amp; Relief</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenParcelSurvey(activeJob.id)}
              className="inline-flex min-h-9 items-center gap-1.5 border border-ink bg-ink px-3 text-xs font-medium text-paper"
            >
              <ShieldCheck className="size-3.5" aria-hidden />
              <span>Open Survey</span>
            </button>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3 text-xs">
          <label className="block text-sage">
            Asset Classification
            <select
              value={activeAsset.propertyType}
              onChange={(e) =>
                field.updatePropertyMeta({
                  propertyType: e.target.value as PropertyAsset["propertyType"],
                })
              }
              className="mt-1 min-h-10 w-full border border-line-strong bg-paper px-2.5 text-xs text-ink"
            >
              <option value="residential">Residential</option>
              <option value="commercial">Commercial</option>
              <option value="industrial">Industrial</option>
              <option value="multifamily">Multifamily</option>
            </select>
          </label>
          <label className="block text-sage">
            Assessor Parcel Number (APN)
            <input
              type="text"
              value={activeWalk.propertyMeta?.apn ?? ""}
              onChange={(e) => field.updatePropertyMeta({ apn: e.target.value.slice(0, 40) })}
              placeholder="e.g. TAR-0842-119"
              className="mt-1 min-h-10 w-full border border-line-strong bg-paper px-2.5 text-xs text-ink"
            />
          </label>
          <label className="block text-sage">
            Year Built
            <input
              type="number"
              min={1850}
              max={2030}
              value={activeWalk.propertyMeta?.yearBuilt ?? ""}
              onChange={(e) => {
                const yr = Number(e.target.value);
                field.updatePropertyMeta({
                  yearBuilt: Number.isFinite(yr) && yr >= 1850 && yr <= 2030 ? yr : undefined,
                });
              }}
              placeholder="e.g. 2012"
              className="mt-1 min-h-10 w-full border border-line-strong bg-paper px-2.5 text-xs text-ink"
            />
          </label>
        </div>

        <div className="grid gap-2 sm:grid-cols-3 text-xs">
          {activeAsset.systems.map((sys) => (
            <div key={sys.id} className="border border-line bg-paper p-2.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="eyebrow text-[10px] text-sage">{sys.kind.replace("_", " ")}</span>
                <span
                  className={`stat font-semibold ${
                    sys.conditionScore >= 75 ? "text-verified" : sys.conditionScore >= 60 ? "text-teal" : "text-oxblood"
                  }`}
                >
                  {sys.conditionScore} / 100
                </span>
              </div>
              <p className="mt-1 font-medium text-ink">{sys.label}</p>
              <p className="stat mt-1 text-[11px] text-sage">
                RUL {sys.remainingUsefulLifeYrs} yrs · Reserve {money(sys.replacementCostUsd)}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Filter & Search Bar + Portfolio Chart */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter portfolio parcels">
          {(
            [
              { id: "all", label: `All Parcels (${portfolioRows.length})` },
              { id: "drift", label: "Drift & Unconfirmed Labels" },
              { id: "commercial", label: "Commercial / Industrial" },
              { id: "sealed", label: "Sealed Custody Only" },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`min-h-10 border px-3 text-xs ${
                filter === f.id ? "border-ink bg-ink text-paper" : "border-line-strong bg-paper text-ink"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <label className="relative flex items-center">
            <Search className="pointer-events-none absolute left-2.5 size-3.5 text-sage" aria-hidden />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter code, address, APN..."
              aria-label="Filter portfolio assets"
              className="min-h-10 w-52 border border-line-strong bg-paper pl-8 pr-2.5 text-xs text-ink"
            />
          </label>
          <span className="stat text-xs text-sage">
            {filteredRows.length} / {portfolioRows.length}
          </span>
        </div>
      </div>

      <PortfolioHealthChart
        rows={chartRows}
        activeJobId={activeJob.id}
        onSelectParcel={(id) => onOpenParcelSurvey(id)}
      />

      {/* Cross-Parcel Audit & Discrepancy Table */}
      <section className="border border-line bg-paper">
        <div className="border-b border-line bg-elevated px-3 py-2">
          <p className="eyebrow">Cross-parcel drift, depth relief, material truth &amp; OCR registry</p>
        </div>
        {filteredRows.length === 0 ? (
          <div className="p-6 text-center text-xs text-sage">
            <p>No parcels match the active filter or search term.</p>
            <button
              type="button"
              onClick={() => {
                setFilter("all");
                setSearchQuery("");
              }}
              className="mt-2 min-h-9 border border-ink bg-paper px-3 text-xs text-ink"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-line bg-paper-warm font-mono text-[10px] text-sage">
                  <th className="px-3 py-2">PARCEL</th>
                  <th className="px-3 py-2">TYPE / APN</th>
                  <th className="px-3 py-2">TAKEOFF</th>
                  <th className="px-3 py-2">MATERIAL SPEC</th>
                  <th className="px-3 py-2">BASELINE DRIFT</th>
                  <th className="px-3 py-2">DEPTH RELIEF</th>
                  <th className="px-3 py-2 text-right">OCR</th>
                  <th className="px-3 py-2 text-right">CAPEX</th>
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((row) => (
                  <tr
                    key={row.job.id}
                    className={`border-b border-line last:border-b-0 ${
                      row.job.id === activeJob.id ? "bg-paper-warm" : ""
                    }`}
                  >
                    <td className="px-3 py-2">
                      <button
                        type="button"
                        onClick={() => onOpenParcelSurvey(row.job.id)}
                        className="text-left hover:underline"
                      >
                        <span className="stat block font-semibold text-ink">{row.job.code}</span>
                        <span className="block text-sage">{row.job.address}</span>
                      </button>
                    </td>
                    <td className="px-3 py-2">
                      <span className="capitalize text-ink">{row.asset.propertyType}</span>
                      <span className="stat block text-[11px] text-sage">
                        {row.asset.apn ? `APN ${row.asset.apn}` : "No APN"}
                      </span>
                    </td>
                    <td className="stat px-3 py-2 text-ink">
                      {row.sheet.orderSquares.toFixed(2)} sq · {row.sheet.pitchLabel}
                    </td>
                    <td className="px-3 py-2">
                      <span className={row.walk.ocrConfirmed ? "text-verified" : "text-review"}>
                        {row.walk.ocrConfirmed ? row.job.truthLabel : `${row.job.misread} (open)`}
                      </span>
                    </td>
                    <td className="stat px-3 py-2">
                      {row.drift ? (
                        <span className={row.hasDriftAlert ? "text-oxblood font-semibold" : "text-verified"}>
                          {row.drift.areaDeltaPct >= 0 ? "+" : ""}
                          {row.drift.areaDeltaPct}%{row.drift.materialMismatch ? " · SPEC MISMATCH" : ""}
                        </span>
                      ) : (
                        <span className="text-sage">Not locked</span>
                      )}
                    </td>
                    <td className="stat px-3 py-2">
                      {row.depthRelief ? (
                        <span
                          className={
                            row.depthRelief.pondingRisk === "high"
                              ? "text-oxblood font-semibold"
                              : row.depthRelief.pondingRisk === "moderate"
                                ? "text-review"
                                : "text-verified"
                          }
                        >
                          {row.depthRelief.reliefScore}/100 ({row.depthRelief.pondingRisk})
                        </span>
                      ) : (
                        <span className="text-sage">Unscanned</span>
                      )}
                    </td>
                    <td className="stat px-3 py-2 text-right text-ink">{row.ocrDocsCount}</td>
                    <td className="stat px-3 py-2 text-right font-semibold text-ink">{money(row.totalCapexUsd)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
