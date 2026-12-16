import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Kind } from "./session";

export function peer(stun?: string | null) {
  return new RTCPeerConnection({ iceServers: stun ? [{ urls: stun }] : [] });
}
export function emptyStream() {
  return new MediaStream();
}
export async function granted(kind: Kind) {
  const name = kind === "audio" ? "microphone" : "camera";
  return (
    (await navigator.permissions.query({ name: name as PermissionName }))
      .state === "granted"
  );
}
export function capture(kind: Kind) {
  if (!navigator.mediaDevices?.getUserMedia)
    throw new DOMException("", "NotSupportedError");
  return navigator.mediaDevices.getUserMedia(
    kind === "audio"
      ? { audio: true }
      : {
          video: { facingMode: "user", width: 640, height: 480, frameRate: 24 },
        },
  );
}
export function release(stream: MediaStream, local = true) {
  for (const track of stream.getTracks()) {
    if (local) track.stop();
    stream.removeTrack(track);
  }
}
export function CallVideo({
  stream,
  mirror = false,
}: {
  stream: MediaStream;
  mirror?: boolean;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [blocked, setBlocked] = useState(false);
  const { t } = useTranslation();
  useEffect(() => {
    const el = video.current;
    if (!el) return;
    el.srcObject = stream;
    const play = () => {
      void el
        .play()
        .then(() => setBlocked(false))
        .catch((e: unknown) => {
          if (
            el.srcObject === stream &&
            e instanceof DOMException &&
            e.name === "NotAllowedError"
          )
            setBlocked(true);
        });
    };
    play();
    stream.addEventListener("addtrack", play);
    return () => {
      stream.removeEventListener("addtrack", play);
      el.srcObject = null;
    };
  }, [stream]);
  return (
    <>
      <video
        ref={video}
        autoPlay
        playsInline
        muted={mirror}
        onPlaying={() => setBlocked(false)}
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          objectFit: "cover",
          transform: mirror ? "scaleX(-1)" : undefined,
        }}
      />
      {blocked && !mirror && (
        <button
          style={{
            position: "absolute",
            bottom: 12,
            left: 12,
            fontSize: 20,
            minHeight: 56,
          }}
          onClick={() =>
            void video.current?.play().catch(() => setBlocked(true))
          }
        >
          {t("videoPlay")}
        </button>
      )}
    </>
  );
}
