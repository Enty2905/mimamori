import {useOriginalLabels} from '../../core/localization/original';
import {useColors} from '../../core/theme/useTheme';
import {CareText as Text, CareTouchable as TouchableOpacity} from '../../components/CareText';
import React, { useState, useEffect } from 'react';
import {
  View,
    StyleSheet,
    ActivityIndicator,
  Image,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import { colors as baseColors, shadows } from '../../core/theme/colors';
import { useSession } from '../../core/auth/useSession';
import { useAccessibilityStore } from '../../core/accessibility/useAccessibilityStore';
import { AuthScreen } from '../auth/AuthScreen';

// Elderly Screens
import { ElderlyHomeScreen } from '../elderly/ElderlyHomeScreen';
import { ElderlyCompanionScreen } from '../elderly/ElderlyCompanionScreen';
import { ElderlyMedicationScreen } from '../elderly/ElderlyMedicationScreen';
import { ElderlyCheckInScreen } from '../elderly/ElderlyCheckInScreen';
import { AccountSettingsScreen } from '../profile/AccountSettingsScreen';

// Caregiver Screens
import { CaregiverDashboardScreen } from '../caregiver/CaregiverDashboardScreen';
import { CaregiverAlertsScreen } from '../caregiver/CaregiverAlertsScreen';
import { CaregiverFamilyScreen } from '../caregiver/CaregiverFamilyScreen';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { careApi } from '../../core/api/careApi';
import { LiveCareBanner } from '../../core/notifications/LiveCareBanner';

export function MainShell({initialElderlyTab='home',initialCaregiverTab='dashboard'}: {
  initialElderlyTab?: 'home'|'medication'|'companion'|'checkin'|'profile';
  initialCaregiverTab?: 'dashboard'|'alerts'|'medication'|'family'|'settings';
} = {}) {
  const tr=useOriginalLabels();
  const {t} = useTranslation();
  const colors=useColors();
  const styles=buildStyles(colors);

  const insets = useSafeAreaInsets();
  const { role, userId, isAuthenticated, isLoading, checkAuth } = useSession();
  const alerts = useQuery({
    queryKey: ['alerts', userId],
    enabled: userId !== null,
    queryFn: careApi.alerts,
    refetchInterval: 3000,
  });
  const openAlerts = alerts.data?.filter(alert => !alert.isResolved).length ?? 0;
  const { fs } = useAccessibilityStore();
  const [elderlyTab, setElderlyTab] = useState<'home' | 'medication' | 'companion' | 'checkin' | 'profile'>(initialElderlyTab);
  const [caregiverTab, setCaregiverTab] = useState(initialCaregiverTab);

  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <StatusBar style="dark" />
        <View style={styles.loadingCard}>
          <Image
            source={require('../../../assets/images/mimamori-leaf-icon.png')}
            style={{ width: 68, height: 68, marginBottom: 10 }}
            resizeMode="contain"
          />
          <ActivityIndicator size="large" color={colors.primary} style={{ marginVertical: 14 }} />
          <Text style={[styles.loadingTitle, { fontSize: fs(22) }]}>{tr("Mimamori AI")}</Text>
          <Text style={[styles.loadingSub, { fontSize: fs(13) }]}>{tr("Đang kết nối nền tảng chăm sóc Mimamori...")}</Text>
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

  const isElderly = role === 'ELDERLY';

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <StatusBar style="dark" />

      {/* Real-time simultaneous notifications banner */}
      <LiveCareBanner
        userId={userId}
        role={role}
        alerts={alerts.data}
        onOpenTarget={(target) => {
          if (isElderly) {
            setElderlyTab(target === 'profile' ? 'profile' : 'home');
          } else {
            setCaregiverTab(target === 'alerts' ? 'alerts' : 'family');
          }
        }}
      />

      {/* Main Content Area */}
      <View style={styles.content}>
        {isElderly ? (
          <>
            {elderlyTab === 'home' && <ElderlyHomeScreen onNavigateTab={setElderlyTab} />}
            {elderlyTab === 'medication' && <ElderlyMedicationScreen />}
            {elderlyTab === 'companion' && <ElderlyCompanionScreen />}
            {elderlyTab === 'checkin' && <ElderlyCheckInScreen onSuccess={() => setElderlyTab('home')} />}
            {elderlyTab === 'profile' && <AccountSettingsScreen key={userId} />}
          </>
        ) : (
          <>
            {caregiverTab === 'dashboard' && <CaregiverDashboardScreen onNavigateTab={(tab) => setCaregiverTab(tab)} />}
            {caregiverTab === 'alerts' && <CaregiverAlertsScreen />}
            {caregiverTab === 'medication' && <ElderlyMedicationScreen />}
            {caregiverTab === 'family' && <CaregiverFamilyScreen />}
            {caregiverTab === 'settings' && <AccountSettingsScreen key={userId} onOpenFamily={() => setCaregiverTab('family')} />}
          </>
        )}
      </View>

      {/* Eldora-Style Thin Vector Bottom Navigation */}
      <View style={[styles.bottomNav, { paddingBottom: Math.max(insets.bottom, 10) }]}>
        {isElderly ? (
          <>
            {/* Tab 1: Trang chủ */}
            <TouchableOpacity
              style={styles.navItem}
              onPress={() => setElderlyTab('home')}
              activeOpacity={0.7}
              accessibilityRole="tab"
              accessibilityState={{ selected: elderlyTab === 'home' }}
            >
              <Feather
                name="home"
                size={21}
                color={elderlyTab === 'home' ? colors.primary : colors.textSecondary}
              />
              <Text
                style={[
                  styles.navLabel,
                  { fontSize: fs(11.5) },
                  elderlyTab === 'home' && styles.navLabelActive,
                ]}
              >{tr("Trang chủ")}</Text>
              {elderlyTab === 'home' && <View style={styles.activeDot} />}
            </TouchableOpacity>

            {/* Tab 2: AI */}
            <TouchableOpacity
              style={styles.navItem}
              onPress={() => setElderlyTab('companion')}
              activeOpacity={0.7}
              accessibilityRole="tab"
              accessibilityState={{ selected: elderlyTab === 'companion' }}
            >
              <Feather
                name="message-circle"
                size={21}
                color={elderlyTab === 'companion' ? colors.primary : colors.textSecondary}
              />
              <Text
                style={[
                  styles.navLabel,
                  { fontSize: fs(11.5) },
                  elderlyTab === 'companion' && styles.navLabelActive,
                ]}
              >{tr("AI")}</Text>
              {elderlyTab === 'companion' && <View style={styles.activeDot} />}
            </TouchableOpacity>

            {/* Tab 3: Thuốc */}
            <TouchableOpacity
              style={styles.navItem}
              onPress={() => setElderlyTab('medication')}
              activeOpacity={0.7}
              accessibilityRole="tab"
              accessibilityState={{ selected: elderlyTab === 'medication' }}
            >
              <MaterialCommunityIcons
                name="pill"
                size={22}
                color={elderlyTab === 'medication' ? colors.primary : colors.textSecondary}
              />
              <Text
                style={[
                  styles.navLabel,
                  { fontSize: fs(11.5) },
                  elderlyTab === 'medication' && styles.navLabelActive,
                ]}
              >{tr("Thuốc")}</Text>
              {elderlyTab === 'medication' && <View style={styles.activeDot} />}
            </TouchableOpacity>

            {/* Tab 4: Điểm danh */}
            <TouchableOpacity
              style={styles.navItem}
              onPress={() => setElderlyTab('checkin')}
              activeOpacity={0.7}
              accessibilityRole="tab"
              accessibilityState={{ selected: elderlyTab === 'checkin' }}
            >
              <Feather
                name="check-square"
                size={21}
                color={elderlyTab === 'checkin' ? colors.primary : colors.textSecondary}
              />
              <Text
                style={[
                  styles.navLabel,
                  { fontSize: fs(11.5) },
                  elderlyTab === 'checkin' && styles.navLabelActive,
                ]}
              >{tr("Điểm danh")}</Text>
              {elderlyTab === 'checkin' && <View style={styles.activeDot} />}
            </TouchableOpacity>

            {/* Tab 5: Hồ sơ */}
            <TouchableOpacity
              style={styles.navItem}
              onPress={() => setElderlyTab('profile')}
              activeOpacity={0.7}
              accessibilityRole="tab"
              accessibilityState={{ selected: elderlyTab === 'profile' }}
            >
              <Feather
                name="user"
                size={21}
                color={elderlyTab === 'profile' ? colors.primary : colors.textSecondary}
              />
              <Text
                style={[
                  styles.navLabel,
                  { fontSize: fs(11.5) },
                  elderlyTab === 'profile' && styles.navLabelActive,
                ]}
              >{tr("Hồ sơ")}</Text>
              {elderlyTab === 'profile' && <View style={styles.activeDot} />}
            </TouchableOpacity>
          </>
        ) : (
          <>
            <TouchableOpacity
              style={styles.navItem}
              onPress={() => setCaregiverTab('dashboard')}
              activeOpacity={0.7}
            >
              <View style={styles.navIconWrap}>
                <Feather
                  name="activity"
                  size={21}
                  color={caregiverTab === 'dashboard' ? colors.primary : colors.textSecondary}
                />
              </View>
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.82}
                style={[
                  styles.navLabel,
                  { fontSize: fs(11) },
                  caregiverTab === 'dashboard' && styles.navLabelActive,
                ]}
              >{tr("Giám sát")}</Text>
              {caregiverTab === 'dashboard' && <View style={styles.activeDot} />}
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.navItem}
              onPress={() => setCaregiverTab('alerts')}
              activeOpacity={0.7}
              accessibilityRole="tab"
              accessibilityState={{selected: caregiverTab === 'alerts'}}
              accessibilityLabel={openAlerts > 0 ? t('openAlertCount', {count: openAlerts}) : tr("Cảnh báo")}
            >
              <View style={styles.navIconWrap}>
                <Feather
                  name="alert-triangle"
                  size={21}
                  color={caregiverTab === 'alerts' ? colors.primary : colors.textSecondary}
                />
                {openAlerts > 0 && (
                  <View style={styles.alertDot} accessible={false} />
                )}
              </View>
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.82}
                style={[
                  styles.navLabel,
                  { fontSize: fs(11) },
                  caregiverTab === 'alerts' && styles.navLabelActive,
                ]}
              >{tr("Cảnh báo")}</Text>
              {caregiverTab === 'alerts' && <View style={styles.activeDot} />}
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.navItem}
              onPress={() => setCaregiverTab('medication')}
              activeOpacity={0.7}
            >
              <View style={styles.navIconWrap}>
                <MaterialCommunityIcons
                  name="pill"
                  size={22}
                  color={caregiverTab === 'medication' ? colors.primary : colors.textSecondary}
                />
              </View>
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.82}
                style={[
                  styles.navLabel,
                  { fontSize: fs(11) },
                  caregiverTab === 'medication' && styles.navLabelActive,
                ]}
              >{tr("Lịch thuốc")}</Text>
              {caregiverTab === 'medication' && <View style={styles.activeDot} />}
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.navItem}
              onPress={() => setCaregiverTab('family')}
              activeOpacity={0.7}
            >
              <View style={styles.navIconWrap}>
                <Feather
                  name="users"
                  size={21}
                  color={caregiverTab === 'family' ? colors.primary : colors.textSecondary}
                />
              </View>
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.82}
                style={[
                  styles.navLabel,
                  { fontSize: fs(11) },
                  caregiverTab === 'family' && styles.navLabelActive,
                ]}
              >{tr("Gia đình")}</Text>
              {caregiverTab === 'family' && <View style={styles.activeDot} />}
            </TouchableOpacity>
            <TouchableOpacity style={styles.navItem} onPress={() => setCaregiverTab('settings')} activeOpacity={0.7}
              accessibilityRole="tab" accessibilityLabel={t('accountSettings')}
              accessibilityState={{selected: caregiverTab === 'settings'}}>
              <View style={styles.navIconWrap}>
                <Feather name="settings" size={21} color={caregiverTab === 'settings' ? colors.primary : colors.textSecondary} />
              </View>
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.82}
                style={[styles.navLabel, {fontSize: fs(11)}, caregiverTab === 'settings' && styles.navLabelActive]}
              >
                {t('accountSettings')}
              </Text>
              {caregiverTab === 'settings' && <View style={styles.activeDot} />}
            </TouchableOpacity>
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

