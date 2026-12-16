import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { z } from "zod";
import { BackIconButton, Notice } from "../../components/CareUI";
import { useAuthStore } from "../../core/auth/useAuthStore";
import { useColors } from "../../core/theme/useTheme";
import { ChatRoom } from "./ChatRoom";

export function FriendChatScreen({ handle }: { handle: string }) {
  const owner = useAuthStore((s) => s.userId);
  const colors = useColors();
  const { t } = useTranslation();
  const valid = z.string().uuid().safeParse(handle).success;
  const back = () =>
    router.canGoBack() ? router.back() : router.replace("/friends");
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      {valid && owner ? (
        <ChatRoom
          key={owner + handle}
          owner={owner}
          peer={handle}
          name={t("friendsName", { code: handle.slice(0, 5).toUpperCase() })}
          onBack={back}
        />
      ) : (
        <View style={{ padding: 16, gap: 12 }}>
          <BackIconButton onPress={back} />
          <Notice tone="warning" text={t("inboxGone")} />
        </View>
      )}
    </SafeAreaView>
  );
}
