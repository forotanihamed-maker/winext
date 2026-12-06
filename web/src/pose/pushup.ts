/** All motion distances use pixels or the athlete's calibrated shoulder span. */
type Point = { x: number; y: number; z: number; visibility: number };
type XY = { x: number; y: number };
type Phase = "calibrate" | "ready" | "down" | "recover";

const separation = (a: XY, b: XY) => Math.hypot(a.x - b.x, a.y - b.y);
function elbowAngle(shoulder: XY, elbow: XY, wrist: XY) {
  const product = separation(shoulder, elbow) * separation(wrist, elbow);
  if (!product) return NaN;
  const dot = (shoulder.x-elbow.x)*(wrist.x-elbow.x) + (shoulder.y-elbow.y)*(wrist.y-elbow.y);
  return Math.acos(Math.max(-1, Math.min(1, dot/product))) * 180/Math.PI;
}

function measure(pose: Point[], world: Point[], width: number, height: number) {
  const required = [11,12,13,14,15,16,23,24];
  const visible = required.every(i => {
    const p = pose[i];
    return p && p.visibility >= .6 && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1;
  });
  if (!visible || !width || !height) return;
  const pixel = (i: number) => ({x: pose[i].x*width, y: pose[i].y*height});
  const [ls,rs,le,re,lw,rw,lh,rh] = required.map(pixel);
  const span = separation(ls,rs);
  if (span < .035*Math.min(width,height)) return;
  const torso = [11,12,23,24].map(i=>world[i]);
  if (!torso.every(p => p && Number.isFinite(p.z) && Number.isFinite(p.y))) return;
  const [a,b,c,d] = torso;
  // A frontal floor pose recedes from shoulders to hips. Standing upright fails this gate.
  const forward = c.z+d.z-a.z-b.z > .7*Math.abs(c.y+d.y-a.y-b.y);
  const wristY = (lw.y+rw.y)/2;
  const leftAngle = elbowAngle(ls,le,lw);
  const rightAngle = elbowAngle(rs,re,rw);
  if (!Number.isFinite(leftAngle) || !Number.isFinite(rightAngle)) return;
  return {
    span, leftArm: separation(ls,lw)/span, rightArm: separation(rs,rw)/span,
    shoulder: (ls.y+rs.y)/2-wristY, hip: (lh.y+rh.y)/2-wristY,
    leftX: lw.x, leftY: lw.y, rightX: rw.x, rightY: rw.y, forward,
    leftAngle, rightAngle, extended: Math.min(leftAngle,rightAngle) >= 150,
  };
}
type Frame = NonNullable<ReturnType<typeof measure>>;
const fields = ["span","leftArm","rightArm","leftAngle","rightAngle","shoulder","hip","leftX","leftY","rightX","rightY"] as const;
type Baseline = Pick<Frame, typeof fields[number]>;
function baseline(frames: Frame[]): Baseline {
  const value = {...frames[0]};
  for (const field of fields) {
    const sorted = frames.map(f=>f[field]).sort((a,b)=>a-b);
    const mid = Math.floor(sorted.length/2);
    value[field] = sorted.length%2 ? sorted[mid] : (sorted[mid-1]+sorted[mid])/2;
  }
  return value;
}
function handShift(frame: Frame, base: Baseline) {
  return Math.max(Math.hypot(frame.leftX-base.leftX,frame.leftY-base.leftY),
    Math.hypot(frame.rightX-base.rightX,frame.rightY-base.rightY))/base.span;
}

export class PushupJudge {
  phase: Phase = "calibrate";
  cue = "در وضعیت بالای شنا ثابت بمانید.";
  readonly repTimesMs: number[] = [];
  trackingBreaks = 0;
  maxFrameGapMs = 0;
  private reference?: Baseline;
  private calibration: Frame[] = [];
  private since = 0;
  private lastMs = -Infinity;
  private bottomFrames = 0;
  private lastTrackedMs = -Infinity;
  private trackingLost = false;

  private loseTracking(ms: number, reason: string) {
    // Drop this rep immediately, but retain the baseline during a short tracking gap.
    if (!this.reference || ms - this.lastTrackedMs > 1000) {
      this.interrupt(reason);
      return;
    }
    if (!this.trackingLost) this.trackingBreaks++;
    this.trackingLost = true;
    this.phase = "recover";
    this.bottomFrames = 0;
    this.cue = reason;
  }

  private interrupt(reason: string) {
    if (this.reference && !this.trackingLost) this.trackingBreaks++;
    this.trackingLost = false;
    this.phase = "calibrate";
    this.reference = undefined;
    this.calibration = [];
    this.bottomFrames = 0;
    this.cue = reason;
  }

