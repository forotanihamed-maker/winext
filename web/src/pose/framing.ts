// DeviceOrientation angles are measured in the phone's natural (portrait) axes.
export function sidewaysQuarter(beta: number, gamma: number, previous: number) {
  const rad = Math.PI / 180;
  const x = Math.sin(gamma * rad) * Math.cos(beta * rad);
  const y = Math.sin(beta * rad);
  if (Math.abs(x) > .65 && Math.abs(x) > 1.3 * Math.abs(y)) return x > 0 ? -1 : 1;
  if (Math.abs(y) > .65 && Math.abs(y) > 1.3 * Math.abs(x)) return 0;
  return previous; // Near-flat or diagonal: keep the last stable orientation.
}

export function cameraTurns(virtualFrame: number, landscape: boolean, selfie: boolean, inverted: boolean) {
  return ((selfie && landscape && inverted ? 2 : 0) - virtualFrame + 4) % 4;
}

export function orientPixels(ctx: CanvasRenderingContext2D, source: CanvasImageSource, width: number, height: number, turns: number) {
  const odd = turns % 2 !== 0;
  const w = odd ? height : width, h = odd ? width : height;
  if (ctx.canvas.width !== w || ctx.canvas.height !== h) { ctx.canvas.width = w; ctx.canvas.height = h; }
  switch (turns) {
    case 1: ctx.setTransform(0, 1, -1, 0, w, 0); break;
    case 2: ctx.setTransform(-1, 0, 0, -1, w, h); break;
    case 3: ctx.setTransform(0, -1, 1, 0, 0, h); break;
    default: ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
  ctx.drawImage(source, 0, 0, width, height);
}
