import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useState } from "react";
import { Linking, Platform, Pressable, StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";
import { SafeAreaView } from "react-native-safe-area-context";
import { Body, Button, Heading, Notice, Screen } from "../../components/CareUI";
import { useColors } from "../../core/theme/useTheme";
import { useStepCounter } from "./useStepCounter";

export function TodaySteps() {
  const { t, i18n } = useTranslation();
  const colors = useColors();
  const { steps, status } = useStepCounter();
  const total = new Intl.NumberFormat(i18n.resolvedLanguage).format(steps);
  const value =
    status === "stepsCounting" || steps > 0
      ? t("stepsToday", { total })
      : t("stepsTitle");
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={value}
      accessibilityHint={t("stepsHistory")}
      onPress={() => router.push("/steps")}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          opacity: pressed ? 0.7 : 1,
        },
      ]}
    >
      <MaterialCommunityIcons
        name="walk"
        size={30}
        color={colors.primary}
        accessible={false}
      />
      <View style={{ flex: 1 }}>
        <Body
          size={22}
          style={{ fontWeight: "700", color: colors.primaryDark }}
        >
          {value}
        </Body>
        <Body size={16}>
          {t(status === "stepsCounting" ? "stepsHistory" : status)}
        </Body>
      </View>
      <MaterialCommunityIcons
        name="chevron-right"
        size={26}
        color={colors.primary}
        accessible={false}
      />
    </Pressable>
  );
}

export function StepCounterScreen() {
  const { t, i18n } = useTranslation();
  const colors = useColors();
  const { steps, status, days, today, retry } = useStepCounter();
  const [error, setError] = useState(false);
  const number = new Intl.NumberFormat(i18n.resolvedLanguage);
  const date = new Intl.DateTimeFormat(i18n.resolvedLanguage, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const history = Object.keys(days)
    .filter((day) => day < today)
    .sort()
    .reverse()
    .slice(0, 30);
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <Screen>
        <Heading>{t("stepsDaily")}</Heading>
        <Body
          size={40}
          style={{ fontWeight: "700", color: colors.primaryDark }}
        >
          {t("stepsTotal", { total: number.format(steps) })}
        </Body>
        <Body>{t(status)}</Body>
        {status === "stepsCounting" && Platform.OS === "android" && (
          <Body>{t("stepsBackground")}</Body>
        )}
        {(status === "stepsDenied" || status === "stepsError") && (
          <Button title={t("retry")} onPress={retry} />
        )}
        {(status === "stepsBlocked" ||
          status === "stepsError" ||
          status === "stepsCounting") && (
          <Button
            title={t("stepsSettings")}
            variant="secondary"
            onPress={() => {
              setError(false);
              void Linking.openSettings().catch(() => setError(true));
            }}
          />
        )}
        {error && <Notice tone="danger" text={t("stepsSettingsError")} />}
        <Heading>{t("stepsHistory")}</Heading>
        {!history.length && <Body>{t("stepsEmpty")}</Body>}
        {history.map((day) => (
          <View key={day} style={[styles.row, { borderColor: colors.border }]}>
            <Body>{date.format(new Date(day + "T12:00:00"))}</Body>
            <Body style={{ fontWeight: "700" }}>
              {t("stepsTotal", { total: number.format(days[day]) })}
            </Body>
          </View>
        ))}
        <Button
          title={t("back")}
          variant="secondary"
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace("/");
          }}
        />
      </Screen>
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  row: {
    minHeight: 60,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
  },
});
