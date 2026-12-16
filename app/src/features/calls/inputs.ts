import type { MediaStream, RTCRtpSender } from "react-native-webrtc";
import { capture, granted, release } from "./media";
import type { Display, Kind } from "./session";

export type InputProblem =
  "videoDenied" | "videoOccupied" | "videoMissing" | "videoUnavailable";
export type InputState = {
  stream?: MediaStream;
  busy?: boolean;
  problem?: InputProblem;
};

function problem(error: unknown): InputProblem {
  const name = error instanceof Error ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError")
    return "videoDenied";
  if (name === "NotReadableError" || name === "AbortError")
    return "videoOccupied";
  if (name === "NotFoundError" || name === "DevicesNotFoundError")
    return "videoMissing";
  return "videoUnavailable";
}

export class CallInput {
  private stream?: MediaStream;
  private busy = false;
  private closed = false;
  private touched = false;
  constructor(
    private kind: Kind,
    private sender: RTCRtpSender,
    private update: (patch: Partial<Display>) => void,
  ) {}
  private show(state: InputState) {
    if (!this.closed) this.update({ [this.kind]: state });
  }
  async startIfGranted() {
    // A browser without Permissions API support stays receive-only until the user taps.
    const allowed = await granted(this.kind).catch(() => false);
    if (allowed && !this.touched && !this.closed) await this.toggle();
  }
  async toggle() {
    if (this.closed || this.busy) return;
    this.touched = true;
    this.busy = true;
    this.show({ stream: this.stream, busy: true });
    let acquired: MediaStream | undefined;
    try {
      if (this.stream) {
        const old = this.stream;
        this.stream = undefined;
        old.getTracks().forEach((track) => {
          track.enabled = false;
        });
        release(old);
        await this.sender.replaceTrack(null);
        this.show({});
        return;
      }
      acquired = await capture(this.kind);
      if (this.closed) return;
      const track = acquired
        .getTracks()
        .find((item) => item.kind === this.kind);
      if (!track) throw Error();
      await this.sender.replaceTrack(track);
      if (this.closed) return;
      if (this.sender.track !== track || track.readyState === "ended")
        throw Error();
      this.stream = acquired;
      acquired = undefined;
      track.addEventListener("ended", () => {
        if (!this.closed && this.stream?.getTracks().includes(track)) {
          const old = this.stream;
          this.stream = undefined;
          release(old);
          this.show({ problem: "videoUnavailable" });
        }
      });
      this.show({ stream: this.stream });
    } catch (error) {
      this.show({ problem: problem(error) });
    } finally {
      if (acquired) release(acquired);
      this.busy = false;
    }
  }
  dispose() {
    this.closed = true;
    if (this.stream) release(this.stream);
    this.stream = undefined;
  }
}
