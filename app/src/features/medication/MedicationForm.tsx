import React, { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Controller, useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { useTranslation } from "react-i18next";
import { useMutation } from "@tanstack/react-query";
import { Feather, MaterialCommunityIcons } from "@expo/vector-icons";
import { CareText as Text } from "../../components/CareText";
import { Notice } from "../../components/CareUI";
import { careApi, Medication } from "../../core/api/careApi";
import { dateInZone, deviceTimeZone } from "../../core/config/time";
import { queryClient } from "../../core/api/queryClient";
import { colors as baseColors, shadows } from "../../core/theme/colors";
import { useColors } from "../../core/theme/useTheme";
import { useAccessibilityStore } from "../../core/accessibility/useAccessibilityStore";
import { addDaysToIsoDate } from "../../core/utils/caregiverHelpers";
import { pickImageFromSource } from "../../core/utils/imagePickerHelper";

const schema = z.object({
  name: z.string().trim().min(1).max(100),
  dosage: z.string().trim().min(1).max(50),
  instructions: z.string().max(1000),
  times: z.string().min(1),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string(),
  timeZone: z.string().min(1),
});
type Values = z.infer<typeof schema>;

const PRESET_DOSAGES = ["1/2 viên", "1 viên", "2 viên", "1 gói"];
const PRESET_TIMES = ["07:00", "08:00", "11:30", "12:00", "18:00", "20:00", "21:00"];
const PRESET_INSTRUCTIONS = [
  "Sau ăn 15 phút",
  "Trước ăn 30 phút",
  "Trong bữa ăn",
  "Trước khi ngủ",
];
const DURATION_OPTIONS: Array<{ label: string; days: number | null }> = [
  { label: "Dùng lâu dài", days: null },
  { label: "5 ngày", days: 5 },
  { label: "7 ngày", days: 7 },
  { label: "14 ngày", days: 14 },
  { label: "30 ngày", days: 30 },
];

export function MedicationForm({
  elderlyId,
  medication,
  onClose,
}: {
  elderlyId?: number;
  medication?: Medication;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const colors = useColors();
  const { fs } = useAccessibilityStore();
  const styles = useMemo(() => buildStyles(colors), [colors]);
  const zone = medication?.timeZone || deviceTimeZone();

  const form = useForm<Values>({
    defaultValues: {
      name: medication?.name || "",
      dosage: medication?.dosage || "1 viên",
      instructions: medication?.instructions || "",
      times:
        medication?.schedules
          .map((item) => item.reminderTime.slice(0, 5))
          .join(", ") || "08:00",
      startDate: medication?.startDate || dateInZone(new Date(), zone),
      endDate: medication?.endDate || "",
      timeZone: zone,
    },
  });

  const watchedTimes = useWatch({ control: form.control, name: "times" }) || "";
  const watchedStartDate = useWatch({ control: form.control, name: "startDate" }) || "";
  const watchedEndDate = useWatch({ control: form.control, name: "endDate" }) || "";
  const watchedDosage = useWatch({ control: form.control, name: "dosage" }) || "";
  const watchedInstructions = useWatch({ control: form.control, name: "instructions" }) || "";

  const [scanning, setScanning] = useState(false);
  const [scanPreviewUri, setScanPreviewUri] = useState<string | null>(null);
  const [scanBanner, setScanBanner] = useState<{
    tone: "success" | "warning" | "danger";
    text: string;
  } | null>(null);

  const activeTimeList = watchedTimes
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

  const togglePresetTime = (time: string) => {
    const exists = activeTimeList.includes(time);
    const next = exists
      ? activeTimeList.filter((item) => item !== time)
      : [...activeTimeList, time].sort();
    form.setValue("times", next.join(", "));
  };

  const handleScanImage = async (source: "camera" | "library") => {
    if (scanning) return;
    setScanBanner(null);
    try {
      const picked = await pickImageFromSource(source);
      if (!picked) return;
      setScanPreviewUri(picked.uri);
      setScanning(true);
      const result = await careApi.scanMedicationImage({
        imageBase64: picked.base64,
        mimeType: picked.mimeType,
      });

      if (result.name) form.setValue("name", result.name);
      if (result.dosage) form.setValue("dosage", result.dosage);
      if (result.times.length > 0) form.setValue("times", result.times.join(", "));
      const noteParts = [result.instructions, result.notes].filter(
        (v) => v && v.trim().length > 0,
      );
      if (noteParts.length > 0) {
        form.setValue("instructions", noteParts.join(" • "));
      }
      setScanBanner({
        tone: "success",
        text: "Đã tự điền thông tin từ ảnh thuốc. Vui lòng kiểm tra lại trước khi lưu.",
      });
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : "Chưa đọc được thông tin từ ảnh. Vui lòng chụp rõ hơn hoặc nhập thủ công.";
      setScanBanner({ tone: "danger", text: msg });
      if (Platform.OS !== "web") {
        Alert.alert("Quét ảnh thuốc", msg);
      }
    } finally {
      setScanning(false);
    }
  };

  const save = useMutation({
    mutationFn: async (values: Values) => {
      const valid = schema.safeParse(values);
      const times = values.times
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);
      if (
        !valid.success ||
        !elderlyId ||
        times.length === 0 ||
        times.length > 8 ||
        !times.every((time) => /^([01]\d|2[0-3]):[0-5]\d$/.test(time)) ||
        new Set(times).size !== times.length
      ) {
        throw new Error("Invalid form");
      }
      await careApi.saveMedication(
        {
          ...valid.data,
          elderlyId,
          endDate: values.endDate.trim() || null,
          reminderTimes: times.map((time) => time + ":00"),
        },
        medication?.id,
      );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["medications"] });
      void queryClient.invalidateQueries({ queryKey: ["doses"] });
      onClose();
    },
  });

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        {/* Top Bar with Back Arrow on the top-left */}
        <View style={styles.topHeader}>
          <TouchableOpacity
            style={styles.backBtn}
            onPress={onClose}
            disabled={save.isPending}
            accessibilityRole="button"
            accessibilityLabel={t("back")}
          >
            <Feather name="arrow-left" size={22} color={colors.textPrimary} />
          </TouchableOpacity>
          <View style={styles.headerTextCol}>
            <Text style={[styles.headerTitle, { fontSize: fs(19) }]} numberOfLines={1}>
              {t(medication ? "editMedication" : "addMedication")}
            </Text>
            <Text style={[styles.headerSub, { fontSize: fs(12) }]} numberOfLines={1}>
              {t("noMedicationHelp")}
            </Text>
          </View>
          <TouchableOpacity
            style={[styles.topSaveChip, save.isPending && { opacity: 0.6 }]}
            disabled={save.isPending}
            onPress={() => {
              void form.handleSubmit((values) => save.mutate(values))();
            }}
          >
            <Text style={[styles.topSaveChipText, { fontSize: fs(13) }]}>
              {t("save")}
            </Text>
          </TouchableOpacity>
        </View>

        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* AI Scan Medicine Card */}
          <View style={styles.scanCard}>
            <View style={styles.scanHeaderRow}>
              <View style={styles.scanIconBadge}>
                <MaterialCommunityIcons
                  name="line-scan"
                  size={20}
                  color={colors.primary}
                />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[styles.scanTitle, { fontSize: fs(15) }]}>
                  {t("scanMedPhoto")}
                </Text>
                <Text style={[styles.scanSub, { fontSize: fs(12.5) }]}>
                  {t("scanMedSub")}
                </Text>
              </View>
              {scanPreviewUri && (
                <Image source={{ uri: scanPreviewUri }} style={styles.scanPreviewImg} />
              )}
            </View>

            <View style={styles.scanActionsRow}>
              <TouchableOpacity
                style={[styles.scanBtn, styles.scanBtnPrimary]}
                onPress={() => void handleScanImage("camera")}
                disabled={scanning || save.isPending}
              >
                {scanning ? (
                  <ActivityIndicator size="small" color={colors.textInverse} />
                ) : (
                  <Feather name="camera" size={16} color={colors.textInverse} />
                )}
                <Text style={[styles.scanBtnPrimaryText, { fontSize: fs(13.5) }]}>
                  {scanning ? "Đang đọc ảnh..." : "Chụp ảnh thuốc"}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.scanBtn, styles.scanBtnSecondary]}
                onPress={() => void handleScanImage("library")}
                disabled={scanning || save.isPending}
              >
                <Feather name="image" size={16} color={colors.primary} />
                <Text style={[styles.scanBtnSecondaryText, { fontSize: fs(13.5) }]}>
                  Chọn ảnh có sẵn
                </Text>
              </TouchableOpacity>
            </View>
            {scanBanner && (
              <View style={{ marginTop: 8 }}>
                <Notice tone={scanBanner.tone} text={scanBanner.text} />
              </View>
            )}
          </View>

          {/* Card 1: Basic Info */}
          <View style={styles.card}>
            <Text style={[styles.sectionTitle, { fontSize: fs(15) }]}>
              Thông tin thuốc
            </Text>

            <Text style={[styles.fieldLabel, { fontSize: fs(13) }]}>
              {t("medicationName")} *
            </Text>
            <Controller
              name="name"
              control={form.control}
              render={({ field: { value, onChange, onBlur } }) => (
                <View style={styles.inputBox}>
                  <MaterialCommunityIcons name="pill" size={18} color={colors.primary} />
                  <TextInput
                    style={[styles.textInput, { fontSize: fs(16) }]}
                    placeholder="Ví dụ: Amlodipine 5mg"
                    placeholderTextColor={colors.textMuted}
                    value={value}
                    onChangeText={onChange}
                    onBlur={onBlur}
                    accessibilityLabel={t("medicationName")}
                  />
                </View>
              )}
            />

            <Text style={[styles.fieldLabel, { fontSize: fs(13) }]}>
              {t("dosage")} *
            </Text>
            <Controller
              name="dosage"
              control={form.control}
              render={({ field: { value, onChange, onBlur } }) => (
                <View style={styles.inputBox}>
                  <Feather name="layers" size={17} color={colors.primary} />
                  <TextInput
                    style={[styles.textInput, { fontSize: fs(16) }]}
                    placeholder="Ví dụ: 1 viên"
                    placeholderTextColor={colors.textMuted}
                    value={value}
                    onChangeText={onChange}
                    onBlur={onBlur}
                    accessibilityLabel={t("dosage")}
                  />
                </View>
              )}
            />
            <View style={styles.chipWrap}>
              {PRESET_DOSAGES.map((item) => {
                const active = watchedDosage.trim() === item;
                return (
                  <TouchableOpacity
                    key={item}
                    style={[styles.chip, active && styles.chipActive]}
                    onPress={() => form.setValue("dosage", item)}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        { fontSize: fs(12.5) },
                        active && styles.chipTextActive,
                      ]}
                    >
                      {item}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Card 2: Schedule & Duration */}
          <View style={styles.card}>
            <Text style={[styles.sectionTitle, { fontSize: fs(15) }]}>
              Lịch nhắc & Thời gian
            </Text>

            <Text style={[styles.fieldLabel, { fontSize: fs(13) }]}>
              Chọn nhanh giờ uống
            </Text>
            <View style={styles.chipWrap}>
              {PRESET_TIMES.map((time) => {
                const active = activeTimeList.includes(time);
                return (
                  <TouchableOpacity
                    key={time}
                    style={[styles.chip, active && styles.chipActive]}
                    onPress={() => togglePresetTime(time)}
                  >
                    <Feather
                      name="clock"
                      size={12}
                      color={active ? colors.textInverse : colors.primary}
                    />
                    <Text
                      style={[
                        styles.chipText,
                        { fontSize: fs(12.5) },
                        active && styles.chipTextActive,
                      ]}
                    >
                      {time}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={[styles.fieldLabel, { fontSize: fs(13) }]}>
              {t("reminderTime")} *
            </Text>
            <Controller
              name="times"
              control={form.control}
              render={({ field: { value, onChange, onBlur } }) => (
                <View style={styles.inputBox}>
                  <Feather name="bell" size={17} color={colors.primary} />
                  <TextInput
                    style={[styles.textInput, { fontSize: fs(16) }]}
                    placeholder="08:00, 20:00"
                    placeholderTextColor={colors.textMuted}
                    value={value}
                    onChangeText={onChange}
                    onBlur={onBlur}
                    accessibilityLabel={t("reminderTime")}
                    autoCapitalize="none"
                  />
                </View>
              )}
            />
            <Text style={[styles.helperText, { fontSize: fs(12) }]}>
              {t("multipleTimes")}
            </Text>

            <View style={styles.twoColRow}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[styles.fieldLabel, { fontSize: fs(13) }]}>
                  {t("startDate")}
                </Text>
                <Controller
                  name="startDate"
                  control={form.control}
                  render={({ field: { value, onChange, onBlur } }) => (
                    <View style={styles.inputBox}>
                      <TextInput
                        style={[styles.textInput, { fontSize: fs(14.5) }]}
                        value={value}
                        onChangeText={onChange}
                        onBlur={onBlur}
                        accessibilityLabel={t("startDate")}
                        autoCapitalize="none"
                      />
                    </View>
                  )}
                />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[styles.fieldLabel, { fontSize: fs(13) }]}>
                  {t("endDate")}
                </Text>
                <Controller
                  name="endDate"
                  control={form.control}
                  render={({ field: { value, onChange, onBlur } }) => (
                    <View style={styles.inputBox}>
                      <TextInput
                        style={[styles.textInput, { fontSize: fs(14.5) }]}
                        placeholder="Không giới hạn"
                        placeholderTextColor={colors.textMuted}
                        value={value}
                        onChangeText={onChange}
                        onBlur={onBlur}
                        accessibilityLabel={t("endDate")}
                        autoCapitalize="none"
                      />
                    </View>
                  )}
                />
              </View>
            </View>

            <View style={styles.chipWrap}>
              {DURATION_OPTIONS.map((opt) => {
                const expectedEnd =
                  opt.days === null
                    ? ""
                    : /^\d{4}-\d{2}-\d{2}$/.test(watchedStartDate)
                      ? addDaysToIsoDate(watchedStartDate, opt.days - 1)
                      : "";
                const active = watchedEndDate === expectedEnd;
                return (
                  <TouchableOpacity
                    key={opt.label}
                    style={[styles.chip, active && styles.chipActive]}
                    onPress={() => form.setValue("endDate", expectedEnd)}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        { fontSize: fs(12) },
                        active && styles.chipTextActive,
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Card 3: Instructions & Timezone */}
          <View style={styles.card}>
            <Text style={[styles.sectionTitle, { fontSize: fs(15) }]}>
              Ghi chú & Múi giờ
            </Text>

            <Text style={[styles.fieldLabel, { fontSize: fs(13) }]}>
              {t("instructions")}
            </Text>
            <Controller
              name="instructions"
              control={form.control}
              render={({ field: { value, onChange, onBlur } }) => (
                <View style={styles.inputBox}>
                  <Feather name="file-text" size={17} color={colors.primary} />
                  <TextInput
                    style={[styles.textInput, { fontSize: fs(15) }]}
                    placeholder="Ví dụ: Uống sau ăn sáng 15 phút"
                    placeholderTextColor={colors.textMuted}
                    value={value}
                    onChangeText={onChange}
                    onBlur={onBlur}
                    accessibilityLabel={t("instructions")}
                  />
                </View>
              )}
            />
            <View style={styles.chipWrap}>
              {PRESET_INSTRUCTIONS.map((item) => {
                const active = watchedInstructions.trim() === item;
                return (
                  <TouchableOpacity
                    key={item}
                    style={[styles.chip, active && styles.chipActive]}
                    onPress={() => form.setValue("instructions", item)}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        { fontSize: fs(12) },
                        active && styles.chipTextActive,
                      ]}
                    >
                      {item}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={[styles.fieldLabel, { fontSize: fs(13), marginTop: 14 }]}>
              {t("timeZone")}
            </Text>
            <Controller
              control={form.control}
              name="timeZone"
              render={({ field: { value, onChange } }) => (
                <View style={styles.zoneRow}>
                  {[
                    ["Asia/Ho_Chi_Minh", "zoneVietnam"],
                    ["Asia/Tokyo", "zoneJapan"],
                  ].map(([zId, label]) => {
                    const active = value === zId;
                    return (
                      <TouchableOpacity
                        key={zId}
                        style={[styles.zonePill, active && styles.zonePillActive]}
                        onPress={() => onChange(zId)}
                      >
                        <Text
                          style={[
                            styles.zonePillText,
                            { fontSize: fs(13.5) },
                            active && styles.zonePillTextActive,
                          ]}
                        >
                          {t(label)}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}
            />
          </View>

          {save.isError && (
            <Notice
              tone="danger"
              text={t(
                save.error instanceof Error && save.error.message === "Invalid form"
                  ? "invalidForm"
                  : "error",
              )}
            />
          )}

          <TouchableOpacity
            style={[styles.primarySaveBtn, save.isPending && { opacity: 0.65 }]}
            disabled={save.isPending}
            onPress={() => {
              void form.handleSubmit((values) => save.mutate(values))();
            }}
          >
            {save.isPending ? (
              <ActivityIndicator size="small" color={colors.textInverse} />
            ) : (
              <>
                <Feather
                  name="check-circle"
                  size={18}
                  color={colors.textInverse}
                  style={{ marginRight: 8 }}
                />
                <Text style={[styles.primarySaveBtnText, { fontSize: fs(16) }]}>
                  {t("save")}
                </Text>
              </>
            )}
          </TouchableOpacity>
          <View style={{ height: 24 }} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const buildStyles = (colors: typeof baseColors) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: colors.background,
    },
    flex: {
      flex: 1,
    },
    topHeader: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingHorizontal: 14,
      paddingVertical: 10,
      backgroundColor: colors.surface,
      borderBottomWidth: 1,
      borderBottomColor: colors.borderLight,
    },
    backBtn: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: colors.surfaceWarm,
      alignItems: "center",
      justifyContent: "center",
      flexShrink: 0,
    },
    headerTextCol: {
      flex: 1,
      minWidth: 0,
    },
    headerTitle: {
      fontWeight: "800",
      color: colors.textPrimary,
    },
    headerSub: {
      color: colors.textSecondary,
      marginTop: 1,
    },
    topSaveChip: {
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: 12,
      backgroundColor: colors.primary,
      flexShrink: 0,
    },
    topSaveChipText: {
      fontWeight: "700",
      color: colors.textInverse,
    },
    scrollContent: {
      padding: 16,
      gap: 14,
    },
    scanCard: {
      backgroundColor: colors.primaryLight,
      borderRadius: 18,
      padding: 14,
      borderWidth: 1,
      borderColor: colors.border,
      ...shadows.subtle,
    },
    scanHeaderRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
    },
    scanIconBadge: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: colors.surface,
      alignItems: "center",
      justifyContent: "center",
      flexShrink: 0,
    },
    scanTitle: {
      fontWeight: "800",
      color: colors.textPrimary,
    },
    scanSub: {
      color: colors.textSecondary,
      marginTop: 2,
    },
    scanPreviewImg: {
      width: 46,
      height: 46,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.border,
    },
    scanActionsRow: {
      flexDirection: "row",
      gap: 8,
      marginTop: 12,
    },
    scanBtn: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      paddingVertical: 10,
      paddingHorizontal: 10,
      borderRadius: 12,
    },
    scanBtnPrimary: {
      backgroundColor: colors.primary,
    },
    scanBtnPrimaryText: {
      fontWeight: "700",
      color: colors.textInverse,
    },
    scanBtnSecondary: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.primary,
    },
    scanBtnSecondaryText: {
      fontWeight: "700",
      color: colors.primary,
    },
    card: {
      backgroundColor: colors.surface,
      borderRadius: 18,
      padding: 16,
      borderWidth: 1,
      borderColor: colors.borderLight,
      ...shadows.subtle,
    },
    sectionTitle: {
      fontWeight: "800",
      color: colors.primary,
      marginBottom: 4,
    },
    fieldLabel: {
      fontWeight: "700",
      color: colors.textPrimary,
      marginTop: 10,
      marginBottom: 6,
    },
    inputBox: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      backgroundColor: colors.background,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: 12,
      paddingVertical: Platform.OS === "ios" ? 11 : 7,
    },
    textInput: {
      flex: 1,
      minWidth: 0,
      color: colors.textPrimary,
      fontWeight: "500",
    },
    helperText: {
      color: colors.textSecondary,
      marginTop: 6,
    },
    twoColRow: {
      flexDirection: "row",
      gap: 10,
      marginTop: 4,
    },
    chipWrap: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 8,
      marginTop: 8,
    },
    chip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      paddingHorizontal: 11,
      paddingVertical: 7,
      borderRadius: 10,
      backgroundColor: colors.surfaceWarm,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    chipActive: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    chipText: {
      fontWeight: "700",
      color: colors.textPrimary,
    },
    chipTextActive: {
      color: colors.textInverse,
    },
    zoneRow: {
      flexDirection: "row",
      gap: 10,
    },
    zonePill: {
      flex: 1,
      paddingVertical: 11,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceWarm,
      alignItems: "center",
    },
    zonePillActive: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    zonePillText: {
      fontWeight: "700",
      color: colors.textPrimary,
    },
    zonePillTextActive: {
      color: colors.textInverse,
    },
    primarySaveBtn: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.primary,
      borderRadius: 16,
      paddingVertical: 15,
      ...shadows.card,
    },
    primarySaveBtnText: {
      fontWeight: "800",
      color: colors.textInverse,
    },
  });
