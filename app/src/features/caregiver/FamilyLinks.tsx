import React from 'react';
import { View, Alert, Image, StyleSheet } from 'react-native';
import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Feather } from '@expo/vector-icons';
import { useFamily } from './queries';
import { useAuthStore } from '../../core/auth/useAuthStore';
import { careApi } from '../../core/api/careApi';
import { queryClient } from '../../core/api/queryClient';
import { useColors } from '../../core/theme/useTheme';
import { shadows } from '../../core/theme/colors';
import { getAvatarSource } from '../../core/theme/avatar';
import { useAccessibilityStore } from '../../core/accessibility/useAccessibilityStore';
import { useOriginalLabels } from '../../core/localization/original';
import { CareText as Text, CareTouchable as TouchableOpacity } from '../../components/CareText';
import { Button, Notice } from '../../components/CareUI';

export function FamilyLinks() {
  const family = useFamily();
  const role = useAuthStore((state) => state.role);
  const { t } = useTranslation();
  const tr = useOriginalLabels();
  const colors = useColors();
  const { fs } = useAccessibilityStore();

  const change = useMutation({
    mutationFn: ({ id, accept }: { id: number; accept: boolean }) =>
      accept ? careApi.acceptLink(id) : careApi.unlink(id),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: ['overview'] });
      void queryClient.invalidateQueries({ queryKey: ['family'] });
      void queryClient.invalidateQueries({ queryKey: ['doses'] });
    },
  });

  const members = family.data ?? [];

  return (
    <View style={styles.wrap}>
      <View style={styles.headerRow}>
        <View style={[styles.headerIcon, { backgroundColor: colors.primaryLight }]}>
          <Feather name="users" size={16} color={colors.primary} />
        </View>
        <Text style={[styles.headerTitle, { color: colors.textPrimary, fontSize: fs(16) }]}>
          {tr('Liên kết gia đình')}
        </Text>
        {members.length > 0 && (
          <View style={[styles.countPill, { backgroundColor: colors.surfaceWarm, borderColor: colors.borderLight }]}>
            <Text style={[styles.countText, { color: colors.textSecondary, fontSize: fs(12) }]}>
              {members.length}
            </Text>
          </View>
        )}
      </View>

      {family.isPending && <Notice text={t('loading')} />}
      {family.isError && (
        <>
          <Notice tone="danger" text={t('error')} />
          <Button title={t('retry')} onPress={() => { void family.refetch(); }} />
        </>
      )}

      {members.map((item) => {
        const accepted = item.status === 'ACCEPTED';
        const showAccept = role === 'ELDERLY' && item.status === 'PENDING';
        return (
          <View
            key={item.relationshipId}
            style={[
              styles.card,
              {
                backgroundColor: colors.surface,
                borderColor: accepted ? colors.borderLight : colors.warningBorder,
              },
            ]}
          >
            <View style={styles.cardTopRow}>
              <Image
                source={getAvatarSource(item.member.avatarUrl, item.member.role)}
                style={[styles.avatar, { borderColor: colors.borderLight }]}
                resizeMode="cover"
              />
              <View style={styles.infoCol}>
                <Text
                  style={[styles.memberName, { color: colors.textPrimary, fontSize: fs(17) }]}
                  numberOfLines={1}
                >
                  {item.member.fullName}
                </Text>
                <Text
                  style={[styles.memberMeta, { color: colors.textSecondary, fontSize: fs(13) }]}
                  numberOfLines={1}
                >
                  @{item.member.username}
                  {item.relationshipType ? ` • ${item.relationshipType}` : ''}
                </Text>
                <View
                  style={[
                    styles.statusPill,
                    {
                      backgroundColor: accepted ? colors.success : colors.warning,
                      borderColor: accepted ? colors.successBorder : colors.warningBorder,
                    },
                  ]}
                >
                  <Feather
                    name={accepted ? 'check-circle' : 'clock'}
                    size={12}
                    color={accepted ? colors.successText : colors.warningText}
                    style={{ marginRight: 5 }}
                  />
                  <Text
                    style={[
                      styles.statusText,
                      {
                        color: accepted ? colors.successText : colors.warningText,
                        fontSize: fs(12),
                      },
                    ]}
                  >
                    {t(accepted ? 'connected' : 'pendingLink')}
                  </Text>
                </View>
              </View>
            </View>

            <View style={styles.actionRow}>
              {showAccept && (
                <TouchableOpacity
                  style={[
                    styles.actionBtn,
                    styles.acceptBtn,
                    { backgroundColor: colors.primary },
                    change.isPending && { opacity: 0.6 },
                  ]}
                  disabled={change.isPending}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel={t('acceptLink')}
                  onPress={() => change.mutate({ id: item.relationshipId, accept: true })}
                >
                  <Feather name="check" size={15} color={colors.textInverse} style={{ marginRight: 6 }} />
                  <Text style={[styles.acceptText, { color: colors.textInverse, fontSize: fs(13.5) }]}>
                    {t('acceptLink')}
                  </Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity
                style={[
                  styles.actionBtn,
                  styles.unlinkBtn,
                  {
                    backgroundColor: colors.surfaceWarm,
                    borderColor: colors.border,
                    flex: showAccept ? 1 : undefined,
                  },
                  change.isPending && { opacity: 0.6 },
                ]}
                disabled={change.isPending}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel={t('unlink')}
                onPress={() =>
                  Alert.alert(t('unlink'), t('unlinkHelp'), [
                    { text: t('cancel'), style: 'cancel' },
                    {
                      text: t('unlink'),
                      style: 'destructive',
                      onPress: () => change.mutate({ id: item.relationshipId, accept: false }),
                    },
                  ])
                }
              >
                <Feather name="user-x" size={14} color={colors.dangerText} style={{ marginRight: 6 }} />
                <Text style={[styles.unlinkText, { color: colors.dangerText, fontSize: fs(13.5) }]}>
                  {t('unlink')}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        );
      })}

      {members.length === 0 && !family.isPending && (
        <View style={[styles.emptyCard, { backgroundColor: colors.surface, borderColor: colors.borderLight }]}>
          <Feather name="user-plus" size={20} color={colors.textMuted} style={{ marginBottom: 6 }} />
          <Text style={[styles.emptyText, { color: colors.textSecondary, fontSize: fs(14) }]}>
            {t('noFamily')}
          </Text>
        </View>
      )}

      {change.isError && <Notice tone="danger" text={t('error')} />}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginTop: 14,
    marginBottom: 14,
    gap: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 2,
  },
  headerIcon: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  headerTitle: {
    fontWeight: '800',
    flex: 1,
  },
  countPill: {
    paddingHorizontal: 9,
    paddingVertical: 2,
    borderRadius: 10,
    borderWidth: 1,
  },
  countText: {
    fontWeight: '700',
  },
  card: {
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    ...shadows.subtle,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
  },
  infoCol: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  memberName: {
    fontWeight: '800',
  },
  memberMeta: {
    fontWeight: '500',
  },
  statusPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 10,
    borderWidth: 1,
    marginTop: 2,
  },
  statusText: {
    fontWeight: '700',
  },
  actionRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    marginTop: 12,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 12,
    minHeight: 40,
  },
  acceptBtn: {
    flex: 1,
  },
  acceptText: {
    fontWeight: '700',
  },
  unlinkBtn: {
    borderWidth: 1,
  },
  unlinkText: {
    fontWeight: '700',
  },
  emptyCard: {
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    alignItems: 'center',
  },
  emptyText: {
    textAlign: 'center',
    fontWeight: '500',
  },
});
