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
    avatarUrl: z.string().nullish(),
    peerRole: z.string().nullish(),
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
  kind: z.enum(["TEXT", "VOICE", "IMAGE"]).nullish(),
  imageBase64: z.string().nullish(),
  imageMimeType: z.string().nullish(),
});

export type ChatMessage = {
  id: number;
  uid: string;
  mine: boolean;
  sender?: number;
  kind: "TEXT" | "VOICE" | "IMAGE";
  text: string | null;
  sent: string;
  imageBase64: string | null;
  imageMimeType: string | null;
};

export function loadInbox(sessionOwner: number, signal: AbortSignal) {
  return requestData("/api/inbox", z.array(contact), { sessionOwner, signal });
}

export function chatChannel(sessionOwner: number, peer: number | string): {
  key: (string | number)[];
  list: () => Promise<ChatMessage[]>;
  sendText: (clientId: string, text: string) => Promise<true>;
  sendAudio: (clientId: string, audio: string) => Promise<true>;
  sendImage: (
    clientId: string,
    imageBase64: string,
    mimeType: string,
    caption?: string,
  ) => Promise<true>;
  listen: (id: number) => Promise<string>;
} {
  if (typeof peer === "number") {
    const api = familyCare(sessionOwner);
    return {
      key: ["familyChat", sessionOwner, peer],
      list: async (): Promise<ChatMessage[]> =>
        (await api.messages(peer)).map((m) => ({
          ...m,
          mine: m.sender === sessionOwner,
          imageBase64: m.imageBase64 ?? null,
          imageMimeType: m.imageMimeType ?? null,
        })),
      sendText: (clientId: string, text: string) =>
        api.sendText(peer, clientId, text),
      sendAudio: (clientId: string, audio: string) =>
        api.send(peer, clientId, audio),
      sendImage: (
        clientId: string,
        imageBase64: string,
        mimeType: string,
        caption?: string,
      ) => api.sendImage(peer, clientId, imageBase64, mimeType, caption),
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
    list: async (): Promise<ChatMessage[]> =>
      (await requestData(base, z.array(message), { sessionOwner })).map(
        (m) => ({
          ...m,
          uid: String(m.id),
          kind: (m.kind ?? (m.text === null ? "VOICE" : "TEXT")) as
            | "TEXT"
            | "VOICE"
            | "IMAGE",
          imageBase64: m.imageBase64 ?? null,
          imageMimeType: m.imageMimeType ?? null,
        }),
      ),
    sendText: (clientId: string, text: string) =>
      post("/text", { clientId, text }),
    sendAudio: (clientId: string, audio: string) =>
      post("/voice", { clientId, audio }),
    sendImage: (
      clientId: string,
      imageBase64: string,
      mimeType: string,
      caption?: string,
    ) =>
      post("/image", {
        clientId,
        imageBase64,
        mimeType,
        caption: caption || null,
      }),
    listen: (id: number) =>
      requestData(base + "/voice/" + id, z.string(), { sessionOwner }),
  };
}
