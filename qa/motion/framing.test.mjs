import test from "node:test";
import assert from "node:assert/strict";
import { cameraTurns, orientPixels, sidewaysQuarter } from "../../web/src/pose/framing.ts";

test("side tilt selects a virtual landscape without flicker when the phone is flat", () => {
  assert.equal(sidewaysQuarter(0,82,0),-1);
  assert.equal(sidewaysQuarter(0,-82,0),1);
  assert.equal(sidewaysQuarter(2,1,-1),-1);
  assert.equal(sidewaysQuarter(83,0,1),0);
});

test("only an inverted front camera in landscape receives the half turn", () => {
  for (const virtual of [-1,0,1]) {
    const rear=cameraTurns(virtual,true,false,true);
    assert.equal((rear+virtual+4)%4,0);
    assert.equal(cameraTurns(virtual,true,true,false),rear);
    assert.equal((cameraTurns(virtual,true,true,true)+virtual+4)%4,2);
  }
  assert.equal(cameraTurns(0,false,true,true),0);
});

test("the frame presented to the judge preserves every corner and never mirrors the image", () => {
  for (const turns of [0,1,2,3]) {
    let matrix;
    const source={};
    const ctx={canvas:{width:0,height:0},setTransform(...m){matrix=m;},
      drawImage(...args){assert.deepEqual(args,[source,0,0,640,360]);}};
    orientPixels(ctx,source,640,360,turns);
    const [a,b,c,d,e,f]=matrix;
    assert.equal(a*d-b*c,1);
    const corners=[[0,0],[640,0],[0,360],[640,360]].map(([x,y])=>[a*x+c*y+e,b*x+d*y+f]);
    const {width:w,height:h}=ctx.canvas;
    assert.deepEqual(corners.toSorted(),[[0,0],[w,0],[0,h],[w,h]].toSorted());
    if (turns===2) assert.deepEqual(corners[0],[640,360]);
  }
});
