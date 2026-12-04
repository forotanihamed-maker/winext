// Node 22+. Both Chrome debugging endpoints and the benchmark page must be local.
import { writeFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";

const [firstPort, secondPort, pageUrl, output] = process.argv.slice(2);
if (![firstPort, secondPort].every(v => /^\d{1,5}$/.test(v ?? "")) ||
    !pageUrl || !["localhost","127.0.0.1"].includes(new URL(pageUrl).hostname) ||
    !new URL(pageUrl).pathname.endsWith("/pose-lab.html") || !output) {
  throw Error("Usage: node peer-bench.mjs <laptop-CDP-port> <phone-CDP-port> <local-pose-lab-URL> <new-report.json>");
}
async function connect(port) {
  const tabs = await (await fetch("http://127.0.0.1:" + port + "/json/list", {signal:AbortSignal.timeout(6000)})).json();
  const tab = tabs.find(t => t.type === "page" && t.url === pageUrl);
  if (!tab) throw Error("Open the benchmark page on both devices.");
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((ok,no) => { ws.onopen = ok; ws.onerror = no; });
  let seq = 0;
  const waiting = new Map();
  ws.onmessage = event => {
    const data = JSON.parse(event.data);
    waiting.get(data.id)?.(data);
  };
  return {
    close: () => ws.close(),
    evaluate(expression) {
      const id = ++seq;
      return new Promise((resolve,reject) => {
        const timeout = setTimeout(() => {waiting.delete(id); reject(Error("QA tab timed out"));},20000);
        waiting.set(id, response => {
          clearTimeout(timeout); waiting.delete(id);
          const failure = response.error || response.result?.exceptionDetails;
          if (failure) reject(Error(failure.exception?.description || failure.message || failure.text));
          else resolve(response.result.result.value);
        });
        ws.send(JSON.stringify({id,method:"Runtime.evaluate",params:{expression,returnByValue:true,awaitPromise:true,userGesture:true}}));
      });
    },
  };
}

// Serialized into the two QA tabs. The sender can only use the bundled squat clip.
async function prepare() {
  if (document.visibilityState !== "visible" || document.getElementById("start").disabled) throw Error("The lab must be visible and idle.");
  const clip = new URL(document.querySelector('link[rel="winext-pose-fixture"]').href);
  if (clip.origin !== location.origin) throw Error("Expected same-origin fixture");
  const pc = new RTCPeerConnection({iceServers:[]});
  const source = document.createElement("video"), sink = document.createElement("video");
  source.muted = sink.muted = source.playsInline = sink.playsInline = source.loop = true;
  const state = window.winextPeerBench = { pc, source, sink };
  const originalClick = HTMLAnchorElement.prototype.click;
  state.close = () => {
    pc.close(); source.pause(); sink.pause();
    state.stream?.getTracks().forEach(t => t.stop());
    sink.srcObject = null; source.removeAttribute("src"); source.load();
    HTMLAnchorElement.prototype.click = originalClick;
    delete window.winextPeerBench;
  };
  source.src = clip.href; await source.play();
  state.stream = source.captureStream();
  pc.addTrack(state.stream.getVideoTracks()[0], state.stream);
  pc.ontrack = e => { sink.srcObject = new MediaStream([e.track]); void sink.play(); };
  state.description = async kind => {
    await pc.setLocalDescription(kind === "offer" ? await pc.createOffer() : await pc.createAnswer());
    const limit = performance.now() + 7000;
    while (pc.iceGatheringState !== "complete") {
      if (performance.now() > limit) throw Error("ICE gathering timed out");
      await new Promise(ok => setTimeout(ok,50));
    }
    return pc.localDescription.toJSON();
  };
  state.received = async () => {
    let n = 0;
    for (const s of (await pc.getStats()).values()) if (s.type === "inbound-rtp" && s.kind === "video") n += s.framesDecoded || 0;
    return n;
  };
  HTMLAnchorElement.prototype.click = function() {
    if (this.download === "winext-pose-report.json") state.report = fetch(this.href).then(r => r.json());
    else originalClick.call(this);
  };
}
const peers = [];
try {
  for (const port of [firstPort,secondPort]) peers.push(await connect(port));
  await Promise.all(peers.map(p => p.evaluate("(" + prepare + ")()")));
  const [a,b] = peers;
  const offer = await a.evaluate("winextPeerBench.description('offer')");
  await b.evaluate("winextPeerBench.pc.setRemoteDescription(" + JSON.stringify(offer) + ")");
  const answer = await b.evaluate("winextPeerBench.description('answer')");
  await a.evaluate("winextPeerBench.pc.setRemoteDescription(" + JSON.stringify(answer) + ")");
  const received = () => Promise.all(peers.map(p => p.evaluate("winextPeerBench.received()")));
  let before = await received();
  for (let i=0; i<20 && before.some(n=>n===0); i++) { await sleep(500); before = await received(); }
  if (before.some(n=>!n)) throw Error("No bidirectional media. Check local network connectivity.");
  const results = await Promise.all(peers.map(async (p,i) => {
    await p.evaluate("document.querySelector('#source').value='suite'; document.querySelector('#rate').value='5'; document.querySelector('#delegate').value='CPU'; document.querySelector('#rtc').checked=false; document.querySelector('#start').click()");
    const limit = Date.now()+240000;
    while (await p.evaluate("document.querySelector('#save').disabled")) {
      if (Date.now() > limit) throw Error("Suite timeout");
      await sleep(800);
    }
    const report = await p.evaluate("document.querySelector('#save').click(); winextPeerBench.report");
    const after = await p.evaluate("winextPeerBench.received()");
    if (report.outcome !== "complete" || after <= before[i]) throw Error("Incomplete call or pose run");
    return {report, receivedBefore:before[i], receivedAfter:after};
  }));
  await writeFile(output,JSON.stringify(results,null,2),{flag:"wx"});
} finally {
  await Promise.allSettled(peers.map(p=>p.evaluate("window.winextPeerBench?.close()")));
  peers.forEach(p=>p.close());
}
