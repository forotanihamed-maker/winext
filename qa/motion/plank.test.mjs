import test from "node:test";
import assert from "node:assert/strict";
import { PlankJudge } from "../../web/src/pose/plank.ts";

// A horizontal forearm plank: elbow under shoulder, toes beyond straight knees.
function body(side = 0, mirrored = false) {
  const pose = Array.from({length:33}, () => ({x:0,y:0,z:0,visibility:0}));
  const coords = [[11,.25,.45],[13,.25,.57],[15,.15,.57],[23,.50,.45],[25,.65,.45],[27,.83,.45]];
  for (const [i,x,y] of coords) {
    for (const offset of [0,1]) {
      pose[i+offset] = {x:mirrored ? 1-x : x,y,z:.25*offset,visibility:offset === side ? .99 : .4};
    }
  }
  return pose;
}
const send = (judge,ms,poses) => judge.update(ms,poses,poses,640,360);
function hold(judge,pose,start,end,step=200) {
  for (let t=start;t<end;t+=step) send(judge,t,[pose]);
}

test("eight seconds and twelve seconds separated by a form break yield twelve", () => {
  for (const [step,side,mirrored] of [[100,0,false],[200,1,true]]) {
    const judge = new PlankJudge(), valid = body(side,mirrored);
    const sagged = body(side,mirrored); sagged[23+side].y += .20;
    hold(judge,valid,0,8000,step);
    send(judge,8000,[sagged]);
    assert.equal(judge.currentMs,0);
    assert.equal(judge.longestMs,8000);
    hold(judge,valid,9000,21000,step);
    judge.finish(21000);
    assert.deepEqual(judge.validIntervalsMs,[[0,8000],[9000,21000]]);
    assert.equal(judge.longestMs,12000);
  }
});
test("hip rise, kneeling, straight arms, wrong view, loss of a joint and multiple people break the hold", () => {
  const high = body(); high[23].y -= .18;
  const bent = body(); bent[25].y += .18;
  const straight = body(); straight[15].x=.25; straight[15].y=.7;
  const shifted = body(); shifted[13].x += .11;
  const front = body(); front[12].z=0; front[12].x+=.2;
  const hidden = body(); hidden[27].visibility=.3;
  const outside = body(); outside[25].x=1.1;
  for (const invalid of [[high],[bent],[straight],[shifted],[front],[hidden],[outside],[body(),body()],[]]) {
    const j = new PlankJudge();
    hold(j,body(),0,2000); send(j,2000,invalid); hold(j,body(),2200,3200);
    j.finish(3200); assert.deepEqual(j.validIntervalsMs,[[0,2000],[2200,3200]]);
    assert.equal(j.longestMs,2000);
  }
});
test("a missed sample within 300 ms is tolerated; longer gaps and stops never extend stale time", () => {
  const j = new PlankJudge(), p=body();
  for (const t of [0,150,450,751,851,1051]) send(j,t,[p]);
  j.finish(6000);
  assert.deepEqual(j.validIntervalsMs,[[0,450],[751,1051]]);
  assert.equal(j.longestMs,450);
});
test("isolated, duplicate and out-of-order timestamps cannot create a hold", () => {
  const j=new PlankJudge();
  for (const t of [0,90,90,50]) send(j,t,[body()]);
  send(j,100,[]); j.finish(200);
  assert.deepEqual(j.validIntervalsMs,[]); assert.equal(j.longestMs,0);
});
test("abrupt reframing starts a separate interval", () => {
  const j=new PlankJudge(), shifted=body();
  for (const p of shifted) p.x+=.10;
  hold(j,body(),0,1200); hold(j,shifted,1200,2200); j.finish(2200);
  assert.deepEqual(j.validIntervalsMs,[[0,1200],[1200,2200]]);
});

test("a frame rotation preserves completed work and interrupts the current movement", () => {
  const j=new PlankJudge(), valid=body();
  hold(j,valid,0,1200); j.resetFrame(); hold(j,valid,1200,1800); j.finish(1800);
  assert.deepEqual(j.validIntervalsMs,[[0,1000],[1200,1800]]);
  assert.equal(j.longestMs,1000);
});
