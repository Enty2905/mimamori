import { useState, useEffect, useRef, useEffectEvent, type ComponentRef } from "react";
import { View, AppState, TextInput, ScrollView, StyleSheet } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { randomUUID } from "expo-crypto";
import { Body, Button, Notice } from "../../components/CareUI";
import { familyCare, type FamilyMessage } from "../../core/api/familyCare";
import { useColors } from "../../core/theme/useTheme";
import { useAccessibilityStore } from "../../core/accessibility/useAccessibilityStore";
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
  const colors = useColors();
  const { fs } = useAccessibilityStore();
  const queryClient = useQueryClient();
  const api = familyCare(owner);
  const supportsTextChat = typeof api.messages === "function" && typeof api.sendText === "function";

  const q = useQuery<FamilyMessage[]>({
    queryKey: ["familyChat", owner, peer],
    queryFn: async () => {
      if (typeof api.messages === "function") {
        return api.messages(peer);
      }
      const clips = await api.history(peer);
      return [...clips].reverse().map((c) => ({
        uid: `VOICE:${c.id}`,
        kind: "VOICE" as const,
        id: c.id,
        sender: c.sender,
        text: null,
        sent: c.sent,
      }));
    },
    gcTime: 0,
    refetchInterval: supportsTextChat ? 2500 : false,
  });

  const recorder = useRef<AudioRecorder | null>(null);
  const player = useRef<AudioPlayer | null>(null);
  const file = useRef<File | undefined>(undefined);
  const draft = useRef<{ file: File; id: string } | null>(null);
  const chatScroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const epoch = useRef(0);
  const [mode, setMode] = useState<
    "idle" | "record" | "draft" | "busy" | "play"
  >("idle");
  const [feedback, setFeedback] = useState("");
  const [textMsg, setTextMsg] = useState("");
  const [sendingText, setSendingText] = useState(false);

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

  useEffect(() => {
    if (q.data?.length) {
      chatScroll.current?.scrollToEnd({ animated: false });
    }
  }, [q.data?.length]);

  async function handleSendText() {
    const trimmed = textMsg.trim();
    if (!trimmed || sendingText || typeof api.sendText !== "function") return;
    setSendingText(true);
    setFeedback("");
    try {
      await api.sendText(peer, randomUUID(), trimmed);
      setTextMsg("");
      setFeedback("familyMsgSent");
      await queryClient.invalidateQueries({ queryKey: ["familyChat", owner, peer] });
      void q.refetch();
    } catch {
      setFeedback("voiceFail");
    } finally {
      setSendingText(false);
    }
  }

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
        await queryClient.invalidateQueries({ queryKey: ["voice", owner, peer] });
        await queryClient.invalidateQueries({ queryKey: ["familyChat", owner, peer] });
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

  const messages = q.data ?? [];

  return (
    <View style={[styles.box, { borderColor: colors.border, backgroundColor: colors.surface }]}>
      <Body style={{ fontWeight: "700" }}>{t("familyChatTitle")}</Body>
      <Body style={{ color: colors.textSecondary }}>{t("voiceInfo")}</Body>
      {feedback !== "" && <Notice text={t(feedback)} />}

      {/* Message Timeline (Text + Voice realtime bubbles) */}
      {q.isError ? (
        <Button title={t("reloadCare")} onPress={() => void q.refetch()} />
      ) : q.isPending ? (
        <Body>{t("careLoading")}</Body>
      ) : !messages.length ? (
        <Body style={{ color: colors.textSecondary }}>
          {supportsTextChat ? t("familyMsgEmpty") : t("voiceEmpty")}
        </Body>
      ) : (
        <ScrollView
          ref={chatScroll}
          nestedScrollEnabled
          style={[styles.thread, { borderColor: colors.borderLight, backgroundColor: colors.surfaceWarm }]}
          contentContainerStyle={styles.threadContent}
        >
          {messages.map((m) => {
            const mine = m.sender === owner;
            const sentAt = new Date(m.sent).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
            if (m.kind === "TEXT") {
              return (
                <View
                  key={m.uid}
                  style={[
                    styles.bubble,
                    mine ? { alignSelf: "flex-end", backgroundColor: colors.primary }
                      : { alignSelf: "flex-start", backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
                  ]}
                >
                  <Body style={{ color: mine ? colors.textInverse : colors.textPrimary, fontSize: fs(16) }}>
                    {m.text}
                  </Body>
                  <Body style={{ color: mine ? colors.textInverse : colors.textSecondary, fontSize: fs(11), opacity: 0.85 }}>
                    {sentAt}
                  </Body>
                </View>
              );
            }
            return (
              <View key={m.uid} style={[styles.voiceRow, mine ? { alignSelf: "flex-end" } : { alignSelf: "flex-start" }]}>
                <Button
                  disabled={mode !== "idle"}
                  variant={mine ? "primary" : "secondary"}
                  title={t(mine ? "myVoice" : "theirVoice", {
                    at: new Date(m.sent).toLocaleString(),
                  })}
                  onPress={() => void run("play", m.id)}
                />
              </View>
            );
          })}
        </ScrollView>
      )}

      {/* Text message composer */}
      {supportsTextChat && (
        <View style={styles.textComposer}>
          <TextInput
            style={[
              styles.textInput,
              {
                borderColor: colors.border,
                backgroundColor: colors.surfaceWarm,
                color: colors.textPrimary,
                fontSize: fs(16),
              },
            ]}
            placeholder={t("familyMsgPlaceholder")}
            placeholderTextColor={colors.textMuted}
            value={textMsg}
            onChangeText={setTextMsg}
            editable={!sendingText}
            maxLength={1000}
            multiline
          />
          <Button
            title={t("familyMsgSend")}
            busy={sendingText}
            disabled={!textMsg.trim() || sendingText}
            onPress={() => void handleSendText()}
          />
        </View>
      )}

      {/* Voice message recorder controls */}
      {mode === "busy" && <Body>{t("careLoading")}</Body>}
      {mode === "idle" && (
        <Button
          title={t("familyVoiceStart")}
          variant="secondary"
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
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
    gap: 8,
  },
  thread: {
    maxHeight: 260,
    borderWidth: 1,
    borderRadius: 12,
  },
  threadContent: {
    padding: 10,
    gap: 8,
  },
  bubble: {
    maxWidth: "85%",
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 2,
  },
  voiceRow: {
    maxWidth: "92%",
  },
  textComposer: {
    gap: 8,
  },
  textInput: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 48,
    maxHeight: 100,
  },
});
