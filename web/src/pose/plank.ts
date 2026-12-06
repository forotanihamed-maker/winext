type Point = { x: number; y: number; visibility: number };
type WorldPoint = { x: number; z: number };
type XY = { x: number; y: number };
type Interval = [number, number];

const joints = [11, 13, 15, 23, 25, 27]; // Shoulder, elbow, wrist, hip, knee, ankle.
const maxGapMs = 300;
const stableMs = 100;
const distance = (a: XY, b: XY) => Math.hypot(a.x - b.x, a.y - b.y);

function angle(a: XY, b: XY, c: XY) {
  const scale = distance(a, b) * distance(b, c);
  if (!scale) return NaN;
  const dot = (a.x-b.x)*(c.x-b.x) + (a.y-b.y)*(c.y-b.y);
  return Math.acos(Math.max(-1, Math.min(1, dot/scale))) * 180/Math.PI;
}

function visibility(pose: Point[], side: number) {
  return Math.min(...joints.map(i => {
    const p = pose[i+side];
    return p && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1 ? p.visibility : 0;
  }));
}

function measure(pose: Point[], world: WorldPoint[], side: number, width: number, height: number) {
  if (!(visibility(pose, side) >= .6)) return "شانه، آرنج، مچ دست، لگن، زانو و مچ پای نزدیک دوربین باید دیده شوند.";
  const left = world[11], right = world[12];
  if (!left || !right) return "دوربین را از پهلو در ارتفاع لگن قرار دهید.";
  const dz = Math.abs(left.z-right.z), span = Math.hypot(left.x-right.x, dz);
  if (!(span > .05 && dz >= .5*span)) return "دوربین را از پهلو در ارتفاع لگن قرار دهید.";
  const [shoulder, elbow, wrist, hip, knee, ankle] = joints.map(i => ({
    x: pose[i+side].x*width, y: pose[i+side].y*height
  }));
  const torso = distance(shoulder, hip);
  const line = distance(shoulder, ankle);
  if (!(torso > .05*height && line > torso && Math.abs(ankle.y-shoulder.y) <= .3421*line))
    return "بدن را از پهلو و تقریباً موازی زمین در کادر قرار دهید.";
  if (!(angle(shoulder,hip,ankle) >= 165 && angle(hip,knee,ankle) >= 155))
    return "لگن را هم‌راستای شانه و مچ پا نگه دارید و زانو را صاف کنید.";
  const bend = angle(shoulder,elbow,wrist);
  if (!(bend >= 65 && bend <= 115 && elbow.y-shoulder.y >= .2*torso &&
        Math.abs(elbow.x-shoulder.x) <= .25*torso))
    return "روی ساعد قرار بگیرید و آرنج را زیر شانه نگه دارید.";
  return {elbow, ankle, torso};
}

export class PlankJudge {
  cue = "از پهلو روی ساعد قرار بگیرید.";
  readonly validIntervalsMs: Interval[] = [];
  currentMs = 0;
  longestMs = 0;
  private since?: number;
  private active?: Interval;
  private lastMs = -Infinity;
  private side?: number;
  private anchor?: {elbow: XY; ankle: XY; torso: number};

  private end() {
    this.active = undefined;
    this.since = undefined;
    this.side = undefined;
    this.anchor = undefined;
    this.currentMs = 0;
  }

  private extend(ms: number) {
    if (!this.active) return;
    this.active[1] = ms;
    this.currentMs = ms-this.active[0];
    this.longestMs = Math.max(this.longestMs,this.currentMs);
  }

  // A frame describes [its timestamp, next sample). Never bridge a missing stream.
  finish(ms: number) {
    if (Number.isFinite(ms) && ms >= this.lastMs && ms-this.lastMs <= maxGapMs) this.extend(ms);
    this.end();
  }

  resetFrame() { this.end(); }

  update(timestamp: number, poses: Point[][], worlds: WorldPoint[][], width: number, height: number) {
    if (!Number.isFinite(timestamp) || timestamp < 0) return;
    const ms = Math.round(timestamp);
    if (ms <= this.lastMs) return;
    if (ms-this.lastMs > maxGapMs) this.end();
    else this.extend(ms);
    this.lastMs = ms;
    if (poses.length !== 1 || worlds.length !== 1 || !(width > 0 && height > 0)) {
      this.end();
      this.cue = "یک نفر با بدن کامل در کادر باشد.";
      return;
    }
    const pose = poses[0];
    const side = this.side ?? (visibility(pose,1) > visibility(pose,0) ? 1 : 0);
    const form = measure(pose,worlds[0],side,width,height);
    if (typeof form === "string") {
      this.end();
      this.cue = form;
      return;
    }
    if (this.anchor && (distance(this.anchor.elbow,form.elbow) > .3*this.anchor.torso ||
                        distance(this.anchor.ankle,form.ankle) > .3*this.anchor.torso)) this.end();
    this.side = side;
    this.anchor ??= form;
    this.since ??= ms;
    if (!this.active && ms-this.since >= stableMs) {
      this.active = [this.since,ms];
      this.validIntervalsMs.push(this.active);
    }
    this.extend(ms);
    this.cue = this.active ? "فرم معتبر است. همین وضعیت را حفظ کنید." : "در وضعیت پلانک ثابت بمانید.";
  }
}
