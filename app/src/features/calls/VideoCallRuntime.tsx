import { useQuery } from "@tanstack/react-query";
import React, { useEffect, useEffectEvent, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  AppState,
  Modal,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Body } from "../../components/CareUI";
import { videoApi } from "../../core/api/video";
import { useAuthStore } from "../../core/auth/useAuthStore";
import { openCall, useCall, type Call } from "./store";
import { VideoSession, type Display, type Failure } from "./session";
import { CallVideo, isVideoCallSupported } from "./media";

const STAGE_BG = "#0F1713";
const STAGE_CARD = "#18221D";
const STAGE_AVATAR = "#23332B";

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>["name"];

function useCallDuration(active: boolean) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => {
      setSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(id);
  }, [active]);
  if (!active) return null;
  const mins = String(Math.floor(seconds / 60)).padStart(2, "0");
  const secs = String(seconds % 60).padStart(2, "0");
  return `${mins}:${secs}`;
}

function CallIconButton({
  icon,
  label,
  onPress,
  disabled = false,
  busy = false,
  tone = "glass",
  size = "md",
  testID,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
  tone?: "glass" | "muted" | "danger" | "accept";
  size?: "md" | "lg";
  testID?: string;
}) {
  const dim = size === "lg" ? 70 : 58;
  const iconSize = size === "lg" ? 30 : 26;
  const inactive = disabled || busy;
  const bg =
    tone === "danger"
      ? "#DC2626"
      : tone === "accept"
        ? "#16A34A"
        : tone === "muted"
          ? "#FFFFFF"
          : "rgba(255, 255, 255, 0.16)";
  const border =
    tone === "danger"
      ? "#EF4444"
      : tone === "accept"
        ? "#22C55E"
        : tone === "muted"
          ? "#FFFFFF"
          : "rgba(255, 255, 255, 0.24)";
  const iconColor = tone === "muted" ? "#DC2626" : "#FFFFFF";

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: inactive, busy, selected: tone === "muted" }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => ({
        width: dim,
        height: dim,
        borderRadius: dim / 2,
        backgroundColor: bg,
        borderWidth: 1.5,
        borderColor: border,
        alignItems: "center",
        justifyContent: "center",
        opacity: inactive ? 0.5 : pressed ? 0.78 : 1,
        transform: [{ scale: pressed && !inactive ? 0.94 : 1 }],
      })}
    >
      {busy ? (
        <ActivityIndicator color={iconColor} size="small" />
      ) : (
        <MaterialCommunityIcons
          name={icon}
          size={iconSize}
          color={iconColor}
          accessible={false}
        />
      )}
    </Pressable>
  );
}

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
      openCall({
        owner,
        peer: next.peer,
        peerName: next.peerName ?? null,
        incomingId: next.id,
      });
  }, [data, owner]);
  return null;
}

