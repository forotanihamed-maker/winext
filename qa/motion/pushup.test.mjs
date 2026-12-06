import assert from "node:assert/strict";
import test from "node:test";
import { PushupJudge } from "../../web/src/pose/pushup.ts";

// Frontal image: wrists stay on the floor, shoulders and hips move down together.
function body(depth = 0, hipDepth = depth, zoom = 1) {
  const pose = Array.from({length:33},() => ({x:.5,y:.5,z:0,visibility:1}));
  const point = (i,x,y,z=0) => {
    pose[i] = { x:.5+(x-.5)*zoom, y:.5+(y-.5)*zoom, z, visibility:1 };
  };
  for (const [offset, sign] of [[0,1],[1,-1]]) {
    point(11+offset,.5+.10*sign,.28+.28*depth,-.50);
    point(13+offset,.5+(.105+.12*depth)*sign,.49+.13*depth);
    point(15+offset,.5+.11*sign,.70);
    point(23+offset,.5+.07*sign,.42+.17*hipDepth);
  }
  return pose;
}
function set() {
  const judge = new PushupJudge();
  let time = -200;
  const frame = (poses, dt=200) => {
    time += dt;
    judge.update(time,poses,poses,640,640);
  };
  const hold = (pose,n) => { for (let i=0;i<n;i++) frame([pose]); };
  const top = () => hold(body(),7);
  const down = () => hold(body(1),2);
  return {judge,frame,hold,top,down};
}

test("complete cycles score on return and stay counted during holds",()=>{
  const s=set(); s.top(); s.hold(body(1),7);
  assert.deepEqual(s.judge.repTimesMs,[]);
  s.hold(body(),3); s.down(); s.hold(body(),2);
  assert.deepEqual(s.judge.repTimesMs,[2800,3800]);
});
test("no score for starting low, a shallow return, a single depth sample or unfinished descent",()=>{
  const s=set(); s.hold(body(1),10); s.top(); s.hold(body(.25),3); s.top();
  s.hold(body(1),1); s.top(); s.down();
  assert.deepEqual(s.judge.repTimesMs,[]);
});
test("calibration requires 1.2 continuous seconds in a stable top pose",()=>{
  const s=set(); s.hold(body(),6); s.frame([]); s.hold(body(),6); s.down(); s.top();
  assert.deepEqual(s.judge.repTimesMs,[]);
});
test("chest-only movement, standing and camera zoom do not count",()=>{
  const s=set(); s.top(); s.hold(body(1,0),3); s.top();
  s.hold(body(0,0,1.3),3); s.top();
  const standing=body(1);
  for(const p of standing) p.z=0;
  s.hold(standing,3); s.top(); assert.deepEqual(s.judge.repTimesMs,[]);
});
test("tracking interruptions discard the current rep and preserve prior completed reps",()=>{
  const invisible=body(1); invisible[15].visibility=.3;
  const outside=body(1); outside[24].x=1.1;
  for(const [poses,dt] of [[[],200],[[body(1),body(1)],200],[[invisible],200],[[outside],200],[[body(1)],301]]) {
    const s=set(); s.top(); s.down(); s.hold(body(),1); s.down(); s.frame(poses,dt);
    s.top(); assert.equal(s.judge.repTimesMs.length,1); s.down(); s.hold(body(),1);
    assert.equal(s.judge.repTimesMs.length,2);
  }
});
test("a single top frame separates reps, including after a brief tracking loss",()=>{
  const s=set(); s.top(); s.down(); s.hold(body(),1);
  s.down(); s.frame([]); s.hold(body(),1);
  assert.equal(s.judge.phase,"ready");
  assert.equal(s.judge.repTimesMs.length,1);
  s.down(); s.hold(body(),1); s.down(); s.hold(body(),1);
  assert.equal(s.judge.repTimesMs.length,3);
});
test("extended loss requires fresh calibration",()=>{
  const s=set(); s.top(); s.down(); s.frame([],900); s.frame([body()],200);
  assert.equal(s.judge.phase,"calibrate");
  s.down(); s.hold(body(),1);
  assert.equal(s.judge.repTimesMs.length,0);
});

test("both elbows must bend during descent", () => {
  for (const [shoulder, elbow, wrist] of [[11,13,15], [12,14,16]]) {
    const pose = body(1);
    for (const axis of ["x", "y"]) {
      pose[elbow][axis] = (pose[shoulder][axis] + pose[wrist][axis]) / 2;
    }
    const s = set();
    s.top(); s.hold(pose, 2); s.hold(body(), 1);
    assert.equal(s.judge.repTimesMs.length, 0);
    s.down(); s.hold(body(), 1);
    assert.equal(s.judge.repTimesMs.length, 1);
  }
});

test("two quick reps can confirm depth during early ascent at 5 or 10 Hz", () => {
  for (const dt of [100, 200]) {
    const s = set();
    s.top();
    for (let rep = 0; rep < 2; rep++) {
      for (const depth of [0.6, 1, 0.6, 0]) s.frame([body(depth)], dt);
    }
    assert.equal(s.judge.repTimesMs.length, 2);
    for (const depth of [0.6, 0.6, 0.6, 0]) s.frame([body(depth)], dt);
    assert.equal(s.judge.repTimesMs.length, 2);
  }
});

test("duplicate or late timestamps cannot confirm a second depth frame",()=>{
  const s=set(); s.top(); s.hold(body(1),1);
  for (const ms of [1400,1300]) s.judge.update(ms,[body(1)],[body(1)],640,640);
  s.top(); assert.deepEqual(s.judge.repTimesMs,[]);
});

test("a frame rotation preserves completed work and interrupts the current movement", () => {
  const s=set(); s.top(); s.down(); s.hold(body(),1); s.down();
  s.judge.resetFrame(); s.top();
  assert.equal(s.judge.repTimesMs.length,1);
  s.down(); s.hold(body(),1); assert.equal(s.judge.repTimesMs.length,2);
});