  resetFrame() { this.interrupt("قاب تغییر کرد. دوباره در وضعیت بالا ثابت بمانید."); }

  update(ms: number, poses: Point[][], world: Point[][], width: number, height: number) {
    if (!Number.isFinite(ms) || ms <= this.lastMs) return;
    if (Number.isFinite(this.lastMs)) this.maxFrameGapMs = Math.max(this.maxFrameGapMs,Math.round(ms-this.lastMs));
    if (ms-this.lastMs > 300.001) this.loseTracking(ms, "تصویر قطع شد. به وضعیت بالا برگردید.");
    this.lastMs = ms;
    if (poses.length !== 1) {
      if (poses.length) this.interrupt("فقط یک نفر در کادر باشد.");
      else this.loseTracking(ms, "در کادر دوربین قرار بگیرید.");
      return;
    }
    const f = measure(poses[0],world[0] ?? [],width,height);
    if (!f || !f.forward) {
      this.loseTracking(ms, f ? "روبه‌روی دوربین در وضعیت شنا قرار بگیرید." : "شانه‌ها، آرنج‌ها، مچ‌ها و لگن باید دیده شوند.");
      return;
    }
    if (this.trackingLost && ms-this.lastTrackedMs > 1000) this.interrupt("به وضعیت بالا برگردید.");
    const base = this.reference;
    if (!base) {
      if (!f.extended || f.shoulder > -.6*f.span) {
        this.interrupt("ابتدا با دست‌های باز در وضعیت بالا بمانید.");
        return;
      }
      const first = this.calibration[0];
      if (!first || Math.abs(f.span/first.span-1)>.12 || handShift(f,first)>.15 ||
          Math.abs(f.shoulder-first.shoulder)>.15*first.span) {
        this.calibration = [];
        this.since = ms;
      }
      this.calibration.push(f);
      this.cue = "۱٫۲ ثانیه در وضعیت بالا ثابت بمانید.";
      if (ms-this.since >= 1199.999) {
        this.reference = baseline(this.calibration);
        this.lastTrackedMs = ms;
        this.calibration = [];
        this.phase = "ready";
        this.cue = "آماده‌اید. پایین بروید.";
      }
      return;
    }
    if (handShift(f,base) > .27) {
      this.loseTracking(ms, "جای دست‌ها یا دوربین تغییر کرد. به وضعیت بالا برگردید.");
      return;
    }
    this.trackingLost = false;
    this.lastTrackedMs = ms;
    const leftFold = 1 - f.leftArm / base.leftArm;
    const rightFold = 1 - f.rightArm / base.rightArm;
    const fold = (leftFold + rightFold) / 2;
    const shoulderDrop = (f.shoulder-base.shoulder)/base.span;
    const hipDrop = (f.hip-base.hip)/base.span;
    const atTop = f.extended && fold <= .12 && Math.abs(f.span/base.span-1) <= .1 &&
      Math.abs(shoulderDrop) <= .25 && Math.abs(hipDrop) <= .25;
    if (atTop) {
      if (this.phase === "down") this.repTimesMs.push(Math.round(ms));
      this.phase = "ready";
      this.bottomFrames = 0;
      this.cue = "آماده‌اید. پایین بروید.";
      return;
    }
    if (this.phase === "recover") {
      this.cue = "به وضعیت بالای شنا برگردید.";
      return;
    }
    if (shoulderDrop > .40 && hipDrop < shoulderDrop*.20) {
      this.phase = "recover";
      this.bottomFrames = 0;
      this.cue = "لگن باید همراه شانه پایین بیاید. به وضعیت بالا برگردید.";
      return;
    }
    if (this.phase === "down") return;
    // Both elbows must bend relative to the athlete's own calibrated top.
    const bilateral = Math.min(leftFold, rightFold) >= .28 &&
      Math.min(base.leftAngle - f.leftAngle, base.rightAngle - f.rightAngle) >= 25;
    // A strict depth sample can be confirmed just as the athlete begins to rise.
    const confirming = this.bottomFrames > 0;
    const depthEvidence = bilateral && hipDrop >= .25*shoulderDrop &&
      fold >= (confirming ? .36 : .44) && shoulderDrop >= (confirming ? .38 : .45);
    this.bottomFrames = depthEvidence ? this.bottomFrames+1 : 0;
    if (this.bottomFrames >= 2) {
      this.phase = "down";
      this.cue = "عمق تأیید شد. به وضعیت بالا برگردید.";
    } else {
      this.cue = "دست‌ها را خم کنید و تنه را یکپارچه پایین ببرید.";
    }
  }
}
