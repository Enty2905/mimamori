import { VideoSession } from "./session";
import { videoApi } from "../../core/api/video";
import { mediaDevices } from "react-native-webrtc";

jest.mock("../../core/api/video", () => ({ videoApi: jest.fn() }));
jest.mock("react-native-webrtc", () => ({
  mediaDevices: { getUserMedia: jest.fn() },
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

test("partial camera permission releases acquired media and ends call", async () => {
  step.mockResolvedValue({ stage: "RINGING" });
  const release = jest.fn();
  capture.mockResolvedValue({
    release,
    getVideoTracks: () => [],
  } as unknown as Awaited<ReturnType<typeof capture>>);
  const session = new VideoSession(call, jest.fn(), finish);
  const running = session.start();
  await jest.advanceTimersByTimeAsync(100);
  step.mockResolvedValue({ stage: "ACCEPTED" });
  await session.accept();
  await jest.advanceTimersByTimeAsync(2000);
  await running;
  expect(release).toHaveBeenCalledTimes(1);
  expect(step).toHaveBeenCalledWith("request", "END");
  expect(finish).toHaveBeenCalledWith("videoMedia");
});

test("remote hangup during permission request releases a late stream", async () => {
  type Stream = Awaited<ReturnType<typeof capture>>;
  let grant!: (stream: Stream) => void;
  capture.mockReturnValue(
    new Promise<Stream>((resolve) => {
      grant = resolve;
    }),
  );
  step.mockResolvedValue({ stage: "ACCEPTED" });
  const session = new VideoSession(call, jest.fn(), finish);
  await session.accept();
  const running = session.start();
  await jest.advanceTimersByTimeAsync(22000);
  expect(capture).toHaveBeenCalledTimes(1);
  expect(finish).not.toHaveBeenCalled();
  step.mockResolvedValue({ stage: "ENDED" });
  await jest.advanceTimersByTimeAsync(1000);
  await running;
  const release = jest.fn();
  grant({ release } as unknown as Stream);
  await jest.advanceTimersByTimeAsync(1);
  expect(release).toHaveBeenCalledTimes(1);
  expect(finish).toHaveBeenCalledWith("videoEnded");
});
