// Two peers in the same browser. Only host ICE candidates are used.
export async function localVideoLoad(stream: MediaStream) {
  const sender = new RTCPeerConnection({ iceServers: [] });
  const receiver = new RTCPeerConnection({ iceServers: [] });
  const sink = document.createElement("video");
  sink.muted = true;
  sink.playsInline = true;
  const close = () => {
    sender.close();
    receiver.close();
    sink.pause();
    sink.srcObject = null;
  };
  async function localDescription(peer: RTCPeerConnection, description: RTCSessionDescriptionInit) {
    await peer.setLocalDescription(description);
    const deadline = performance.now() + 5000;
    while (peer.iceGatheringState !== "complete") {
      if (performance.now() > deadline) throw new Error("مهلت برقراری تماس آزمایشی پایان یافت.");
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    return peer.localDescription!;
  }
  try {
    receiver.ontrack = event => {
      sink.srcObject = new MediaStream([event.track]);
      void sink.play().catch(() => {});
    };
    const track = stream.getVideoTracks()[0];
    if (!track) throw new Error("مسیر ویدئوی آزمایشی آماده نیست.");
    sender.addTrack(track, stream);
    await receiver.setRemoteDescription(await localDescription(sender, await sender.createOffer()));
    await sender.setRemoteDescription(await localDescription(receiver, await receiver.createAnswer()));
    return {
      close,
      async framesDecoded() {
        let frames = 0;
        for (const stat of (await receiver.getStats()).values()) {
          if (stat.type === "inbound-rtp" && stat.kind === "video") frames += stat.framesDecoded ?? 0;
        }
        return frames;
      },
    };
  } catch (error) { close(); throw error; }
}
