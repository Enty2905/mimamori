import { useCall } from "../calls/store";
import {
  useContext,
  useState,
  useEffect,
  useRef,
  useEffectEvent,
  type ComponentRef,
} from "react";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import {
  View,
  AppState,
  Image,
  Modal,
  Pressable,
  ActivityIndicator,
  Keyboard,
  TextInput,
  ScrollView,
  StyleSheet,
} from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { randomUUID } from "expo-crypto";
import { Body, Button, Notice } from "../../components/CareUI";
import { chatChannel } from "../../core/api/inbox";
import { ApiError } from "../../core/api/client";
import { useColors } from "../../core/theme/useTheme";
import { useAccessibilityStore } from "../../core/accessibility/useAccessibilityStore";
import { pickImageFromSource, type PickedImagePayload } from "../../core/utils/imagePickerHelper";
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

export function VoiceBox({
  owner,
  peer,
  standalone = false,
}: {
  owner: number;
  peer: number | string;
  standalone?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const colors = useColors();
  const insets = useContext(SafeAreaInsetsContext);
  const { fs } = useAccessibilityStore();
  const queryClient = useQueryClient();
  const friend = typeof peer === "string";
  const api = chatChannel(owner, peer);
  const q = useQuery({
    queryKey: api.key,
    queryFn: api.list,
    gcTime: 0,
    staleTime: 0,
    refetchInterval: 2500,
    retry: false,
    networkMode: "always",
  });
  const denied = q.error instanceof ApiError && q.error.status === 403;
  const pendingText = useRef<{ id: string; text: string } | null>(null);

  async function refreshMessages() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: api.key }),
      queryClient.invalidateQueries({ queryKey: ["inbox", owner] }),
      !friend &&
        queryClient.invalidateQueries({ queryKey: ["voice", owner, peer] }),
    ]);
  }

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
  const [selectedImage, setSelectedImage] = useState<PickedImagePayload | null>(null);
  const [imagePickerOpen, setImagePickerOpen] = useState(false);
  const [zoomUri, setZoomUri] = useState<string | null>(null);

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
  const calling = useCall((s) => !!s.current);
  useEffect(() => {
    if (calling && mode !== "draft" && mode !== "idle") cleanup();
  }, [calling, mode]);
  useEffect(() => {
    if (denied) {
      cleanup();
      void queryClient.invalidateQueries({ queryKey: ["inbox", owner] });
    }
  }, [denied, owner, queryClient]);
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "background") cleanup();
    });
    return () => {
      sub.remove();
      cleanup();
    };
  }, []);

  const lastMessage = q.data?.at(-1)?.uid;
  useEffect(() => {
    if (lastMessage) {
      chatScroll.current?.scrollToEnd({ animated: false });
    }
  }, [lastMessage]);

  async function handleSendText() {
    const trimmed = textMsg.trim();
    if ((!trimmed && !selectedImage) || sendingText) return;
    setSendingText(true);
    setFeedback("");
    try {
      if (selectedImage) {
        await api.sendImage(
          randomUUID(),
          selectedImage.base64,
          selectedImage.mimeType,
          trimmed || undefined,
        );
        setSelectedImage(null);
        setTextMsg("");
        setFeedback("inboxImageSent");
        await refreshMessages();
      } else {
        if (pendingText.current?.text !== trimmed)
          pendingText.current = { id: randomUUID(), text: trimmed };
        await api.sendText(pendingText.current.id, trimmed);
        pendingText.current = null;
        setTextMsg("");
        setFeedback("familyMsgSent");
        await refreshMessages();
      }
    } catch {
      setFeedback("voiceFail");
    } finally {
      setSendingText(false);
    }
  }

  async function handlePickPhoto(source: "camera" | "library") {
    setImagePickerOpen(false);
    try {
      const picked = await pickImageFromSource(source);
      if (picked) {
        setSelectedImage(picked);
        setFeedback("");
      }
    } catch {
      setFeedback("voiceFail");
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
        await api.sendAudio(msg.id, encoded);
        if (!valid()) return;
        discard();
        setFeedback("voiceSent");
        await refreshMessages();
      } else if (id) {
        const encoded = await api.listen(id);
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

  useEffect(() => {
    if (feedback !== "voiceSent" && feedback !== "familyMsgSent") return;
    const timer = setTimeout(() => setFeedback(""), 2500);
    return () => clearTimeout(timer);
  }, [feedback]);

  if (denied) return <Notice tone="warning" text={t("inboxGone")} />;
  if (friend && !q.data) {
    return q.isError ? (
      <Button title={t("reloadCare")} onPress={() => void q.refetch()} />
    ) : (
      <Body>{t("careLoading")}</Body>
    );
  }
  const messages = q.data ?? [];

  const placeholder = t(
    standalone
      ? "chatInput"
      : friend
        ? "inboxPlaceholder"
        : "familyMsgPlaceholder",
  );
  const input = (
    <TextInput
      style={[
        styles.input,
        {
          backgroundColor: colors.surfaceWarm,
          color: colors.textPrimary,
          fontSize: fs(20),
        },
      ]}
      accessibilityLabel={placeholder}
      placeholder={placeholder}
      placeholderTextColor={colors.textMuted}
      value={textMsg}
      onChangeText={setTextMsg}
      editable={!sendingText}
      maxLength={1000}
      multiline
    />
  );
  const idle = mode === "idle";
  const ready = (!!textMsg.trim() || !!selectedImage) && !sendingText;
  return (
    <View
      style={
        standalone
          ? styles.full
          : [
              styles.box,
              { borderColor: colors.border, backgroundColor: colors.surface },
            ]
      }
    >
      {!standalone && (
        <Body style={{ fontWeight: "700" }}>{t("familyChatTitle")}</Body>
      )}
      <View style={standalone ? styles.full : undefined}>
        {q.isError ? (
          <Button title={t("reloadCare")} onPress={() => void q.refetch()} />
        ) : q.isPending ? (
          <Body>{t("careLoading")}</Body>
        ) : !messages.length ? (
          <Body style={[styles.empty, { color: colors.textSecondary }]}>
            {t("familyMsgEmpty")}
          </Body>
        ) : (
          <ScrollView
            ref={chatScroll}
            nestedScrollEnabled
            keyboardShouldPersistTaps="handled"
            onLayout={() =>
              chatScroll.current?.scrollToEnd({ animated: false })
            }
            style={standalone ? styles.full : styles.inlineThread}
            contentContainerStyle={styles.timeline}
          >
            {messages.map((m, index) => {
              // The live banner also fills the family query with raw sender IDs.
              const mine =
                typeof m.sender === "number" ? m.sender === owner : m.mine;
              const date = new Date(m.sent);
              const time = date.toLocaleTimeString(i18n.language, {
                hour: "2-digit",
                minute: "2-digit",
                hour12: false,
              });
              const day = date.toLocaleDateString(i18n.language, {
                day: "numeric",
                month: "short",
              });
              const newDay =
                !index ||
                new Date(messages[index - 1].sent).toDateString() !==
                  date.toDateString();
              const ink = mine ? colors.textInverse : colors.textPrimary;
              const meta = mine ? colors.textInverse : colors.textSecondary;
              const bubble = [
                styles.bubble,
                mine ? styles.mine : styles.theirs,
                {
                  backgroundColor: mine ? colors.primary : colors.surface,
                  borderColor: mine ? colors.primary : colors.border,
                },
              ];
              return (
                <View key={m.uid}>
                  {newDay && (
                    <Body
                      size={15}
                      style={[styles.day, { color: colors.textSecondary }]}
                    >
                      {day}
                    </Body>
                  )}
                  {m.kind === "IMAGE" && m.imageBase64 ? (
                    <View style={[...bubble, styles.imageBubble]}>
                      <Pressable
                        onPress={() =>
                          setZoomUri(
                            `data:${m.imageMimeType || "image/jpeg"};base64,${m.imageBase64}`,
                          )
                        }
                      >
                        <Image
                          source={{
                            uri: `data:${m.imageMimeType || "image/jpeg"};base64,${m.imageBase64}`,
                          }}
                          style={styles.chatImage}
                          resizeMode="cover"
                        />
                      </Pressable>
                      {!!m.text && <Body style={{ color: ink }}>{m.text}</Body>}
                      <Body
                        size={14}
                        style={{ alignSelf: "flex-end", color: meta }}
                      >
                        {time}
                      </Body>
                    </View>
                  ) : m.kind === "TEXT" ? (
                    <View style={bubble}>
                      <Body style={{ color: ink }}>{m.text}</Body>
                      <Body
                        size={14}
                        style={{ alignSelf: "flex-end", color: meta }}
                      >
                        {time}
                      </Body>
                    </View>
                  ) : (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t(mine ? "myVoice" : "theirVoice", {
                        at: day + " " + time,
                      })}
                      disabled={!idle}
                      onPress={() => void run("play", m.id)}
                      style={({ pressed }) => [
                        ...bubble,
                        styles.clip,
                        { opacity: pressed || !idle ? 0.65 : 1 },
                      ]}
                    >
                      <MaterialCommunityIcons
                        name="play-circle"
                        size={32}
                        color={ink}
                      />
                      <Body size={18} style={{ color: ink }}>
                        {t("inboxAudio")}
                      </Body>
                      <Body size={14} style={{ color: meta }}>
                        {time}
                      </Body>
                    </Pressable>
                  )}
                </View>
              );
            })}
          </ScrollView>
        )}
      </View>
      {feedback !== "" && (
        <Body
          size={16}
          accessibilityLiveRegion="polite"
          style={[
            styles.feedback,
            {
              color:
                feedback === "voiceSent" ||
                feedback === "familyMsgSent" ||
                feedback === "inboxImageSent"
                  ? colors.primary
                  : colors.dangerText,
            },
          ]}
        >
          {t(feedback)}
        </Body>
      )}
      <View
        style={
          standalone
            ? [
                styles.composer,
                {
                  backgroundColor: colors.surface,
                  borderTopColor: colors.border,
                },
              ]
            : styles.stack
        }
      >
        {selectedImage && (
          <View
            style={[
              styles.imageDraftRow,
              { backgroundColor: colors.surfaceWarm, borderColor: colors.border },
            ]}
          >
            <Image
              source={{ uri: selectedImage.uri }}
              style={styles.imageDraftThumb}
              resizeMode="cover"
            />
            <Body size={14} style={{ flex: 1, color: colors.textSecondary }}>
              {t("inboxImage")}
            </Body>
            <Pressable
              accessibilityLabel={t("cancel")}
              onPress={() => setSelectedImage(null)}
              style={[styles.iconSmall, { backgroundColor: colors.surface }]}
            >
              <MaterialCommunityIcons
                name="close"
                size={18}
                color={colors.textPrimary}
              />
            </Pressable>
          </View>
        )}
        {standalone && idle ? (
          <View style={styles.line}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("familyVoiceStart")}
              onPress={() => {
                Keyboard.dismiss();
                void run("start");
              }}
              style={({ pressed }) => [
                styles.icon,
                {
                  backgroundColor: colors.primaryLight,
                  opacity: pressed ? 0.6 : 1,
                },
              ]}
            >
              <MaterialCommunityIcons
                name="microphone-outline"
                color={colors.primary}
                size={24}
              />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("inboxSendImage")}
              onPress={() => {
                Keyboard.dismiss();
                setImagePickerOpen(true);
              }}
              style={({ pressed }) => [
                styles.icon,
                {
                  backgroundColor: colors.primaryLight,
                  opacity: pressed ? 0.6 : 1,
                },
              ]}
            >
              <MaterialCommunityIcons
                name="image-outline"
                color={colors.primary}
                size={24}
              />
            </Pressable>
            <View style={styles.full}>{input}</View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("familyMsgSend")}
              accessibilityState={{ disabled: !ready, busy: sendingText }}
              disabled={!ready}
              onPress={() => void handleSendText()}
              style={({ pressed }) => [
                styles.icon,
                {
                  backgroundColor: ready ? colors.primary : colors.surfaceMuted,
                  opacity: pressed ? 0.65 : 1,
                },
              ]}
            >
              {sendingText ? (
                <ActivityIndicator color={colors.primary} />
              ) : (
                <MaterialCommunityIcons
                  name="send"
                  size={22}
                  color={ready ? colors.textInverse : colors.textSecondary}
                />
              )}
            </Pressable>
          </View>
        ) : null}
        {!standalone && (
          <>
            {input}
            <Button
              title={t("familyMsgSend")}
              busy={sendingText}
              disabled={!ready}
              onPress={() => void handleSendText()}
            />
            {idle && (
              <View style={styles.controls}>
                <View style={{ flex: 1 }}>
                  <Button
                    title={t("familyVoiceStart")}
                    variant="secondary"
                    onPress={() => void run("start")}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Button
                    title={t("inboxSendImage")}
                    variant="secondary"
                    onPress={() => setImagePickerOpen(true)}
                  />
                </View>
              </View>
            )}
          </>
        )}
        {mode === "busy" && <Body>{t("careLoading")}</Body>}
        {!idle && mode !== "busy" && (
          <View style={styles.controls}>
            {mode === "record" && (
              <Button
                title={t("voiceFinish")}
                onPress={() => void run("finish")}
              />
            )}
            {mode === "draft" && (
              <Button title={t("voiceSend")} onPress={() => void run("send")} />
            )}
            <Button
              variant="secondary"
              title={t(mode === "play" ? "stopVoice" : "cancel")}
              onPress={discard}
            />
          </View>
        )}
        {!standalone && (
          <Body size={18} style={{ color: colors.textSecondary }}>
            {t("voiceInfo")}
          </Body>
        )}
      </View>

      <Modal
        visible={imagePickerOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setImagePickerOpen(false)}
      >
        <Pressable
          style={styles.sheetBackdrop}
          onPress={() => setImagePickerOpen(false)}
        >
          <Pressable
            style={[
              styles.sheetCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
            onPress={() => {}}
          >
            <Body style={{ fontWeight: "700" }}>{t("inboxSendImage")}</Body>
            <Button
              title={t("inboxPickCamera")}
              onPress={() => void handlePickPhoto("camera")}
            />
            <Button
              title={t("inboxPickLibrary")}
              variant="secondary"
              onPress={() => void handlePickPhoto("library")}
            />
            <Button
              title={t("cancel")}
              variant="secondary"
              onPress={() => setImagePickerOpen(false)}
            />
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={!!zoomUri}
        transparent
        animationType="fade"
        onRequestClose={() => setZoomUri(null)}
      >
        <View style={styles.zoomBackdrop}>
          <Pressable
            accessibilityLabel={t("cancel")}
            onPress={() => setZoomUri(null)}
            style={[
              styles.zoomClose,
              { top: Math.max((insets?.top ?? 0) + 12, 24) },
            ]}
          >
            <MaterialCommunityIcons name="close" size={26} color="#FFFFFF" />
          </Pressable>
          {zoomUri && (
            <Image
              source={{ uri: zoomUri }}
              style={styles.zoomImg}
              resizeMode="contain"
            />
          )}
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  full: { flex: 1, minHeight: 0 },
  box: { borderWidth: 1, borderRadius: 16, padding: 12, gap: 8 },
  stack: { gap: 8 },
  inlineThread: { maxHeight: 260 },
  timeline: { padding: 12, gap: 10 },
  empty: { textAlign: "center", padding: 20 },
  day: { textAlign: "center", marginBottom: 10 },
  feedback: { paddingHorizontal: 12, paddingVertical: 4, textAlign: "center" },
  bubble: {
    maxWidth: "88%",
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 8,
    gap: 2,
  },
  mine: { alignSelf: "flex-end", borderBottomRightRadius: 5 },
  theirs: { alignSelf: "flex-start", borderBottomLeftRadius: 5 },
  clip: {
    minHeight: 56,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flexWrap: "wrap",
  },
  composer: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  line: { flexDirection: "row", alignItems: "center", gap: 6 },
  controls: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    flexWrap: "wrap",
    gap: 8,
  },
  icon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  iconSmall: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
  imageBubble: {
    padding: 8,
    gap: 6,
  },
  chatImage: {
    width: 210,
    height: 170,
    borderRadius: 12,
  },
  imageDraftRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 8,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 8,
  },
  imageDraftThumb: {
    width: 44,
    height: 44,
    borderRadius: 8,
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.45)",
    justifyContent: "flex-end",
    padding: 16,
  },
  sheetCard: {
    borderRadius: 20,
    padding: 16,
    gap: 10,
    borderWidth: 1,
  },
  zoomBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.92)",
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
  },
  zoomClose: {
    position: "absolute",
    top: 24,
    right: 20,
    zIndex: 10,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(255,255,255,0.2)",
    alignItems: "center",
    justifyContent: "center",
  },
  zoomImg: {
    width: "100%",
    height: "82%",
  },
  input: {
    minHeight: 48,
    maxHeight: 108,
    borderRadius: 22,
    paddingHorizontal: 14,
    paddingVertical: 10,
    textAlignVertical: "center",
  },
});
