import { useQuery } from "@tanstack/react-query";
import { useEffect, useEffectEvent, useState } from "react";
import {
  Alert,
  AppState,
  Modal,
  ScrollView,
  View,
  StyleSheet,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { Body, Button } from "../../components/CareUI";
import { videoApi } from "../../core/api/video";
import { useAuthStore } from "../../core/auth/useAuthStore";
import { useColors } from "../../core/theme/useTheme";
import { openCall, useCall, type Call } from "./store";
import { VideoSession, type Display, type Failure } from "./session";
import { CallVideo } from "./media";

function Incoming({ owner }: { owner: number }) {
  const { data } = useQuery({
    queryKey: ["incomingVideo", owner],
    queryFn: ({ signal }) => videoApi(owner).incoming(signal),
    retry: false,
    refetchInterval: 3500,
    staleTime: 0,
    gcTime: 0,
  });
  useEffect(() => {
    const next = data?.[0];
    if (next && AppState.currentState === "active")
      openCall({ owner, peer: next.peer, incomingId: next.id });
  }, [data, owner]);
  return null;
}

export function VideoCallRuntime() {
  const owner = useAuthStore((s) => (s.role === "ELDERLY" ? s.userId : null));
  const current = useCall((s) => s.current);
  const [active, setActive] = useState(AppState.currentState !== "background");
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "background") {
        useCall.setState({ current: null });
        setActive(false);
      }
      if (state === "active") setActive(true);
    });
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (current && current.owner !== owner) useCall.setState({ current: null });
  }, [current, owner]);
  if (!owner || !active) return null;
  return current?.owner === owner ? (
    <CallScreen call={current} />
  ) : (
    <Incoming owner={owner} />
  );
}

export function CallScreen({ call }: { call: Call }) {
  const colors = useColors();
  const { t } = useTranslation();
  const [view, setView] = useState<Display>({
    status: call.incomingId ? "videoIncoming" : "videoRinging",
  });
  const [session, setSession] = useState<VideoSession>();
  const finish = useEffectEvent((reason?: Failure) => {
    useCall.setState({ current: null });
    if (reason) Alert.alert(t("videoCall"), t(reason));
  });
  useEffect(() => {
    const controller = new VideoSession(
      call,
      (patch) => setView((v) => ({ ...v, ...patch })),
      (reason) => finish(reason),
    );
    let started = false;
    const timer = setTimeout(() => {
      started = true;
      setSession(controller);
      void controller.start();
    }, 0);
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "background") controller.stop();
    });
    return () => {
      sub.remove();
      clearTimeout(timer);
      controller.dispose(started);
    };
  }, [call]);
  const incoming = view.status === "videoIncoming";
  const camera = view.video?.stream;
  const mic = view.audio?.stream;
  return (
    <Modal visible onRequestClose={() => session?.stop()}>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
        <ScrollView contentContainerStyle={styles.page}>
          <View style={styles.head}>
            <Body style={styles.name}>
              {t("friendsName", { code: call.peer.slice(0, 5).toUpperCase() })}
            </Body>
            <Body
              accessibilityLiveRegion="polite"
              style={{ color: colors.primary }}
            >
              {t(view.status)}
            </Body>
          </View>
          {view.audio || view.video || view.remote ? (
            <View style={[styles.video, { backgroundColor: colors.border }]}>
              {view.remote && <CallVideo stream={view.remote} />}
              {camera && (
                <View
                  style={view.remote ? styles.tile : StyleSheet.absoluteFill}
                >
                  <CallVideo mirror stream={camera} />
                </View>
              )}
            </View>
          ) : (
            <Body style={styles.message}>{t("videoNotice")}</Body>
          )}
          {incoming && (
            <Button
              title={t("videoAccept")}
              disabled={!session}
              onPress={() => void session?.accept()}
            />
          )}
          {view.audio && view.video && !mic && !camera && (
            <Body style={{ textAlign: "center" }}>{t("videoReceiveOnly")}</Body>
          )}
          {(["audio", "video"] as const).map((kind) => {
            const issue = view[kind]?.problem;
            return issue ? (
              <Body key={kind} accessibilityLiveRegion="polite">
                {t(issue, {
                  device: t(kind === "audio" ? "videoMic" : "videoCamera"),
                })}
              </Body>
            ) : null;
          })}
          {(view.audio || view.video) && (
            <View style={styles.row}>
              <View style={styles.control}>
                <Button
                  title={t(mic ? "videoMicOff" : "videoMicOn")}
                  variant="secondary"
                  disabled={!view.audio || view.audio.busy}
                  onPress={() => session?.toggle("audio")}
                />
              </View>
              <View style={styles.control}>
                <Button
                  title={t(camera ? "videoCamOff" : "videoCamOn")}
                  variant="secondary"
                  disabled={!view.video || view.video.busy}
                  onPress={() => session?.toggle("video")}
                />
              </View>
            </View>
          )}
          <Button
            title={t(incoming ? "videoReject" : "videoEnd")}
            disabled={!session}
            variant="danger"
            onPress={() => session?.stop()}
          />
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}
const styles = StyleSheet.create({
  page: { flexGrow: 1, padding: 16, gap: 14, justifyContent: "center" },
  head: { alignItems: "center", gap: 6 },
  name: { fontSize: 28, fontWeight: "700" },
  message: { marginVertical: 20, textAlign: "center" },
  video: { flexGrow: 1, minHeight: 190, overflow: "hidden", borderRadius: 20 },
  tile: {
    position: "absolute",
    right: 12,
    top: 12,
    width: "30%",
    height: "32%",
  },
  row: { flexDirection: "row", gap: 10, flexWrap: "wrap" },
  control: { flexGrow: 1, flexBasis: 125 },
});
