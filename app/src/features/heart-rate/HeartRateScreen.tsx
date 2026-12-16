import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { Alert, Keyboard, Pressable, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { BackHeader, Body, Button, Field, Heading, Loading, Notice, Screen } from "../../components/CareUI";
import { useAuthStore } from "../../core/auth/useAuthStore";
import { shadows } from "../../core/theme/colors";
import { useColors } from "../../core/theme/useTheme";
import { heartRateForm, heartRateSources, type HeartRateInput, type HeartRateSource } from "./model";
import { addHeartRate, readHeartRatePage, removeHeartRate } from "./storage";

const sourceLabels = {
  PHONE: "heartRatePhone",
  WATCH: "heartRateWatch",
  MONITOR: "heartRateMonitor",
  OTHER: "heartRateOther",
} as const;

const sourceIcons = {
  PHONE: "cellphone",
  WATCH: "watch",
  MONITOR: "heart-pulse",
  OTHER: "dots-horizontal-circle-outline",
} as const;

type Draft = { bpm: string; systolic: string; diastolic: string; source: HeartRateSource | null };
type Write = { kind: "save"; input: HeartRateInput } | { kind: "delete"; id: number };

export function HeartRateTracker({
  owner,
  showTitle = true,
}: {
  owner: number;
  showTitle?: boolean;
}) {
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
    onSettled: () => {
      lock.current = false;
    },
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
  const latest = entries[0];
  const saving = write.isPending && write.variables.kind === "save";

  return (
    <View style={styles.container}>
      {latest && (
        <View style={[styles.latestCard, { backgroundColor: colors.primaryLight, borderColor: colors.primary }]}>
          <View style={[styles.badgeCircle, { backgroundColor: colors.surface }]}>
            <MaterialCommunityIcons name="heart-pulse" size={24} color={colors.primary} accessible={false} />
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Body size={16} style={{ color: colors.primaryDark, fontWeight: "800" }}>
              {`${t("latestVitalLabel")}: ${t("heartRateValue", { bpm: latest.bpm })}${
                latest.systolic != null && latest.diastolic != null
                  ? ` · ${latest.systolic}/${latest.diastolic} mmHg`
                  : ""
              }`}
            </Body>
            <Body size={13} style={{ color: colors.textSecondary }}>
              {t(sourceLabels[latest.source])} · {dateFormat.format(new Date(latest.recordedAt))}
            </Body>
          </View>
        </View>
      )}

      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.borderLight }]}>
        {showTitle && (
          <View style={styles.cardHeader}>
            <View style={[styles.headerIconBox, { backgroundColor: colors.danger }]}>
              <MaterialCommunityIcons name="heart-pulse" size={22} color={colors.dangerText} accessible={false} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Body size={20} style={{ fontWeight: "800", color: colors.textPrimary }}>
                {t("heartRateTitle")}
              </Body>
              <Body size={14} style={{ color: colors.textSecondary }}>
                {t("heartRateIntro")}
              </Body>
            </View>
          </View>
        )}

        <View style={[styles.hintChip, { backgroundColor: colors.surfaceWarm }]}>
          <Body size={13} style={{ color: colors.textSecondary }}>
            {t("bloodPressureRangeHint")}
          </Body>
        </View>

        <Controller
          name="bpm"
          control={control}
          render={({ field }) => (
            <Field
              label={t("heartRateBpm")}
              value={field.value}
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              placeholder="72"
              keyboardType="number-pad"
              editable={!write.isPending}
              error={!!errors.bpm}
            />
          )}
        />
        {errors.bpm && <Notice tone="danger" text={t("heartRateInvalid")} />}

        <View style={{ gap: 8 }}>
          <Body size={17} style={styles.emphasis}>{t("bloodPressureOptional")}</Body>
          <View style={styles.bpRow}>
            <View style={styles.bpCol}>
              <Controller
                name="systolic"
                control={control}
                render={({ field }) => (
                  <Field
                    label={t("systolicLabel")}
                    value={field.value}
                    onChangeText={field.onChange}
                    onBlur={field.onBlur}
                    placeholder="120"
                    keyboardType="number-pad"
                    editable={!write.isPending}
                    error={!!errors.systolic}
                  />
                )}
              />
            </View>
            <View style={styles.bpCol}>
              <Controller
                name="diastolic"
                control={control}
                render={({ field }) => (
                  <Field
                    label={t("diastolicLabel")}
                    value={field.value}
                    onChangeText={field.onChange}
                    onBlur={field.onBlur}
                    placeholder="80"
                    keyboardType="number-pad"
                    editable={!write.isPending}
                    error={!!errors.diastolic}
                  />
                )}
              />
            </View>
          </View>
        </View>
        {(errors.systolic || errors.diastolic) && <Notice tone="danger" text={t("bloodPressureInvalid")} />}

        <Controller
          name="source"
          control={control}
          render={({ field }) => (
            <View style={{ gap: 10 }} accessibilityRole="radiogroup" accessibilityLabel={t("heartRateSource")}>
              <Body size={17} style={styles.emphasis}>{t("heartRateSource")}</Body>
              <View style={styles.sourceGrid}>
                {heartRateSources.map(source => {
                  const checked = field.value === source;
                  const label = t(sourceLabels[source]);
                  return (
                    <Pressable
                      key={source}
                      accessibilityRole="radio"
                      accessibilityLabel={label}
                      accessibilityState={{ checked, disabled: write.isPending }}
                      disabled={write.isPending}
                      onPress={() => field.onChange(source)}
                      style={({ pressed }) => [
                        styles.sourceTile,
                        {
                          borderColor: checked ? colors.primary : colors.border,
                          backgroundColor: checked || pressed ? colors.primaryLight : colors.background,
                        },
                      ]}
                    >
                      <MaterialCommunityIcons
                        name={sourceIcons[source]}
                        size={22}
                        color={checked ? colors.primaryDark : colors.textSecondary}
                        accessible={false}
                      />
                      <Body
                        size={15}
                        style={{
                          flex: 1,
                          fontWeight: checked ? "700" : "500",
                          color: checked ? colors.primaryDark : colors.textPrimary,
                        }}
                      >
                        {label}
                      </Body>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )}
        />
        {errors.source && <Notice tone="danger" text={t("heartRateSourceRequired")} />}

        <Button
          title={t("heartRateSave")}
          busy={saving}
          disabled={write.isPending}
          onPress={() => { void onSave(); }}
        />

        {feedback && (
          <Notice tone="success" text={t(feedback)} />
        )}
        {write.isError && (
          <Notice
            tone="danger"
            text={t(write.variables?.kind === "delete" ? "heartRateDeleteError" : "heartRateSaveError")}
          />
        )}
        <Body size={14} style={{ color: colors.textSecondary }}>
          {t("heartRateLocal")}
        </Body>
      </View>

      <View style={styles.historyWrap}>
        <Heading>{t("heartRateHistory")}</Heading>
        {history.isPending && <Loading />}
        {history.isError && (
          <View style={{ gap: 10 }}>
            <Notice tone="danger" text={t("error")} />
            <Button
              title={t("retry")}
              variant="secondary"
              onPress={() => {
                if (history.isFetchNextPageError) void history.fetchNextPage();
                else void history.refetch();
              }}
            />
          </View>
        )}
        {history.isSuccess && entries.length === 0 && (
          <View style={[styles.emptyCard, { backgroundColor: colors.surface, borderColor: colors.borderLight }]}>
            <Body size={16} style={{ color: colors.textSecondary, textAlign: "center" }}>
              {t("heartRateEmpty")}
            </Body>
          </View>
        )}
        {entries.map(entry => {
          const time = dateFormat.format(new Date(entry.recordedAt));
          return (
            <View key={entry.id} style={[styles.entry, { borderColor: colors.borderLight, backgroundColor: colors.surface }]}>
              <View style={styles.entryTopRow}>
                <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                  <Body size={22} style={[styles.emphasis, { color: colors.textPrimary }]}>
                    {t("heartRateValue", { bpm: entry.bpm })}
                  </Body>
                  {entry.systolic != null && entry.diastolic != null && (
                    <Body size={16} style={{ color: colors.primaryDark, fontWeight: "700" }}>
                      {t("bloodPressureValue", { sys: entry.systolic, dia: entry.diastolic })}
                    </Body>
                  )}
                  <Body size={14} style={{ color: colors.textSecondary }}>
                    {t(sourceLabels[entry.source])} · {t("heartRateSavedAt", { time })}
                  </Body>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t("heartRateDeleteEntry", { bpm: entry.bpm, time })}
                  accessibilityState={{ disabled: write.isPending }}
                  disabled={write.isPending}
                  style={({ pressed }) => [
                    styles.deleteBtn,
                    { backgroundColor: pressed ? colors.danger : colors.surfaceWarm },
                  ]}
                  onPress={() =>
                    Alert.alert(t("heartRateDelete"), t("heartRateDeletePrompt"), [
                      { text: t("cancel"), style: "cancel" },
                      {
                        text: t("heartRateDelete"),
                        style: "destructive",
                        onPress: () => beginWrite({ kind: "delete", id: entry.id }),
                      },
                    ])
                  }
                >
                  <MaterialCommunityIcons name="trash-can-outline" size={20} color={colors.dangerText} accessible={false} />
                </Pressable>
              </View>
            </View>
          );
        })}
        {history.hasNextPage && !history.isFetchNextPageError && (
          <Button
            title={t("heartRateMore")}
            variant="secondary"
            busy={history.isFetchingNextPage}
            onPress={() => { void history.fetchNextPage(); }}
          />
        )}
      </View>
    </View>
  );
}

export function HeartRateScreen({ owner }: { owner: number }) {
  const { t } = useTranslation();
  const colors = useColors();

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <Screen>
        <BackHeader
          title={t("heartRateTitle")}
          onBack={() => {
            if (router.canGoBack()) router.back();
            else router.replace("/");
          }}
        />
        <HeartRateTracker owner={owner} showTitle={false} />
      </Screen>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  container: { gap: 16 },
  latestCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
  },
  badgeCircle: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: "center",
    justifyContent: "center",
  },
  card: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 18,
    gap: 14,
    ...shadows.subtle,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  headerIconBox: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  hintChip: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
  },
  emphasis: { fontWeight: "700" },
  bpRow: { flexDirection: "row", gap: 10 },
  bpCol: { flex: 1 },
  sourceGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  sourceTile: {
    width: "48%",
    minWidth: 140,
    flexGrow: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 54,
    borderWidth: 1.5,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  historyWrap: { gap: 12, marginTop: 4 },
  emptyCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 20,
  },
  entry: {
    borderWidth: 1,
    borderRadius: 18,
    padding: 14,
    ...shadows.subtle,
  },
  entryTopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  deleteBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
});
