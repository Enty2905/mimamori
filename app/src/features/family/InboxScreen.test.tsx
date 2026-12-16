import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ChatRoom } from "./ChatRoom";
import { InboxScreen } from "./InboxScreen";
import { VoiceBox } from "./VoiceBox";
import { requestData } from "../../core/api/client";
import "../../core/localization/i18n";

jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
jest.mock("@expo/vector-icons", () => ({ MaterialCommunityIcons: () => null }));
jest.mock("../../core/api/client", () => ({
  ...jest.requireActual("../../core/api/client"),
  requestData: jest.fn(),
}));
const mockPlay = jest.fn();
jest.mock("expo-audio", () => ({
  createAudioPlayer: () => ({
    play: mockPlay,
    remove: jest.fn(),
    addListener: jest.fn(),
  }),
  requestRecordingPermissionsAsync: async () => ({ granted: true }),
  setAudioModeAsync: async () => {},
  RecordingPresets: { HIGH_QUALITY: {} },
  AudioModule: {
    AudioRecorder: class {
      uri = "file:///voice.m4a";
      async prepareToRecordAsync() {}
      record() {}
      getStatus() {
        return { isRecording: true };
      }
      async stop() {}
      release() {}
    },
  },
}));
jest.mock("expo-file-system", () => ({
  Paths: { cache: "cache" },
  File: class {
    uri = "file:///voice.m4a";
    write() {}
    async base64() {
      return "sample";
    }
  },
}));

const handle = "aa122000-0000-4000-8000-000000000000";
const base = "/api/inbox/friends/" + handle;
const api = jest.mocked(requestData);
test("fetches only the selected friend's audio when play is pressed", async () => {
  api.mockReset();
  api.mockImplementation(async (path) =>
    path === base
      ? [{ id: 7, mine: false, text: null, sent: "2026-12-15T01:02:03Z" }]
      : "sample",
  );
  const client = new QueryClient();
  const view = await render(
    <QueryClientProvider client={client}>
      <VoiceBox owner={5} peer={handle} standalone />
    </QueryClientProvider>,
  );
  const play = await view.findByRole("button", { name: /Nghe tin nhận được/ });
  expect(mockPlay).not.toHaveBeenCalled();
  await fireEvent.press(play);
  await waitFor(() => expect(mockPlay).toHaveBeenCalledTimes(1));
  expect(api).toHaveBeenCalledWith(base + "/voice/7", expect.anything(), {
    sessionOwner: 5,
  });
  await view.unmount();
  client.clear();
});

test("shared media gallery renders inside safe area and closes cleanly on back", async () => {
  api.mockResolvedValue([]);
  const client = new QueryClient();
  const metrics = {
    frame: { x: 0, y: 0, width: 390, height: 844 },
    insets: { top: 47, bottom: 34, left: 0, right: 0 },
  };
  const view = await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <QueryClientProvider client={client}>
        <ChatRoom owner={5} peer={7} name="Nguyễn Thị Hoa" onBack={jest.fn()} />
      </QueryClientProvider>
    </SafeAreaProvider>,
  );

  await fireEvent.press(
    view.getByRole("button", { name: "Phương tiện đã gửi" }),
  );
  expect(view.getByText(/Phương tiện đã gửi \(0\)/)).toBeTruthy();

  await fireEvent.press(view.getByRole("button", { name: "Quay lại" }));
  await waitFor(() =>
    expect(view.queryByText(/Phương tiện đã gửi \(0\)/)).toBeNull(),
  );
  await view.unmount();
  client.clear();
});
const contacts = [
  {
    kind: "FRIEND",
    handle,
    name: null,
    preview: "Bạn khỏe không?",
    lastSent: "2026-12-15T01:02:03Z",
  },
  { kind: "FAMILY", handle: "7", name: "Mai", preview: null, lastSent: null },
];

test("pins the guardian ahead of newer friends and uses separate friend text and voice endpoints", async () => {
  api.mockReset();
  api.mockImplementation(async (path) =>
    path === "/api/inbox"
      ? contacts
      : path === base || path === "/api/care/messages/7"
        ? []
        : true,
  );
  const client = new QueryClient();
  const view = await render(
    <QueryClientProvider client={client}>
      <InboxScreen owner={5} senior />
    </QueryClientProvider>,
  );
  await view.findByText("Mai");
  const rows = view.getAllByRole("button");
  expect(rows[0]).toHaveAccessibleName(/Mai.*Đã ghim/);
  expect(rows[1]).toHaveAccessibleName(/AA122/);
  await fireEvent.press(rows[1]);
  const input = await view.findByPlaceholderText("Nhập tin nhắn…");
  expect(view.getByRole("button", { name: "Gọi video" })).toBeEnabled();
  await fireEvent.changeText(input, " Chào bạn ");
  await fireEvent.press(view.getByRole("button", { name: "Gửi tin nhắn" }));
  await waitFor(() =>
    expect(api).toHaveBeenCalledWith(
      base + "/text",
      expect.anything(),
      expect.objectContaining({
        sessionOwner: 5,
        method: "POST",
        body: expect.stringContaining('"text":"Chào bạn"'),
      }),
    ),
  );
  await fireEvent.press(view.getByRole("button", { name: "Ghi lời nhắn" }));
  await fireEvent.press(await view.findByText("Dừng ghi"));
  expect(api.mock.calls.some(([path]) => path.endsWith("/voice"))).toBe(false);
  await fireEvent.press(await view.findByText("Gửi lời nhắn"));
  await waitFor(() =>
    expect(api).toHaveBeenCalledWith(
      base + "/voice",
      expect.anything(),
      expect.objectContaining({
        sessionOwner: 5,
        body: expect.stringContaining('"audio":"sample"'),
      }),
    ),
  );
  expect(api.mock.calls.every(([path]) => path.startsWith("/api/inbox"))).toBe(
    true,
  );
  await fireEvent.press(
    view.getByRole("button", { name: "Quay lại tin nhắn" }),
  );
  await fireEvent.press(await view.findByText("Mai"));
  expect(view.getByRole("button", { name: "Gọi video" })).toBeEnabled();
  await waitFor(() =>
    expect(
      api.mock.calls.some(([path]) => path === "/api/care/messages/7"),
    ).toBe(true),
  );
  await view.unmount();
  client.clear();
});

test("shared media gallery renders inside safe area and closes cleanly on back", async () => {
  api.mockResolvedValue([]);
  const client = new QueryClient();
  const metrics = {
    frame: { x: 0, y: 0, width: 390, height: 844 },
    insets: { top: 47, bottom: 34, left: 0, right: 0 },
  };
  const view = await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <QueryClientProvider client={client}>
        <ChatRoom owner={5} peer={7} name="Nguyễn Thị Hoa" onBack={jest.fn()} />
      </QueryClientProvider>
    </SafeAreaProvider>,
  );

  await fireEvent.press(
    view.getByRole("button", { name: "Phương tiện đã gửi" }),
  );
  expect(view.getByText(/Phương tiện đã gửi \(0\)/)).toBeTruthy();

  await fireEvent.press(view.getByRole("button", { name: "Quay lại" }));
  await waitFor(() =>
    expect(view.queryByText(/Phương tiện đã gửi \(0\)/)).toBeNull(),
  );
  await view.unmount();
  client.clear();
});
