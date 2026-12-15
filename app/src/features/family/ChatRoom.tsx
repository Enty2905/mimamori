import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useContext } from "react";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import {
  Alert,
  KeyboardAvoidingView,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { Body, Notice } from "../../components/CareUI";
import { useColors } from "../../core/theme/useTheme";
import { VoiceBox } from "./VoiceBox";
import { openCall } from "../calls/store";

export function ChatRoom({
  owner,
  peer,
  name,
  onBack,
  offline = false,
}: {
  owner: number;
  peer: string | number;
  name: string;
  onBack: () => void;
  offline?: boolean;
}) {
  const { t } = useTranslation();
  const colors = useColors();
  const insets = useContext(SafeAreaInsetsContext);
  const friend = typeof peer === "string";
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
            size={28}
            color={colors.primary}
          />
        </Pressable>
        {!friend && (
          <MaterialCommunityIcons name="pin" size={20} color={colors.primary} />
        )}
        <Body accessibilityRole="header" numberOfLines={2} style={s.title}>
          {name}
        </Body>
        {friend && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("videoCall")}
            disabled={offline}
            onPress={() =>
              Alert.alert(t("videoCall") + " · " + name, t("videoNotice"), [
                { text: t("cancel"), style: "cancel" },
                {
                  text: t("videoCall"),
                  onPress: () => openCall({ owner, peer }),
                },
              ])
            }
            style={({ pressed }) => [
              s.action,
              { opacity: offline ? 0.35 : pressed ? 0.55 : 1 },
            ]}
          >
            <MaterialCommunityIcons
              name="video-outline"
              size={32}
              color={colors.primary}
            />
          </Pressable>
        )}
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
            size={26}
            color={colors.primary}
          />
        </Pressable>
      </View>
      {offline && <Notice tone="warning" text={t("inboxError")} />}
      <VoiceBox standalone owner={owner} peer={peer} />
    </KeyboardAvoidingView>
  );
}
const s = StyleSheet.create({
  room: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  action: {
    width: 56,
    height: 56,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { fontWeight: "700", flex: 1, paddingHorizontal: 6 },
});
