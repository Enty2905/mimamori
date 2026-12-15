import { z } from "zod";
import * as location from "expo-location";
import { requestData } from "../../../core/api/client";

export const hobbies = ["WALK", "GARDEN", "MUSIC"] as const;
const hobby = z.enum(hobbies);
const person = z.object({
  handle: z.string().uuid(),
  hobby,
  status: z.enum(["CLOSE", "NEAR", "SENT", "RECEIVED", "FRIEND", "BLOCKED"]),
  greeted: z.boolean(),
  sent: z.boolean(),
});
const circle = z.object({
  handle: z.string(),
  hobby,
  secondsLeft: z.number().int().nonnegative(),
  people: z.array(person),
});
export type Person = z.infer<typeof person>;
export type Hobby = Person["hobby"];
export type Action =
  | "INVITE"
  | "ACCEPT"
  | "DECLINE"
  | "CANCEL"
  | "REMOVE"
  | "BLOCK"
  | "UNBLOCK"
  | "HELLO";
export type Change =
  | { action: "SHOW"; hobby: Hobby }
  | { action: "HIDE" }
  | { action: Action; handle: string };

export function loadCircle(sessionOwner: number, signal: AbortSignal) {
  return requestData("/api/friends", circle, { sessionOwner, signal });
}

export class LocationUnavailable extends Error {}

async function readArea() {
  if (!(await location.requestForegroundPermissionsAsync()).granted)
    throw new LocationUnavailable();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const { coords } = await Promise.race([
      location.getCurrentPositionAsync({
        accuracy: location.Accuracy.Balanced,
      }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new LocationUnavailable()), 15000);
      }),
    ]);
    if (coords.accuracy != null && coords.accuracy > 5000)
      throw new LocationUnavailable();
    return {
      latCell: Math.round(coords.latitude * 100),
      lonCell: Math.round(coords.longitude * 100),
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function updateCircle(
  sessionOwner: number,
  change: Change,
  signal: AbortSignal,
) {
  const options = { sessionOwner, signal };
  const visibility = "/api/friends/visibility";
  if (change.action === "SHOW") {
    const area = await readArea().catch(() => {
      throw new LocationUnavailable();
    });
    if (signal.aborted) throw new LocationUnavailable();
    return requestData(visibility, z.boolean(), {
      ...options,
      method: "PUT",
      body: JSON.stringify({ ...area, hobby: change.hobby }),
    });
  }
  if (change.action === "HIDE")
    return requestData(visibility, z.boolean(), {
      ...options,
      method: "DELETE",
    });
  return requestData(
    "/api/friends/" + change.handle + "/" + change.action,
    z.boolean(),
    { ...options, method: "POST" },
  );
}
