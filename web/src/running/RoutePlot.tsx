import { useMemo } from "react";
import type { TrailPoint } from "./run";

export function RoutePlot({ trail }: { trail: TrailPoint[] }) {
  const drawing = useMemo(() => {
    if (!trail.length) return null;
    const origin = trail[0], cosine = Math.cos(origin.lat * Math.PI / 180);
    const points = trail.map(p => ({
      x: (((p.lon - origin.lon + 540) % 360) - 180) * 111320 * cosine,
      y: (origin.lat - p.lat) * 111320, begins: p.begins,
    }));
    const xs = points.map(p => p.x), ys = points.map(p => p.y);
    const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys);
    const scale = Math.min(344 / Math.max(40, right - left), 154 / Math.max(32, bottom - top));
    const xy = points.map(p => ({ x: 200 + (p.x - (left + right) / 2) * scale, y: 101 + (p.y - (top + bottom) / 2) * scale }));
    const path = xy.map((p, i) => (points[i].begins ? "M" : "L") + p.x.toFixed(2) + " " + p.y.toFixed(2)).join(" ");
    return { start: xy[0], end: xy[xy.length - 1], path };
  }, [trail]);
  if (!drawing) return null;
  return <svg className="run-trail" viewBox="0 0 400 205" role="img" aria-label="مسیر ثبت‌شدهٔ این دویدن">
    <path d={drawing.path} stroke="#73ffe0" strokeWidth="3" />
    <circle cx={drawing.start.x} cy={drawing.start.y} r="5" fill="#d4ffa8" />
    <circle cx={drawing.end.x} cy={drawing.end.y} r="7" stroke="white" fill="#13b6a4" />
  </svg>;
}
