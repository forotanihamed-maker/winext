export type LocationFix = { lat: number; lon: number; accuracy: number; at: number; speed: number | null };
export type TrailPoint = { lat: number; lon: number; begins: boolean };
export type Run = {
  id: string;
  startedAt: number;
  resumedAt: number | null;
  elapsedMs: number;
  leg: number;
  distanceM: number;
  speedKmh: number | null;
  peakBand: number;
  lastFix: LocationFix | null;
  lastSeenAt: number | null;
  trail: TrailPoint[];
};
export type RunRecord = {
  id: string; startedAt: number; finishedAt: number; elapsedMs: number; distanceM: number | null;
};
export type Command =
  | { kind: "start"; id: string }
  | { kind: "pause" | "resume" | "finish"; id: string; leg: number }
  | { kind: "fix"; id: string; leg: number; sample: LocationFix; first: boolean };

export function elapsed(run: Run, now: number) {
  return run.elapsedMs + (run.resumedAt === null ? 0 : Math.max(0, now - run.resumedAt));
}

const radians = Math.PI / 180;
export function metresBetween(a: TrailPoint | LocationFix, b: TrailPoint | LocationFix) {
  const dLat = (b.lat - a.lat) * radians;
  const dLon = (b.lon - a.lon) * radians;
  const h = Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * radians) * Math.cos(b.lat * radians) * Math.sin(dLon / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(Math.min(1, h)));
}

function addPoint(trail: TrailPoint[], sample: LocationFix, begins: boolean) {
  const point = { lat: sample.lat, lon: sample.lon, begins };
  if (trail.length < 2048) return [...trail, point];
  // Thin only the display line. Keep discontinuities and the full measured distance.
  const reduced = trail.filter((_, i) => i % 2 === 0).map((p, i) => ({
    ...p, begins: p.begins || (i > 0 && trail[i * 2 - 1].begins),
  }));
  return [...reduced, trail[trail.length - 1], point];
}

export function validFix(sample: LocationFix, now: number) {
  return [sample.lat, sample.lon, sample.at, sample.accuracy].every(Number.isFinite) &&
    Math.abs(sample.lat) <= 90 && Math.abs(sample.lon) <= 180 &&
    sample.accuracy > 0 && sample.accuracy <= 50 && sample.at <= now + 1000 && now - sample.at <= 15000;
}

function track(run: Run, sample: LocationFix, first: boolean, now: number): Run {
  if (run.resumedAt === null || !validFix(sample, now) || sample.at < run.resumedAt ||
      (run.lastSeenAt !== null && sample.at <= run.lastSeenAt)) return run;
  const previous = run.lastFix;
  if (!previous || first || run.lastSeenAt === null || sample.at - run.lastSeenAt > 30000) {
    return { ...run, lastFix: sample, lastSeenAt: sample.at, speedKmh: null, trail: addPoint(run.trail, sample, true) };
  }
  const metres = metresBetween(previous, sample);
  const estimate = metres * 3600 / (sample.at - previous.at);
  if (estimate > 45) return run;
  if (metres < Math.max(3, (sample.accuracy + previous.accuracy) / 4)) {
    return { ...run, lastSeenAt: sample.at, speedKmh: 0 };
  }
  const measured = sample.speed === null ? NaN : sample.speed * 3.6;
  const speedKmh = Number.isFinite(measured) && measured > 0 && measured <= 45 ? measured : estimate;
  return {
    ...run, distanceM: run.distanceM + metres, lastFix: sample, lastSeenAt: sample.at, speedKmh,
    peakBand: Math.max(run.peakBand, Math.floor(speedKmh / 5) * 5), trail: addPoint(run.trail, sample, false),
  };
}

export function step(run: Run | null, command: Command, now: number): { active: Run | null; record?: RunRecord } {
  if (command.kind === "start") return { active: run ?? {
    id: command.id, startedAt: now, resumedAt: now, elapsedMs: 0, leg: 0, distanceM: 0,
    speedKmh: null, lastFix: null, lastSeenAt: null, peakBand: 0, trail: [],
  } };
  if (!run || run.id !== command.id || run.leg !== command.leg) return { active: run };
  switch (command.kind) {
    case "fix": return { active: track(run, command.sample, command.first, now) };
    case "pause":
      return { active: run.resumedAt === null ? run : {
        ...run, elapsedMs: elapsed(run, now), resumedAt: null, lastFix: null, speedKmh: null, leg: run.leg + 1,
      } };
    case "resume":
      return { active: run.resumedAt !== null ? run : {
        ...run, resumedAt: Math.max(run.startedAt, now), lastSeenAt: null, leg: run.leg + 1,
      } };
    case "finish":
      return { active: null, record: {
        id: run.id, startedAt: run.startedAt, finishedAt: Math.max(now, run.startedAt),
        elapsedMs: elapsed(run, now), distanceM: run.trail.length ? run.distanceM : null,
      } };
  }
}

const kmFormat = new Intl.NumberFormat("fa-IR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const kilometres = (metres: number) => kmFormat.format(metres / 1000);

export function clockText(ms: number) {
  const total = Math.floor(ms / 1000);
  return [Math.floor(total / 3600), Math.floor(total / 60) % 60, total % 60]
    .map(value => String(value).padStart(2, "0")).join(":");
}
