import { jsPDF } from "jspdf";
import { GEOMETRY_SOURCE_LABEL,
  buildScopeSchedule,
  emptyWalk,
  feet,
  jobById,
  liveFindings,
  money,
  takeoff,
  type Fix,
  type Job,
  type ScopeSchedule,
  type Takeoff,
  type UserCompanyProfile,
  type Walk,
} from "@/field/model";
import type { Packet } from "@/field/store";

function formatShortDate(iso?: string): string {
  const d = iso ? new Date(iso) : new Date();
  if (Number.isNaN(d.getTime())) return new Date().toLocaleDateString("en-US");
  return d.toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export type BatchClaimEntry = {
  packet: Packet;
  job: Job;
  walk: Walk;
  fix: Fix;
  sheet: Takeoff;
  scope: ScopeSchedule;
  materialAllowanceUsd: number;
};

export type BatchClaimsSummary = {
  entries: BatchClaimEntry[];
  sealedCount: number;
  totalNetSqFt: number;
  totalOrderSquares: number;
  totalMaterialAllowanceUsd: number;
  totalFieldRcvUsd: number;
  totalCarrierVarianceUsd: number;
  driftAlertCount: number;
  totalRecordsCount: number;
};

export function summarizeBatchClaims(input: {
  packets: Packet[];
  jobs: Job[];
  walks: Record<string, Walk>;
  fixes: Record<string, Fix>;
  unitCostPerSquare: number;
  wasteOverride?: number | null;
}): BatchClaimsSummary {
  const sortedPackets = [...input.packets].sort((a, b) => a.code.localeCompare(b.code));
  const entries: BatchClaimEntry[] = sortedPackets.map((packet) => {
    const job = input.jobs.find((j) => j.id === packet.jobId) ?? jobById(packet.jobId, input.jobs);
    const walk = input.walks[job.id] ?? emptyWalk();
    const fix = input.fixes[job.id] ?? { mode: "none" as const };
    const sheet = takeoff(job, walk, input.wasteOverride ?? null);
    const scope = buildScopeSchedule(job, walk, input.unitCostPerSquare, input.wasteOverride ?? null, true);
    const materialAllowanceUsd = Math.round(sheet.orderSquares * input.unitCostPerSquare);
    return {
      packet,
      job,
      walk,
      fix,
      sheet,
      scope,
      materialAllowanceUsd,
    };
  });

  return {
    entries,
    sealedCount: entries.length,
    totalNetSqFt: entries.reduce((sum, e) => sum + e.sheet.areaSqFt, 0),
    totalOrderSquares: Number(entries.reduce((sum, e) => sum + e.sheet.orderSquares, 0).toFixed(2)),
    totalMaterialAllowanceUsd: entries.reduce((sum, e) => sum + e.materialAllowanceUsd, 0),
    totalFieldRcvUsd: entries.reduce((sum, e) => sum + e.scope.totalRcvUsd, 0),
    totalCarrierVarianceUsd: entries.reduce(
      (sum, e) => sum + (e.scope.carrierDriftVarianceUsd ?? 0),
      0,
    ),
    driftAlertCount: entries.filter(
      (e) =>
        e.walk.driftBaseline &&
        (Math.abs(e.walk.driftBaseline.areaDeltaPct) >= 5 || e.walk.driftBaseline.materialMismatch),
    ).length,
    totalRecordsCount: entries.reduce((sum, e) => sum + e.packet.records.length, 0),
  };
}

export function generateBatchClaimsPdf(input: {
  packets: Packet[];
  jobs: Job[];
  walks: Record<string, Walk>;
  fixes: Record<string, Fix>;
  unitCostPerSquare: number;
  wasteOverride?: number | null;
  profile?: Partial<UserCompanyProfile>;
  regionLabel?: string;
  save?: boolean;
}) {
  const summary = summarizeBatchClaims({
    packets: input.packets,
    jobs: input.jobs,
    walks: input.walks,
    fixes: input.fixes,
    unitCostPerSquare: input.unitCostPerSquare,
    wasteOverride: input.wasteOverride ?? null,
  });

  const doc = new jsPDF({ unit: "pt", format: "letter", orientation: "portrait" });
  const margin = 40;
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const contentWidth = pageWidth - margin * 2;
  const companyName = (input.profile?.companyName || "AUCTUM FIELDWRIGHT ASSOCIATES").toUpperCase();
  const inspectorName = input.profile?.inspectorName || "Inspector name not set";
  const regionLabel = input.regionLabel || "REGIONAL CLAIMS PORTFOLIO";
  const generatedStamp = formatShortDate();
  const stampToken = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const filename = `fieldwright-regional-claims-batch-${stampToken}.pdf`;

  let y = margin;
  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 46) {
      doc.addPage();
      y = margin;
    }
  };

  // --- COVER PAGE: REGIONAL CLAIMS SUMMARY & SCHEDULE ---
  doc.setFillColor("#17231d");
  doc.rect(margin, y, contentWidth, 62, "F");
  doc.setFont("courier", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor("#d5dac6");
  doc.text(`${companyName} · ${regionLabel.toUpperCase()}`, margin + 12, y + 18);
  doc.setFont("times", "bold");
  doc.setFontSize(17);
  doc.setTextColor("#f1f2ea");
  doc.text("Regional Insurance Claims Batch Dossier", margin + 12, y + 42);

  doc.setFont("courier", "bold");
  doc.setFontSize(9);
  doc.setTextColor("#9bd6c5");
  doc.text(`${summary.sealedCount} SEALED PARCELS`, pageWidth - margin - 12, y + 26, { align: "right" });
  doc.setFont("courier", "normal");
  doc.setFontSize(8);
  doc.setTextColor("#d5dac6");
  doc.text(generatedStamp, pageWidth - margin - 12, y + 42, { align: "right" });
  y += 76;

  // Stakeholder / Regional Desk Metadata Strip
  doc.setFillColor("#f7f7f0");
  doc.setDrawColor("#b8bcad");
  doc.setLineWidth(0.7);
  doc.rect(margin, y, contentWidth, 54, "FD");
  doc.setFont("courier", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor("#526055");
  doc.text("REGIONAL CLAIMS DESK / LEAD INSPECTOR", margin + 10, y + 15);
  doc.text("RATE BASIS & CUSTODY STANDARD", margin + contentWidth / 2 + 10, y + 15);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor("#17231d");
  doc.text(
    `${inspectorName}${input.profile?.licenseId ? ` (${input.profile.licenseId})` : ""}`,
    margin + 10,
    y + 31,
  );
  doc.text(
    `${money(input.unitCostPerSquare)} / sq · 20% O&P · SHA-256 Merkle`,
    margin + contentWidth / 2 + 10,
    y + 31,
  );
  doc.setFont("courier", "normal");
  doc.setFontSize(7.8);
  doc.setTextColor("#526055");
  doc.text(input.profile?.companyEmail || "", margin + 10, y + 45);
  doc.text(
    `Drift Alerts: ${summary.driftAlertCount} · Records: ${summary.totalRecordsCount}`,
    margin + contentWidth / 2 + 10,
    y + 45,
  );
  y += 68;

  // 4-Box Regional KPI Strip
  const kpiW = contentWidth / 4;
  const regionalKpis = [
    { label: "SEALED PACKETS", value: `${summary.sealedCount} dossiers`, accent: "#17231d" },
    { label: "COMBINED ORDER SQ", value: `${summary.totalOrderSquares.toFixed(2)} sq`, accent: "#1a6666" },
    { label: "PORTFOLIO FIELD RCV", value: money(summary.totalFieldRcvUsd), accent: "#17231d" },
    {
      label: "CARRIER DRIFT DELTA",
      value: `${summary.totalCarrierVarianceUsd >= 0 ? "+" : ""}${money(summary.totalCarrierVarianceUsd)}`,
      accent: summary.totalCarrierVarianceUsd !== 0 ? "#8c2f22" : "#27693b",
    },
  ];
  regionalKpis.forEach((k, idx) => {
    const x = margin + idx * kpiW;
    doc.setFillColor("#eceee3");
    doc.setDrawColor("#b8bcad");
    doc.rect(x, y, kpiW, 44, "FD");
    doc.setFont("courier", "bold");
    doc.setFontSize(7);
    doc.setTextColor("#526055");
    doc.text(k.label, x + 7, y + 15);
    doc.setFontSize(10.5);
    doc.setTextColor(k.accent);
    doc.text(k.value, x + 7, y + 33);
  });
  y += 62;

  // Regional Claims Index Table
  doc.setFont("courier", "bold");
  doc.setFontSize(8);
  doc.setTextColor("#8c2f22");
  doc.text("01 · REGIONAL CLAIMS INDEX & TAKEOFF ROLLUP", margin, y);
  y += 10;

  const drawIndexHeader = () => {
    doc.setFillColor("#e6e9dc");
    doc.setDrawColor("#b8bcad");
    doc.rect(margin, y, contentWidth, 20, "FD");
    doc.setFont("courier", "bold");
    doc.setFontSize(7.4);
    doc.setTextColor("#17231d");
    doc.text("PARCEL", margin + 6, y + 13);
    doc.text("ADDRESS & SPEC", margin + 66, y + 13);
    doc.text("ORDER SQ", margin + 258, y + 13, { align: "right" });
    doc.text("FIELD RCV", margin + 334, y + 13, { align: "right" });
    doc.text("DRIFT VAR.", margin + 416, y + 13, { align: "right" });
    doc.text("MERKLE HEAD", margin + 432, y + 13);
    y += 20;
  };

  drawIndexHeader();

  if (summary.entries.length === 0) {
    doc.setFont("helvetica", "italic");
    doc.setFontSize(9);
    doc.setTextColor("#526055");
    doc.text("No sealed property packets are currently stored in the Vault.", margin + 6, y + 16);
    y += 28;
  } else {
    for (const entry of summary.entries) {
      if (y + 24 > pageHeight - 48) {
        doc.addPage();
        y = margin;
        drawIndexHeader();
      }
      doc.setDrawColor("#d5dac6");
      doc.setLineWidth(0.5);
      doc.line(margin, y + 22, pageWidth - margin, y + 22);
      doc.setFont("courier", "bold");
      doc.setFontSize(7.8);
      doc.setTextColor("#17231d");
      doc.text(entry.job.code, margin + 6, y + 14);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.text(`${entry.job.address} · ${entry.sheet.pitchLabel}`.slice(0, 36), margin + 66, y + 14);
      doc.setFont("courier", "normal");
      doc.text(`${entry.sheet.orderSquares.toFixed(2)}`, margin + 258, y + 14, { align: "right" });
      doc.text(money(entry.scope.totalRcvUsd), margin + 334, y + 14, { align: "right" });
      const variance = entry.scope.carrierDriftVarianceUsd;
      doc.setTextColor(variance != null && variance !== 0 ? "#8c2f22" : "#526055");
      doc.text(
        variance != null ? `${variance >= 0 ? "+" : ""}${money(variance)}` : "—",
        margin + 416,
        y + 14,
        { align: "right" },
      );
      doc.setTextColor("#27693b");
      doc.text(entry.packet.merkle.slice(0, 14), margin + 432, y + 14);
      y += 22;
    }
  }

  // --- PER-PARCEL SEALED CLAIM DOSSIERS ---
  for (let idx = 0; idx < summary.entries.length; idx += 1) {
    const entry = summary.entries[idx]!;
    const { packet, job, walk, fix, sheet, scope } = entry;
    const findings = liveFindings(job, walk).filter((f) => f.visible);
    const photos = walk.photos ?? [];
    const lat = fix.mode === "gnss" && fix.lat != null ? fix.lat : job.lat;
    const lon = fix.mode === "gnss" && fix.lon != null ? fix.lon : job.lon;
    const materialSpec = walk.ocrConfirmed && job.truthLabel.trim() ? job.truthLabel : `${job.material} (provisional)`;

    doc.addPage();
    y = margin;

    // Parcel Header Band
    doc.setFillColor("#17231d");
    doc.rect(margin, y, contentWidth, 48, "F");
    doc.setFont("courier", "bold");
    doc.setFontSize(8);
    doc.setTextColor("#d5dac6");
    doc.text(
      `PARCEL DOSSIER ${idx + 1} OF ${summary.entries.length} · ${job.code} · ${job.roofClass.toUpperCase()}`,
      margin + 10,
      y + 16,
    );
    doc.setFont("times", "bold");
    doc.setFontSize(14);
    doc.setTextColor("#f1f2ea");
    doc.text(`${job.address} · ${job.place}`, margin + 10, y + 36);
    doc.setFont("courier", "bold");
    doc.setFontSize(8);
    doc.setTextColor("#9bd6c5");
    doc.text(`SEALED · ${packet.tier.toUpperCase()}`, pageWidth - margin - 10, y + 18, { align: "right" });
    doc.setFont("courier", "normal");
    doc.setTextColor("#d5dac6");
    doc.text(`GNSS ${lat.toFixed(4)}, ${lon.toFixed(4)}`, pageWidth - margin - 10, y + 34, { align: "right" });
    y += 58;

    // Geometry & Material Summary Strip
    doc.setFillColor("#f7f7f0");
    doc.setDrawColor("#b8bcad");
    doc.rect(margin, y, contentWidth, 44, "FD");
    doc.setFont("courier", "bold");
    doc.setFontSize(7.2);
    doc.setTextColor("#526055");
    doc.text("NET / ORDER TAKEOFF", margin + 8, y + 14);
    doc.text("PITCH & LINEAR EDGES", margin + 160, y + 14);
    doc.text("MATERIAL SPEC", margin + 336, y + 14);
    doc.setFont("courier", "bold");
    doc.setFontSize(9);
    doc.setTextColor("#17231d");
    doc.text(
      `${Math.round(sheet.areaSqFt).toLocaleString()} sq ft · ${sheet.orderSquares.toFixed(2)} sq`,
      margin + 8,
      y + 30,
    );
    doc.setFont("courier", "normal");
    doc.setFontSize(6.8);
    doc.setTextColor(sheet.geometry === "field-measured" ? "#27693b" : "#8c2f22");
    doc.text(GEOMETRY_SOURCE_LABEL[sheet.geometry].slice(0, 40), margin + 8, y + 40);
    doc.setTextColor("#17231d");
    doc.setFontSize(8.2);
    doc.text(
      `${sheet.pitchLabel} · E:${feet(sheet.eaveLf)} R:${feet(sheet.ridgeLf)} H:${feet(sheet.hipLf)}`,
      margin + 160,
      y + 30,
    );
    doc.setFont("helvetica", "bold");
    doc.text(materialSpec.slice(0, 32), margin + 336, y + 30);
    y += 58;

    // Itemized Scope & Estimate Schedule Table
    doc.setFont("courier", "bold");
    doc.setFontSize(8);
    doc.setTextColor("#8c2f22");
    doc.text(`ITEMIZED CLAIM SCOPE SCHEDULE (${scope.items.length} LINES)`, margin, y);
    y += 8;

    doc.setFillColor("#e6e9dc");
    doc.setDrawColor("#b8bcad");
    doc.rect(margin, y, contentWidth, 18, "FD");
    doc.setFont("courier", "bold");
    doc.setFontSize(7.2);
    doc.setTextColor("#17231d");
    doc.text("CODE", margin + 6, y + 12);
    doc.text("LINE DESCRIPTION", margin + 72, y + 12);
    doc.text("QTY", margin + 356, y + 12, { align: "right" });
    doc.text("RATE", margin + 432, y + 12, { align: "right" });
    doc.text("TOTAL USD", margin + contentWidth - 6, y + 12, { align: "right" });
    y += 18;

    for (const item of scope.items) {
      ensureSpace(19);
      doc.setDrawColor("#d5dac6");
      doc.line(margin, y + 17, pageWidth - margin, y + 17);
      doc.setFont("courier", "bold");
      doc.setFontSize(7.5);
      doc.setTextColor("#17231d");
      doc.text(item.code, margin + 6, y + 12);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.8);
      doc.text(item.description.slice(0, 48), margin + 72, y + 12);
      doc.setFont("courier", "normal");
      doc.text(`${item.qty} ${item.unit}`, margin + 356, y + 12, { align: "right" });
      doc.text(money(item.unitRateUsd), margin + 432, y + 12, { align: "right" });
      doc.setFont("courier", "bold");
      doc.text(money(item.totalUsd), margin + contentWidth - 6, y + 12, { align: "right" });
      y += 17;
    }

    ensureSpace(34);
    doc.setFillColor("#eceee3");
    doc.setDrawColor("#b8bcad");
    doc.rect(margin, y + 4, contentWidth, 24, "FD");
    doc.setFont("courier", "bold");
    doc.setFontSize(8);
    doc.setTextColor("#17231d");
    doc.text(
      `SUBTOTAL ${money(scope.subtotalUsd)} + 20% O&P ${money(scope.overheadProfitUsd)} = FIELD RCV ${money(scope.totalRcvUsd)}`,
      margin + 8,
      y + 19,
    );
    if (scope.carrierDriftVarianceUsd != null) {
      doc.setTextColor(scope.carrierDriftVarianceUsd !== 0 ? "#8c2f22" : "#27693b");
      doc.text(
        `DRIFT: ${scope.carrierDriftVarianceUsd >= 0 ? "+" : ""}${money(scope.carrierDriftVarianceUsd)}`,
        margin + contentWidth - 8,
        y + 19,
        { align: "right" },
      );
    }
    y += 38;

    // Observed Defects & Relief / Baseline Context
    if (findings.length > 0 || walk.driftBaseline || walk.depthRelief) {
      ensureSpace(46);
      doc.setFont("courier", "bold");
      doc.setFontSize(8);
      doc.setTextColor("#8c2f22");
      doc.text("FIELD DEFECTS, DRIFT BASELINE & DECK RELIEF", margin, y);
      y += 10;

      if (walk.driftBaseline) {
        ensureSpace(18);
        doc.setFont("courier", "normal");
        doc.setFontSize(7.8);
        doc.setTextColor(Math.abs(walk.driftBaseline.areaDeltaPct) >= 5 ? "#8c2f22" : "#27693b");
        doc.text(
          `Baseline (${walk.driftBaseline.source.toUpperCase()}): ${walk.driftBaseline.areaDeltaPct >= 0 ? "+" : ""}${walk.driftBaseline.areaDeltaPct}% area delta (${walk.driftBaseline.measuredAreaSqFt} vs ${walk.driftBaseline.claimedAreaSqFt} sq ft)${walk.driftBaseline.materialMismatch ? " · MATERIAL SPEC MISMATCH" : ""}`,
          margin,
          y + 8,
        );
        y += 14;
      }

      if (walk.depthRelief) {
        ensureSpace(18);
        doc.setFont("courier", "normal");
        doc.setFontSize(7.8);
        doc.setTextColor(walk.depthRelief.pondingRisk === "high" ? "#8c2f22" : "#1a6666");
        doc.text(
          `Deck Relief (${walk.depthRelief.engine}): ${walk.depthRelief.reliefScore}/100 · Sag ${walk.depthRelief.sagIndexPct}% · Ponding Risk ${walk.depthRelief.pondingRisk.toUpperCase()}`,
          margin,
          y + 8,
        );
        y += 14;
      }

      for (const f of findings.slice(0, 4)) {
        ensureSpace(22);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(8);
        doc.setTextColor("#17231d");
        doc.text(`• ${f.label} [${f.planeId.toUpperCase()} · ${f.confidence.toFixed(2)}]`, margin, y + 8);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(7.6);
        doc.setTextColor("#526055");
        doc.text(f.detail.slice(0, 96), margin + 10, y + 18);
        y += 22;
      }
      y += 6;
    }

    // Optional Up to 2 Geotagged Evidence Thumbnails per Parcel
    if (photos.length > 0) {
      const pair = photos.slice(0, 2);
      ensureSpace(112);
      doc.setFont("courier", "bold");
      doc.setFontSize(8);
      doc.setTextColor("#8c2f22");
      doc.text(`GEOTAGGED PHOTO PLATES (${photos.length} TOTAL)`, margin, y);
      y += 8;
      const thumbW = (contentWidth - 12) / 2;
      pair.forEach((photo, pIdx) => {
        const px = margin + pIdx * (thumbW + 12);
        doc.setFillColor("#f7f7f0");
        doc.setDrawColor("#b8bcad");
        doc.rect(px, y, thumbW, 92, "FD");
        if (photo.dataUrl.startsWith("data:image/")) {
          const fmt = photo.dataUrl.includes("image/png") ? "PNG" : "JPEG";
          try {
            doc.addImage(photo.dataUrl, fmt, px + 5, y + 5, thumbW - 10, 62, undefined, "FAST");
          } catch {
            // Skip malformed image preview without aborting batch dossier
          }
        }
        doc.setFont("courier", "bold");
        doc.setFontSize(7);
        doc.setTextColor("#17231d");
        doc.text(`#${photo.seq} · ${photo.filename.slice(0, 24)}`, px + 6, y + 77);
        doc.setFont("courier", "normal");
        doc.setTextColor("#526055");
        doc.text(`SHA256:${photo.sha256.slice(0, 14)}`, px + 6, y + 86);
      });
      y += 104;
    }

    // Merkle Custody Seal Strip
    ensureSpace(46);
    doc.setFillColor("#f1f2ea");
    doc.setDrawColor("#27693b");
    doc.setLineWidth(0.9);
    doc.rect(margin, y, contentWidth, 38, "FD");
    doc.setFont("courier", "bold");
    doc.setFontSize(7.8);
    doc.setTextColor("#27693b");
    doc.text(
      `MERKLE CUSTODY SEALED · ${packet.records.length} RECORDS · ${formatShortDate(packet.sealedAt)}`,
      margin + 8,
      y + 14,
    );
    doc.setFont("courier", "normal");
    doc.setFontSize(7.4);
    doc.setTextColor("#17231d");
    doc.text(`Root: ${packet.merkle} · ${packet.head.toUpperCase()}/${packet.delegate.toUpperCase()}`, margin + 8, y + 29);
  }

  // Unified Page Footers
  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p += 1) {
    doc.setPage(p);
    doc.setFont("courier", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor("#526055");
    doc.text(
      `Fieldwright Regional Insurance Claims Batch · ${summary.sealedCount} Parcels · Page ${p} of ${pageCount}`,
      pageWidth / 2,
      pageHeight - 20,
      { align: "center" },
    );
  }

  if (input.save !== false && typeof document !== "undefined") {
    doc.save(filename);
  }

  return {
    filename,
    pageCount,
    packetCount: summary.sealedCount,
    totalRcvUsd: summary.totalFieldRcvUsd,
    totalOrderSquares: summary.totalOrderSquares,
    totalCarrierVarianceUsd: summary.totalCarrierVarianceUsd,
    pdfBytes: doc.output("arraybuffer"),
  };
}
