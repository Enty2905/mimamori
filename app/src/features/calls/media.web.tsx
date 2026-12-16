import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Kind } from "./session";

export function isVideoCallSupported(): boolean {
  return typeof RTCPeerConnection !== "undefined";
}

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
          type="button"
          aria-label={t("videoPlay")}
          title={t("videoPlay")}
          style={{
            position: "absolute",
            bottom: 114,
            right: 16,
            width: 48,
            height: 48,
            borderRadius: 24,
            border: "1px solid rgba(255, 255, 255, 0.28)",
            backgroundColor: "rgba(15, 23, 19, 0.78)",
            color: "#FFFFFF",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            cursor: "pointer",
            zIndex: 5,
          }}
          onClick={() =>
            void video.current?.play().catch(() => setBlocked(true))
          }
        >
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
            <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
            <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
          </svg>
        </button>
      )}
    </>
  );
}
