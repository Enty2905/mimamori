import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Alert } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { useAuthStore } from "../../core/auth/useAuthStore";
import { HeartRateScreen } from "./HeartRateScreen";
import { heartRateForm } from "./model";
import { addHeartRate, readHeartRatePage, removeHeartRate } from "./storage";

// Use SQLite itself so the test covers the real queries and account filters.
jest.mock("expo-sqlite", () => {
  const { DatabaseSync } = jest.requireActual<typeof import("node:sqlite")>("node:sqlite");
  return {
    openDatabaseAsync: async () => {
      const db = new DatabaseSync(":memory:");
      return {
        execAsync: async (sql: string) => db.exec(sql),
        runAsync: async (sql: string, ...params: (string | number | null)[]) => db.prepare(sql).run(...params),
        getAllAsync: async (sql: string, ...params: (string | number | null)[]) => db.prepare(sql).all(...params),
        closeAsync: async () => db.close(),
      };
    },
  };
});

const metrics = {
  frame: { x: 0, y: 0, width: 360, height: 780 },
  insets: { top: 24, bottom: 24, left: 0, right: 0 },
};

afterEach(() => {
  onlineManager.setOnline(true);
  useAuthStore.setState({ userId: null, role: null, ready: true });
  jest.restoreAllMocks();
});

test("validates and saves a manual record offline, reopens it and deletes only after confirmation", async () => {
  const client = new QueryClient({ defaultOptions: {
    queries: { retry: false, gcTime: Infinity },
    mutations: { gcTime: Infinity },
  } });
  onlineManager.setOnline(false);
  useAuthStore.setState({ userId: 701, role: "ELDERLY", ready: true });
  const mount = () => render(
    <SafeAreaProvider initialMetrics={metrics}>
      <QueryClientProvider client={client}><HeartRateScreen owner={701} /></QueryClientProvider>
    </SafeAreaProvider>,
  );
  const first = await mount();
  await first.findByText("Chưa có số đo đã lưu.");
  await fireEvent.press(first.getByRole("button", { name: "Lưu số đo" }));
  expect(await first.findByText("Chọn thiết bị đã dùng để đo.")).toBeTruthy();
  expect(first.getByText("Nhập số nhịp tim bằng số nguyên từ 1 đến 999.")).toBeTruthy();
  await fireEvent.changeText(first.getByLabelText("Nhịp tim (nhịp/phút)"), "７２");
  await fireEvent.press(first.getByRole("radio", { name: "Điện thoại" }));
  await fireEvent.press(first.getByRole("button", { name: "Lưu số đo" }));
  expect(await first.findByText("Đã lưu số đo trên thiết bị này.")).toBeTruthy();
  expect(await first.findByText("72 nhịp/phút")).toBeTruthy();
  await first.unmount();
  client.clear();

  const dialog = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  const second = await mount();
  expect(await second.findByText("72 nhịp/phút")).toBeTruthy();
  await fireEvent.press(second.getByRole("button", { name: /^Xóa số đo 72/ }));
  const actions = dialog.mock.calls[0][2];
  expect(actions?.some(action => action.style === "cancel")).toBe(true);
  expect((await readHeartRatePage(701, null)).records).toHaveLength(1);
  await act(() => actions?.find(action => action.style === "destructive")?.onPress?.());
  expect(await second.findByText("Đã xóa số đo.")).toBeTruthy();
  await waitFor(() => expect(second.queryByText("72 nhịp/phút")).toBeNull());
  await second.unmount();
  client.clear();
});

test("paginates newest entries and scopes reads and deletes to the owner", async () => {
  await addHeartRate(703, { bpm: 99, source: "OTHER" });
  for (let bpm = 60; bpm <= 80; bpm++) await addHeartRate(702, { bpm, source: "MONITOR" });
  const recent = await readHeartRatePage(702, null);
  expect(recent.records.map(record => record.bpm)).toEqual(Array.from({ length: 20 }, (_, index) => 80 - index));
  const earlier = await readHeartRatePage(702, recent.nextPage ?? null);
  expect(earlier.records.map(record => record.bpm)).toEqual([60]);
  expect(earlier.nextPage).toBeUndefined();
  expect(new Date(recent.records[0].recordedAt).toISOString()).toBe(recent.records[0].recordedAt);
  await removeHeartRate(703, recent.records[0].id);
  expect((await readHeartRatePage(702, null)).records[0].bpm).toBe(80);
  expect((await readHeartRatePage(703, null)).records.map(record => record.bpm)).toEqual([99]);
});

test.each(["0", "-1", "72.4", "1e2", "1000"])("rejects malformed BPM %s", bpm => {
  expect(heartRateForm.safeParse({ bpm, source: "MONITOR" }).success).toBe(false);
});
