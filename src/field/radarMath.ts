export function stepRadarValues(current: number[], target: number[], alpha: number): number[] {
  const clampedAlpha = Math.max(0, Math.min(1, alpha));
  return target.map((goal, idx) => {
    const prev = current[idx] ?? goal;
    const next = prev + (goal - prev) * clampedAlpha;
    return Math.abs(goal - next) < 0.0005 ? goal : next;
  });
}
