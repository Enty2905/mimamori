import {createElement,Fragment} from "react";
import { act, renderHook } from "@testing-library/react-native";
import { PermissionStatus, type PermissionResponse } from "expo";
import { Pedometer } from "expo-sensors";
import { AppState, Platform, type AppStateStatus } from "react-native";
import { useAuthStore } from "../../core/auth/useAuthStore";
import "../../core/localization/i18n";
import { StepRuntime, dayKey, useStepCounter } from "./useStepCounter";

const mockSelect = jest.fn(async (_owner: number, _language: string) => {});
const mockSnapshot = jest.fn(async () => ({
  running: true,
  days: { "2026-12-15": 88, "2026-12-14": 203 },
}));
jest.mock("expo", () => ({
  ...jest.requireActual("expo"),
  requireOptionalNativeModule: (name: string) =>
    name === "MimamoriSteps"
      ? { select: mockSelect, snapshot: mockSnapshot }
      : null,
}));
jest.mock("expo-sensors", () => ({
  Pedometer: {
    isAvailableAsync: jest.fn(),
    getPermissionsAsync: jest.fn(),
    requestPermissionsAsync: jest.fn(),
    getStepCountAsync: jest.fn(),
  },
}));
const granted: PermissionResponse = {
  granted: true,
  status: PermissionStatus.GRANTED,
  canAskAgain: true,
  expires: "never",
};
const denied = { ...granted, granted: false, status: PermissionStatus.DENIED };
const sensor = jest.mocked(Pedometer);
const initial = AppState.currentState;
let change: (s: AppStateStatus) => void;
const mount = () =>
  renderHook(useStepCounter, {
    wrapper: ({children}) => createElement(Fragment,null,createElement(StepRuntime),children)
  });
beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 11, 15, 23, 59, 58) });
  jest.clearAllMocks();
  jest.replaceProperty(Platform, "OS", "android");
  AppState.currentState = "active";
  jest
    .spyOn(AppState, "addEventListener")
    .mockImplementation((_e, listener) => {
      change = listener;
      return { remove: jest.fn() };
    });
  useAuthStore.setState({ userId: 15, role: "ELDERLY", ready: true });
  sensor.isAvailableAsync.mockResolvedValue(true);
  sensor.getPermissionsAsync.mockResolvedValue(granted);
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  AppState.currentState = initial;
});
const tick = (ms: number) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });

test("starts with the session and keeps the service active while the phone sleeps", async () => {
  const { result, unmount } = await mount();
  await tick(800);
  expect(mockSelect).toHaveBeenCalledWith(15, expect.any(String));
  expect(result.current.steps).toBe(88);
  expect(result.current.days["2026-12-14"]).toBe(203);
  await act(() => change("background"));
  const n = mockSnapshot.mock.calls.length;
  await tick(4000);
  expect(mockSnapshot).toHaveBeenCalledTimes(n);
  expect(mockSelect).toHaveBeenCalledTimes(1);
  await act(() => change("active"));
  await tick(1200);
  expect(result.current.steps).toBe(0);
  expect(result.current.days["2026-12-15"]).toBe(88);
  await unmount();
});

test("asks once on first use, waits for permission and never starts after logout", async () => {
  sensor.getPermissionsAsync.mockResolvedValue({
    ...denied,
    status: PermissionStatus.UNDETERMINED,
  });
  let allow!: (p: PermissionResponse) => void;
  sensor.requestPermissionsAsync.mockReturnValue(
    new Promise((resolve) => {
      allow = resolve;
    }),
  );
  const { result, unmount } = await mount();
  expect(sensor.requestPermissionsAsync).toHaveBeenCalledTimes(1);
  await act(() => {
    useAuthStore.setState({ userId: null, role: null });
  });
  await act(() => allow(granted));
  expect(mockSelect.mock.calls.map((call) => call[0])).toEqual([0]);
  expect(result.current.steps).toBe(0);
  await unmount();
});

test("blocked permission preserves saved history without starting the sensor", async () => {
  sensor.getPermissionsAsync.mockResolvedValue({
    ...denied,
    canAskAgain: false,
  });
  const { result, unmount } = await mount();
  expect(result.current.status).toBe("stepsBlocked");
  expect(result.current.steps).toBe(88);
  expect(mockSelect).not.toHaveBeenCalled();
  await unmount();
});

test("caregiver session stops counting and cannot see previous totals", async () => {
  const { result, unmount } = await mount();
  await act(() => {
    useAuthStore.setState({ userId: 21, role: "CAREGIVER" });
  });
  expect(mockSelect).toHaveBeenLastCalledWith(0, expect.any(String));
  expect(result.current.days).toEqual({});
  await unmount();
});

test("missing hardware does not prompt", async () => {
  sensor.isAvailableAsync.mockResolvedValue(false);
  const { result, unmount } = await mount();
  expect(result.current.status).toBe("stepsUnavailable");
  expect(sensor.requestPermissionsAsync).not.toHaveBeenCalled();
  await unmount();
});

test("iOS reloads activity from Core Motion without adding the same sample twice", async () => {
  jest.replaceProperty(Platform, "OS", "ios");
  jest.setSystemTime(new Date(2026, 11, 15, 10));
  sensor.getStepCountAsync.mockResolvedValue({ steps: 43 });
  const { result, unmount } = await mount();
  await tick(21000);
  expect(result.current.steps).toBe(43);
  expect(mockSelect).not.toHaveBeenCalled();
  await unmount();
});

test("calendar dates use local midnight", () => {
  expect(dayKey(new Date(2026, 0, 1, 0, 1))).toBe("2026-01-01");
});
