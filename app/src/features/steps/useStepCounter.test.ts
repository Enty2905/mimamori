import { act, renderHook, waitFor } from "@testing-library/react-native";
import { isRunningInExpoGo, PermissionStatus, type PermissionResponse } from "expo";
import { Pedometer } from "expo-sensors";
import { AppState, Platform, type AppStateStatus } from "react-native";
import { useStepCounter } from "./useStepCounter";

jest.mock("expo", () => ({ ...jest.requireActual("expo"), isRunningInExpoGo: jest.fn() }));
jest.mock("expo-sensors", () => ({
  Pedometer: {
    isAvailableAsync: jest.fn(),
    getPermissionsAsync: jest.fn(),
    requestPermissionsAsync: jest.fn(),
    watchStepCount: jest.fn(),
  },
}));

const granted: PermissionResponse = {
  status: PermissionStatus.GRANTED, granted: true, canAskAgain: true, expires: "never",
};
const denied: PermissionResponse = { ...granted, granted: false, status: PermissionStatus.DENIED };
const sensor = jest.mocked(Pedometer);
let updateAppState: (state: AppStateStatus) => void;
const remove = jest.fn();
const originalAppState = AppState.currentState;

beforeEach(() => {
  jest.resetAllMocks();
  jest.replaceProperty(Platform, "OS", "android");
  AppState.currentState = "active";
  jest.spyOn(AppState, "addEventListener").mockImplementation((_event, listener) => {
    updateAppState = listener;
    return { remove: jest.fn() };
  });
  sensor.isAvailableAsync.mockResolvedValue(true);
  sensor.getPermissionsAsync.mockResolvedValue(granted);
  sensor.watchStepCount.mockReturnValue({ remove });
});

afterEach(() => {
  AppState.currentState = originalAppState;
  jest.restoreAllMocks();
});

test("counts real Android increments once per session and discards late updates after pause", async () => {
  const { result, unmount } = await renderHook(() => useStepCounter(true));
  expect(sensor.getPermissionsAsync).not.toHaveBeenCalled();
  await act(() => result.current.start());
  expect(result.current.status).toBe("counting");
  const onSteps = sensor.watchStepCount.mock.calls[0][0];
  await act(() => onSteps({ steps: 1 }));
  expect(result.current.steps).toBe(0);
  await act(() => {
    onSteps({ steps: 12 });
    onSteps({ steps: 12 });
    onSteps({ steps: 6 });
    onSteps({ steps: Infinity });
  });
  expect(result.current.steps).toBe(11);

  await act(() => result.current.pause());
  expect(remove).toHaveBeenCalledTimes(1);
  await act(() => onSteps({ steps: 99 }));
  expect(result.current.steps).toBe(11);
  await act(() => result.current.start());
  const resumed = sensor.watchStepCount.mock.calls[1][0];
  await act(() => resumed({ steps: 8 }));
  expect(result.current.steps).toBe(18);
  await act(() => updateAppState("background"));
  expect(result.current.status).toBe("paused");
  expect(remove).toHaveBeenCalledTimes(2);
  await act(() => result.current.reset());
  expect(result.current.steps).toBe(0);
  await unmount();
});

test("preserves the first reported iOS steps and releases the sensor on unmount", async () => {
  jest.replaceProperty(Platform, "OS", "ios");
  const { result, unmount } = await renderHook(() => useStepCounter(true));
  await act(() => result.current.start());
  await act(() => sensor.watchStepCount.mock.calls[0][0]({ steps: 4 }));
  expect(result.current.steps).toBe(4);
  await unmount();
  expect(remove).toHaveBeenCalledTimes(1);
});

test("reports denied and blocked permissions without starting the sensor", async () => {
  sensor.getPermissionsAsync.mockResolvedValue(denied);
  sensor.requestPermissionsAsync.mockResolvedValue(denied);
  const { result } = await renderHook(() => useStepCounter(true));
  await act(() => result.current.start());
  expect(result.current.status).toBe("permission-denied");
  sensor.getPermissionsAsync.mockResolvedValue({ ...denied, canAskAgain: false });
  await act(() => result.current.start());
  expect(result.current.status).toBe("permission-blocked");
  expect(sensor.requestPermissionsAsync).toHaveBeenCalledTimes(1);
  expect(sensor.watchStepCount).not.toHaveBeenCalled();
});

test("starts counting once the app becomes active after the system permission dialog", async () => {
  sensor.getPermissionsAsync.mockResolvedValue(denied);
  sensor.requestPermissionsAsync.mockImplementation(async () => {
    AppState.currentState = "inactive";
    updateAppState("inactive");
    return granted;
  });
  const { result } = await renderHook(() => useStepCounter(true));
  await act(() => result.current.start());
  expect(sensor.watchStepCount).not.toHaveBeenCalled();
  await act(() => updateAppState("active"));
  expect(result.current.status).toBe("counting");
  expect(sensor.watchStepCount).toHaveBeenCalledTimes(1);
});

test("distinguishes unsupported Android hardware from Expo Go", async () => {
  sensor.isAvailableAsync.mockResolvedValue(false);
  const { result } = await renderHook(() => useStepCounter(true));
  await act(() => result.current.start());
  expect(result.current.status).toBe("unavailable");
  jest.mocked(isRunningInExpoGo).mockReturnValue(true);
  await act(() => result.current.start());
  expect(result.current.status).toBe("expo-go");
  expect(sensor.getPermissionsAsync).not.toHaveBeenCalled();
});

test("a permission result arriving after leaving the screen cannot start tracking", async () => {
  let grantPermission!: (value: PermissionResponse) => void;
  sensor.getPermissionsAsync.mockResolvedValue(denied);
  sensor.requestPermissionsAsync.mockReturnValue(new Promise(resolve => { grantPermission = resolve; }));
  const { result, rerender } = await renderHook((focused: boolean) => useStepCounter(focused), { initialProps: true });
  let pending!: Promise<void>;
  await act(() => { pending = result.current.start(); });
  await waitFor(() => expect(sensor.requestPermissionsAsync).toHaveBeenCalledTimes(1));
  await rerender(false);
  await act(async () => {
    grantPermission(granted);
    await pending;
  });
  expect(sensor.watchStepCount).not.toHaveBeenCalled();
  expect(result.current.status).toBe("paused");
});
