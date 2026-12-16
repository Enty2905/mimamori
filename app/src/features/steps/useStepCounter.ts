import { useEffect } from "react";
import { AppState, Platform } from "react-native";
import { isRunningInExpoGo, requireOptionalNativeModule } from "expo";
import { useTranslation } from "react-i18next";
import Storage from "../../core/storage/kvStore";
import { create } from "zustand";
import { useAuthStore } from "../../core/auth/useAuthStore";

type Days = Record<string, number>;
type NativeSteps = {
  select(owner: number, language: string): Promise<void>;
  snapshot(owner: number): Promise<{ days: Days; running: boolean }>;
};
type State = {
  owner: number | null;
  days: Days;
  today: string;
  status:
    | "loading"
    | "stepsCounting"
    | "stepsError"
    | "stepsUnavailable"
    | "stepsExpoGo"
    | "stepsDenied"
    | "stepsBlocked";
  retry: () => void;
};
export function dayKey(date: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
  ].join("-");
}

const empty: State = {
  owner: null,
  days: {},
  today: dayKey(new Date()),
  status: "loading",
  retry: () => {},
};
const useWalkingStore = create<State>(() => empty);
export function useStepCounter() {
  const owner = useAuthStore((s) => s.userId);
  const state = useWalkingStore();
  const current = state.owner === owner ? state : empty;
  return { ...current, steps: current.days[current.today] ?? 0 };
}

// Core Motion can return past activity while the app was closed. Limit queries
// to the current account's tracking window and keep completed days locally.
async function appleDays(
  owner: number,
  sensor: typeof import("expo-sensors").Pedometer,
  initial: boolean,
) {
  const key = "walk.days." + owner;
  const days: Days = JSON.parse(Storage.getItemSync(key) ?? "{}");
  const now = new Date();
  const start = Number(Storage.getItemSync("walk.since") ?? now.getTime());
  if (Storage.getItemSync("walk.owner") !== String(owner)) {
    Storage.setItemSync("walk.owner", String(owner));
    Storage.setItemSync("walk.since", String(now.getTime()));
    Storage.setItemSync("walk.offset", String(days[dayKey(now)] ?? 0));
    return days;
  }
  for (let i = initial ? 6 : 1; i >= 0; i--) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const end =
      i === 0
        ? now
        : new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);
    if (end.getTime() <= start) continue;
    const from = new Date(Math.max(start, day.getTime()));
    const offset =
      from.getTime() === start
        ? Number(Storage.getItemSync("walk.offset") ?? 0)
        : 0;
    const { steps } = await sensor.getStepCountAsync(from, end);
    days[dayKey(day)] = Math.max(days[dayKey(day)] ?? 0, offset + steps);
  }
  Storage.setItemSync(key, JSON.stringify(days));
  return days;
}

export function StepRuntime() {
  const owner = useAuthStore((s) => (s.role === "ELDERLY" ? s.userId : null));
  const { i18n } = useTranslation();
  const language = i18n.resolvedLanguage ?? "vi";
  useEffect(() => {
    const android = Platform.OS === "android";
    const native = android
      ? requireOptionalNativeModule<NativeSteps>("MimamoriSteps")
      : null;
    if (!owner) {
      useWalkingStore.setState(empty);
      if (Platform.OS === "ios") Storage.removeItemSync("walk.owner");
      void native?.select(0, language).catch(() => {});
      return;
    }
    let live = true;
    let active =
      AppState.currentState === "active" || AppState.currentState === null;
    let busy = false;
    let enabled = false;
    let initial = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const valid = () => live && useAuthStore.getState().userId === owner;
    const update = (patch: Partial<State>) => {
      if (valid()) useWalkingStore.setState(patch);
    };
    const schedule = (ms: number) => {
      clearTimeout(timer);
      if (valid() && active) timer = setTimeout(() => void sync(), ms);
    };
    async function sync(ask = false) {
      if (!owner || !valid() || !active || busy) return;
      busy = true;
      let delay = 0;
      try {
        if (Platform.OS === "web") {
          update({ status: "stepsUnavailable" });
          return;
        }
        if (android && !native) {
          update({
            status: isRunningInExpoGo() ? "stepsExpoGo" : "stepsUnavailable",
          });
          return;
        }
        const { Pedometer } =
          // eslint-disable-next-line @typescript-eslint/no-require-imports
          require("expo-sensors") as typeof import("expo-sensors");
        if (!enabled) {
          update({ status: "loading" });
          if (native)
            update({
              days: (await native.snapshot(owner)).days,
              today: dayKey(new Date()),
            });
          if (!valid()) return;
          if (!(await Pedometer.isAvailableAsync())) {
            update({ status: "stepsUnavailable" });
            return;
          }
          let permission = await Pedometer.getPermissionsAsync();
          if (!valid()) return;
          if (
            !permission.granted &&
            permission.canAskAgain &&
            (ask || (permission.status === "undetermined" && !Storage.getItemSync("walk.prompted")))
          ) {
            Storage.setItemSync("walk.prompted","yes");
            permission = await Pedometer.requestPermissionsAsync();
          }
          if (!valid()) return;
          if (!permission.granted) {
            update({
              status: permission.canAskAgain ? "stepsDenied" : "stepsBlocked",
            });
            return;
          }
          if (!active) return;
          await native?.select(owner, language);
          if (!valid()) return;
          enabled = true;
          if (native) {
            delay = 650;
            return;
          }
        }
        const snapshot = native
          ? await native.snapshot(owner)
          : { days: await appleDays(owner, Pedometer, initial), running: true };
        initial = false;
        update({
          days: snapshot.days,
          today: dayKey(new Date()),
          status: snapshot.running ? "stepsCounting" : "stepsError",
        });
        if (snapshot.running) delay = android ? 2000 : 10000;
        else enabled = false;
      } catch {
        enabled = false;
        update({ status: "stepsError" });
      } finally {
        busy = false;
        if (delay) schedule(delay);
      }
    }
    useWalkingStore.setState({
      ...empty,
      owner,
      today: dayKey(new Date()),
      retry: () => void sync(true),
    });
    const sub = AppState.addEventListener("change", (state) => {
      active = state === "active";
      clearTimeout(timer);
      if (active) {
        enabled = false;
        initial = true;
        schedule(300);
      }
    });
    void sync();
    return () => {
      live = false;
      clearTimeout(timer);
      sub.remove();
    };
  }, [owner, language]);
  return null;
}
