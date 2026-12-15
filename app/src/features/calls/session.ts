import type { MediaStream, RTCPeerConnection } from "react-native-webrtc";
import { ApiError } from "../../core/api/client";
import { videoApi } from "../../core/api/video";
import type { Call } from "./store";

export function rtc() {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require("react-native-webrtc") as typeof import("react-native-webrtc");
}
export type Display = {
  status: "videoIncoming" | "videoRinging" | "videoConnecting" | "videoLive";
  local?: string;
  remote?: string;
};
export type Failure =
  "videoBusy" | "videoError" | "videoMedia" | "videoEnded" | "videoTimeout";
const wait = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

export class VideoSession {
  private id?: string;
  private api: ReturnType<typeof videoApi>;
  private pc?: RTCPeerConnection;
  private local?: MediaStream;
  private stopped = false;
  private accepted = false;
  private connected = false;
  private timer?: ReturnType<typeof setTimeout>;
  private connectBy = 0;
  constructor(
    private call: Call,
    private update: (patch: Partial<Display>) => void,
    private finish: (reason?: Failure) => void,
  ) {
    this.api = videoApi(call.owner);
    this.id = call.incomingId;
  }
  start = async () => {
    try {
      if (!this.id) {
        const invite = await this.api.invite(this.call.peer);
        this.id = invite.id;
        if (this.stopped) {
          this.hangup();
          return;
        }
      }
      this.timer = setTimeout(() => this.stop("videoTimeout"), 46000);
      while (!this.stopped) {
        const state = await this.api.step(this.id, "POLL");
        if (this.stopped) return;
        if (state.stage === "ENDED") {
          this.stop("videoEnded");
          return;
        }
        if (state.stage !== "RINGING") {
          // A second signed-in device must never turn on its camera.
          if (this.call.incomingId && !this.accepted) {
            this.dispose(false);
            this.finish();
            return;
          }
          if (!this.connectBy) {
            clearTimeout(this.timer);
            this.update({ status: "videoConnecting" });
            this.connectBy = Date.now() + 75000;
            this.timer = setTimeout(() => this.stop("videoError"), 75000);
            // Keep polling for hangups while the OS asks for permissions.
            void this.media(state.stun).catch(() => this.stop("videoMedia"));
          }
          const pc = this.pc;
          if (!pc) {
            await wait(850);
            continue;
          }
          if (!this.call.incomingId && state.stage === "ACCEPTED") {
            await this.publish(pc, "OFFER");
          } else if (
            this.call.incomingId &&
            state.stage === "OFFER" &&
            state.sdp
          ) {
            await pc.setRemoteDescription({ type: "offer", sdp: state.sdp });
            if (!this.stopped) await this.publish(pc, "ANSWER");
          } else if (
            !this.call.incomingId &&
            state.stage === "ANSWER" &&
            state.sdp
          ) {
            await pc.setRemoteDescription({ type: "answer", sdp: state.sdp });
            if (!this.stopped) await this.api.step(this.id, "CONNECTED");
          }
          if (!this.connected && Date.now() > this.connectBy) {
            this.stop("videoError");
            return;
          }
        }
        await wait(this.connected ? 2500 : 850);
      }
    } catch (e) {
      this.stop(
        e instanceof ApiError && e.status === 409 ? "videoBusy" : "videoError",
      );
    }
  };
  accept = async () => {
    if (!this.id || this.stopped || this.accepted) return;
    this.accepted = true;
    this.update({ status: "videoConnecting" });
    try {
      const result = await this.api.step(this.id, "ACCEPT");
      if (result.stage === "ENDED") this.stop("videoEnded");
    } catch {
      this.stop("videoError");
    }
  };
  private async media(stun?: string | null) {
    const { mediaDevices, RTCPeerConnection } = rtc();
    const local = await mediaDevices.getUserMedia({
      audio: true,
      video: { facingMode: "user", width: 640, height: 480, frameRate: 24 },
    });
    if (this.stopped) {
      local.release();
      return;
    }
    this.local = local;
    if (!local.getVideoTracks().length || !local.getAudioTracks().length)
      throw Error();
    const pc = (this.pc = new RTCPeerConnection({
      iceServers: stun ? [{ urls: stun }] : [],
    }));
    pc.addEventListener("track", (e) => {
      if (!this.stopped && e.streams[0])
        this.update({ remote: e.streams[0].toURL() });
    });
    pc.onconnectionstatechange = () => {
      if (this.stopped) return;
      if (pc.connectionState === "connected") {
        clearTimeout(this.timer);
        this.connected = true;
        this.update({ status: "videoLive" });
      } else if (
        pc.connectionState === "failed" ||
        pc.connectionState === "closed"
      )
        this.stop("videoError");
      else if (pc.connectionState === "disconnected") {
        this.connected = false;
        this.connectBy = Date.now() + 10000;
        this.update({ status: "videoConnecting" });
      }
    };
    local.getTracks().forEach((track) => pc.addTrack(track, local));
    this.update({ local: local.toURL() });
  }
  private async publish(pc: RTCPeerConnection, action: "OFFER" | "ANSWER") {
    const description =
      action === "OFFER" ? await pc.createOffer() : await pc.createAnswer();
    if (this.stopped) return;
    await pc.setLocalDescription(description);
    // Send a single description including gathered ICE candidates.
    for (
      let i = 0;
      i < 80 && !this.stopped && pc.iceGatheringState !== "complete";
      i++
    )
      await wait(100);
    if (this.stopped) return;
    const sdp = pc.localDescription?.sdp;
    if (!sdp || !this.id) throw Error();
    await this.api.step(this.id, action, sdp);
  }
  enable(kind: "audio" | "video", enabled: boolean) {
    this.local
      ?.getTracks()
      .filter((track) => track.kind === kind)
      .forEach((track) => {
        track.enabled = enabled;
      });
  }
  private hangup() {
    if (this.id) void this.api.step(this.id, "END").catch(() => {});
  }
  dispose = (notify = true) => {
    if (this.stopped) return;
    this.stopped = true;
    clearTimeout(this.timer);
    this.pc?.close();
    this.local?.release();
    if (notify) this.hangup();
  };
  stop = (reason?: Failure) => {
    if (this.stopped) return;
    this.dispose();
    this.finish(reason);
  };
}
