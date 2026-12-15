import { render, fireEvent } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Report, FamilyPanel } from "./FamilyPanel";
import { useAuthStore } from "../../core/auth/useAuthStore";
import { careApi } from "../../core/api/careApi";
import "../../core/localization/i18n";

const mockSend = jest.fn(async () => true);
const mockSendText = jest.fn(async () => true);
let mockMessages: Array<{ uid: string; kind: "TEXT" | "VOICE"; id: number; sender: number; text: string | null; sent: string }> = [];
jest.mock("../../core/api/familyCare", () => ({
  familyCare: () => ({
    report: async () => ({
      fromDate: "2026-11-01",
      toDate: "2026-11-07",
      days: 5,
      flags: 4,
      priorDays: 21,
      priorFlags: 0,
      taken: 6,
      due: 7,
      trend: "CHANGE",
      medicationTrend: "CHANGE",
      skipDays: 3,
      confirmedDays: 6,
      priorConfirmedDays: 20,
      priorSkipDays: 0,
    }),
    history: async () => [],
    messages: async () => mockMessages,
    send: mockSend,
    sendText: mockSendText,
  }),
}));
jest.mock("../../core/api/careApi", () => ({
  careApi: { family: jest.fn(), alerts: jest.fn(async () => []) },
}));
jest.mock("expo-audio", () => ({
  requestRecordingPermissionsAsync: async () => ({ granted: true }),
  RecordingPresets: { HIGH_QUALITY: {} },
  setAudioModeAsync: async () => {},
  AudioModule: {
    AudioRecorder: class {
      uri = "file:///sample.m4a";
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
  File: class {
    async base64() {
      return "sample";
    }
  },
}));

test("shows report evidence and change without inferring a diagnosis", async () => {
  const client = new QueryClient();
  const v = await render(
    <QueryClientProvider client={client}>
      <Report owner={1} peer={2} />
    </QueryClientProvider>,
  );
  expect(await v.findByText(/4\/5 lần điểm danh/)).toBeTruthy();
  expect(v.getByText(/3\/6 ngày/)).toBeTruthy();
  expect(v.getByText(/6\/7 cữ/)).toBeTruthy();
  expect(v.getByText(/không phải chẩn đoán/)).toBeTruthy();
  await v.unmount();
  client.clear();
});

test("shows accepted family only and sends a clip only after explicit confirmation", async () => {
  useAuthStore.setState({ userId: 1, role: "ELDERLY" });
  const client = new QueryClient();
  const member = {
    id: 2,
    username: "family",
    fullName: "An",
    email: "a@example.invalid",
    role: "CAREGIVER" as const,
  };
  jest.mocked(careApi.family).mockResolvedValue([
    { relationshipId: 2, status: "ACCEPTED", member },
    {
      relationshipId: 3,
      status: "PENDING",
      member: { ...member, id: 3, fullName: "Pending" },
    },
  ]);
  const v = await render(
    <QueryClientProvider client={client}>
      <FamilyPanel />
    </QueryClientProvider>,
  );
  await fireEvent.press(await v.findByText("Lời nhắn thoại · An"));
  expect(v.queryByText(/Pending/)).toBeNull();
  await fireEvent.press(await v.findByText("Ghi lời nhắn"));
  await fireEvent.press(await v.findByText("Dừng ghi"));
  expect(mockSend).not.toHaveBeenCalled();
  await fireEvent.press(await v.findByText("Gửi lời nhắn"));
  expect(await v.findByText("Đã gửi lời nhắn.")).toBeTruthy();
  expect(mockSend).toHaveBeenCalledWith(2, expect.any(String), "sample");
  await fireEvent.changeText(v.getByPlaceholderText("Nhắn tin cho người thân..."), "Mẹ ăn cơm chưa ạ?");
  await fireEvent.press(v.getByText("Gửi tin nhắn"));
  expect(await v.findByText("Đã gửi tin nhắn.")).toBeTruthy();
  expect(mockSendText).toHaveBeenCalledWith(2, expect.any(String), "Mẹ ăn cơm chưa ạ?");
  await v.unmount();
  client.clear();
});

test("one retry recovers family and alerts together after losing the server", async () => {
  useAuthStore.setState({ userId: 1, role: "ELDERLY" });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const family = jest.mocked(careApi.family);
  const alerts = jest.mocked(careApi.alerts);
  family
    .mockClear()
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValue([]);
  alerts
    .mockClear()
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValue([]);
  const v = await render(
    <QueryClientProvider client={client}>
      <FamilyPanel medication="cached" checkinFailed />
    </QueryClientProvider>,
  );
  expect(await v.findByText(/Đang hiển thị lịch thuốc đã lưu/)).toBeTruthy();
  await fireEvent.press(v.getByRole("button", { name: "Thử lại" }));
  expect(family).toHaveBeenCalledTimes(2);
  expect(alerts).toHaveBeenCalledTimes(2);
  await v.unmount();
  client.clear();
});
