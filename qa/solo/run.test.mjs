import test from "node:test";
import assert from "node:assert/strict";
import { step, elapsed, validFix, clockText } from "../../web/src/running/run.ts";

const start = () => step(null, { kind: "start", id: "run" }, 100000).active;
const command = (run, kind, now) => step(run, { id: run.id, leg: run.leg, kind }, now);
function point(run, at, lat, changes = {}, first = false) {
  const sample = { at, lat, lon: 51.4, accuracy: 5, speed: null, ...changes };
  return step(run, { kind: "fix", id: run.id, leg: run.leg, sample, first }, at).active;
}

test("a guest can finish with only a timer, with no time credited during pause", () => {
  const run = start();
  assert.equal(step(run, {kind:"start", id:"another"}, 110000).active, run);
  const paused = command(run, "pause", 165000).active;
  assert.equal(clockText(elapsed(paused, 300000)), "00:01:05");
  const again = command(paused, "resume", 300000).active;
  assert.equal(step(again, {kind:"finish",id:run.id,leg:0}, 310000).active, again);
  const done = command(again, "finish", 320000);
  assert.equal(done.active, null);
  assert.equal(done.record.elapsedMs, 85000);
  assert.equal(done.record.distanceM, null);
  assert.equal(step(null, {kind:"finish",id:"run",leg:again.leg}, 320001).record, undefined);
});

test("distance uses measured movement, filtered GPS and five-km/h increments", () => {
  let run = point(start(), 101000, 35);
  const first = run;
  run = point(run, 111000, 35.000225);
  assert.ok(Math.abs(run.distanceM - 25.019) < .1);
  assert.ok(Math.abs(run.speedKmh - 9.0) < .05);
  assert.equal(run.peakBand, 5);
  assert.equal(point(run, 110000, 35.00035), run);
  assert.equal(point(run, 114000, 35.002), run);
  assert.equal(point(run, 115000, 35.00033, {accuracy:120}), run);
  run = point(run, 121000, 35.000625);
  assert.equal(run.peakBand, 15);
  assert.ok(Math.abs(run.distanceM - 69.497) < .2);
  const still = point(run, 126000, 35.000628);
  assert.equal(still.distanceM, run.distanceM);
  assert.equal(still.speedKmh, 0);
  assert.ok(first.trail[0].begins);
  assert.equal(run.trail[1].begins, false);
  assert.equal(validFix({at:0,lat:35,lon:51.4,accuracy:5,speed:null},100000),false);
  assert.equal(point(run, 127000, 99), run);
  assert.equal(point(run, 127000, NaN), run);
});

test("no straight-line distance is invented across reloads, missing fixes or paused sections", () => {
  let run = point(start(), 101000, 35);
  run = point(run, 111000, 35.0002);
  const measured = run.distanceM;
  run = point(run, 171000, 35.01);
  run = point(run, 172000, 35.02, {}, true);
  assert.equal(run.distanceM, measured);
  assert.equal(run.trail.at(-1).begins, true);
  const paused = command(run,"pause",180000).active;
  assert.equal(point(paused,190000,35.03), paused);
  const resumed = command(paused,"resume",210000).active;
  assert.equal(point(resumed,205000,35.03), resumed);
  run=point(resumed,212000,35.04);
  const record=command(run,"finish",215000).record;
  assert.equal(record.distanceM,measured);
  assert.equal(record.elapsedMs,85000);
  assert.ok(!("trail" in record));
});
