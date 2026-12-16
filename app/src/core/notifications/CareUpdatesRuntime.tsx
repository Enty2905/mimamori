import { useEffect } from "react";
import { AppState } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { listenForCareUpdates } from "../api/careUpdates";
import { useAuthStore } from "../auth/useAuthStore";

import { create } from "zustand";
export const useConnection = create<{ connected: number | null }>(() => ({
  connected: null,
}));
export const careKeys = [
  "inbox",
  "voice",
  "familyChat",
  "report",
  "position",
  "family",
  "overview",
  "alerts",
  "doses",
  "checkin",
  "medications",
];

export function CareUpdatesRuntime() {
  const owner = useAuthStore((state) => state.userId);
  const cache = useQueryClient();
  useEffect(() => {
    if (owner === null) return;
    let connection: AbortController | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let queued: ReturnType<typeof setTimeout> | undefined;
    let fallbackPoll: ReturnType<typeof setInterval> | undefined;
    let retryDelay = 800;

    const refresh = () => {
      if (queued !== undefined) return;
      queued = setTimeout(() => {
        queued = undefined;
        if (useAuthStore.getState().userId !== owner) return;
        for (const key of careKeys)
          void cache.invalidateQueries({ queryKey: [key, owner] });
      }, 100);
    };

    const startFallbackPoll = () => {
      if (fallbackPoll !== undefined) return;
      fallbackPoll = setInterval(() => {
        if (useAuthStore.getState().userId !== owner) return;
        if (useConnection.getState().connected === owner) return;
        for (const key of careKeys)
          void cache.invalidateQueries({ queryKey: [key, owner] });
      }, 3500);
    };

    const stopFallbackPoll = () => {
      if (fallbackPoll !== undefined) {
        clearInterval(fallbackPoll);
        fallbackPoll = undefined;
      }
    };

    const stop = () => {
      useConnection.setState({ connected: null });
      connection?.abort();
      connection = undefined;
      clearTimeout(retry);
      clearTimeout(queued);
      queued = undefined;
      stopFallbackPoll();
    };

    const connect = () => {
      if (connection || useAuthStore.getState().userId !== owner) return;
      const current = new AbortController();
      connection = current;
      void listenForCareUpdates(owner, current.signal, () => {
        useConnection.setState({ connected: owner });
        retryDelay = 800;
        refresh();
      })
        .catch(() => {
          if (!current.signal.aborted) {
            if (fallbackPoll === undefined) refresh();
            startFallbackPoll();
          }
        })
        .finally(() => {
          if (current.signal.aborted) return;
          useConnection.setState({ connected: null });
          connection = undefined;
          startFallbackPoll();
          retry = setTimeout(connect, retryDelay);
          retryDelay = Math.min(Math.round(retryDelay * 1.5), 15_000);
        });
    };

    const appState = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        refresh();
        connect();
      } else stop();
    });
    if (AppState.currentState === "active" || AppState.currentState === null)
      connect();
    return () => {
      stop();
      appState.remove();
    };
  }, [owner, cache]);
  return null;
}