const buildStyles = (colors: typeof baseColors) => StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  loadingContainer: {
    flex: 1,
    backgroundColor: colors.background,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  loadingCard: {
    backgroundColor: colors.surface,
    borderRadius: 24,
    padding: 32,
    alignItems: 'center',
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
    alignItems: 'center',
    justifyContent: 'center',
  },
  appLogoText: {
    fontSize: 34,
    fontWeight: '900',
    color: colors.primary,
  },
  loadingTitle: {
    fontWeight: '800',
    color: colors.textPrimary,
    marginTop: 6,
  },
  loadingSub: {
    color: colors.textSecondary,
    marginTop: 6,
    textAlign: 'center',

  },
  content: {
    flex: 1,
  },
  bottomNav: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    paddingTop: 8,
    paddingHorizontal: 0,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
    ...shadows.subtle,
  },
  navItem: {
    flex: 1,
    minHeight: 54,
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingTop: 6,
    paddingBottom: 4,
    paddingHorizontal: 2,
  },
  navIconWrap: {
    width: 28,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  navIconText: {
    fontSize: 18,
    color: colors.textSecondary,
    marginBottom: 2,
  },
  navIconTextActive: {
    color: colors.primary,
    fontWeight: '900',
    transform: [{ scale: 1.1 }],
  },
  navLabel: {
    fontWeight: '600',
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: 3,
  },
  navLabelActive: {
    color: colors.primary,
    fontWeight: '800',
  },
  alertDot: {
    position: 'absolute',
    top: -1,
    right: -1,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.dangerText,
    borderWidth: 1.5,
    borderColor: colors.surface,
  },
  activeDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.primary,
    marginTop: 3,
  },
});
