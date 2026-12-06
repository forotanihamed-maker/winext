import assert from "node:assert/strict";
import test from "node:test";
import {emptyJournal,transition,summarize} from "../../web/src/lib/solo.ts";

test("pause preserves the exact remainder and completion is idempotent", () => {
  const started = transition(emptyJournal,1000,{kind:"start",minutes:1,id:"one"});
  const paused = transition(started,11300,{kind:"pause",id:"one"});
  assert.equal(paused.active.remainingMs,49700);
  assert.equal(transition(paused,800000),paused);
  const resumed = transition(paused,800000,{kind:"resume",id:"one"});
  const done = transition(resumed,849700);
  assert.equal(done.history.length,1);
  assert.equal(done.history[0].finishedAt,849700);
  assert.equal(transition(done,900000,{kind:"reset",id:"one"}),done);
  assert.equal(transition(done,900000,{kind:"start",minutes:1,id:"one"}),done);
});
test("reset and stale commands give no credit", () => {
  const s = transition(emptyJournal,0,{kind:"start",minutes:5,id:"a"});
  assert.equal(transition(s,100,{kind:"start",minutes:1,id:"b"}),s);
  assert.equal(transition(s,100,{kind:"reset",id:"b"}),s);
  assert.deepEqual(transition(s,100,{kind:"reset",id:"a"}),emptyJournal);
});
test("assign completed minutes to the actual local finish day and Saturday-based week",()=>{
  // The timer finishes on Saturday after starting on Friday night.
  const start = new Date(2026,11,4,23,59,30).getTime();
  const running=transition(emptyJournal,start,{kind:"start",minutes:1,id:"a"});
  const done=transition(running,start+3*86400000);
  const saturday=summarize(done,new Date(2026,11,5,12));
  assert.equal(saturday.minutes,1);
  assert.deepEqual(saturday.week,[true,false,false,false,false,false,false]);
  assert.equal(summarize(done,new Date(2026,11,6,12)).streak,1);
  assert.equal(summarize(done,new Date(2026,11,7,12)).streak,0);
});
