import { create } from "zustand";
export type Call = { owner: number; peer: string; incomingId?: string };
export const useCall = create<{ current: Call | null }>(() => ({
  current: null,
}));
export function openCall(current: Call) {
  if (!useCall.getState().current) useCall.setState({ current });
}
