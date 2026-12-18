import { useState } from "react";
import { Download, FileSpreadsheet } from "lucide-react";
import { downloadTextFile } from "@/field/chain";
import { buildScopeCsv, buildScopeSchedule, money, type Job, type Walk } from "@/field/model";

export function ScopeSchedulePanel({
  job,
  walk,
  unitCostPerSquare,
  wasteOverride,
}: {
  job: Job;
  walk: Walk;
  unitCostPerSquare: number;
  wasteOverride: number | null;
}) {
  const [includeOp, setIncludeOp] = useState(true);
  const schedule = buildScopeSchedule(job, walk, unitCostPerSquare, wasteOverride, includeOp);

  return (
    <section className="no-print border border-line bg-paper">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-paper-warm px-3 py-2.5">
        <div>
          <p className="eyebrow text-oxblood">Carrier &amp; Production Scope Schedule</p>
          <h3 className="wordmark text-xl text-ink">Itemized Line-Item Estimate</h3>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 border border-line-strong bg-paper px-2.5 text-xs text-ink">
            <input
              type="checkbox"
              checked={includeOp}
              onChange={(e) => setIncludeOp(e.target.checked)}
              className="size-3.5 accent-ink"
            />
            <span>Include 20% O&amp;P</span>
          </label>
          <button
            type="button"
            onClick={() =>
              downloadTextFile(
                `${job.code.toLowerCase()}-scope-schedule.csv`,
                buildScopeCsv(job, schedule),
                "text/csv;charset=utf-8",
              )
            }
            className="inline-flex min-h-9 items-center gap-1.5 border border-ink bg-ink px-3 text-xs font-medium text-paper whitespace-nowrap"
          >
            <FileSpreadsheet className="size-3.5" aria-hidden />
            <span>Export Scope CSV</span>
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-line bg-elevated font-mono text-[10px] text-sage">
              <th className="px-3 py-2">CODE</th>
              <th className="px-3 py-2">LINE ITEM DESCRIPTION</th>
              <th className="px-3 py-2 text-right">QTY</th>
              <th className="px-3 py-2">UNIT</th>
              <th className="px-3 py-2 text-right">RATE</th>
              <th className="px-3 py-2 text-right">TOTAL</th>
            </tr>
          </thead>
          <tbody>
            {schedule.items.map((item) => (
              <tr key={item.code} className="border-b border-line last:border-b-0">
                <td className="stat px-3 py-2 font-medium text-teal whitespace-nowrap">{item.code}</td>
                <td className="px-3 py-2 text-ink">
                  <span className="block">{item.description}</span>
                  <span className="stat text-[10px] text-sage">
                    {item.category} · {item.sourceNote}
                  </span>
                </td>
                <td className="stat px-3 py-2 text-right text-ink">
                  {item.qty.toFixed(item.unit === "SQ" ? 2 : 0)}
                </td>
                <td className="stat px-3 py-2 text-sage">{item.unit}</td>
                <td className="stat px-3 py-2 text-right text-sage">{money(item.unitRateUsd)}</td>
                <td className="stat px-3 py-2 text-right font-semibold text-ink">{money(item.totalUsd)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="grid gap-px border-t border-line bg-line sm:grid-cols-4 text-xs">
        <div className="bg-paper px-3 py-2">
          <span className="eyebrow block text-[10px] text-sage">Trade Subtotal</span>
          <span className="stat text-base font-semibold text-ink">{money(schedule.subtotalUsd)}</span>
        </div>
        <div className="bg-paper px-3 py-2">
          <span className="eyebrow block text-[10px] text-sage">Overhead &amp; Profit (20%)</span>
          <span className="stat text-base font-semibold text-ink">{money(schedule.overheadProfitUsd)}</span>
        </div>
        <div className="bg-paper px-3 py-2">
          <span className="eyebrow block text-[10px] text-sage">Total Field RCV</span>
          <span className="stat text-base font-semibold text-teal">{money(schedule.totalRcvUsd)}</span>
        </div>
        <div className="bg-paper px-3 py-2">
          <span className="eyebrow block text-[10px] text-sage">Carrier Scope Variance</span>
          {schedule.carrierDriftVarianceUsd != null ? (
            <span
              className={`stat text-base font-semibold ${
                Math.abs(schedule.carrierDriftVarianceUsd) >= 500 ? "text-oxblood" : "text-verified"
              }`}
            >
              {schedule.carrierDriftVarianceUsd >= 0 ? "+" : ""}
              {money(schedule.carrierDriftVarianceUsd)}
            </span>
          ) : (
            <span className="stat text-xs text-sage inline-flex items-center gap-1 mt-1">
              <Download className="size-3" aria-hidden />
              Lock Drift Baseline in Edge AI
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
