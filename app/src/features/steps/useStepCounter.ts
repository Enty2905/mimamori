import { isRunningInExpoGo } from "expo";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Platform } from "react-native";

type Status = "idle" | "starting" | "counting" | "paused" | "unavailable"
  | "expo-go" | "permission-denied" | "permission-blocked" | "error";

export function useStepCounter(focused: boolean) {
  const [status, setStatus] = useState<Status>("idle");
  const [steps, setSteps] = useState(0);
  const total = useRef(0);
  const attempt = useRef<symbol | null>(null);
  const pendingStart = useRef<(() => void) | null>(null);
  const subscription = useRef<{ remove: () => void } | null>(null);

  const release = useCallback(() => {
    attempt.current = null;
    pendingStart.current = null;
    const current = subscription.current;
    subscription.current = null;
    current?.remove();
  }, []);

  const pause = useCallback(() => {
    release();
    setStatus(previous => previous === "counting" || previous === "starting" ? "paused" : previous);
  }, [release]);

  useEffect(() => {
    if (!focused) pause();
  }, [focused, pause]);

  useEffect(() => {
    const state = AppState.addEventListener("change", next => {
      if (next === "active") pendingStart.current?.();
      else if (subscription.current) pause();
    });
    return () => {
      state.remove();
      release();
    };
  }, [pause, release]);

  async function start() {
    if (!focused || attempt.current) return;
    const platform = Platform.OS;
    if (platform === "android" && isRunningInExpoGo()) {
      setStatus("expo-go");
      return;
    }
    if (platform !== "android" && platform !== "ios") {
      setStatus("unavailable");
      return;
    }

    const token = Symbol();
    attempt.current = token;
    setStatus("starting");
    const isCurrent = () => attempt.current === token;
    const fail = (reason: Status) => {
      if (isCurrent()) {
        release();
        setStatus(reason);
      }
    };

    try {
      // Load the native module only when a supported build starts counting.
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { Pedometer } = require("expo-sensors") as typeof import("expo-sensors");
      const available = await Pedometer.isAvailableAsync();
      if (!isCurrent()) return;
      if (!available) return fail("unavailable");

      let permission = await Pedometer.getPermissionsAsync();
      if (!isCurrent()) return;
      if (!permission.granted && permission.canAskAgain) {
        permission = await Pedometer.requestPermissionsAsync();
      }
      if (!isCurrent()) return;
      if (!permission.granted) return fail(permission.canAskAgain ? "permission-denied" : "permission-blocked");
      const base = total.current;
      // Android's Expo step counter emits 1 for its initial hardware reading.
      const offset = platform === "android" ? 1 : 0;
      const observe = () => {
        pendingStart.current = null;
        if (!isCurrent()) return;
        try {
          subscription.current = Pedometer.watchStepCount(({ steps: reading }) => {
            if (!isCurrent() || !Number.isSafeInteger(reading) || reading < 0) return;
            const next = base + Math.max(0, reading - offset);
            if (next <= total.current) return;
            total.current = next;
            setSteps(next);
          });
          setStatus("counting");
        } catch {
          fail("error");
        }
      };
      // The OS can resolve a permission prompt before returning the app to the foreground.
      if (AppState.currentState === "background" || AppState.currentState === "inactive") {
        pendingStart.current = observe;
      } else {
        observe();
      }
    } catch {
      fail("error");
    }
  }

  function reset() {
    if (attempt.current) return;
    total.current = 0;
    setSteps(0);
    setStatus("idle");
  }

  return { status, steps, start, pause, reset };
}
