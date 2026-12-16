import { useOriginalLabels } from "../../core/localization/original";
import { useColors } from "../../core/theme/useTheme";
import {
  CareText as Text,
  CareTouchable as TouchableOpacity,
} from "../../components/CareText";
import React, { useState, useEffect } from "react";
import {
  View,
  StyleSheet,
  ActivityIndicator,
  Image,
  Text as TabLabel,
} from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { colors as baseColors, shadows } from "../../core/theme/colors";
import { useSession } from "../../core/auth/useSession";
import { useAccessibilityStore } from "../../core/accessibility/useAccessibilityStore";
import { AuthScreen } from "../auth/AuthScreen";

import { InboxScreen } from "../family/InboxScreen";

// Elderly Screens
import { ElderlyHomeScreen } from "../elderly/ElderlyHomeScreen";
import { ElderlyCompanionScreen } from "../elderly/ElderlyCompanionScreen";
import { ElderlyMedicationScreen } from "../elderly/ElderlyMedicationScreen";
import { ElderlyCheckInScreen } from "../elderly/ElderlyCheckInScreen";
import { AccountSettingsScreen } from "../profile/AccountSettingsScreen";

// Caregiver Screens
import { CaregiverDashboardScreen } from "../caregiver/CaregiverDashboardScreen";
import { CaregiverAlertsScreen } from "../caregiver/CaregiverAlertsScreen";
import { CaregiverFamilyScreen } from "../caregiver/CaregiverFamilyScreen";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { careApi } from "../../core/api/careApi";
import { LiveCareBanner } from "../../core/notifications/LiveCareBanner";
import { ElderlyReminderModalBar } from "../../components/ElderlyReminderModalBar";
import { useElderlyReminderEngine } from "../../core/routines/useElderlyReminderEngine";
import { useCareRoutineStore } from "../../core/routines/useCareRoutineStore";

