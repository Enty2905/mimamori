import { useState, useEffect, useRef, useEffectEvent } from "react";
import { View, AppState } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { randomUUID } from "expo-crypto";
import { Body, Button, Notice } from "../../components/CareUI";
import { familyCare } from "../../core/api/familyCare";
import type { AudioPlayer, AudioRecorder } from "expo-audio";
import type { File } from "expo-file-system";

// Delay loading native modules so older development clients can still open SOS.
function audioModule() {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require("expo-audio") as typeof import("expo-audio");
}
function fileModule() {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require("expo-file-system") as typeof import("expo-file-system");
}

function remove(file?: File) {
  try {
    if (file?.exists) file.delete();
  } catch {
    /* OS cache may already be evicted */
  }
}

export function VoiceBox({ owner, peer }: { owner: number; peer: number }) {
  const { t } = useTranslation();
  const api = familyCare(owner);
  const q = useQuery({
    queryKey: ["voice", owner, peer],
    queryFn: () => api.history(peer),
    gcTime: 0,
  });
  const recorder = useRef<AudioRecorder | null>(null);
  const player = useRef<AudioPlayer | null>(null);
  const file = useRef<File | undefined>(undefined);
  const draft = useRef<{ file: File; id: string } | null>(null);
  const epoch = useRef(0);
  const [mode, setMode] = useState<
    "idle" | "record" | "draft" | "busy" | "play"
  >("idle");
  const [feedback, setFeedback] = useState("");
  function stopPlayer() {
    player.current?.remove();
    player.current = null;
    remove(file.current);
    file.current = undefined;
  }
  function discard() {
    epoch.current++;
    stopPlayer();
    const mic = recorder.current;
    const usedAudio = !!mic || !!draft.current;
    recorder.current = null;
    if (mic)
      void mic
        .stop()
        .catch(() => {})
        .then(async () => {
          try {
            const { File } = fileModule();
            if (mic.uri) remove(new File(mic.uri));
          } finally {
            mic.release();
          }
        })
        .catch(() => {});
    remove(draft.current?.file);
    draft.current = null;
    setMode("idle");
    if (usedAudio)
      void audioModule()
        .setAudioModeAsync({ allowsRecording: false })
        .catch(() => {});
  }
  const cleanup = useEffectEvent(discard);
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "background") cleanup();
    });
    return () => {
      sub.remove();
      cleanup();
    };
  }, []);
  async function run(
    action: "start" | "finish" | "send" | "play",
    id?: number,
  ) {
    const token = ++epoch.current;
    const valid = () => token === epoch.current;
    setMode("busy");
    setFeedback("");
    try {
      const audio = audioModule();
      const { File, Paths } = fileModule();
      if (!valid()) return;
      if (action === "start") {
        if (!(await audio.requestRecordingPermissionsAsync()).granted) {
          setFeedback("micDenied");
          setMode("idle");
          return;
        }
        if (!valid()) return;
        await audio.setAudioModeAsync({
          allowsRecording: true,
          playsInSilentMode: true,
        });
        if (!valid()) return;
        const opts = audio.RecordingPresets.HIGH_QUALITY;
        const mic = new audio.AudioModule.AudioRecorder(opts);
        recorder.current = mic;
        await mic.prepareToRecordAsync(opts);
        if (!valid()) return;
        mic.record({ forDuration: 30 });
        setMode("record");
      } else if (action === "finish") {
        const mic = recorder.current;
        if (!mic) throw new Error();
        if (mic.getStatus().isRecording) await mic.stop();
        if (!valid()) return;
        if (!mic.uri) throw new Error();
        draft.current = { id: randomUUID(), file: new File(mic.uri) };
        recorder.current = null;
        mic.release();
        await audio.setAudioModeAsync({ allowsRecording: false });
        if (valid()) setMode("draft");
      } else if (action === "send") {
        const msg = draft.current;
        if (!msg) throw new Error();
        const encoded = await msg.file.base64();
        if (!valid()) return;
        await api.send(peer, msg.id, encoded);
        if (!valid()) return;
        discard();
        setFeedback("voiceSent");
        void q.refetch();
      } else if (id) {
        const encoded = await api.listen(peer, id);
        if (!valid()) return;
        const tmp = new File(Paths.cache, randomUUID() + ".m4a");
        file.current = tmp;
        tmp.write(encoded, { encoding: "base64" });
        await audio.setAudioModeAsync({
          allowsRecording: false,
          playsInSilentMode: true,
        });
        if (!valid()) return;
        const sound = audio.createAudioPlayer(tmp.uri);
        player.current = sound;
        sound.addListener("playbackStatusUpdate", (s) => {
          if (valid() && s.didJustFinish) {
            stopPlayer();
            setMode("idle");
          }
        });
        sound.play();
        setMode("play");
      }
    } catch {
      if (!valid()) return;
      if (action === "send" && draft.current) setMode("draft");
      else discard();
      setFeedback("voiceFail");
    }
  }
  const autoFinish = useEffectEvent(() => void run("finish"));
  useEffect(() => {
    if (mode !== "record") return;
    const timer = setTimeout(() => autoFinish(), 29500);
    return () => clearTimeout(timer);
  }, [mode]);
  return (
    <View style={{ gap: 8 }}>
      <Body>{t("voiceInfo")}</Body>
      {feedback !== "" && <Notice text={t(feedback)} />}
      {mode === "busy" && <Body>{t("careLoading")}</Body>}
      {mode === "idle" && (
        <Button
          title={t("familyVoiceStart")}
          onPress={() => void run("start")}
        />
      )}
      {mode === "record" && (
        <Button title={t("voiceFinish")} onPress={() => void run("finish")} />
      )}
      {mode === "draft" && (
        <Button title={t("voiceSend")} onPress={() => void run("send")} />
      )}
      {mode !== "idle" && mode !== "busy" && (
        <Button
          variant="secondary"
          title={t(mode === "play" ? "stopVoice" : "cancel")}
          onPress={discard}
        />
      )}
      {q.isError ? (
        <Button title={t("reloadCare")} onPress={() => void q.refetch()} />
      ) : q.isPending ? (
        <Body>{t("careLoading")}</Body>
      ) : !q.data.length ? (
        <Body>{t("voiceEmpty")}</Body>
      ) : (
        q.data.map((m) => (
          <Button
            key={m.id}
            disabled={mode !== "idle"}
            variant="secondary"
            title={t(m.sender === owner ? "myVoice" : "theirVoice", {
              at: new Date(m.sent).toLocaleString(),
            })}
            onPress={() => void run("play", m.id)}
          />
        ))
      )}
    </View>
  );
}
