import { z } from "zod";
import { requestData } from "./client";

const base = "/api/video-calls";
const invite = z.object({ id: z.string().uuid(), peer: z.string().uuid() });
const state = z.object({
  stage: z.enum([
    "RINGING",
    "ACCEPTED",
    "OFFER",
    "ANSWER",
    "CONNECTED",
    "ENDED",
  ]),
  sdp: z.string().nullish(),
  stun: z.string().nullish(),
});
export type Action =
  "POLL" | "ACCEPT" | "OFFER" | "ANSWER" | "CONNECTED" | "END";
export function videoApi(sessionOwner: number) {
  const options = { sessionOwner, timeoutMs: 6000 };
  return {
    incoming: (signal: AbortSignal) =>
      requestData(base + "/incoming", z.array(invite), { ...options, signal }),
    invite: (peer: string) =>
      requestData(base + "/" + z.string().uuid().parse(peer), invite, {
        ...options,
        method: "POST",
      }),
    step: (id: string, action: Action, sdp?: string) =>
      requestData(base + "/" + id + "/" + action, state, {
        ...options,
        method: "POST",
        body: JSON.stringify({ sdp }),
      }),
  };
}
