import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useKeepAwake } from "expo-keep-awake";
import { router, useIsFocused } from "expo-router";
import { useState } from "react";
import { Linking, StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";
import { SafeAreaView } from "react-native-safe-area-context";
import { Body, Button, Heading, Notice, Screen } from "../../components/CareUI";
import { useColors } from "../../core/theme/useTheme";
import { useStepCounter } from "./useStepCounter";

const messages = {
  idle: "stepsReady",
  starting: "loading",
  counting: "stepsCounting",
  paused: "stepsPaused",
  unavailable: "stepsUnavailable",
  "expo-go": "stepsExpoGo",
  "permission-denied": "stepsDenied",
  "permission-blocked": "stepsBlocked",
  error: "stepsError",
} as const;

function KeepScreenAwake() {
  useKeepAwake(undefined, { suppressDeactivateWarnings: true });
  return null;
}

export function StepCounterScreen() {
  const { t, i18n } = useTranslation();
  const focused = useIsFocused();
  const colors = useColors();
  const { steps, status, start, pause, reset } = useStepCounter(focused);
  const [settingsError, setSettingsError] = useState(false);
  const counting = status === "counting";
  const starting = status === "starting";
  const canStart = status !== "unavailable" && status !== "expo-go";
  const startLabel = status === "paused" ? "stepsResume"
    : status === "idle" || starting ? "stepsStart" : "retry";
  const total = new Intl.NumberFormat(i18n.resolvedLanguage).format(steps);

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
      {counting && focused && <KeepScreenAwake />}
      <Screen>
        <Heading>{t("stepsTitle")}</Heading>
        <View style={[styles.counter, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <MaterialCommunityIcons name="walk" size={36} color={colors.primary} accessible={false} />
          <Body size={44} style={[styles.number, { color: colors.primaryDark }]}>{t("stepsTotal", { total })}</Body>
        </View>
        <Body accessibilityLiveRegion="polite">{t(messages[status])}</Body>
        {canStart && (
          <Button
            title={t(counting ? "stepsPause" : startLabel)}
            busy={starting}
            onPress={() => {
              if (counting) pause();
              else {
                setSettingsError(false);
                void start();
              }
            }}
          />
        )}
        {status === "permission-blocked" && (
          <Button
            title={t("stepsSettings")}
            variant="secondary"
            onPress={() => {
              setSettingsError(false);
              void Linking.openSettings().catch(() => setSettingsError(true));
            }}
          />
        )}
        {settingsError && <Notice tone="danger" text={t("stepsSettingsError")} />}
        {steps > 0 && !counting && !starting && (
          <Button title={t("stepsReset")} onPress={reset} variant="secondary" />
        )}
        <Body>{t("stepsForeground")}</Body>
        <Button title={t("back")} variant="secondary" onPress={() => {
          pause();
          if (router.canGoBack()) router.back();
          else router.replace("/");
        }} />
      </Screen>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  counter: { alignItems: "center", gap: 8, padding: 24, borderWidth: 1, borderRadius: 18 },
  number: { fontWeight: "700", textAlign: "center", fontVariant: ["tabular-nums"] },
});
