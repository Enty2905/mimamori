import { z } from "zod";
import { requestData } from "./client";
import { familyCare } from "./familyCare";

const contact = z
  .object({
    kind: z.enum(["FAMILY", "FRIEND"]),
    handle: z.string(),
    name: z.string().nullable(),
    preview: z.string().nullable(),
    lastSent: z.string().nullable(),
  })
  .refine((c) =>
    c.kind === "FAMILY"
      ? /^[1-9]\d*$/.test(c.handle) && Number.isSafeInteger(Number(c.handle))
      : z.string().uuid().safeParse(c.handle).success,
  );
export type Contact = z.infer<typeof contact>;
const message = z.object({
  id: z.number(),
  mine: z.boolean(),
  text: z.string().nullable(),
  sent: z.string(),
});

export function loadInbox(sessionOwner: number, signal: AbortSignal) {
  return requestData("/api/inbox", z.array(contact), { sessionOwner, signal });
}

export function chatChannel(sessionOwner: number, peer: number | string) {
  if (typeof peer === "number") {
    const api = familyCare(sessionOwner);
    return {
      key: ["familyChat", sessionOwner, peer],
      list: async () =>
        (await api.messages(peer)).map((m) => ({
          ...m,
          mine: m.sender === sessionOwner,
        })),
      sendText: (clientId: string, text: string) =>
        api.sendText(peer, clientId, text),
      sendAudio: (clientId: string, audio: string) =>
        api.send(peer, clientId, audio),
      listen: (id: number) => api.listen(peer, id),
    };
  }
  const base = "/api/inbox/friends/" + z.string().uuid().parse(peer);
  const post = (suffix: string, payload: object) =>
    requestData(base + suffix, z.literal(true), {
      method: "POST",
      sessionOwner,
      body: JSON.stringify(payload),
      timeoutMs: 30000,
    });
  return {
    key: ["friendChat", sessionOwner, peer],
    list: async () =>
      (await requestData(base, z.array(message), { sessionOwner })).map(
        (m) => ({
          ...m,
          uid: String(m.id),
          kind: m.text === null ? "VOICE" : "TEXT",
        }),
      ),
    sendText: (clientId: string, text: string) =>
      post("/text", { clientId, text }),
    sendAudio: (clientId: string, audio: string) =>
      post("/voice", { clientId, audio }),
    listen: (id: number) =>
      requestData(base + "/voice/" + id, z.string(), { sessionOwner }),
  };
}
