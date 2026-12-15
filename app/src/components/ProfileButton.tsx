import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, View } from "react-native";
import { useColors } from "../core/theme/useTheme";

export function ProfileButton({ onPress }: { onPress: () => void }) {
  const { t } = useTranslation();
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("profileShortcut")}
      onPress={onPress}
      style={({ pressed }) => [s.hit, { opacity: pressed ? 0.65 : 1 }]}
    >
      <View style={[s.circle, { backgroundColor: colors.primaryLight }]}>
        <MaterialCommunityIcons
          name="account-outline"
          size={28}
          color={colors.primary}
        />
      </View>
    </Pressable>
  );
}
const s = StyleSheet.create({
  hit: {
    width: 56,
    height: 56,
    alignItems: "center",
    justifyContent: "center",
  },
  circle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
});
