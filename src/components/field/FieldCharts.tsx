import { useEffect, useRef, useState } from "react";
import {
  DELEGATES,
  HEADS,
  thermalCurve,
  type DelegateId,
  type HeadId,
  type Job,
  type LivePlane,
  type OutboxItem,
  type RadarAxis,
  type Takeoff,
  money,
} from "@/field/model";
import { stepRadarValues } from "@/field/radarMath";
export { stepRadarValues };

function parseColorWithAlpha(raw: string, alpha: number, fallbackHex: string): string {
  const trimmed = raw.trim() || fallbackHex;
  if (trimmed.startsWith("#")) {
    const hex = trimmed.slice(1);
    const full =
      hex.length === 3
        ? hex
            .split("")
            .map((c) => c + c)
            .join("")
        : hex.slice(0, 6);
    const num = Number.parseInt(full, 16);
    if (Number.isFinite(num)) {
      const r = (num >> 16) & 255;
      const g = (num >> 8) & 255;
      const b = num & 255;
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }
  }
  const rgbMatch = trimmed.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i);
  if (rgbMatch) {
    return `rgba(${rgbMatch[1]}, ${rgbMatch[2]}, ${rgbMatch[3]}, ${alpha})`;
  }
  return trimmed;
}

export function GateCalibrationRadar({
  axes,
  walking = false,
  frames = 0,
  frameTarget = 7,
}: {
  axes: RadarAxis[];
  walking?: boolean;
  frames?: number;
  frameTarget?: number;
}) {
  const [focusId, setFocusId] = useState<string>(axes[0]?.id ?? "normals");
  const [hoverId, setHoverId] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const axesRef = useRef(axes);
  axesRef.current = axes;
  const walkingRef = useRef(walking);
  walkingRef.current = walking;
  const focusIdRef = useRef(focusId);
  focusIdRef.current = focusId;
  const hoverIdRef = useRef(hoverId);
  hoverIdRef.current = hoverId;

  const currentValuesRef = useRef<number[]>(axes.map((a) => a.value));
  const sweepAngleRef = useRef<number>(-Math.PI / 2);
  const pulseClockRef = useRef<number>(0);

  const size = 248;
  const cx = size / 2;
  const cy = size / 2;
  const maxR = 78;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let rafId = 0;
    let lastTs = performance.now();

    const drawFrame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const list = axesRef.current;
      if (list.length === 0) return;

      const targets = list.map((a) => Math.max(0.08, Math.min(1, a.value)));
      if (currentValuesRef.current.length !== targets.length) {
        currentValuesRef.current = targets;
      } else if (reducedMotion) {
        currentValuesRef.current = targets;
      } else {
        const lerpAlpha = 1 - Math.exp(-dt * 9.5);
        currentValuesRef.current = stepRadarValues(currentValuesRef.current, targets, lerpAlpha);
      }

      const isWalking = walkingRef.current;
      if (!reducedMotion) {
        const sweepSpeed = isWalking ? 2.2 : 0.42;
        sweepAngleRef.current = (sweepAngleRef.current + dt * sweepSpeed) % (Math.PI * 2);
        pulseClockRef.current = (pulseClockRef.current + dt * (isWalking ? 0.85 : 0.36)) % 1;
      }

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetPx = Math.round(size * dpr);
      if (canvas.width !== targetPx || canvas.height !== targetPx) {
        canvas.width = targetPx;
        canvas.height = targetPx;
      }

      const styles = getComputedStyle(canvas);
      const colTeal = styles.getPropertyValue("--color-teal").trim() || "#1a6666";
      const colOxblood = styles.getPropertyValue("--color-oxblood").trim() || "#8c2f22";
      const colVerified = styles.getPropertyValue("--color-verified").trim() || "#27693b";
      const colReview = styles.getPropertyValue("--color-review").trim() || "#7e5415";
      const colGold = styles.getPropertyValue("--color-gold").trim() || "#e09f3e";
      const colInk = styles.getPropertyValue("--color-ink").trim() || "#17231d";
      const colSage = styles.getPropertyValue("--color-sage").trim() || "#526055";
      const colPaper = styles.getPropertyValue("--color-paper").trim() || "#f1f2ea";
      const colLine = styles.getPropertyValue("--color-line").trim() || "rgba(23,35,29,0.14)";
      const amberGlow = "#f59e0b";

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, size, size);

      const axisPt = (index: number, value: number): [number, number] => {
        const angle = -Math.PI / 2 + (index / list.length) * Math.PI * 2;
        const r = value * maxR;
        return [cx + Math.cos(angle) * r, cy + Math.sin(angle) * r];
      };

      const passingCount = list.filter((a) => a.value >= a.threshold).length;
      const allPassing = passingCount === list.length;

      // 1. Concentric calibration grid polygons
      for (const level of [0.25, 0.5, 0.75, 1]) {
        ctx.beginPath();
        list.forEach((_, idx) => {
          const [px, py] = axisPt(idx, level);
          if (idx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.closePath();
        ctx.strokeStyle = colLine;
        ctx.lineWidth = level === 1 ? 1.15 : 0.9;
        ctx.stroke();
      }

      // 2. Axis spokes
      list.forEach((_, idx) => {
        const [ex, ey] = axisPt(idx, 1);
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(ex, ey);
        ctx.strokeStyle = colLine;
        ctx.lineWidth = 0.9;
        ctx.stroke();
      });

      // 3. Concentric telemetry pulse waves & reactive lock-on shockwaves
      if (!reducedMotion) {
        const waveCount = allPassing ? 3 : isWalking ? 2 : 1;
        for (let w = 0; w < waveCount; w += 1) {
          const phase = (pulseClockRef.current * (allPassing ? 1.4 : 1) + w * 0.35) % 1;
          const radius = (0.12 + phase * 0.92) * maxR;
          const alpha = (1 - phase) * (allPassing ? 0.48 : isWalking ? 0.36 : 0.18);
          const ringColor = allPassing ? amberGlow : colTeal;
          ctx.beginPath();
          ctx.arc(cx, cy, radius, 0, Math.PI * 2);
          ctx.strokeStyle = parseColorWithAlpha(ringColor, alpha, "#f59e0b");
          ctx.lineWidth = allPassing ? 1.6 : 1.2;
          ctx.stroke();
        }
      }

      // 4. Glowing amber phosphor trailing arc & beam cone
      if (!reducedMotion) {
        const sweepWidth = (64 * Math.PI) / 180;
        const steps = 18;
        const headAngle = sweepAngleRef.current;
        for (let s = 0; s < steps; s += 1) {
          const t0 = s / steps;
          const t1 = (s + 1) / steps;
          const a0 = headAngle - sweepWidth * (1 - t0);
          const a1 = headAngle - sweepWidth * (1 - t1);
          const wedgeAlpha = Math.pow(t1, 1.7) * (allPassing ? 0.42 : isWalking ? 0.32 : 0.18);
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.arc(cx, cy, maxR, a0, a1);
          ctx.closePath();
          ctx.fillStyle = parseColorWithAlpha(amberGlow, wedgeAlpha, "#f59e0b");
          ctx.fill();
        }
        // Leading amber phosphor beam edge
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(headAngle) * maxR, cy + Math.sin(headAngle) * maxR);
        ctx.strokeStyle = parseColorWithAlpha(amberGlow, allPassing ? 0.95 : 0.7, "#f59e0b");
        ctx.lineWidth = allPassing ? 2.1 : 1.5;
        ctx.lineCap = "round";
        ctx.stroke();
      }

      // 5. Dashed threshold gate polygon
      ctx.save();
      ctx.beginPath();
      list.forEach((axis, idx) => {
        const [tx, ty] = axisPt(idx, axis.threshold);
        if (idx === 0) ctx.moveTo(tx, ty);
        else ctx.lineTo(tx, ty);
      });
      ctx.closePath();
      ctx.setLineDash([3.5, 3]);
      ctx.strokeStyle = colOxblood;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();

      // 6. Interpolated live calibration polygon with amber/teal glow when locked
      ctx.beginPath();
      currentValuesRef.current.forEach((val, idx) => {
        const [vx, vy] = axisPt(idx, val);
        if (idx === 0) ctx.moveTo(vx, vy);
        else ctx.lineTo(vx, vy);
      });
      ctx.closePath();
      ctx.fillStyle = parseColorWithAlpha(allPassing ? amberGlow : colTeal, allPassing ? 0.28 : isWalking ? 0.22 : 0.16, "#1a6666");
      ctx.fill();
      ctx.strokeStyle = allPassing ? amberGlow : colTeal;
      ctx.lineWidth = allPassing ? 2.4 : isWalking ? 2.0 : 1.75;
      ctx.stroke();

      // 7. Axis vertices with reactive lock-on pulse ripples & phosphor highlights
      const currentFocus = focusIdRef.current;
      const currentHover = hoverIdRef.current;
      list.forEach((axis, idx) => {
        const val = currentValuesRef.current[idx] ?? axis.value;
        const [vx, vy] = axisPt(idx, val);
        const [lx, ly] = axisPt(idx, 1.2);
        const pass = axis.value >= axis.threshold;
        const active = axis.id === currentFocus || axis.id === currentHover;

        const axisAngle = -Math.PI / 2 + (idx / list.length) * Math.PI * 2;
        let angleDiff = (sweepAngleRef.current - axisAngle) % (Math.PI * 2);
        if (angleDiff < 0) angleDiff += Math.PI * 2;
        const beamExcitation = !reducedMotion && angleDiff < 0.85 ? 1 - angleDiff / 0.85 : 0;

        if (!reducedMotion && (allPassing || !pass || beamExcitation > 0.08)) {
          const nodePulse = (pulseClockRef.current * 2.2 + idx * 0.17) % 1;
          const pulseR = 5 + (beamExcitation > 0.08 ? (1 - beamExcitation) * 9 : nodePulse * 7.5);
          const pulseAlpha = allPassing ? 0.55 * (1 - nodePulse) : beamExcitation > 0.08 ? beamExcitation * 0.7 : (1 - nodePulse) * 0.55;
          ctx.beginPath();
          ctx.arc(vx, vy, pulseR, 0, Math.PI * 2);
          ctx.strokeStyle = parseColorWithAlpha(allPassing ? amberGlow : pass ? colTeal : colReview, pulseAlpha, "#f59e0b");
          ctx.lineWidth = allPassing ? 1.5 : 1.2;
          ctx.stroke();
        }

        if (active) {
          ctx.beginPath();
          ctx.arc(vx, vy, 7.5, 0, Math.PI * 2);
          ctx.strokeStyle = parseColorWithAlpha(colInk, 0.55, "#17231d");
          ctx.lineWidth = 1.1;
          ctx.stroke();
        }

        ctx.beginPath();
        ctx.arc(vx, vy, active ? 4.6 : 3.4, 0, Math.PI * 2);
        ctx.fillStyle = pass ? (allPassing ? amberGlow : colVerified) : colReview;
        ctx.fill();
        ctx.strokeStyle = colPaper;
        ctx.lineWidth = 1.4;
        ctx.stroke();

        // Axis label
        ctx.font = active ? '600 9.5px "IBM Plex Mono", monospace' : '500 9px "IBM Plex Mono", monospace';
        ctx.fillStyle = active ? colInk : colSage;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(axis.label, lx, ly);
      });

      // Center instrument origin pip
      ctx.beginPath();
      ctx.arc(cx, cy, allPassing ? 3.8 : 2.8, 0, Math.PI * 2);
      ctx.fillStyle = allPassing ? amberGlow : colTeal;
      ctx.fill();

      ctx.restore();

      if (!reducedMotion) {
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    rafId = requestAnimationFrame(drawFrame);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [axes, walking]);

  const pickAxisAtPointer = (clientX: number, clientY: number): string | null => {
    const canvas = canvasRef.current;
    if (!canvas || axes.length === 0) return null;
    const rect = canvas.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * size;
    const y = ((clientY - rect.top) / rect.height) * size;

    let bestId: string | null = null;
    let bestDist = 26;
    axes.forEach((axis, idx) => {
      const angle = -Math.PI / 2 + (idx / axes.length) * Math.PI * 2;
      const valR = Math.max(0.08, Math.min(1, axis.value)) * maxR;
      const vx = cx + Math.cos(angle) * valR;
      const vy = cy + Math.sin(angle) * valR;
      const lx = cx + Math.cos(angle) * maxR * 1.2;
      const ly = cy + Math.sin(angle) * maxR * 1.2;
      const d = Math.min(Math.hypot(x - vx, y - vy), Math.hypot(x - lx, y - ly));
      if (d < bestDist) {
        bestDist = d;
        bestId = axis.id;
      }
    });
    return bestId;
  };

  const focused = axes.find((a) => a.id === focusId) ?? axes[0]!;
  const passingCount = axes.filter((a) => a.value >= a.threshold).length;

  return (
    <div className="border border-line p-3" data-walking={walking ? "true" : "false"}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <p className="eyebrow">Calibration radar</p>
          <p className="text-[10px] text-review">NORM, SHARP and THERM are modelled from keyframe count and device class, not measured.</p>
        </div>
        <div className="flex items-baseline gap-2">
          <span className={`stat text-[11px] font-medium ${walking ? "text-teal" : "text-sage"}`}>
            {walking ? `● WALK IN PROGRESS (${frames}/${frameTarget})` : "● IDLE"}
          </span>
          <p className="stat text-xs text-sage">
            {passingCount}/{axes.length} at gate
          </p>
        </div>
      </div>
      <div className="mt-2 grid grid-cols-1 items-center gap-3">
        <canvas
          ref={canvasRef}
          width={size}
          height={size}
          role="img"
          aria-label={`8-axis survey gate calibration radar chart, ${passingCount} of ${axes.length} axes passing`}
          onPointerMove={(e) => setHoverId(pickAxisAtPointer(e.clientX, e.clientY))}
          onPointerLeave={() => setHoverId(null)}
          onClick={(e) => {
            const hit = pickAxisAtPointer(e.clientX, e.clientY);
            if (hit) setFocusId(hit);
          }}
          className={`mx-auto aspect-square w-full max-w-[228px] ${hoverId ? "cursor-pointer" : "cursor-crosshair"}`}
        />
        <div className="space-y-2 border-t border-line pt-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-2">
            <div>
              <p className="eyebrow">Selected axis</p>
              <p className="stat mt-0.5 text-sm text-ink">
                {focused.label} · {(focused.value * 100).toFixed(0)}%
              </p>
            </div>
            <p className="stat text-xs text-sage">
              Gate {(focused.threshold * 100).toFixed(0)}% · {focused.value >= focused.threshold ? "PASS" : "BELOW GATE"}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-1">
            {axes.map((axis) => (
              <button
                key={axis.id}
                type="button"
                onClick={() => setFocusId(axis.id)}
                className={`flex min-h-7 items-center justify-between gap-2 text-left text-xs ${axis.id === focused.id ? "font-semibold text-ink" : "text-sage"}`}
              >
                <span className="truncate">{axis.label}</span>
                <span className="stat shrink-0">{axis.value.toFixed(2)}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function CaptureThermalCurve({
  head,
  delegate,
  activeStride,
}: {
  head: HeadId;
  delegate: DelegateId;
  activeStride: 1 | 2 | 4;
}) {
  const points = thermalCurve(head, delegate);
  const headLabel = HEADS.find((h) => h.id === head)?.short ?? head;
  const delLabel = DELEGATES.find((d) => d.id === delegate)?.label ?? delegate;

  const w = 320;
  const h = 144;
  const padL = 34;
  const padR = 34;
  const padT = 16;
  const padB = 26;
  const innerW = w - padL - padR;
  const innerH = h - padT - padB;

  const maxMs = Math.max(110, ...points.map((p) => p.inferMs));
  const xOf = (idx: number) => padL + (idx / (points.length - 1)) * innerW;
  const yTherm = (t: number) => padT + (1 - Math.min(1, t)) * innerH;
  const yMs = (ms: number) => padT + (1 - Math.min(1, ms / maxMs)) * innerH;
  const throttleY = yTherm(0.66);

  const thermLine = points.map((p, i) => `${i === 0 ? "M" : "L"}${xOf(i)},${yTherm(p.thermal).toFixed(1)}`).join(" ");
  const msLine = points.map((p, i) => `${i === 0 ? "M" : "L"}${xOf(i)},${yMs(p.inferMs).toFixed(1)}`).join(" ");

  return (
    <div className="border border-line p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <p className="eyebrow">Thermal &amp; latency vs stride · modelled</p>
          <p className="text-[10px] text-review">Planning budget from model constants, not device telemetry. No on-device head runs.</p>
        </div>
        <p className="stat text-xs text-sage">
          {headLabel} · {delLabel}
        </p>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="mt-2 w-full" role="img" aria-label="Dual axis chart of thermal load and inference latency across frame strides">
        <line x1={padL} y1={throttleY} x2={w - padR} y2={throttleY} stroke="var(--color-oxblood)" strokeDasharray="3 3" strokeWidth="1" />
        <text x={padL + 3} y={throttleY - 4} className="stat fill-oxblood text-[9px]">
          0.66 throttle (18 fps)
        </text>
        <line x1={padL} y1={padT + innerH} x2={w - padR} y2={padT + innerH} stroke="var(--color-line-strong)" strokeWidth="1" />

        <path d={thermLine} fill="none" stroke="var(--color-review)" strokeWidth="2" />
        <path d={msLine} fill="none" stroke="var(--color-teal)" strokeDasharray="4 2" strokeWidth="1.6" />

        {points.map((p, i) => {
          const x = xOf(i);
          const yt = yTherm(p.thermal);
          const ym = yMs(p.inferMs);
          const isCur = p.stride === activeStride;
          return (
            <g key={p.stride}>
              {isCur && <line x1={x} y1={padT} x2={x} y2={padT + innerH} stroke="var(--color-ink)" strokeOpacity="0.25" strokeWidth="1" />}
              <circle cx={x} cy={yt} r={isCur ? 4.5 : 3} fill="var(--color-review)" />
              <circle cx={x} cy={ym} r={isCur ? 4 : 2.5} fill="var(--color-teal)" />
              <text x={x} y={h - 8} textAnchor="middle" className={`stat text-[10px] ${isCur ? "fill-ink font-semibold" : "fill-sage"}`}>
                {p.label}
              </text>
            </g>
          );
        })}

        <text x={4} y={padT + 8} className="stat fill-review text-[9px]">
          1.0
        </text>
        <text x={4} y={padT + innerH} className="stat fill-review text-[9px]">
          0.0
        </text>
        <text x={w - 4} y={padT + 8} textAnchor="end" className="stat fill-teal text-[9px]">
          {maxMs}ms
        </text>
        <text x={w - 4} y={padT + innerH} textAnchor="end" className="stat fill-teal text-[9px]">
          0ms
        </text>
      </svg>
      <div className="mt-1 flex flex-wrap gap-4 text-xs text-sage">
        <span className="stat text-review">― Thermal index</span>
        <span className="stat text-teal">-- Latency (ms)</span>
      </div>
    </div>
  );
}

export function TakeoffBreakdownChart({
  planes,
  sheet,
}: {
  planes: LivePlane[];
  sheet: Takeoff;
}) {
  const locked = planes.filter((p) => p.locked && !p.ambiguous && p.areaSqFt > 0);
  const totalNominal = Math.max(1, locked.reduce((s, p) => s + p.areaSqFt, 0));
  const netSq = sheet.squares;
  const wasteSq = Math.max(0, sheet.orderSquares - sheet.squares);
  const denom = Math.max(0.01, sheet.orderSquares);

  return (
    <div className="border border-line p-3">
      <div className="flex items-baseline justify-between gap-2">
        <p className="eyebrow">Area &amp; order composition</p>
        <p className="stat text-xs text-ink">{sheet.orderSquares.toFixed(2)} order sq</p>
      </div>
      <div className="mt-3 flex h-4 w-full overflow-hidden border border-line-strong bg-paper">
        <div
          style={{ width: `${(netSq / denom) * 100}%` }}
          className="bg-ink transition-[width] duration-200"
          title={`Net ${netSq.toFixed(2)} squares`}
        />
        <div
          style={{ width: `${(wasteSq / denom) * 100}%` }}
          className="bg-paper-deep transition-[width] duration-200"
          title={`Waste ${wasteSq.toFixed(2)} squares`}
        />
      </div>
      <div className="mt-2 flex justify-between text-xs text-sage">
        <span className="stat">Net {netSq.toFixed(2)} sq</span>
        <span className="stat">Waste +{wasteSq.toFixed(2)} sq ({Math.round(sheet.waste * 100)}%)</span>
      </div>

      {locked.length > 0 ? (
        <ul className="mt-3 space-y-1.5 border-t border-line pt-2">
          {locked.map((plane) => {
            const pct = Math.round((plane.areaSqFt / totalNominal) * 100);
            const scaledSqFt = Math.round(plane.areaSqFt * sheet.ratio * sheet.ratio);
            return (
              <li key={plane.id} className="text-xs">
                <div className="flex justify-between">
                  <span className="text-ink">{plane.name}</span>
                  <span className="stat text-sage">
                    {scaledSqFt} sq ft · {pct}%
                  </span>
                </div>
                <div className="mt-1 h-1.5 w-full bg-paper-deep">
                  <div className="h-full bg-teal" style={{ width: `${pct}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-3 text-xs text-sage">Record keyframes in Survey to lock roof planes.</p>
      )}
    </div>
  );
}

export function DispatchLedgerChart({
  jobs,
  sealedIds,
  outbox,
}: {
  jobs: Job[];
  sealedIds: string[];
  outbox: OutboxItem[];
}) {
  const totalPay = jobs.reduce((s, j) => s + j.pay, 0);
  const sealedPay = jobs.filter((j) => sealedIds.includes(j.id)).reduce((s, j) => s + j.pay, 0);
  const queuedCount = outbox.filter((o) => o.status === "queued").length;
  const syncedCount = outbox.filter((o) => o.status === "synced").length;
  const pct = totalPay > 0 ? Math.round((sealedPay / totalPay) * 100) : 0;

  return (
    <div className="border border-line p-3">
      <div className="flex items-baseline justify-between gap-2">
        <p className="eyebrow">Vanguard parcel ledger</p>
        <p className="stat text-xs text-ink">
          {money(sealedPay)} / {money(totalPay)}
        </p>
      </div>
      <div className="mt-2 h-2.5 w-full border border-line-strong bg-paper">
        <div className="h-full bg-verified transition-[width] duration-200" style={{ width: `${pct}%` }} />
      </div>
      <div className="mt-2 grid grid-cols-3 gap-2 border-t border-line pt-2 text-xs">
        <div>
          <p className="eyebrow">Sealed</p>
          <p className="stat mt-0.5 text-sm text-ink">
            {sealedIds.length}/{jobs.length}
          </p>
        </div>
        <div>
          <p className="eyebrow">Queued</p>
          <p className={`stat mt-0.5 text-sm ${queuedCount > 0 ? "text-review" : "text-sage"}`}>{queuedCount}</p>
        </div>
        <div>
          <p className="eyebrow">Synced</p>
          <p className="stat mt-0.5 text-sm text-verified">{syncedCount}</p>
        </div>
      </div>
    </div>
  );
}

export type PortfolioChartRow = {
  id: string;
  code: string;
  address: string;
  propertyType: string;
  roofScore: number;
  drainageScore: number;
  facadeScore: number;
  totalCapexUsd: number;
  areaDeltaPct: number | null;
  sealed: boolean;
};

export function PortfolioHealthChart({
  rows,
  activeJobId,
  onSelectParcel,
}: {
  rows: PortfolioChartRow[];
  activeJobId: string;
  onSelectParcel: (jobId: string) => void;
}) {
  const maxCapex = Math.max(1000, ...rows.map((r) => r.totalCapexUsd));

  return (
    <div className="border border-line bg-paper p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-2">
        <p className="eyebrow">Portfolio condition &amp; CapEx distribution</p>
        <p className="stat text-xs text-sage">
          Roof · Drainage · Facade (0–100, rule-of-thumb estimates) vs. reserve scale
        </p>
      </div>

      {rows.length === 0 ? (
        <p className="py-4 text-xs text-sage">No parcels match the active portfolio filter.</p>
      ) : (
        <div className="mt-3 space-y-2.5">
          {rows.map((row) => {
            const isActive = row.id === activeJobId;
            const meanScore = Math.round((row.roofScore + row.drainageScore + row.facadeScore) / 3);
            const capexPct = Math.max(4, Math.round((row.totalCapexUsd / maxCapex) * 100));
            return (
              <button
                key={row.id}
                type="button"
                onClick={() => onSelectParcel(row.id)}
                className={`block w-full border px-3 py-2 text-left transition-colors ${
                  isActive ? "border-ink bg-paper-warm" : "border-line bg-elevated hover:border-line-strong"
                }`}
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className="stat font-semibold text-ink">{row.code}</span>
                    <span className="text-ink">{row.address}</span>
                    <span className="stat text-[11px] text-sage">
                      {row.propertyType} · {row.sealed ? "Sealed" : "Open"}
                    </span>
                  </div>
                  <div className="flex items-baseline gap-3">
                    {row.areaDeltaPct != null && (
                      <span
                        className={`stat text-[11px] ${
                          Math.abs(row.areaDeltaPct) >= 5 ? "text-oxblood" : "text-verified"
                        }`}
                      >
                        {row.areaDeltaPct >= 0 ? "+" : ""}
                        {row.areaDeltaPct}% drift
                      </span>
                    )}
                    <span className="stat font-semibold text-ink">{money(row.totalCapexUsd)} CapEx</span>
                  </div>
                </div>

                <div className="mt-2 grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                  <div className="space-y-1">
                    <div className="flex justify-between text-[10px] text-sage">
                      <span>System composite score</span>
                      <span className="stat text-ink">{meanScore}/100</span>
                    </div>
                    <div className="grid h-2 grid-cols-3 gap-0.5 bg-paper">
                      <div
                        className="bg-ink"
                        style={{ opacity: Math.max(0.3, row.roofScore / 100) }}
                        title={`Roof ${row.roofScore}/100`}
                      />
                      <div
                        className="bg-teal"
                        style={{ opacity: Math.max(0.3, row.drainageScore / 100) }}
                        title={`Drainage ${row.drainageScore}/100`}
                      />
                      <div
                        className="bg-verified"
                        style={{ opacity: Math.max(0.3, row.facadeScore / 100) }}
                        title={`Facade ${row.facadeScore}/100`}
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-[10px] text-sage">
                      <span>Relative CapEx exposure</span>
                      <span className="stat text-ink">{capexPct}%</span>
                    </div>
                    <div className="h-2 w-full bg-paper">
                      <div className="h-full bg-oxblood/80" style={{ width: `${capexPct}%` }} />
                    </div>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