export function VideoCallRuntime() {
  const owner = useAuthStore((s) => s.userId);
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
  const { t } = useTranslation();
  const supported = isVideoCallSupported();
  const [view, setView] = useState<Display>({
    status: call.incomingId ? "videoIncoming" : "videoRinging",
  });
  const [session, setSession] = useState<VideoSession>();
  const finish = useEffectEvent((reason?: Failure) => {
    useCall.setState({ current: null });
    if (reason) Alert.alert(t("videoCall"), t(reason));
  });
  useEffect(() => {
    if (!supported) return;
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
  }, [call, supported]);

  const incoming = view.status === "videoIncoming";
  const isLive = view.status === "videoLive";
  const liveDuration = useCallDuration(isLive);
  const camera = view.video?.stream;
  const mic = view.audio?.stream;
  const remoteMicOff = view.remoteMedia?.audio === false;
  const remoteCamOff = view.remoteMedia?.video === false;
  const displayName = call.peerName
    ? call.peerName
    : typeof call.peer === "string" && !/^\d+$/.test(call.peer)
      ? t("friendsName", { code: call.peer.slice(0, 5).toUpperCase() })
      : t("member");
  const initial = displayName.trim().charAt(0).toUpperCase() || "?";

  const declineUnsupported = () => {
    if (call.incomingId) {
      void videoApi(call.owner).step(call.incomingId, "END").catch(() => {});
    }
    useCall.setState({ current: null });
  };

  if (!supported) {
    return (
      <Modal visible onRequestClose={declineUnsupported}>
        <SafeAreaView style={styles.root}>
          <View style={styles.stage}>
            <View style={styles.heroCenter}>
              <View style={styles.unsupportedIconRing}>
                <MaterialCommunityIcons
                  name="video-off"
                  size={36}
                  color="#FCA5A5"
                  accessible={false}
                />
              </View>
              <Body size={26} style={styles.heroName}>
                {displayName}
              </Body>
              <View style={styles.statusPill}>
                <View style={[styles.dot, { backgroundColor: "#FBBF24" }]} />
                <Body size={14} style={styles.statusText}>
                  {t(view.status)}
                </Body>
              </View>
              <Body size={16} style={styles.heroNotice}>
                {t("videoUnsupported")}
              </Body>
            </View>
            <View style={styles.dockWrap}>
              <View style={styles.dock}>
                <CallIconButton
                  icon="phone-hangup"
                  label={t(incoming ? "videoReject" : "videoEnd")}
                  tone="danger"
                  size="lg"
                  onPress={declineUnsupported}
                />
              </View>
            </View>
          </View>
        </SafeAreaView>
      </Modal>
    );
  }

  const hasVideoStage = Boolean(view.remote || camera || isLive);
  const issues = (["audio", "video"] as const).flatMap((kind) => {
    const issue = view[kind]?.problem;
    return issue ? [{ kind, issue }] : [];
  });

  return (
    <Modal visible onRequestClose={() => session?.stop()}>
      <SafeAreaView style={styles.root}>
        <View style={styles.stage}>
          {view.remote ? (
            <CallVideo stream={view.remote} />
          ) : camera ? (
            <>
              <CallVideo mirror stream={camera} />
              <View pointerEvents="none" style={styles.localBackdropScrim} />
            </>
          ) : null}

          {remoteCamOff && (view.remote || isLive) && (
            <View style={styles.remoteCamOffOverlay}>
              <View style={styles.avatarWrap}>
                <View style={styles.avatarRing}>
                  <View style={styles.avatarCircle}>
                    <Body size={38} style={styles.avatarInitial}>
                      {initial}
                    </Body>
                  </View>
                </View>
                <View style={styles.avatarCornerBadge}>
                  <MaterialCommunityIcons
                    name="video-off"
                    size={18}
                    color="#FFFFFF"
                    accessible={false}
                  />
                </View>
              </View>
              <View style={styles.remoteOffPill}>
                <MaterialCommunityIcons
                  name="video-off"
                  size={16}
                  color="#FCA5A5"
                  accessible={false}
                />
                <Body size={14} style={styles.remoteOffText}>
                  {t("videoRemoteCamOff")}
                </Body>
              </View>
            </View>
          )}

          {!hasVideoStage && (
            <View style={styles.heroCenter}>
              <View style={styles.avatarRing}>
                <View style={styles.avatarCircle}>
                  <Body size={40} style={styles.avatarInitial}>
                    {initial}
                  </Body>
                </View>
              </View>
              <Body size={28} style={styles.heroName}>
                {displayName}
              </Body>
              <View style={styles.statusPill}>
                <View
                  style={[
                    styles.dot,
                    { backgroundColor: incoming ? "#4ADE80" : "#FBBF24" },
                  ]}
                />
                <Body size={15} style={styles.statusText}>
                  {t(view.status)}
                </Body>
              </View>
              {incoming && (
                <Body size={15} style={styles.heroNotice}>
                  {t("videoNotice")}
                </Body>
              )}
              {remoteMicOff && (
                <View style={styles.remoteMicBadge}>
                  <MaterialCommunityIcons
                    name="microphone-off"
                    size={16}
                    color="#FFFFFF"
                    accessible={false}
                  />
                  <Body size={13} style={styles.remoteBadgeText}>
                    {t("videoRemoteMicOff")}
                  </Body>
                </View>
              )}
            </View>
          )}

          {hasVideoStage && (
            <View pointerEvents="box-none" style={styles.topOverlay}>
              <View style={styles.topLeftCol}>
                <View style={styles.headerChip}>
                  <Body
                    size={18}
                    numberOfLines={1}
                    style={styles.headerName}
                  >
                    {displayName}
                  </Body>
                  <View style={styles.headerMetaRow}>
                    <View
                      style={[
                        styles.dot,
                        { backgroundColor: isLive ? "#4ADE80" : "#FBBF24" },
                      ]}
                    />
                    <Body size={13} style={styles.headerStatus}>
                      {liveDuration
                        ? `${t(view.status)} · ${liveDuration}`
                        : t(view.status)}
                    </Body>
                  </View>
                </View>

                {remoteMicOff && (
                  <View
                    accessibilityLiveRegion="polite"
                    style={styles.remoteMicBadge}
                  >
                    <MaterialCommunityIcons
                      name="microphone-off"
                      size={16}
                      color="#FFFFFF"
                      accessible={false}
                    />
                    <Body size={13} style={styles.remoteBadgeText}>
                      {t("videoRemoteMicOff")}
                    </Body>
                  </View>
                )}

                {remoteCamOff && !view.remote && !isLive && (
                  <View
                    accessibilityLiveRegion="polite"
                    style={styles.remoteMicBadge}
                  >
                    <MaterialCommunityIcons
                      name="video-off"
                      size={16}
                      color="#FFFFFF"
                      accessible={false}
                    />
                    <Body size={13} style={styles.remoteBadgeText}>
                      {t("videoRemoteCamOff")}
                    </Body>
                  </View>
                )}
              </View>

              {view.remote && camera && (
                <View style={styles.pip}>
                  <CallVideo mirror stream={camera} />
                </View>
              )}
            </View>
          )}

          <View pointerEvents="box-none" style={styles.bottomArea}>
            {issues.map(({ kind, issue }) => (
              <View
                key={kind}
                accessibilityLiveRegion="polite"
                style={styles.issueBanner}
              >
                <MaterialCommunityIcons
                  name="alert-circle-outline"
                  size={18}
                  color="#FDE68A"
                  accessible={false}
                />
                <Body size={13} style={styles.issueText}>
                  {t(issue, {
                    device: t(kind === "audio" ? "videoMic" : "videoCamera"),
                  })}
                </Body>
              </View>
            ))}

            {isLive && view.audio && view.video && !mic && !camera && (
              <View style={styles.receiveOnlyPill}>
                <MaterialCommunityIcons
                  name="headphones"
                  size={15}
                  color="#E2E8F0"
                  accessible={false}
                />
                <Body size={13} style={styles.receiveOnlyText}>
                  {t("videoReceiveOnly")}
                </Body>
              </View>
            )}

            <View style={styles.dock}>
              {incoming ? (
                <>
                  <CallIconButton
                    icon="phone-hangup"
                    label={t("videoReject")}
                    tone="danger"
                    size="lg"
                    disabled={!session}
                    onPress={() => session?.stop()}
                  />
                  <CallIconButton
                    icon="video"
                    label={t("videoAccept")}
                    tone="accept"
                    size="lg"
                    disabled={!session}
                    onPress={() => void session?.accept()}
                  />
                </>
              ) : (
                <>
                  {(view.audio || view.video) && (
                    <>
                      <CallIconButton
                        icon={mic ? "microphone" : "microphone-off"}
                        label={t(mic ? "videoMicOff" : "videoMicOn")}
                        tone={mic ? "glass" : "muted"}
                        disabled={!view.audio}
                        busy={view.audio?.busy}
                        onPress={() => session?.toggle("audio")}
                      />
                      <CallIconButton
                        icon={camera ? "video" : "video-off"}
                        label={t(camera ? "videoCamOff" : "videoCamOn")}
                        tone={camera ? "glass" : "muted"}
                        disabled={!view.video}
                        busy={view.video?.busy}
                        onPress={() => session?.toggle("video")}
                      />
                    </>
                  )}
                  <CallIconButton
                    icon="phone-hangup"
                    label={t("videoEnd")}
                    tone="danger"
                    disabled={!session}
                    onPress={() => session?.stop()}
                  />
                </>
              )}
            </View>
          </View>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: STAGE_BG,
  },
  stage: {
    flex: 1,
    position: "relative",
    overflow: "hidden",
    backgroundColor: STAGE_BG,
  },
  localBackdropScrim: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: "rgba(15, 23, 19, 0.34)",
  },
  remoteCamOffOverlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 2,
    backgroundColor: "#141D18",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
    paddingBottom: 96,
    gap: 14,
  },
  heroCenter: {
    flex: 1,
    zIndex: 2,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 28,
    paddingBottom: 112,
    gap: 14,
  },
  unsupportedIconRing: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: "rgba(220, 38, 38, 0.16)",
    borderWidth: 1.5,
    borderColor: "rgba(252, 165, 165, 0.35)",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarWrap: {
    position: "relative",
  },
  avatarRing: {
    width: 118,
    height: 118,
    borderRadius: 59,
    backgroundColor: "rgba(141, 168, 150, 0.14)",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: STAGE_AVATAR,
    borderWidth: 2,
    borderColor: "rgba(141, 168, 150, 0.45)",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarInitial: {
    color: "#FFFFFF",
    fontWeight: "700",
  },
  avatarCornerBadge: {
    position: "absolute",
    right: 2,
    bottom: 2,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#DC2626",
    borderWidth: 2.5,
    borderColor: "#141D18",
    alignItems: "center",
    justifyContent: "center",
  },
  heroName: {
    color: "#FFFFFF",
    fontWeight: "700",
    textAlign: "center",
  },
  remoteOffPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "rgba(255, 255, 255, 0.10)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.16)",
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  remoteOffText: {
    color: "#F3F4F6",
    fontWeight: "600",
  },
  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "rgba(255, 255, 255, 0.10)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.14)",
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  statusText: {
    color: "#E5ECE8",
    fontWeight: "600",
  },
  heroNotice: {
    color: "rgba(255, 255, 255, 0.72)",
    textAlign: "center",
    maxWidth: 320,
    marginTop: 6,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  topOverlay: {
    position: "absolute",
    zIndex: 4,
    top: 14,
    left: 16,
    right: 16,
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12,
  },
  topLeftCol: {
    flex: 1,
    alignItems: "flex-start",
    gap: 8,
  },
  headerChip: {
    backgroundColor: "rgba(15, 23, 19, 0.74)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.14)",
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 9,
    gap: 2,
    maxWidth: "100%",
  },
  headerName: {
    color: "#FFFFFF",
    fontWeight: "700",
  },
  headerMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  headerStatus: {
    color: "#D1DDD6",
    fontWeight: "600",
  },
  remoteMicBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    backgroundColor: "rgba(185, 28, 28, 0.90)",
    borderWidth: 1,
    borderColor: "rgba(254, 202, 202, 0.45)",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  remoteBadgeText: {
    color: "#FFFFFF",
    fontWeight: "700",
  },
  pip: {
    width: 102,
    height: 144,
    borderRadius: 16,
    overflow: "hidden",
    backgroundColor: STAGE_CARD,
    borderWidth: 1.5,
    borderColor: "rgba(255, 255, 255, 0.34)",
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 8,
  },
  bottomArea: {
    position: "absolute",
    zIndex: 6,
    left: 16,
    right: 16,
    bottom: 20,
    alignItems: "center",
    gap: 10,
  },
  issueBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "rgba(120, 53, 15, 0.90)",
    borderWidth: 1,
    borderColor: "rgba(253, 230, 138, 0.40)",
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 8,
    maxWidth: 360,
  },
  issueText: {
    flexShrink: 1,
    color: "#FEF3C7",
    fontWeight: "600",
  },
  receiveOnlyPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    backgroundColor: "rgba(15, 23, 19, 0.78)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.16)",
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  receiveOnlyText: {
    color: "#E2E8F0",
    fontWeight: "500",
  },
  dockWrap: {
    position: "absolute",
    left: 16,
    right: 16,
    bottom: 24,
    alignItems: "center",
  },
  dock: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 18,
    backgroundColor: "rgba(18, 26, 22, 0.84)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.16)",
    borderRadius: 999,
    paddingHorizontal: 20,
    paddingVertical: 12,
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.35,
    shadowRadius: 18,
    elevation: 10,
  },
});
