import { Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { BackIconButton, Button, Notice } from '../../components/CareUI';
import { CareText as Text, CareTouchable as TouchableOpacity } from '../../components/CareText';
import { careApi } from '../../core/api/careApi';
import { CareAlert } from '../../core/api/contracts';
import { useAuthStore } from '../../core/auth/useAuthStore';
import { useOriginalLabels } from '../../core/localization/original';
import { colors as baseColors } from '../../core/theme/colors';
import { useColors } from '../../core/theme/useTheme';
import { MapLink } from '../family/FamilyPanel';
import { CallActions } from './CallActions';

type StatusFilter = 'UNRESOLVED' | 'ALL';
type CategoryFilter = 'ALL' | 'EMERGENCY' | 'MEDICATION' | 'CHECKIN' | 'OTHER';
type TimeFilter = 'ALL' | 'TODAY' | 'WEEK';

const PAGE_STEP = 40;

function getAlertCategory(alertType: string): Exclude<CategoryFilter, 'ALL'> {
  if (alertType === 'EMERGENCY') return 'EMERGENCY';
  if (alertType === 'MISSED_MEDICATION') return 'MEDICATION';
  if (alertType === 'MISSED_CHECKIN' || alertType === 'CHECKIN_CONCERN') return 'CHECKIN';
  return 'OTHER';
}

function getAlertDisplayMeta(alert: CareAlert, colors: typeof baseColors, isLight: boolean) {
  const rawTitle = alert.title?.trim();
  const useCustomTitle = Boolean(rawTitle && rawTitle !== alert.alertType);

  switch (alert.alertType) {
    case 'EMERGENCY':
      return {
        title: useCustomTitle ? rawTitle! : 'Cầu cứu khẩn cấp (SOS)',
        icon: 'alert-octagon-outline' as const,
        iconBg: isLight ? '#FEE2E2' : colors.surfaceWarm,
        iconColor: isLight ? '#DC2626' : colors.dangerText,
      };
    case 'MISSED_MEDICATION':
      return {
        title: useCustomTitle ? rawTitle! : 'Chưa xác nhận uống thuốc',
        icon: 'pill' as const,
        iconBg: isLight ? '#FEF3C7' : colors.surfaceWarm,
        iconColor: isLight ? '#D97706' : colors.primary,
      };
    case 'MISSED_CHECKIN':
      return {
        title: useCustomTitle ? rawTitle! : 'Chưa điểm danh hằng ngày',
        icon: 'clipboard-alert-outline' as const,
        iconBg: isLight ? '#E0E7FF' : colors.surfaceWarm,
        iconColor: isLight ? '#4F46E5' : colors.primary,
      };
    case 'CHECKIN_CONCERN':
      return {
        title: useCustomTitle ? rawTitle! : 'Điểm danh có dấu hiệu bất thường',
        icon: 'heart-pulse' as const,
        iconBg: isLight ? '#FCE7F3' : colors.surfaceWarm,
        iconColor: isLight ? '#DB2777' : colors.dangerText,
      };
    default:
      return {
        title: useCustomTitle ? rawTitle! : 'Thông báo hệ thống',
        icon: 'bell-outline' as const,
        iconBg: isLight ? '#F1F5F9' : colors.surfaceWarm,
        iconColor: isLight ? '#475569' : colors.textSecondary,
      };
  }
}

function formatAlertCompactTime(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  const hm = d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
  if (sameDay) return hm;
  const ddmm = d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' });
  return `${hm} · ${ddmm}`;
}

function matchesTimeFilter(iso: string, timeFilter: TimeFilter) {
  if (timeFilter === 'ALL') return true;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return true;
  const now = new Date();
  if (timeFilter === 'TODAY') {
    return (
      d.getFullYear() === now.getFullYear() &&
      d.getMonth() === now.getMonth() &&
      d.getDate() === now.getDate()
    );
  }
  const sevenDaysAgo = new Date(now.getTime() - 7 * 86_400_000);
  return d >= sevenDaysAgo;
}

export const CaregiverAlertsScreen: React.FC = () => {
  const tr = useOriginalLabels();
  const colors = useColors();
  const isLight = colors.background === baseColors.background;
  const styles = useMemo(() => buildStyles(colors, isLight), [colors, isLight]);

  const owner = useAuthStore((state) => state.userId);
  const query = useQuery({
    queryKey: ['alerts', owner],
    enabled: !!owner,
    queryFn: careApi.alerts,
    refetchInterval: 4000,
  });
  const alerts = query.data ?? [];
  const loading = query.isPending;

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('UNRESOLVED');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('ALL');
  const [timeFilter, setTimeFilter] = useState<TimeFilter>('ALL');
  const [visibleCount, setVisibleCount] = useState<number>(PAGE_STEP);
  const [selectedAlertId, setSelectedAlertId] = useState<number | null>(null);
  const [resolvingId, setResolvingId] = useState<number | null>(null);

  const activeAlert = useMemo(
    () => (selectedAlertId != null ? alerts.find((a) => a.id === selectedAlertId) ?? null : null),
    [alerts, selectedAlertId],
  );

  const handleResolve = async (alertId: number) => {
    try {
      setResolvingId(alertId);
      await careApi.resolve(alertId);
      Alert.alert(tr('Thành công'), tr('Đã đánh dấu xử lý cảnh báo này.'));
      await query.refetch();
    } catch (err: unknown) {
      Alert.alert(tr('Lỗi'), (err instanceof Error ? err.message : '') || 'Không thể cập nhật cảnh báo');
    } finally {
      setResolvingId(null);
    }
  };

  const baseByStatusAndTime = useMemo(
    () =>
      alerts.filter((a) => {
        if (statusFilter === 'UNRESOLVED' && a.isResolved) return false;
        return matchesTimeFilter(a.createdAt, timeFilter);
      }),
    [alerts, statusFilter, timeFilter],
  );

  const categoryCounts = useMemo(() => {
    const counts: Record<CategoryFilter, number> = {
      ALL: baseByStatusAndTime.length,
      EMERGENCY: 0,
      MEDICATION: 0,
      CHECKIN: 0,
      OTHER: 0,
    };
    for (const item of baseByStatusAndTime) {
      counts[getAlertCategory(item.alertType)] += 1;
    }
    return counts;
  }, [baseByStatusAndTime]);

  const filteredAlerts = useMemo(
    () =>
      categoryFilter === 'ALL'
        ? baseByStatusAndTime
        : baseByStatusAndTime.filter((a) => getAlertCategory(a.alertType) === categoryFilter),
    [baseByStatusAndTime, categoryFilter],
  );

  const displayedAlerts = useMemo(
    () => filteredAlerts.slice(0, visibleCount),
    [filteredAlerts, visibleCount],
  );

  const getSeverityBadge = (severity: CareAlert['severity']) => {
    switch (severity) {
      case 'CRITICAL':
        return {
          label: 'Khẩn cấp',
          bg: isLight ? '#FEE2E2' : colors.surfaceWarm,
          text: isLight ? '#DC2626' : colors.dangerText,
        };
      case 'HIGH':
        return {
          label: 'Cao',
          bg: isLight ? '#FEF3C7' : colors.surfaceWarm,
          text: isLight ? '#D97706' : colors.textPrimary,
        };
      case 'MEDIUM':
        return {
          label: 'Trung bình',
          bg: isLight ? '#E0E7FF' : colors.surfaceWarm,
          text: isLight ? '#4F46E5' : colors.textPrimary,
        };
      default:
        return {
          label: 'Thông tin',
          bg: isLight ? '#F1F5F9' : colors.surfaceWarm,
          text: isLight ? '#64748B' : colors.textSecondary,
        };
    }
  };

  const categoryTabs: Array<{ key: CategoryFilter; label: string; count: number }> = [
    { key: 'ALL', label: 'Tất cả', count: categoryCounts.ALL },
    { key: 'EMERGENCY', label: 'Khẩn cấp', count: categoryCounts.EMERGENCY },
    { key: 'MEDICATION', label: 'Uống thuốc', count: categoryCounts.MEDICATION },
    { key: 'CHECKIN', label: 'Điểm danh', count: categoryCounts.CHECKIN },
    ...(categoryCounts.OTHER > 0
      ? [{ key: 'OTHER' as const, label: 'Khác', count: categoryCounts.OTHER }]
      : []),
  ];

  const timeChips: Array<{ key: TimeFilter; label: string }> = [
    { key: 'ALL', label: 'Tất cả ngày' },
    { key: 'TODAY', label: 'Hôm nay' },
    { key: 'WEEK', label: '7 ngày qua' },
  ];

  const unresolvedTotal = alerts.filter((a) => !a.isResolved).length;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>{tr('Cảnh báo an toàn người thân')}</Text>
        <Text style={styles.subtitle}>{tr('Bấm vào từng cảnh báo để xem chi tiết và xử lý')}</Text>

        {/* Status Filter */}
        <View style={styles.filterRow}>
          <TouchableOpacity
            style={[styles.filterBtn, statusFilter === 'UNRESOLVED' && styles.filterBtnActive]}
            onPress={() => {
              setStatusFilter('UNRESOLVED');
              setVisibleCount(PAGE_STEP);
            }}
            accessibilityRole="button"
          >
            <Text style={[styles.filterText, statusFilter === 'UNRESOLVED' && styles.filterTextActive]}>
              {tr('Chưa xử lý (')}
              {unresolvedTotal}
              {tr(')')}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.filterBtn, statusFilter === 'ALL' && styles.filterBtnActive]}
            onPress={() => {
              setStatusFilter('ALL');
              setVisibleCount(PAGE_STEP);
            }}
            accessibilityRole="button"
          >
            <Text style={[styles.filterText, statusFilter === 'ALL' && styles.filterTextActive]}>
              {tr('Tất cả (')}
              {alerts.length}
              {tr(')')}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Category Filter Pills */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.categoryScroll}
        >
          {categoryTabs.map((tab) => {
            const active = categoryFilter === tab.key;
            return (
              <TouchableOpacity
                key={tab.key}
                style={[styles.categoryChip, active && styles.categoryChipActive]}
                onPress={() => {
                  setCategoryFilter(tab.key);
                  setVisibleCount(PAGE_STEP);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
              >
                <Text style={[styles.categoryChipText, active && styles.categoryChipTextActive]}>
                  {`${tab.label} (${tab.count})`}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* Time Filter Row */}
        <View style={styles.timeRow}>
          {timeChips.map((chip) => {
            const active = timeFilter === chip.key;
            return (
              <TouchableOpacity
                key={chip.key}
                style={[styles.timeChip, active && styles.timeChipActive]}
                onPress={() => {
                  setTimeFilter(chip.key);
                  setVisibleCount(PAGE_STEP);
                }}
                accessibilityRole="button"
              >
                <Text style={[styles.timeChipText, active && styles.timeChipTextActive]}>
                  {chip.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {query.isError && (
        <View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 8 }}>
          <Notice tone="danger" text={tr('Không thể tải cảnh báo.')} />
          <Button
            title={tr('Thử lại')}
            onPress={() => {
              void query.refetch();
            }}
          />
        </View>
      )}

      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loadingText}>{tr('Đang tải cảnh báo...')}</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.listContainer} showsVerticalScrollIndicator={false}>
          {query.isError ? null : filteredAlerts.length === 0 ? (
            <View style={styles.emptyCard}>
              <View style={styles.emptyIconWrap}>
                <Feather name="shield" size={28} color={colors.successText} />
              </View>
              <Text style={styles.emptyTitle}>
                {statusFilter === 'UNRESOLVED' && categoryFilter === 'ALL' && timeFilter === 'ALL'
                  ? tr('Mọi thứ đều an toàn!')
                  : 'Không có cảnh báo phù hợp bộ lọc'}
              </Text>
              <Text style={styles.emptySub}>
                {statusFilter === 'UNRESOLVED' && categoryFilter === 'ALL' && timeFilter === 'ALL'
                  ? tr('Không có cảnh báo nào chưa được xử lý vào lúc này.')
                  : 'Thử chuyển sang mục "Tất cả" hoặc đổi mốc thời gian để xem lại.'}
              </Text>
            </View>
          ) : (
            <>
              {displayedAlerts.map((item) => {
                const sev = getSeverityBadge(item.severity);
                const meta = getAlertDisplayMeta(item, colors, isLight);
                const timeText = formatAlertCompactTime(item.createdAt);
                const statusText = item.isResolved
                  ? 'Đã xử lý'
                  : item.callStatus === 'CALLING'
                    ? `${item.callOwnerName || 'Người thân'} đang gọi`
                    : item.callStatus === 'REACHED'
                      ? 'Đã liên hệ'
                      : item.callStatus === 'UNREACHED'
                        ? 'Chưa nghe máy'
                        : null;

                return (
                  <Pressable
                    key={item.id}
                    accessibilityRole="button"
                    accessibilityLabel={meta.title}
                    onPress={() => setSelectedAlertId(item.id)}
                    style={({ pressed }) => [
                      styles.compactRow,
                      item.isResolved && styles.alertCardResolved,
                      pressed && { opacity: 0.72 },
                    ]}
                  >
                    <View style={[styles.rowIconCircle, { backgroundColor: meta.iconBg }]}>
                      <MaterialCommunityIcons name={meta.icon} size={20} color={meta.iconColor} accessible={false} />
                    </View>

                    <View style={styles.rowCenter}>
                      <Text style={styles.compactTitle} numberOfLines={1}>
                        {meta.title}
                      </Text>

                      <View style={styles.metaLine}>
                        <View style={[styles.sevDotBadge, { backgroundColor: sev.bg }]}>
                          <Text style={[styles.sevDotText, { color: sev.text }]}>{sev.label}</Text>
                        </View>
                        {Boolean(item.elderlyName) && (
                          <Text style={styles.metaText} numberOfLines={1}>
                            {item.elderlyName}
                          </Text>
                        )}
                        {Boolean(timeText) && (
                          <Text style={styles.metaText}>{`· ${timeText}`}</Text>
                        )}
                        {Boolean(statusText) && (
                          <Text
                            style={[
                              styles.metaStatus,
                              { color: item.isResolved ? colors.successText : colors.primary },
                            ]}
                          >
                            {`· ${statusText}`}
                          </Text>
                        )}
                      </View>
                    </View>

                    <Feather name="chevron-right" size={18} color={colors.textMuted} />
                  </Pressable>
                );
              })}

              {filteredAlerts.length > visibleCount && (
                <TouchableOpacity
                  style={styles.loadMoreBtn}
                  onPress={() => setVisibleCount((prev) => prev + PAGE_STEP)}
                  activeOpacity={0.8}
                >
                  <Text style={styles.loadMoreText}>
                    {`Xem thêm (${filteredAlerts.length - visibleCount} cảnh báo nữa)`}
                  </Text>
                </TouchableOpacity>
              )}
            </>
          )}
        </ScrollView>
      )}

      {/* Alert Detail Modal */}
      <Modal
        visible={activeAlert != null}
        animationType="slide"
        transparent
        onRequestClose={() => setSelectedAlertId(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            {activeAlert && (() => {
              const sev = getSeverityBadge(activeAlert.severity);
              const meta = getAlertDisplayMeta(activeAlert, colors, isLight);
              const fullTime = new Date(activeAlert.createdAt).toLocaleString('vi-VN', {
                hour: '2-digit',
                minute: '2-digit',
                day: '2-digit',
                month: '2-digit',
                year: 'numeric',
              });

              return (
                <>
                  <View style={styles.modalHeader}>
                    <BackIconButton onPress={() => setSelectedAlertId(null)} />
                    <Text style={styles.modalHeaderTitle}>Chi tiết cảnh báo</Text>
                    <View style={{ width: 44 }} />
                  </View>

                  <ScrollView
                    showsVerticalScrollIndicator={false}
                    contentContainerStyle={styles.modalBody}
                  >
                    <View style={styles.detailHero}>
                      <View style={[styles.detailIconCircle, { backgroundColor: meta.iconBg }]}>
                        <MaterialCommunityIcons
                          name={meta.icon}
                          size={26}
                          color={meta.iconColor}
                          accessible={false}
                        />
                      </View>
                      <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                          <View style={[styles.sevBadge, { backgroundColor: sev.bg }]}>
                            <Text style={[styles.sevBadgeText, { color: sev.text }]}>{sev.label}</Text>
                          </View>
                          {activeAlert.isResolved && (
                            <View style={styles.resolvedPill}>
                              <Feather name="check" size={12} color={colors.successText} style={{ marginRight: 4 }} />
                              <Text style={styles.resolvedText}>Đã xử lý xong</Text>
                            </View>
                          )}
                        </View>
                        <Text style={styles.detailTitle}>{meta.title}</Text>
                        <Text style={styles.detailMeta}>
                          {activeAlert.elderlyName ? `${activeAlert.elderlyName} · ` : ''}
                          {fullTime}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.descBox}>
                      <Text style={styles.descLabel}>Nội dung chi tiết</Text>
                      <Text style={styles.descText}>{activeAlert.description}</Text>
                    </View>

                    {owner && activeAlert.alertType === 'EMERGENCY' && !activeAlert.isResolved && (
                      <MapLink owner={owner} id={activeAlert.id} />
                    )}

                    <CallActions alert={activeAlert} owner={owner} />

                    {!activeAlert.isResolved && !activeAlert.callStatus && (
                      <TouchableOpacity
                        style={styles.resolveBtn}
                        onPress={() => {
                          void handleResolve(activeAlert.id);
                        }}
                        disabled={resolvingId === activeAlert.id}
                        activeOpacity={0.8}
                      >
                        {resolvingId === activeAlert.id ? (
                          <ActivityIndicator color={colors.textInverse} size="small" />
                        ) : (
                          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                            <Feather name="check" size={16} color={colors.textInverse} style={{ marginRight: 6 }} />
                            <Text style={styles.resolveBtnText}>{tr('Xác nhận đã kiểm tra & xử lý')}</Text>
                          </View>
                        )}
                      </TouchableOpacity>
                    )}
                  </ScrollView>
                </>
              );
            })()}
          </View>
        </View>
      </Modal>
    </View>
  );
};

const buildStyles = (colors: typeof baseColors, isLight: boolean) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    header: {
      backgroundColor: colors.surface,
      paddingHorizontal: 16,
      paddingTop: 14,
      paddingBottom: 12,
      borderBottomWidth: 1,
      borderBottomColor: colors.cardBorder,
      gap: 10,
    },
    title: {
      fontSize: 20,
      fontWeight: '800',
      color: colors.textPrimary,
    },
    subtitle: {
      fontSize: 12.5,
      color: colors.textSecondary,
      marginTop: -6,
    },
    filterRow: {
      flexDirection: 'row',
      backgroundColor: colors.background,
      borderRadius: 10,
      padding: 3,
    },
    filterBtn: {
      flex: 1,
      paddingVertical: 8,
      alignItems: 'center',
      borderRadius: 8,
    },
    filterBtnActive: {
      backgroundColor: colors.surface,
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.08,
      shadowRadius: 2,
      elevation: 1,
    },
    filterText: {
      fontSize: 13,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    filterTextActive: {
      color: colors.primary,
      fontWeight: '700',
    },
    categoryScroll: {
      gap: 8,
      paddingVertical: 2,
    },
    categoryChip: {
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 999,
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    categoryChipActive: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    categoryChipText: {
      fontSize: 12.5,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    categoryChipTextActive: {
      color: colors.textInverse,
      fontWeight: '700',
    },
    timeRow: {
      flexDirection: 'row',
      gap: 8,
    },
    timeChip: {
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 8,
      backgroundColor: colors.surfaceWarm,
    },
    timeChipActive: {
      backgroundColor: colors.primaryLight,
    },
    timeChipText: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    timeChipTextActive: {
      color: colors.primaryDark,
      fontWeight: '700',
    },
    centerBox: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
    },
    loadingText: {
      marginTop: 10,
      fontSize: 14,
      color: colors.textSecondary,
    },
    listContainer: {
      padding: 14,
      paddingBottom: 30,
      gap: 10,
    },
    compactRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      backgroundColor: colors.surface,
      borderRadius: 16,
      paddingHorizontal: 14,
      paddingVertical: 12,
      borderWidth: 1,
      borderColor: colors.cardBorder,
    },
    alertCardResolved: {
      opacity: 0.68,
      backgroundColor: isLight ? '#F8FAFC' : colors.surfaceWarm,
    },
    rowIconCircle: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
    },
    rowCenter: {
      flex: 1,
      minWidth: 0,
      gap: 4,
    },
    compactTitle: {
      fontSize: 15,
      fontWeight: '700',
      color: colors.textPrimary,
    },
    metaLine: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: 6,
    },
    sevDotBadge: {
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: 6,
    },
    sevDotText: {
      fontSize: 11,
      fontWeight: '700',
    },
    metaText: {
      fontSize: 12,
      color: colors.textSecondary,
      flexShrink: 1,
    },
    metaStatus: {
      fontSize: 12,
      fontWeight: '700',
    },
    loadMoreBtn: {
      paddingVertical: 12,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      alignItems: 'center',
      marginTop: 4,
    },
    loadMoreText: {
      fontSize: 13.5,
      fontWeight: '700',
      color: colors.primary,
    },
    emptyCard: {
      backgroundColor: colors.surface,
      padding: 30,
      borderRadius: 16,
      alignItems: 'center',
      marginTop: 32,
      borderWidth: 1,
      borderColor: colors.cardBorder,
    },
    emptyIconWrap: {
      width: 56,
      height: 56,
      borderRadius: 28,
      backgroundColor: colors.successLight,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 12,
    },
    emptyTitle: {
      fontSize: 18,
      fontWeight: '800',
      color: colors.textPrimary,
      textAlign: 'center',
    },
    emptySub: {
      fontSize: 13,
      color: colors.textSecondary,
      textAlign: 'center',
      marginTop: 6,
    },
    modalBackdrop: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.45)',
      justifyContent: 'flex-end',
    },
    modalCard: {
      backgroundColor: colors.background,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      maxHeight: '88%',
      paddingBottom: 24,
    },
    modalHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingVertical: 14,
      borderBottomWidth: 1,
      borderBottomColor: colors.cardBorder,
      backgroundColor: colors.surface,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
    },
    modalHeaderTitle: {
      fontSize: 17,
      fontWeight: '800',
      color: colors.textPrimary,
    },
    modalBody: {
      padding: 18,
      gap: 16,
    },
    detailHero: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 12,
      backgroundColor: colors.surface,
      borderRadius: 18,
      padding: 16,
      borderWidth: 1,
      borderColor: colors.cardBorder,
    },
    detailIconCircle: {
      width: 48,
      height: 48,
      borderRadius: 24,
      alignItems: 'center',
      justifyContent: 'center',
    },
    sevBadge: {
      paddingHorizontal: 9,
      paddingVertical: 4,
      borderRadius: 8,
    },
    sevBadgeText: {
      fontSize: 11.5,
      fontWeight: '800',
    },
    detailTitle: {
      fontSize: 18,
      fontWeight: '800',
      color: colors.textPrimary,
    },
    detailMeta: {
      fontSize: 12.5,
      color: colors.textSecondary,
    },
    descBox: {
      backgroundColor: colors.surface,
      borderRadius: 16,
      padding: 16,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      gap: 6,
    },
    descLabel: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.textSecondary,
      textTransform: 'uppercase',
      letterSpacing: 0.4,
    },
    descText: {
      fontSize: 14.5,
      lineHeight: 22,
      color: colors.textPrimary,
    },
    resolveBtn: {
      backgroundColor: colors.primary,
      borderRadius: 12,
      paddingVertical: 13,
      alignItems: 'center',
    },
    resolveBtnText: {
      color: colors.textInverse,
      fontSize: 14,
      fontWeight: '700',
    },
    resolvedPill: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.successLight,
      paddingHorizontal: 9,
      paddingVertical: 4,
      borderRadius: 8,
    },
    resolvedText: {
      fontSize: 11.5,
      fontWeight: '700',
      color: colors.successText,
    },
  });
