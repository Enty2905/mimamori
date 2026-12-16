import type { MediaStream, RTCPeerConnection } from "react-native-webrtc";
import { ApiError } from "../../core/api/client";
import { videoApi } from "../../core/api/video";
import type { Call } from "./store";

import { emptyStream, peer, release } from "./media";
import { CallInput, type InputState } from "./inputs";
export type Kind = "audio" | "video";
export type Display = {
  status: "videoIncoming" | "videoRinging" | "videoConnecting" | "videoLive";
  audio?: InputState;
  video?: InputState;
  remote?: MediaStream;
};
export type Failure =
  "videoBusy" | "videoError" | "videoMedia" | "videoEnded" | "videoTimeout";
const wait = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

export class VideoSession {
  private id?: string;
  private api: ReturnType<typeof videoApi>;
  private pc?: RTCPeerConnection;
  private remote?: MediaStream;
  private inputs: Partial<Record<Kind, CallInput>> = {};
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
            this.media(state.stun);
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
            if (this.stopped) return;
            this.prepareInputs(pc);
            await this.publish(pc, "ANSWER");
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
  private prepareInputs(pc: RTCPeerConnection) {
    // Negotiate both directions even when neither device is available.
    // The answer must reuse the transceivers associated with the offer.
    for (const kind of ["audio", "video"] as const) {
      const transceiver = this.call.incomingId
        ? pc.getTransceivers().find((t) => t.receiver.track?.kind === kind)
        : pc.addTransceiver(kind, { direction: "sendrecv" });
      if (!transceiver) continue;
      transceiver.direction = "sendrecv";
      const input = new CallInput(kind, transceiver.sender, this.update);
      this.inputs[kind] = input;
      this.update({ [kind]: {} });
      void input.startIfGranted();
    }
  }
  private media(stun?: string | null) {
    const pc = (this.pc = peer(stun));
    const remote = (this.remote = emptyStream());
    pc.addEventListener("track", (e) => {
      if (this.stopped || !e.track) return;
      remote.addTrack(e.track);
      this.update({ remote });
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
    if (!this.call.incomingId) this.prepareInputs(pc);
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
  toggle(kind: Kind) {
    void this.inputs[kind]?.toggle();
  }
  private hangup() {
    if (this.id) void this.api.step(this.id, "END").catch(() => {});
  }
  dispose = (notify = true) => {
    if (this.stopped) return;
    this.stopped = true;
    clearTimeout(this.timer);
    this.inputs.audio?.dispose();
    this.inputs.video?.dispose();
    if (this.remote) release(this.remote, false);
    this.pc?.close();
    if (notify) this.hangup();
  };
  stop = (reason?: Failure) => {
    if (this.stopped) return;
    this.dispose();
    this.finish(reason);
  };
}
