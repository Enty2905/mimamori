import type { MediaStream, RTCPeerConnection } from "react-native-webrtc";
import { ApiError } from "../../core/api/client";
import { videoApi } from "../../core/api/video";
import type { Call } from "./store";

import { emptyStream, peer, release } from "./media";
import { CallInput, type InputState } from "./inputs";
export type Kind = "audio" | "video";
export type RemoteMedia = {
  audio?: boolean;
  video?: boolean;
};
export type Display = {
  status: "videoIncoming" | "videoRinging" | "videoConnecting" | "videoLive";
  audio?: InputState;
  video?: InputState;
  remote?: MediaStream;
  remoteMedia?: RemoteMedia;
};
export type Failure =
  | "videoBusy"
  | "videoError"
  | "videoMedia"
  | "videoUnsupported"
  | "videoEnded"
  | "videoTimeout";
type MediaDataChannel = {
  readyState: string;
  send(data: string): void;
  close?: () => void;
  addEventListener(type: "open", listener: () => void): void;
  addEventListener(
    type: "message",
    listener: (event: { data: unknown }) => void,
  ): void;
};
const wait = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

export class VideoSession {
  private id?: string;
  private api: ReturnType<typeof videoApi>;
  private pc?: RTCPeerConnection;
  private remote?: MediaStream;
  private channel?: MediaDataChannel;
  private inputs: Partial<Record<Kind, CallInput>> = {};
  private localMedia: Partial<Record<Kind, boolean>> = {};
  private remoteMedia: RemoteMedia = {};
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
      if (e instanceof Error && e.message === "WEBRTC_UNAVAILABLE") {
        this.stop("videoUnsupported");
      } else {
        this.stop(
          e instanceof ApiError && e.status === 409 ? "videoBusy" : "videoError",
        );
      }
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
  private reportInput = (patch: Partial<Display>) => {
    for (const kind of ["audio", "video"] as const) {
      const next = patch[kind];
      if (next && !next.busy) {
        this.localMedia[kind] = Boolean(next.stream);
        this.broadcastMediaState();
      }
    }
    this.update(patch);
  };
  private broadcastMediaState() {
    if (this.stopped || this.channel?.readyState !== "open") return;
    if (
      this.localMedia.audio === undefined &&
      this.localMedia.video === undefined
    ) {
      return;
    }
    const payload: { type: "media"; audio?: boolean; video?: boolean } = {
      type: "media",
    };
    if (this.localMedia.audio !== undefined)
      payload.audio = this.localMedia.audio;
    if (this.localMedia.video !== undefined)
      payload.video = this.localMedia.video;
    try {
      this.channel.send(JSON.stringify(payload));
    } catch {
      // Ignore transient data-channel errors during teardown.
    }
  }
  private attachChannel(channel: MediaDataChannel) {
    this.channel = channel;
    channel.addEventListener("open", () => {
      if (!this.stopped) this.broadcastMediaState();
    });
    channel.addEventListener("message", (event) => {
      if (this.stopped || typeof event.data !== "string") return;
      try {
        const parsed = JSON.parse(event.data) as {
          type?: unknown;
          audio?: unknown;
          video?: unknown;
        };
        if (parsed?.type !== "media") return;
        const next: RemoteMedia = { ...this.remoteMedia };
        let changed = false;
        if (typeof parsed.audio === "boolean" && next.audio !== parsed.audio) {
          next.audio = parsed.audio;
          changed = true;
        }
        if (typeof parsed.video === "boolean" && next.video !== parsed.video) {
          next.video = parsed.video;
          changed = true;
        }
        if (changed) {
          this.remoteMedia = next;
          this.update({ remoteMedia: next });
        }
      } catch {
        // Ignore malformed control packets.
      }
    });
    if (channel.readyState === "open") {
      this.broadcastMediaState();
    }
  }
  private prepareInputs(pc: RTCPeerConnection) {
    // Negotiate both directions even when neither device is available.
    // The answer must reuse the transceivers associated with the offer.
    for (const kind of ["audio", "video"] as const) {
      const transceiver = this.call.incomingId
        ? pc.getTransceivers().find((t) => t.receiver.track?.kind === kind)
        : pc.addTransceiver(kind, { direction: "sendrecv" });
      if (!transceiver) continue;
      transceiver.direction = "sendrecv";
      const input = new CallInput(kind, transceiver.sender, this.reportInput);
      this.inputs[kind] = input;
      this.update({ [kind]: {} });
      void input.startIfGranted().finally(() => {
        if (!this.stopped && this.localMedia[kind] === undefined) {
          this.localMedia[kind] = false;
          this.broadcastMediaState();
        }
      });
    }
  }
  private media(stun?: string | null) {
    const pc = (this.pc = peer(stun));
    const remote = (this.remote = emptyStream());
    if (!this.call.incomingId) {
      if (
        typeof (pc as unknown as { createDataChannel?: unknown })
          .createDataChannel === "function"
      ) {
        this.attachChannel(
          pc.createDataChannel("media-state") as unknown as MediaDataChannel,
        );
      }
    } else {
      pc.addEventListener("datachannel", (event) => {
        const ch = (event as unknown as { channel?: MediaDataChannel }).channel;
        if (!this.stopped && ch) this.attachChannel(ch);
      });
    }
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
    try {
      this.channel?.close?.();
    } catch {
      // Ignore already-closed channel errors.
    }
    this.channel = undefined;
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
