import { z } from "zod";
import { requestData, apiResponse } from "./client";
import { consumeEventStream } from "./sse";

const conversationSchema = z.object({ id: z.number(), title: z.string() });
export const messageSchema = z.object({
  id: z.number(),
  sender: z.enum(["USER", "AI", "ASSISTANT", "SYSTEM"]),
  content: z.string(),
  createdAt: z.string(),
  messageType: z.string().nullish(),
  imageBase64: z.string().nullish(),
  imageMimeType: z.string().nullish(),
});
export type ChatMessage = z.infer<typeof messageSchema>;

export const conversationApi = {
  active: (signal?: AbortSignal) =>
    requestData("/api/conversations/active", conversationSchema, { signal }),
  messages: (id: number, signal?: AbortSignal) =>
    requestData(`/api/conversations/${id}/messages`, z.array(messageSchema), {
      signal,
    }),
  send: (id: number, content: string, requestId: string) =>
    requestData(`/api/conversations/${id}/messages`, messageSchema, {
      method: "POST",
      body: JSON.stringify({ content, requestId }),
    }),
  sendMedicineImage: (
    id: number,
    payload: { imageBase64: string; mimeType: string; content: string },
  ) =>
    requestData(`/api/conversations/${id}/medicine-image`, messageSchema, {
      method: "POST",
      timeoutMs: 65_000,
      body: JSON.stringify(payload),
    }),
  stream: async (
    id: number,
    content: string,
    requestId: string,
    onDelta: (text: string) => void,
    signal: AbortSignal,
  ) =>
    consumeEventStream(
      await apiResponse(`/api/conversations/${id}/messages/stream`, {
        method: "POST",
        headers: { Accept: "text/event-stream" },
        body: JSON.stringify({ content, requestId }),
        signal,
      }),
      messageSchema,
      onDelta,
      signal,
    ),
};
