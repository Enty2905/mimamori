import { z } from "zod";
import { requestData } from "./client";

const base = "/api/video-calls";
const peerSchema = z.union([
  z.string().uuid(),
  z.string().regex(/^[1-9]\d*$/),
]);
const invite = z.object({
  id: z.string().uuid(),
  peer: peerSchema,
  peerName: z.string().nullish(),
});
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
    invite: (peer: string | number) => {
      const target =
        typeof peer === "number"
          ? String(z.number().int().positive().parse(peer))
          : peerSchema.parse(peer);
      return requestData(base + "/" + target, invite, {
        ...options,
        method: "POST",
      });
    },
    step: (id: string, action: Action, sdp?: string) =>
      requestData(base + "/" + id + "/" + action, state, {
        ...options,
        method: "POST",
        body: JSON.stringify({ sdp }),
      }),
  };
}
