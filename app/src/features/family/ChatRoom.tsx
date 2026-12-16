import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useContext, useState } from "react";
import { SafeAreaInsetsContext, SafeAreaView } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import {
  Alert,
  Image,
  type ImageSourcePropType,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { Body, Notice } from "../../components/CareUI";
import { useColors } from "../../core/theme/useTheme";
import { chatChannel } from "../../core/api/inbox";
import { VoiceBox } from "./VoiceBox";
import { openCall } from "../calls/store";
import { isVideoCallSupported } from "../calls/media";

export function ChatRoom({
  owner,
  peer,
  name,
  avatarSource,
  pinned = false,
  initialMediaOpen = false,
  onBack,
  offline = false,
}: {
  owner: number;
  peer: string | number;
  name: string;
  avatarSource?: ImageSourcePropType;
  pinned?: boolean;
  initialMediaOpen?: boolean;
  onBack: () => void;
  offline?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const colors = useColors();
  const insets = useContext(SafeAreaInsetsContext);
  const friend = typeof peer === "string";
  const channel = chatChannel(owner, peer);
  const threadQuery = useQuery({
    queryKey: channel.key,
    queryFn: channel.list,
    enabled: false,
  });

  const [mediaOpen, setMediaOpen] = useState(initialMediaOpen);
  const [zoomUri, setZoomUri] = useState<string | null>(null);

  const mediaItems = (threadQuery.data ?? []).filter(
    (m) => m.kind === "IMAGE" && Boolean(m.imageBase64),
  );

  return (
    <KeyboardAvoidingView
      style={s.room}
      behavior="padding"
      keyboardVerticalOffset={insets?.top ?? 0}
    >
      <View
        style={[
          s.header,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("inboxBack")}
          onPress={onBack}
          style={({ pressed }) => [s.action, { opacity: pressed ? 0.55 : 1 }]}
        >
          <MaterialCommunityIcons
            name="arrow-left"
            size={26}
            color={colors.primary}
          />
        </Pressable>

        {avatarSource ? (
          <Image source={avatarSource} style={s.headerAvatar} resizeMode="cover" />
        ) : !friend || pinned ? (
          <MaterialCommunityIcons name="pin" size={18} color={colors.primary} />
        ) : null}

        <Body accessibilityRole="header" numberOfLines={1} style={s.title}>
          {name}
        </Body>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("inboxMediaTitle")}
          onPress={() => setMediaOpen(true)}
          style={({ pressed }) => [s.action, { opacity: pressed ? 0.55 : 1 }]}
        >
          <MaterialCommunityIcons
            name="image-multiple-outline"
            size={24}
            color={colors.primary}
          />
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("videoCall")}
          disabled={offline}
          onPress={() => {
            if (!isVideoCallSupported()) {
              Alert.alert(t("videoCall"), t("videoUnsupported"));
              return;
            }
            Alert.alert(t("videoCall") + " · " + name, t("videoNotice"), [
              { text: t("cancel"), style: "cancel" },
              {
                text: t("videoCall"),
                onPress: () => openCall({ owner, peer, peerName: name }),
              },
            ]);
          }}
          style={({ pressed }) => [
            s.action,
            { opacity: offline ? 0.35 : pressed ? 0.55 : 1 },
          ]}
        >
          <MaterialCommunityIcons
            name="video-outline"
            size={28}
            color={colors.primary}
          />
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("chatInfo")}
          onPress={() =>
            Alert.alert(
              name,
              [t("voiceInfo"), friend ? t("inboxSafety") : ""]
                .filter(Boolean)
                .join("\n\n"),
            )
          }
          style={({ pressed }) => [s.action, { opacity: pressed ? 0.55 : 1 }]}
        >
          <MaterialCommunityIcons
            name="information-outline"
            size={24}
            color={colors.primary}
          />
        </Pressable>
      </View>

      {offline && <Notice tone="warning" text={t("inboxError")} />}
      <VoiceBox standalone owner={owner} peer={peer} />

      {/* Shared Media Gallery Modal */}
      <Modal
        visible={mediaOpen}
        animationType="slide"
        onRequestClose={() => setMediaOpen(false)}
      >
        <SafeAreaView
          style={[s.galleryContainer, { backgroundColor: colors.surface }]}
          edges={["top", "bottom"]}
        >
          <View
            style={[
              s.header,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("back")}
              onPress={() => setMediaOpen(false)}
              style={({ pressed }) => [s.action, { opacity: pressed ? 0.55 : 1 }]}
            >
              <MaterialCommunityIcons
                name="arrow-left"
                size={26}
                color={colors.primary}
              />
            </Pressable>
            <Body style={s.title} numberOfLines={1}>
              {t("inboxMediaTitle")} ({mediaItems.length})
            </Body>
          </View>

          <View style={[s.galleryBody, { backgroundColor: colors.background }]}>
            {mediaItems.length === 0 ? (
              <View style={s.emptyMediaWrap}>
                <MaterialCommunityIcons
                  name="image-off-outline"
                  size={46}
                  color={colors.textMuted}
                />
                <Body style={{ color: colors.textSecondary, textAlign: "center" }}>
                  {t("inboxMediaEmpty")}
                </Body>
              </View>
            ) : (
              <ScrollView contentContainerStyle={s.mediaGrid}>
                {mediaItems.map((m) => {
                  const uri = `data:${m.imageMimeType || "image/jpeg"};base64,${m.imageBase64}`;
                  const mine = "sender" in m ? m.sender === owner : m.mine;
                  const stamp = new Date(m.sent).toLocaleDateString(i18n.language, {
                    day: "2-digit",
                    month: "2-digit",
                  });
                  return (
                    <Pressable
                      key={m.uid}
                      style={[
                        s.mediaCard,
                        {
                          backgroundColor: colors.surface,
                          borderColor: colors.borderLight,
                        },
                      ]}
                      onPress={() => setZoomUri(uri)}
                    >
                      <Image source={{ uri }} style={s.mediaThumb} resizeMode="cover" />
                      <Body size={12.5} numberOfLines={1} style={{ color: colors.textSecondary }}>
                        {mine ? "Bạn" : name} · {stamp}
                      </Body>
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}
          </View>
        </SafeAreaView>
      </Modal>

      {/* Fullscreen Image Lightbox */}
      <Modal
        visible={!!zoomUri}
        transparent
        animationType="fade"
        onRequestClose={() => setZoomUri(null)}
      >
        <View style={s.zoomBackdrop}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("cancel")}
            onPress={() => setZoomUri(null)}
            style={[s.zoomClose, { top: Math.max((insets?.top ?? 0) + 12, 24) }]}
          >
            <MaterialCommunityIcons name="close" size={26} color="#FFFFFF" />
          </Pressable>
          {zoomUri && (
            <Image source={{ uri: zoomUri }} style={s.zoomImg} resizeMode="contain" />
          )}
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  room: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingRight: 4,
    minHeight: 54,
  },
  action: {
    width: 44,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  headerAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    marginRight: 8,
  },
  title: { fontWeight: "700", flex: 1, minWidth: 0, paddingRight: 4 },
  galleryContainer: { flex: 1 },
  galleryBody: { flex: 1 },
  emptyMediaWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 10,
  },
  mediaGrid: {
    padding: 14,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  mediaCard: {
    width: "48%",
    borderRadius: 14,
    padding: 8,
    borderWidth: 1,
    gap: 6,
  },
  mediaThumb: {
    width: "100%",
    height: 150,
    borderRadius: 10,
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
});
