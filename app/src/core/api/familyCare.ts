import { z } from "zod";
import { requestData } from "./client";

const clip = z.object({ id: z.number(), sender: z.number(), sent: z.string() });
const position = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  shared: z.string(),
});
const report = z.object({
  fromDate: z.string(),
  toDate: z.string(),
  days: z.number(),
  flags: z.number(),
  priorDays: z.number(),
  medicationTrend: z.enum(["CHANGE", "SPARSE", "STEADY"]),
  skipDays: z.number(),
  confirmedDays: z.number(),
  priorSkipDays: z.number(),
  priorConfirmedDays: z.number(),
  priorFlags: z.number(),
  taken: z.number(),
  due: z.number(),
  trend: z.enum(["CHANGE", "SPARSE", "STEADY"]),
});
export function familyCare(sessionOwner: number) {
  const read = { sessionOwner };
  const post = (body: object) => ({
    sessionOwner,
    method: "POST",
    body: JSON.stringify(body),
    timeoutMs: 30000,
  });
  return {
    history: (peer: number) =>
      requestData("/api/care/voice/" + peer, z.array(clip), read),
    listen: (peer: number, id: number) =>
      requestData("/api/care/voice/" + peer + "/" + id, z.string(), read),
    send: (peer: number, clientId: string, audio: string) =>
      requestData(
        "/api/care/voice/" + peer,
        z.literal(true),
        post({ clientId, audio }),
      ),
    report: (peer: number) =>
      requestData("/api/care/report/" + peer, report, read),
    position: (id: number) =>
      requestData("/api/care/position/" + id, z.array(position), read),
    share: (id: string, latitude: number, longitude: number) =>
      requestData(
        "/api/care/position/" + id,
        z.literal(true),
        post({ latitude, longitude }),
      ),
  };
}
