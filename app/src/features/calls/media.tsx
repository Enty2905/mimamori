import type { MediaStream } from "react-native-webrtc";
import { StyleSheet } from "react-native";
import type { Kind } from "./session";

function native() {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require("react-native-webrtc") as typeof import("react-native-webrtc");
}
export function peer(stun?: string | null) {
  return new (native().RTCPeerConnection)({
    iceServers: stun ? [{ urls: stun }] : [],
  });
}
export function emptyStream() {
  return new (native().MediaStream)();
}
export async function granted(kind: Kind) {
  return (
    (await native().permissions.query({
      name: kind === "audio" ? "microphone" : "camera",
    })) === "granted"
  );
}
export function capture(kind: Kind) {
  return native().mediaDevices.getUserMedia(
    kind === "audio"
      ? { audio: true }
      : {
          video: { facingMode: "user", width: 640, height: 480, frameRate: 24 },
        },
  );
}
export function release(stream: MediaStream, local = true) {
  stream.release(local);
}
export function CallVideo({
  stream,
  mirror = false,
}: {
  stream: MediaStream;
  mirror?: boolean;
}) {
  const { RTCView } = native();
  return (
    <RTCView
      streamURL={stream.toURL()}
      mirror={mirror}
      zOrder={mirror ? 1 : 0}
      objectFit="cover"
      style={StyleSheet.absoluteFill}
    />
  );
}
