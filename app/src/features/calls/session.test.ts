import { VideoSession } from "./session";
import { videoApi } from "../../core/api/video";
import {
  mediaDevices,
  permissions,
  RTCPeerConnection,
} from "react-native-webrtc";

jest.mock("../../core/api/video", () => ({ videoApi: jest.fn() }));
jest.mock("react-native-webrtc", () => ({
  mediaDevices: { getUserMedia: jest.fn() },
  permissions: { query: jest.fn() },
  MediaStream: class {
    release = jest.fn();
  },
  RTCPeerConnection: jest.fn(),
}));

const step = jest.fn();
const finish = jest.fn();
const call = { owner: 1, peer: "friend", incomingId: "request" };
const capture = jest.mocked(mediaDevices.getUserMedia);
beforeEach(() => {
  jest.useFakeTimers();
  jest.resetAllMocks();
  jest
    .mocked(videoApi)
    .mockReturnValue({ incoming: jest.fn(), invite: jest.fn(), step });
});
afterEach(() => {
  jest.useRealTimers();
});

test("decline never opens camera or microphone", async () => {
  step.mockResolvedValue({ stage: "RINGING" });
  const session = new VideoSession(call, jest.fn(), finish);
  const running = session.start();
  await jest.advanceTimersByTimeAsync(900);
  session.stop();
  await jest.advanceTimersByTimeAsync(900);
  await running;
  expect(capture).not.toHaveBeenCalled();
  expect(step).toHaveBeenCalledWith("request", "END");
});

test("an answer on a different device cannot start capture here", async () => {
  step.mockResolvedValue({ stage: "ACCEPTED" });
  await new VideoSession(call, jest.fn(), finish).start();
  expect(capture).not.toHaveBeenCalled();
  expect(step).toHaveBeenCalledTimes(1);
  expect(finish).toHaveBeenCalled();
});

type Stream = Awaited<ReturnType<typeof capture>>;
function stream(kind: string) {
  const track = {
    kind,
    enabled: true,
    readyState: "live",
    addEventListener: jest.fn(),
  };
  const release = jest.fn();
  const value = { getTracks: () => [track], release } as unknown as Stream;
  return { value, track, release };
}
function setup() {
  const senders = ["audio", "video"].map((kind) => ({
    kind,
    track: null,
    replaceTrack: jest.fn(async function (
      this: { track: unknown },
      track: unknown,
    ) {
      this.track = track;
    }),
  }));
  const pc = {
    close: jest.fn(),
    addEventListener: jest.fn(),
    getTransceivers: () =>
      senders.map((sender) => ({
        sender,
        receiver: { track: { kind: sender.kind } },
      })),
    setRemoteDescription: jest.fn(),
    createAnswer: jest.fn(),
    setLocalDescription: jest.fn(),
    iceGatheringState: "complete",
    localDescription: { sdp: "v=0 test" },
  };
  jest
    .mocked(RTCPeerConnection)
    .mockImplementation(() => pc as unknown as RTCPeerConnection);
  step.mockImplementation(async (_id, action) =>
    action === "POLL"
      ? { stage: "OFFER", sdp: "v=0 test" }
      : { stage: "ACCEPTED" },
  );
  const update = jest.fn();
  const session = new VideoSession(call, update, finish);
  return { session, update, senders };
}
test("can answer without permissions and retry just the camera", async () => {
  const { session, senders, update } = setup();
  jest.mocked(permissions.query).mockResolvedValue("denied");
  await session.accept();
  const running = session.start();
  await jest.advanceTimersByTimeAsync(100);
  expect(step).toHaveBeenCalledWith("request", "ANSWER", "v=0 test");
  expect(capture).not.toHaveBeenCalled();
  capture.mockRejectedValueOnce(
    Object.assign(Error(), { name: "NotAllowedError" }),
  );
  session.toggle("video");
  await jest.advanceTimersByTimeAsync(1);
  expect(update).toHaveBeenCalledWith({ video: { problem: "videoDenied" } });
  const camera = stream("video");
  capture.mockResolvedValueOnce(camera.value);
  session.toggle("video");
  await jest.advanceTimersByTimeAsync(1);
  expect(senders[1].track).toBe(camera.track);
  expect(senders[0].track).toBeNull();
  expect(finish).not.toHaveBeenCalled();
  session.toggle("video");
  await jest.advanceTimersByTimeAsync(1);
  expect(senders[1].track).toBeNull();
  expect(camera.release).toHaveBeenCalledTimes(1);
  session.stop();
  await jest.advanceTimersByTimeAsync(1000);
  await running;
});
test("busy camera leaves audio sending and releases mic on hangup", async () => {
  const { session, senders, update } = setup();
  jest.mocked(permissions.query).mockResolvedValue("granted");
  const audio = stream("audio");
  capture
    .mockResolvedValueOnce(audio.value)
    .mockRejectedValueOnce(
      Object.assign(Error(), { name: "NotReadableError" }),
    );
  await session.accept();
  const running = session.start();
  await jest.advanceTimersByTimeAsync(100);
  expect(update).toHaveBeenCalledWith({ video: { problem: "videoOccupied" } });
  expect(senders[0].track).toBe(audio.track);
  expect(finish).not.toHaveBeenCalled();
  session.stop();
  await jest.advanceTimersByTimeAsync(1000);
  await running;
  expect(audio.release).toHaveBeenCalledTimes(1);
});
test("remote hangup during permission request releases a late stream", async () => {
  const { session } = setup();
  jest.mocked(permissions.query).mockResolvedValue("denied");
  let grant!: (stream: Stream) => void;
  capture.mockReturnValue(
    new Promise<Stream>((resolve) => {
      grant = resolve;
    }),
  );
  await session.accept();
  const running = session.start();
  await jest.advanceTimersByTimeAsync(100);
  session.toggle("audio");
  step.mockResolvedValue({ stage: "ENDED" });
  await jest.advanceTimersByTimeAsync(1000);
  await running;
  const pending = stream("audio");
  grant(pending.value);
  await jest.advanceTimersByTimeAsync(1);
  expect(pending.release).toHaveBeenCalledTimes(1);
  expect(finish).toHaveBeenCalledWith("videoEnded");
});

