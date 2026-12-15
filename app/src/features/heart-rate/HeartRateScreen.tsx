import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { Alert, Keyboard, Pressable, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Body, Button, Field, Heading, Loading, Notice, Screen, Section } from "../../components/CareUI";
import { useAuthStore } from "../../core/auth/useAuthStore";
import { useColors } from "../../core/theme/useTheme";
import { heartRateForm, heartRateSources, type HeartRateInput, type HeartRateSource } from "./model";
import { addHeartRate, readHeartRatePage, removeHeartRate } from "./storage";

const sourceLabels = { PHONE: "heartRatePhone", WATCH: "heartRateWatch", MONITOR: "heartRateMonitor", OTHER: "heartRateOther" } as const;
type Draft = { bpm: string; systolic: string; diastolic: string; source: HeartRateSource | null };
type Write = { kind: "save"; input: HeartRateInput } | { kind: "delete"; id: number };

export function HeartRateScreen({ owner }: { owner: number }) {
  const { t, i18n } = useTranslation();
  const colors = useColors();
  const client = useQueryClient();
  const key = ["heartRateLog", owner] as const;
  const lock = useRef(false);
  const [feedback, setFeedback] = useState<"heartRateSaved" | "heartRateDeleted" | null>(null);
  const { control, handleSubmit, setError, reset, formState: { errors } } = useForm<Draft>({
    defaultValues: { bpm: "", systolic: "", diastolic: "", source: null },
  });

  const history = useInfiniteQuery({
    queryKey: key,
    initialPageParam: null as number | null,
    queryFn: ({ pageParam }) => readHeartRatePage(owner, pageParam),
    getNextPageParam: page => page.nextPage,
    networkMode: "always",
  });
  const write = useMutation({
    networkMode: "always",
    mutationFn: (operation: Write) => operation.kind === "save"
      ? addHeartRate(owner, operation.input)
      : removeHeartRate(owner, operation.id),
    onSuccess: async (_, operation) => {
      if (operation.kind === "save") reset();
      setFeedback(operation.kind === "save" ? "heartRateSaved" : "heartRateDeleted");
      await client.invalidateQueries({ queryKey: key });
    },
    onSettled: () => { lock.current = false; },
  });

  function beginWrite(operation: Write) {
    const session = useAuthStore.getState();
    if (lock.current || session.userId !== owner || session.role !== "ELDERLY") return;
    lock.current = true;
    setFeedback(null);
    write.mutate(operation);
  }

  function onSave() {
    return handleSubmit(values => {
      const result = heartRateForm.safeParse(values);
      if (!result.success) {
        for (const issue of result.error.issues) {
          if (issue.path[0] === "bpm") setError("bpm", { type: "validate" });
          if (issue.path[0] === "systolic") setError("systolic", { type: "validate" });
          if (issue.path[0] === "diastolic") setError("diastolic", { type: "validate" });
          if (issue.path[0] === "source") setError("source", { type: "validate" });
        }
        return;
      }
      Keyboard.dismiss();
      beginWrite({ kind: "save", input: result.data });
    })();
  }

  const dateFormat = new Intl.DateTimeFormat(i18n.resolvedLanguage, { dateStyle: "medium", timeStyle: "short" });
  const entries = history.data?.pages.flatMap(page => page.records) ?? [];
  const saving = write.isPending && write.variables.kind === "save";

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <Screen>
        <Button title={t("back")} variant="secondary" disabled={write.isPending} onPress={() => {
          if (router.canGoBack()) router.back();
          else router.replace("/");
        }} />
        <Heading>{t("heartRateTitle")}</Heading>
        <Body>{t("heartRateIntro")}</Body>
        <Controller name="bpm" control={control} render={({ field }) => (
          <Field label={t("heartRateBpm")} value={field.value} onChangeText={field.onChange}
            onBlur={field.onBlur} keyboardType="number-pad" editable={!write.isPending} error={!!errors.bpm} />
        )} />
        {errors.bpm && <Notice tone="danger" text={t("heartRateInvalid")} />}
        <Body style={styles.emphasis}>{t("bloodPressureOptional")}</Body>
        <View style={styles.bpRow}>
          <View style={styles.bpCol}>
            <Controller name="systolic" control={control} render={({ field }) => (
              <Field label={t("systolicLabel")} value={field.value} onChangeText={field.onChange}
                onBlur={field.onBlur} keyboardType="number-pad" editable={!write.isPending} error={!!errors.systolic} />
            )} />
          </View>
          <View style={styles.bpCol}>
            <Controller name="diastolic" control={control} render={({ field }) => (
              <Field label={t("diastolicLabel")} value={field.value} onChangeText={field.onChange}
                onBlur={field.onBlur} keyboardType="number-pad" editable={!write.isPending} error={!!errors.diastolic} />
            )} />
          </View>
        </View>
        {(errors.systolic || errors.diastolic) && <Notice tone="danger" text={t("bloodPressureInvalid")} />}
        <Controller name="source" control={control} render={({ field }) => (
          <View style={styles.options} accessibilityRole="radiogroup" accessibilityLabel={t("heartRateSource")}>
            <Body style={styles.emphasis}>{t("heartRateSource")}</Body>
            {heartRateSources.map(source => {
              const checked = field.value === source;
              const label = t(sourceLabels[source]);
              return (
                <Pressable key={source} accessibilityRole="radio" accessibilityLabel={label}
                  accessibilityState={{ checked, disabled: write.isPending }} disabled={write.isPending}
                  onPress={() => field.onChange(source)}
                  style={({ pressed }) => [styles.option, {
                    borderColor: checked ? colors.primary : colors.border,
                    backgroundColor: checked || pressed ? colors.primaryLight : colors.surface,
                  }]}>
                  <Body style={[styles.marker, { color: colors.primary }]} accessible={false}>{checked ? "◉" : "○"}</Body>
                  <Body>{label}</Body>
                </Pressable>
              );
            })}
          </View>
        )} />
        {errors.source && <Notice tone="danger" text={t("heartRateSourceRequired")} />}
        <Button title={t("heartRateSave")} busy={saving} disabled={write.isPending} onPress={() => { void onSave(); }} />
        {feedback && <Body accessibilityLiveRegion="polite" style={{ color: colors.successText }}>{t(feedback)}</Body>}
        {write.isError && <Notice tone="danger" text={t(write.variables?.kind === "delete" ? "heartRateDeleteError" : "heartRateSaveError")} />}
        <Body>{t("heartRateLocal")}</Body>
        <Section>
          <Heading>{t("heartRateHistory")}</Heading>
          {history.isPending && <Loading />}
          {history.isError && <>
            <Notice tone="danger" text={t("error")} />
            <Button title={t("retry")} variant="secondary" onPress={() => {
              if (history.isFetchNextPageError) void history.fetchNextPage();
              else void history.refetch();
            }} />
          </>}
          {history.isSuccess && entries.length === 0 && <Body>{t("heartRateEmpty")}</Body>}
          {entries.map(entry => {
            const time = dateFormat.format(new Date(entry.recordedAt));
            return (
              <View key={entry.id} style={[styles.entry, { borderColor: colors.border, backgroundColor: colors.surface }]}>
                <Body size={24} style={styles.emphasis}>{t("heartRateValue", { bpm: entry.bpm })}</Body>
                {entry.systolic != null && entry.diastolic != null && (
                  <Body>{t("bloodPressureValue", { sys: entry.systolic, dia: entry.diastolic })}</Body>
                )}
                <Body>{t(sourceLabels[entry.source])}</Body>
                <Body style={{ color: colors.textSecondary }}>{t("heartRateSavedAt", { time })}</Body>
                <Pressable accessibilityRole="button" accessibilityLabel={t("heartRateDeleteEntry", { bpm: entry.bpm, time })}
                  accessibilityState={{ disabled: write.isPending }} disabled={write.isPending}
                  style={({ pressed }) => [styles.delete, { backgroundColor: pressed ? colors.danger : colors.surface }]}
                  onPress={() => Alert.alert(t("heartRateDelete"), t("heartRateDeletePrompt"), [
                    { text: t("cancel"), style: "cancel" },
                    { text: t("heartRateDelete"), style: "destructive", onPress: () => beginWrite({ kind: "delete", id: entry.id }) },
                  ])}>
                  <Body style={{ color: colors.dangerText }}>{t("heartRateDelete")}</Body>
                </Pressable>
              </View>
            );
          })}
          {history.hasNextPage && !history.isFetchNextPageError && (
            <Button title={t("heartRateMore")} variant="secondary" busy={history.isFetchingNextPage}
              onPress={() => { void history.fetchNextPage(); }} />
          )}
        </Section>
      </Screen>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  emphasis: { fontWeight: "700" },
  bpRow: { flexDirection: "row", gap: 10 },
  bpCol: { flex: 1 },
  options: { gap: 8 },
  option: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, borderWidth: 1.5, borderRadius: 12, padding: 12 },
  marker: { flexShrink: 0 },
  entry: { borderWidth: 1, borderRadius: 16, padding: 16, gap: 4 },
  delete: { alignSelf: "flex-start", justifyContent: "center", minHeight: 56, paddingHorizontal: 12, borderRadius: 10 },
});