export function MainShell({
  initialElderlyTab = "home",
  initialCaregiverTab = "dashboard",
}: {
  initialElderlyTab?:
    "home" | "medication" | "companion" | "checkin" | "profile" | "inbox";
  initialCaregiverTab?:
    "dashboard" | "alerts" | "medication" | "family" | "settings" | "inbox";
} = {}) {
  const tr = useOriginalLabels();
  const { t } = useTranslation();
  const colors = useColors();
  const styles = buildStyles(colors);

  const insets = useSafeAreaInsets();
  const { role, userId, isAuthenticated, isLoading, checkAuth } = useSession();
  const alerts = useQuery({
    queryKey: ["alerts", userId],
    enabled: userId !== null,
    queryFn: careApi.alerts,
    refetchInterval: 3000,
  });
  const openAlerts =
    alerts.data?.filter((alert) => !alert.isResolved).length ?? 0;
  const { fs } = useAccessibilityStore();
  const reminder = useElderlyReminderEngine(isAuthenticated && role === "ELDERLY");
  const confirmingKey = useCareRoutineStore((s) => s.confirmingKey);
  const [elderlyTab, setElderlyTab] = useState<
    "home" | "medication" | "companion" | "checkin" | "profile" | "inbox"
  >(initialElderlyTab);
  const [caregiverTab, setCaregiverTab] = useState(initialCaregiverTab);
  const [profileReturnTab, setProfileReturnTab] = useState<
    "inbox" | "home" | "dashboard" | null
  >(null);

  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <StatusBar style="dark" />
        <View style={styles.loadingCard}>
          <Image
            source={require("../../../assets/images/mimamori-leaf-icon.png")}
            style={{ width: 68, height: 68, marginBottom: 10 }}
            resizeMode="contain"
          />
          <ActivityIndicator
            size="large"
            color={colors.primary}
            style={{ marginVertical: 14 }}
          />
          <Text style={[styles.loadingTitle, { fontSize: fs(22) }]}>
            {tr("Mimamori AI")}
          </Text>
          <Text style={[styles.loadingSub, { fontSize: fs(13) }]}>
            {tr("Đang kết nối nền tảng chăm sóc Mimamori...")}
          </Text>
        </View>
      </View>
    );
  }

  if (!isAuthenticated) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <StatusBar style="dark" />
        <AuthScreen />
      </SafeAreaView>
    );
  }

  const isElderly = role === "ELDERLY";
  const inInbox = (isElderly ? elderlyTab : caregiverTab) === "inbox";
  const openProfileFrom = (from: "inbox" | "home" | "dashboard") => {
    setProfileReturnTab(from);
    if (isElderly) setElderlyTab("profile");
    else setCaregiverTab("settings");
  };
  const backFromProfile = () => {
    const dest = profileReturnTab ?? (isElderly ? "home" : "dashboard");
    setProfileReturnTab(null);
    if (isElderly) {
      setElderlyTab(dest === "inbox" ? "inbox" : "home");
    } else {
      setCaregiverTab(dest === "inbox" ? "inbox" : "dashboard");
    }
  };
  const tabs = isElderly
    ? ([
        { key: "home", label: tr("Trang chủ"), icon: "home-outline" },
        { key: "companion", label: tr("AI"), icon: "robot-outline" },
        { key: "medication", label: tr("Thuốc"), icon: "pill" },
        {
          key: "checkin",
          label: tr("Điểm danh"),
          icon: "checkbox-marked-outline",
        },
        { key: "inbox", label: t("inboxTab"), icon: "message-text-outline" },
      ] as const)
    : ([
        { key: "dashboard", label: tr("Giám sát"), icon: "heart-pulse" },
        { key: "alerts", label: tr("Cảnh báo"), icon: "alert-outline" },
        { key: "medication", label: tr("Lịch thuốc"), icon: "pill" },
        { key: "family", label: tr("Gia đình"), icon: "account-group-outline" },
        { key: "inbox", label: t("inboxTab"), icon: "message-text-outline" },
      ] as const);

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <StatusBar style="dark" />

      {/* Medication & daily routine alarm banner + looping sound */}
      {isElderly && reminder.activeAlarmReminder && (
        <ElderlyReminderModalBar
          reminder={reminder.activeAlarmReminder}
          extraDueCount={Math.max(0, reminder.dueReminders.length - 1)}
          isConfirming={confirmingKey === reminder.activeAlarmReminder.key}
          isMuted={reminder.isAlarmMuted}
          onConfirm={(item) => {
            void reminder.confirmReminder(item);
          }}
          onToggleMute={
            reminder.isAlarmMuted ? reminder.unmuteAlarm : reminder.muteAlarm
          }
        />
      )}

      {/* Real-time simultaneous notifications banner */}
      <LiveCareBanner
        userId={userId}
        role={role}
        alerts={alerts.data}
        onOpenTarget={(target) => {
          setProfileReturnTab(null);
          if (isElderly) {
            setElderlyTab(
              target === "profile"
                ? "profile"
                : target === "inbox"
                  ? "inbox"
                  : "home",
            );
          } else {
            setCaregiverTab(
              target === "alerts"
                ? "alerts"
                : target === "inbox"
                  ? "inbox"
                  : "family",
            );
          }
        }}
      />

      {/* Main Content Area */}
      <View style={styles.content}>
        {inInbox && userId != null && (
          <InboxScreen
            key={userId}
            owner={userId}
            senior={isElderly}
            onProfile={() => openProfileFrom("inbox")}
          />
        )}
        {isElderly ? (
          <>
            {elderlyTab === "home" && (
              <ElderlyHomeScreen
                onNavigateTab={(tab) => {
                  if (tab === "profile") openProfileFrom("home");
                  else setElderlyTab(tab);
                }}
              />
            )}
            {elderlyTab === "medication" && <ElderlyMedicationScreen />}
            {elderlyTab === "companion" && <ElderlyCompanionScreen />}
            {elderlyTab === "checkin" && (
              <ElderlyCheckInScreen onSuccess={() => setElderlyTab("home")} />
            )}
            {elderlyTab === "profile" && (
              <AccountSettingsScreen key={userId} onBack={backFromProfile} />
            )}
          </>
        ) : (
          <>
            {caregiverTab === "dashboard" && (
              <CaregiverDashboardScreen
                onNavigateTab={(tab) => {
                  if (tab === "settings") openProfileFrom("dashboard");
                  else setCaregiverTab(tab);
                }}
              />
            )}
            {caregiverTab === "alerts" && <CaregiverAlertsScreen />}
            {caregiverTab === "medication" && <ElderlyMedicationScreen />}
            {caregiverTab === "family" && <CaregiverFamilyScreen />}
            {caregiverTab === "settings" && (
              <AccountSettingsScreen
                key={userId}
                onBack={backFromProfile}
                onOpenFamily={() => setCaregiverTab("family")}
              />
            )}
          </>
        )}
      </View>

      <View style={[styles.bottomNav, { paddingBottom: insets.bottom }]}>
        {tabs.map((tab) => {
          const selected = (isElderly ? elderlyTab : caregiverTab) === tab.key;
          const alert = tab.key === "alerts" && openAlerts > 0;
          const color = selected ? colors.primary : colors.textSecondary;
          return (
            <TouchableOpacity
              key={tab.key}
              style={styles.navItem}
              accessibilityRole="tab"
              accessibilityLabel={
                alert
                  ? t("openAlertCount", { count: openAlerts })
                  : tab.key === "inbox"
                    ? t("inboxTitle")
                    : tab.label
              }
              accessibilityState={{ selected }}
              onPress={() => {
                setProfileReturnTab(null);
                const key = tab.key;
                if (key === "inbox" || key === "medication") {
                  if (isElderly) setElderlyTab(key);
                  else setCaregiverTab(key);
                } else if (
                  key === "home" ||
                  key === "companion" ||
                  key === "checkin"
                )
                  setElderlyTab(key);
                else setCaregiverTab(key);
              }}
            >
              <View
                style={[
                  styles.iconArea,
                  selected && { backgroundColor: colors.primaryLight },
                ]}
              >
                <MaterialCommunityIcons
                  name={tab.icon}
                  size={24}
                  color={color}
                />
                {alert && <View style={styles.alertDot} accessible={false} />}
              </View>
              <TabLabel
                style={{
                  color,
                  fontSize: fs(14),
                  textAlign: "center",
                  fontWeight: selected ? "800" : "500",
                }}
              >
                {tab.label}
              </TabLabel>
            </TouchableOpacity>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

const buildStyles = (colors: typeof baseColors) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: colors.background,
    },
    loadingContainer: {
      flex: 1,
      backgroundColor: colors.background,
      justifyContent: "center",
      alignItems: "center",
      padding: 24,
    },
    loadingCard: {
      backgroundColor: colors.surface,
      borderRadius: 24,
      padding: 32,
      alignItems: "center",
      borderWidth: 1,
      borderColor: colors.borderLight,
      ...shadows.card,
    },
    appLogoCircle: {
      width: 68,
      height: 68,
      borderRadius: 34,
      backgroundColor: colors.primaryLight,
      borderWidth: 2,
      borderColor: colors.primary,
      alignItems: "center",
      justifyContent: "center",
    },
    appLogoText: {
      fontSize: 34,
      fontWeight: "900",
      color: colors.primary,
    },
    loadingTitle: {
      fontWeight: "800",
      color: colors.textPrimary,
      marginTop: 6,
    },
    loadingSub: {
      color: colors.textSecondary,
      marginTop: 6,
      textAlign: "center",
    },
    content: {
      flex: 1,
    },
    bottomNav: {
      flexDirection: "row",
      backgroundColor: colors.surface,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
    navItem: { flex: 1, alignItems: "center", paddingVertical: 5, gap: 2 },
    iconArea: {
      width: 44,
      height: 28,
      borderRadius: 14,
      alignItems: "center",
      justifyContent: "center",
    },
    alertDot: {
      position: "absolute",
      top: -1,
      right: -1,
      width: 10,
      height: 10,
      borderRadius: 5,
      backgroundColor: colors.dangerText,
      borderWidth: 1.5,
      borderColor: colors.surface,
    },
  });