function mockChannel() {
  const listeners = new Map<string, Array<(event: any) => void>>();
  return {
    readyState: "connecting",
    sent: [] as string[],
    send: jest.fn(function (this: { sent: string[] }, data: string) {
      this.sent.push(data);
    }),
    close: jest.fn(),
    addEventListener: jest.fn((type: string, cb: (event: any) => void) => {
      const list = listeners.get(type) ?? [];
      list.push(cb);
      listeners.set(type, list);
    }),
    emit(type: string, event: any = {}) {
      if (type === "open") this.readyState = "open";
      for (const cb of listeners.get(type) ?? []) cb(event);
    },
  };
}

test("syncs local and remote mic/camera state via DataChannel", async () => {
  const senders = ["audio", "video"].map((kind) => ({
    kind,
    track: null as unknown,
    replaceTrack: jest.fn(async function (
      this: { track: unknown },
      track: unknown,
    ) {
      this.track = track;
    }),
  }));
  const pcListeners = new Map<string, Array<(event: any) => void>>();
  const channel = mockChannel();
  const pc = {
    close: jest.fn(),
    addEventListener: jest.fn((type: string, cb: (event: any) => void) => {
      const list = pcListeners.get(type) ?? [];
      list.push(cb);
      pcListeners.set(type, list);
    }),
    createDataChannel: jest.fn(() => channel),
    addTransceiver: jest.fn((kind: string) => {
      const sender = senders.find((s) => s.kind === kind)!;
      return { sender, direction: "sendrecv", receiver: { track: { kind } } };
    }),
    getTransceivers: () =>
      senders.map((sender) => ({
        sender,
        receiver: { track: { kind: sender.kind } },
      })),
    createOffer: jest.fn(async () => ({ type: "offer", sdp: "v=0 offer" })),
    createAnswer: jest.fn(),
    setLocalDescription: jest.fn(),
    setRemoteDescription: jest.fn(),
    iceGatheringState: "complete",
    localDescription: { sdp: "v=0 offer" },
  };
  jest
    .mocked(RTCPeerConnection)
    .mockImplementation(() => pc as unknown as RTCPeerConnection);
  const invite = jest.fn().mockResolvedValue({ id: "call-1" });
  jest
    .mocked(videoApi)
    .mockReturnValue({ incoming: jest.fn(), invite, step });
  step.mockResolvedValue({ stage: "ACCEPTED" });
  jest.mocked(permissions.query).mockResolvedValue("granted");
  const audio = stream("audio");
  const video = stream("video");
  capture.mockResolvedValueOnce(audio.value).mockResolvedValueOnce(video.value);

  const update = jest.fn();
  const session = new VideoSession({ owner: 1, peer: 2 }, update, finish);
  const running = session.start();
  await jest.advanceTimersByTimeAsync(1);

  expect(pc.createDataChannel).toHaveBeenCalledWith("media-state");
  channel.emit("open");
  expect(JSON.parse(channel.sent.at(-1)!)).toEqual({
    type: "media",
    audio: true,
    video: true,
  });

  // Toggle mic off and verify outbound sync.
  session.toggle("audio");
  await jest.advanceTimersByTimeAsync(1);
  expect(JSON.parse(channel.sent.at(-1)!)).toEqual({
    type: "media",
    audio: false,
    video: true,
  });

  // Simulate peer muting mic & turning off camera.
  channel.emit("message", {
    data: JSON.stringify({ type: "media", audio: false, video: true }),
  });
  expect(update).toHaveBeenCalledWith({
    remoteMedia: { audio: false, video: true },
  });

  channel.emit("message", {
    data: JSON.stringify({ type: "media", audio: false, video: false }),
  });
  expect(update).toHaveBeenCalledWith({
    remoteMedia: { audio: false, video: false },
  });

  session.stop();
  await jest.advanceTimersByTimeAsync(1000);
  await running;
});
