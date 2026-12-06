type Point = { x: number; y: number; z: number; visibility: number };
type Vector = { x: number; y: number; z: number };
type Phase = "waiting" | "standing" | "descending" | "deep";

const standingHoldMs = 220;

function kneeAngle(hip: Vector, knee: Vector, ankle: Vector) {
  const u = [hip.x-knee.x, hip.y-knee.y, hip.z-knee.z];
  const v = [ankle.x-knee.x, ankle.y-knee.y, ankle.z-knee.z];
  const cosine = (u[0]*v[0]+u[1]*v[1]+u[2]*v[2]) / (Math.hypot(...u)*Math.hypot(...v));
  return Math.acos(Math.max(-1, Math.min(1, cosine))) * 180/Math.PI;
}

function visibility(pose: Point[], side: number) {
  return Math.min(...[11,23,25,27].map(index => {
    const p = pose[index + side];
    return p && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1 ? p.visibility : 0;
  }));
}

export class SquatJudge {
  cue = "از پهلو بایستید تا شانه، لگن، زانو و مچ پا دیده شوند.";
  readonly repTimesMs: number[] = [];
  trackingBreaks = 0;
  maxFrameGapMs = 0;
  private phase: Phase = "waiting";
  private side?: number;
  private lastMs = -Infinity;
  private topSince?: number;
  private bottomSince?: number;

  private reset(cue: string) {
    if (this.phase !== "waiting") this.trackingBreaks++;
    this.phase = "waiting";
    this.side = undefined;
    this.topSince = undefined;
    this.bottomSince = undefined;
    this.cue = cue;
  }

  resetFrame() { this.reset("قاب تغییر کرد. دوباره صاف بایستید."); }

  update(ms: number, poses: Point[][], worlds: Point[][], width: number, height: number) {
    if (!Number.isFinite(ms) || ms <= this.lastMs) return;
    if (Number.isFinite(this.lastMs)) {
      const gap = ms-this.lastMs;
      this.maxFrameGapMs = Math.max(this.maxFrameGapMs, Math.round(gap));
      if (gap > 450) this.reset("تصویر قطع شد. دوباره صاف بایستید.");
    }
    this.lastMs = ms;
    if (poses.length !== 1 || worlds.length !== 1 || !(width > 0 && height > 0)) {
      this.reset("فقط یک نفر با تمام پا در کادر باشد.");
      return;
    }
    const pose = poses[0], world = worlds[0];
    const side = this.side ?? (visibility(pose,1) > visibility(pose,0) ? 1 : 0);
    if (!(visibility(pose,side) >= .6)) {
      this.reset("شانه، لگن، زانو و مچ پای سمت دوربین باید دیده شوند.");
      return;
    }
    const indices = [11,23,25,27].map(i => i+side);
    const [wh,wk,wa] = [23,25,27].map(i => world[i+side]);
    if (![wh,wk,wa,world[11],world[12]].every(p => p && [p.x,p.y,p.z].every(Number.isFinite))) {
      this.reset("نقاط بدن به‌وضوح دیده نمی‌شوند.");
      return;
    }
    const dx = world[11].x-world[12].x, dz = world[11].z-world[12].z;
    if (Math.abs(dz) < .30*Math.hypot(dx,dz) || Math.hypot(dx,dz) < .05) {
      this.reset("از پهلو یا سه‌رخ کنار دوربین بایستید.");
      return;
    }
    const [shoulder,hip,knee,ankle] = indices.map(i => ({x:pose[i].x*width,y:pose[i].y*height,z:0}));
    const shin = Math.hypot(knee.x-ankle.x,knee.y-ankle.y);
    const torso = Math.hypot(shoulder.x-hip.x,shoulder.y-hip.y);
    const upright = (hip.y-shoulder.y)/torso;
    const aboveKnee = (knee.y-hip.y)/shin;
    const spatialAngle = kneeAngle(wh,wk,wa);
    const imageAngle = kneeAngle(hip,knee,ankle);
    if (shin < .05*height || torso < .05*height || upright < .45 ||
        !(Number.isFinite(spatialAngle) && Number.isFinite(imageAngle))) {
      this.reset("تنه و پای سمت دوربین را در نمای جانبی نگه دارید.");
      return;
    }
    this.side = side;
    const standing = imageAngle >= 160 && spatialAngle >= 135 && aboveKnee >= .78 && upright >= .86;
    if (standing) {
      this.bottomSince = undefined;
      this.topSince ??= ms;
      if (ms-this.topSince >= standingHoldMs) {
        if (this.phase === "deep") this.repTimesMs.push(Math.round(this.topSince + standingHoldMs));
        this.phase = "standing";
        this.cue = "آماده‌اید. اسکات بعدی را شروع کنید.";
      } else {
        this.cue = "بازگشت به ایستادن را کامل کنید.";
      }
      return;
    }
    this.topSince = undefined;
    if (this.phase === "waiting") {
      this.cue = "برای شروع صاف بایستید.";
      return;
    }
    if (this.phase === "deep") return;
    this.phase = "descending";
    if (spatialAngle <= 100 && aboveKnee <= .35) {
      this.bottomSince ??= ms;
      if (ms-this.bottomSince >= 80) this.phase = "deep";
    } else {
      this.bottomSince = undefined;
    }
    this.cue = this.phase === "deep" ? "عمق ثبت شد. به حالت ایستاده برگردید." : "لگن را تا نزدیکی ارتفاع زانو پایین بیاورید.";
  }
}
