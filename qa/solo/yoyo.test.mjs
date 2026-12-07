import test from "node:test";
import assert from "node:assert/strict";
import { advance, phaseAt, LEASE_MS, shuttles } from "../../web/src/running/yoyo.ts";
const who = { owner: "tab-a", id: "attempt" };
const start = () => advance(null, {kind:"start",...who}, 0).active;
const command = (state, kind, at, fields = {}) => advance(state, {kind,...who,...fields}, at);
function pulseTo(state, at) {
  while (state.seenAt + 5000 < at) {
    const next = command(state,"pulse",state.seenAt + 5000);
    if (!next.active) return next;
    state = next.active;
  }
  return command(state, "pulse", at);
}
test("seven IR1 speed stages contain 27 timed 40-metre bouts", () => {
  assert.deepEqual(Array.from({length:7},(_,i) => shuttles.filter(s=>s.stage===i+1).length), [1,1,2,3,4,8,8]);
  assert.deepEqual(shuttles[0], {stage:1,speed:10,start:0,turn:7200,back:14400,end:24400});
  for (const [i,s] of shuttles.entries()) {
    assert.equal(s.end-s.back,10000);
    if (i) assert.equal(s.start,shuttles[i-1].end);
  }
  assert.equal(phaseAt(start(),7199).phase,"out"); assert.equal(phaseAt(start(),7200).phase,"back");
});
test("confirmation needs both legs, belongs to one shuttle and can only count once", () => {
  let a = pulseTo(start(),10000).active;
  a=command(a,"confirm",14399,{index:0}).active; assert.equal(a.completed,0);
  a=command(a,"confirm",14400,{index:0}).active; assert.equal(a.completed,1);
  a=command(a,"confirm",14500,{index:0}).active; assert.equal(a.completed,1);
  a=pulseTo(a,24400).active; assert.equal(a.index,1);
  a=command(a,"confirm",24401,{index:0}).active; assert.equal(a.completed,1);
  assert.equal(command(a,"stop",24600).result.durationMs,24600);
});
test("two missed lines finish a test even with a success between them", () => {
  let a=pulseTo(start(),shuttles[0].end).active;
  assert.equal(a.misses,1);
  a=pulseTo(a,shuttles[1].back).active;
  a=command(a,"confirm",shuttles[1].back,{index:1}).active;
  const {result}=pulseTo(a,shuttles[2].end);
  assert.equal(result.reason,"missed"); assert.equal(result.completed,1); assert.equal(result.stage,3);
  assert.equal(result.finishedAt,shuttles[2].end);
});
test("hidden, abandoned and other-tab attempts never fabricate reps", () => {
  const a=start();
  assert.equal(command(a,"stop",100,{owner:"tab-b"}).active,a);
  assert.equal(command(a,"interrupt",2500).result.reason,"interrupted");
  const expired=advance(a,{kind:"refresh"},LEASE_MS).result;
  assert.deepEqual([expired.reason,expired.completed,expired.durationMs],["interrupted",0,0]);
});
test("finishing all seven stages counts only confirmed physical returns and gives no account points", () => {
  let a=start(), outcome;
  for (const [i,s] of shuttles.entries()) {
    a=pulseTo(a,s.back).active;
    outcome=command(a,"confirm",s.back,{index:i});
    a=outcome.active;
  }
  assert.equal(a,null); assert.equal(outcome.result.reason,"complete");
  assert.equal(outcome.result.stage,7); assert.equal(outcome.result.completed,27);
  assert.equal(outcome.result.completed*40,1080);
  assert.equal("points" in outcome.result,false);
});
