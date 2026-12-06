import assert from "node:assert/strict";
import test from "node:test";
import { SquatJudge } from "../../web/src/pose/squat.ts";

// Pixel and world coordinates here have the same aspect ratio. Depth offsets
// between the shoulders represent a camera to the side of the athlete.
function pose(level, visibleSide = 0) {
  const shape = {
    up: [[.43,.20],[.43,.45],[.43,.65],[.43,.86]],
    mid: [[.44,.27],[.40,.53],[.48,.67],[.43,.86]],
    deep: [[.44,.40],[.34,.64],[.55,.65],[.53,.86]]
  }[level];
  const points = Array.from({length:33}, () => ({x:0,y:0,z:0,visibility:0}));
  for (const side of [0,1]) {
    [11,23,25,27].forEach((index,i) => {
      points[index+side] = {x:shape[i][0]+.02*side,y:shape[i][1],z:.2*side,
        visibility:side === visibleSide ? .98 : .45};
    });
  }
  return points;
}
function session(dt=100, side=0) {
  const judge = new SquatJudge();
  let time = 0;
  function feed(poses, delay=dt) {
    time += delay;
    judge.update(time,poses,poses,640,640);
  }
  function hold(level,n) {
    for (let i=0;i<n;i++) feed([pose(level,side)]);
  }
  const stand = () => hold("up",5);
  const squat = () => { hold("mid",2); hold("deep",3); hold("mid",2); stand(); };
  return {judge,feed,hold,stand,squat};
}

test("complete consecutive squats count once on return for either visible leg at 5 and 10 Hz", () => {
  for (const side of [0,1]) for (const dt of [100,200]) {
    const s = session(dt,side);
    s.stand(); s.squat(); s.squat(); s.stand();
    assert.equal(s.judge.repTimesMs.length,2);
  }
});
test("starting at depth, shallow cycles, isolated noise and unfinished reps do not count", () => {
  const s = session();
  s.hold("deep",5); s.stand(); s.hold("mid",5); s.stand();
  s.hold("deep",1); s.stand(); s.hold("deep",10);
  assert.deepEqual(s.judge.repTimesMs,[]);
});
test("invalid observations cancel only the open rep and require a new upright start", () => {
  const hidden = pose("deep"); hidden[27].visibility = .1;
  const front = pose("deep"); front[12].z = front[11].z;
  const tilted = pose("deep"); tilted[11].y = tilted[23].y;
  const outside = pose("deep"); outside[25].x = -1;
  for (const [poses,delay] of [[[hidden],100],[[front],100],[[outside],100],[[tilted],100],
    [[],100],[[pose("deep"),pose("deep")],100],[[pose("deep")],600]]) {
    const s = session();
    s.stand(); s.squat(); s.hold("deep",4); s.feed(poses,delay); s.stand();
    assert.equal(s.judge.repTimesMs.length,1);
    s.squat(); assert.equal(s.judge.repTimesMs.length,2);
  }
});
test("flexed knees alone cannot establish depth while the hip remains high", () => {
  const s = session();
  s.stand();
  const image = pose("mid"), world = pose("deep");
  for (const t of [600,800,1000]) s.judge.update(t,[image],[world],640,640);
  for (const t of [1100,1300,1500]) s.judge.update(t,[pose("up")],[pose("up")],640,640);
  assert.deepEqual(s.judge.repTimesMs,[]);
});
test("duplicate or out-of-order frames cannot confirm depth", () => {
  const s = session();
  s.stand(); s.hold("deep",1);
  for (const t of [600,550]) s.judge.update(t,[pose("deep")],[pose("deep")],640,640);
  s.stand();
  assert.deepEqual(s.judge.repTimesMs,[]);
});

test("a frame rotation preserves completed work and interrupts the current movement", () => {
  const s=session(); s.stand(); s.squat(); s.hold("deep",3);
  s.judge.resetFrame(); s.stand();
  assert.equal(s.judge.repTimesMs.length,1);
  s.squat(); assert.equal(s.judge.repTimesMs.length,2);
});
