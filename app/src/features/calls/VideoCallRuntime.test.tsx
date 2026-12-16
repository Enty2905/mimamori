import React from "react";
import { act, fireEvent, render } from "@testing-library/react-native";
import "../../core/localization/i18n";
import { CallScreen } from "./VideoCallRuntime";
import { isVideoCallSupported } from "./media";
import type { Display } from "./session";

const mockAccept = jest.fn();
const mockStop = jest.fn();
const mockToggle = jest.fn();
let capturedUpdate: ((patch: Partial<Display>) => void) | undefined;

jest.mock("./media", () => ({
  isVideoCallSupported: jest.fn(() => true),
  CallVideo: () => null,
}));

jest.mock("./session", () => ({
  VideoSession: jest.fn().mockImplementation((_call, update) => {
    capturedUpdate = update;
    return {
      start: jest.fn(),
      accept: mockAccept,
      stop: mockStop,
      toggle: mockToggle,
      dispose: jest.fn(),
    };
  }),
}));

jest.mock("@expo/vector-icons", () => {
  const { Text } = require("react-native");
  return {
    MaterialCommunityIcons: ({ name }: { name: string }) => (
      <Text testID={`icon-${name}`}>{name}</Text>
    ),
  };
});

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  capturedUpdate = undefined;
  jest.mocked(isVideoCallSupported).mockReturnValue(true);
});

afterEach(() => {
  jest.useRealTimers();
});

test("renders icon-only controls and remote mic/camera-off status indicators", async () => {
  const screen = await render(
    <CallScreen
      call={{ owner: 1, peer: 2, peerName: "Nguyễn Văn Ba" }}
    />,
  );

  await act(async () => {
    jest.runOnlyPendingTimers();
  });

  // Ringing state has icon-only end button (no "Kết thúc" visible text).
  expect(screen.queryByText("Kết thúc")).toBeNull();
  const endBtn = screen.getByLabelText("Kết thúc");
  expect(endBtn).toBeTruthy();

  await act(async () => {
    capturedUpdate?.({
      status: "videoLive",
      audio: { stream: {} as never },
      video: { stream: {} as never },
      remote: {} as never,
      remoteMedia: { audio: false, video: true },
    });
  });

  // Remote mic off pill + icon appear cleanly.
  expect(screen.getByText("Đối phương đang tắt mic")).toBeTruthy();
  expect(screen.getByTestId("icon-microphone-off")).toBeTruthy();

  // Control buttons use icons rather than text labels.
  expect(screen.queryByText("Tắt mic")).toBeNull();
  expect(screen.queryByText("Tắt camera")).toBeNull();
  await fireEvent.press(screen.getByLabelText("Tắt mic"));
  await fireEvent.press(screen.getByLabelText("Tắt camera"));
  expect(mockToggle).toHaveBeenCalledWith("audio");
  expect(mockToggle).toHaveBeenCalledWith("video");

  // Remote camera off shows overlay with video-off icon indicator.
  await act(async () => {
    capturedUpdate?.({
      remoteMedia: { audio: false, video: false },
    });
  });
  expect(screen.getByText("Đối phương đang tắt camera")).toBeTruthy();
  expect(screen.getAllByTestId("icon-video-off").length).toBeGreaterThanOrEqual(
    1,
  );
});

test("renders icon-only accept/reject buttons on incoming calls and fallback on Expo Go", async () => {
  const screen = await render(
    <CallScreen
      call={{
        owner: 1,
        peer: 2,
        peerName: "Nguyễn Thị Hoa",
        incomingId: "inc-1",
      }}
    />,
  );

  await act(async () => {
    jest.runOnlyPendingTimers();
  });

  expect(screen.queryByText("Nhận cuộc gọi")).toBeNull();
  expect(screen.queryByText("Từ chối")).toBeNull();
  await fireEvent.press(screen.getByLabelText("Nhận cuộc gọi"));
  expect(mockAccept).toHaveBeenCalled();

  jest.mocked(isVideoCallSupported).mockReturnValue(false);
  const unsupported = await render(
    <CallScreen call={{ owner: 1, peer: 2, peerName: "Nguyễn Thị Hoa" }} />,
  );
  expect(
    unsupported.getByText(/Expo Go trên điện thoại chưa tích hợp/),
  ).toBeTruthy();
  expect(unsupported.queryByText("Kết thúc")).toBeNull();
  expect(unsupported.getByLabelText("Kết thúc")).toBeTruthy();
});
