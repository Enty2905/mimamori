import React, { useState } from 'react';
import { View, Modal, Alert, StyleSheet, ActivityIndicator } from 'react-native';
import { useQuery, useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import { careApi, Medication } from '../../core/api/careApi';
import { queryClient } from '../../core/api/queryClient';
import { Notice } from '../../components/CareUI';
import { MedicationForm } from './MedicationForm';
import { useAuthStore } from '../../core/auth/useAuthStore';
import { useColors } from '../../core/theme/useTheme';
import { shadows } from '../../core/theme/colors';
import { useAccessibilityStore } from '../../core/accessibility/useAccessibilityStore';
import { useOriginalLabels } from '../../core/localization/original';
import { CareText as Text, CareTouchable as TouchableOpacity } from '../../components/CareText';

export function MedicationManagement({
  elderlyId,
  onExpandedChange,
}: {
  elderlyId?: number;
  onExpandedChange?: (expanded: boolean) => void;
}) {
  const { t } = useTranslation();
  const tr = useOriginalLabels();
  const colors = useColors();
  const { fs } = useAccessibilityStore();
  const owner = useAuthStore((state) => state.userId);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Medication>();

  const list = useQuery({
    queryKey: ['medications', owner, elderlyId],
    enabled: !!elderlyId && open,
    queryFn: () => careApi.medications(elderlyId),
  });

  const stop = useMutation({
    mutationFn: careApi.stopMedication,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['medications'] });
      void queryClient.invalidateQueries({ queryKey: ['doses'] });
    },
  });

  const toggleOpen = () => {
    const next = !open;
    setOpen(next);
    onExpandedChange?.(next);
  };

  return (
    <View style={styles.wrap}>
      <TouchableOpacity
        style={[
          styles.toggleCard,
          {
            backgroundColor: open ? colors.primaryLight : colors.surface,
            borderColor: open ? colors.primary : colors.border,
          },
          !elderlyId && { opacity: 0.5 },
        ]}
        disabled={!elderlyId}
        onPress={toggleOpen}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel={t('manageMedications')}
      >
        <View style={[styles.toggleIconBox, { backgroundColor: open ? colors.surface : colors.primaryLight }]}>
          <Feather name="sliders" size={18} color={colors.primary} />
        </View>
        <View style={styles.toggleTextCol}>
          <Text style={[styles.toggleTitle, { color: colors.textPrimary, fontSize: fs(16) }]}>
            {t('manageMedications')}
          </Text>
          <Text style={[styles.toggleSub, { color: colors.textSecondary, fontSize: fs(12) }]}>
            {open && list.data
              ? `${list.data.length} ${tr('đơn thuốc đang nhắc')}`
              : tr('Chỉnh sửa giờ uống hoặc ngừng nhắc thuốc')}
          </Text>
        </View>
        {open && list.data && (
          <View style={[styles.countPill, { backgroundColor: colors.primary }]}>
            <Text style={[styles.countPillText, { color: colors.textInverse, fontSize: fs(12) }]}>
              {list.data.length}
            </Text>
          </View>
        )}
        <Feather
          name={open ? 'chevron-up' : 'chevron-down'}
          size={20}
          color={colors.primary}
          style={{ marginLeft: 6 }}
        />
      </TouchableOpacity>

      {open && (
        <View style={styles.panelBody}>
          {list.isPending && (
            <View style={[styles.stateBox, { backgroundColor: colors.surface, borderColor: colors.borderLight }]}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={[styles.stateText, { color: colors.textSecondary, fontSize: fs(13.5) }]}>
                {t('loading')}
              </Text>
            </View>
          )}

          {list.isError && (
            <View style={{ gap: 8 }}>
              <Notice tone="danger" text={t('error')} />
              <TouchableOpacity
                style={[styles.retryBtn, { backgroundColor: colors.surfaceWarm, borderColor: colors.border }]}
                onPress={() => {
                  void list.refetch();
                }}
              >
                <Text style={[styles.retryText, { color: colors.primary, fontSize: fs(14) }]}>{t('retry')}</Text>
              </TouchableOpacity>
            </View>
          )}

          {!list.isPending && !list.isError && list.data?.length === 0 && (
            <View style={[styles.stateBox, { backgroundColor: colors.surface, borderColor: colors.borderLight }]}>
              <MaterialCommunityIcons name="pill-off" size={24} color={colors.textMuted} />
              <Text style={[styles.stateText, { color: colors.textSecondary, fontSize: fs(14) }]}>
                {t('noMedication')}
              </Text>
            </View>
          )}

          {list.data?.map((item) => {
            const times = (item.schedules ?? [])
              .map((s) => s.reminderTime?.slice(0, 5))
              .filter(Boolean);
            return (
              <View
                key={item.id}
                style={[
                  styles.medCard,
                  { backgroundColor: colors.surface, borderColor: colors.borderLight },
                ]}
              >
                <View style={styles.medTopRow}>
                  <View style={[styles.medIconWrap, { backgroundColor: colors.primaryLight }]}>
                    <MaterialCommunityIcons name="pill" size={20} color={colors.primary} />
                  </View>
                  <View style={styles.medInfoCol}>
                    <Text style={[styles.medName, { color: colors.textPrimary, fontSize: fs(17) }]}>
                      {item.name}
                    </Text>
                    <View style={styles.metaRow}>
                      <View style={[styles.dosageChip, { backgroundColor: colors.primaryLight }]}>
                        <Text style={[styles.dosageText, { color: colors.primary, fontSize: fs(12) }]}>
                          {item.dosage}
                        </Text>
                      </View>
                      {item.startDate ? (
                        <Text style={[styles.dateMeta, { color: colors.textSecondary, fontSize: fs(12) }]}>
                          {tr('Từ ')}{item.startDate}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                </View>

                {times.length > 0 && (
                  <View style={styles.timesRow}>
                    <Feather name="clock" size={13} color={colors.textSecondary} style={{ marginRight: 2 }} />
                    {times.map((tm, idx) => (
                      <View
                        key={`${item.id}_${tm}_${idx}`}
                        style={[
                          styles.timeChip,
                          { backgroundColor: colors.surfaceWarm, borderColor: colors.borderLight },
                        ]}
                      >
                        <Text style={[styles.timeChipText, { color: colors.textPrimary, fontSize: fs(12.5) }]}>
                          {tm}
                        </Text>
                      </View>
                    ))}
                  </View>
                )}

                {item.instructions ? (
                  <Text style={[styles.instructionsText, { color: colors.textSecondary, fontSize: fs(12.5) }]}>
                    {item.instructions}
                  </Text>
                ) : null}

                <View style={styles.actionRow}>
                  <TouchableOpacity
                    style={[
                      styles.actionBtn,
                      {
                        backgroundColor: colors.primaryLight,
                        borderColor: colors.primary,
                      },
                    ]}
                    onPress={() => setEditing(item)}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel={t('edit')}
                  >
                    <Feather name="edit-2" size={14} color={colors.primary} style={{ marginRight: 6 }} />
                    <Text
                      numberOfLines={1}
                      style={[styles.actionBtnText, { color: colors.primary, fontSize: fs(13.5) }]}
                    >
                      {t('edit')}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.actionBtn,
                      {
                        backgroundColor: colors.danger,
                        borderColor: colors.dangerBorder,
                      },
                      stop.isPending && { opacity: 0.6 },
                    ]}
                    disabled={stop.isPending}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel={t('stopMedication')}
                    onPress={() =>
                      Alert.alert(t('stopMedication'), t('stopConfirm'), [
                        { text: t('cancel'), style: 'cancel' },
                        {
                          text: t('stopMedication'),
                          style: 'destructive',
                          onPress: () => stop.mutate(item.id),
                        },
                      ])
                    }
                  >
                    <Feather name="pause-circle" size={14} color={colors.dangerText} style={{ marginRight: 6 }} />
                    <Text
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.85}
                      style={[styles.actionBtnText, { color: colors.dangerText, fontSize: fs(13.5) }]}
                    >
                      {t('stopMedication')}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            );
          })}

          {stop.isError && <Notice tone="danger" text={t('error')} />}
        </View>
      )}

      <Modal visible={!!editing} onRequestClose={() => setEditing(undefined)} animationType="slide">
        {editing && (
          <MedicationForm
            elderlyId={elderlyId}
            medication={editing}
            onClose={() => setEditing(undefined)}
          />
        )}
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginTop: 12,
    gap: 10,
  },
  toggleCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderWidth: 1.5,
    ...shadows.subtle,
  },
  toggleIconBox: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
    flexShrink: 0,
  },
  toggleTextCol: {
    flex: 1,
    minWidth: 0,
  },
  toggleTitle: {
    fontWeight: '800',
  },
  toggleSub: {
    marginTop: 2,
    fontWeight: '500',
  },
  countPill: {
    minWidth: 24,
    height: 24,
    borderRadius: 12,
    paddingHorizontal: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countPillText: {
    fontWeight: '800',
  },
  panelBody: {
    gap: 10,
  },
  stateBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    padding: 18,
    borderRadius: 16,
    borderWidth: 1,
  },
  stateText: {
    fontWeight: '600',
  },
  retryBtn: {
    alignItems: 'center',
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  retryText: {
    fontWeight: '700',
  },
  medCard: {
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    gap: 10,
    ...shadows.subtle,
  },
  medTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  medIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  medInfoCol: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  medName: {
    fontWeight: '800',
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  dosageChip: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 8,
  },
  dosageText: {
    fontWeight: '700',
  },
  dateMeta: {
    fontWeight: '500',
  },
  timesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  timeChip: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
  },
  timeChipText: {
    fontWeight: '700',
  },
  instructionsText: {
    lineHeight: 18,
    fontStyle: 'italic',
  },
  actionRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 2,
  },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 42,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
  },
  actionBtnText: {
    fontWeight: '700',
  },
});
