import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, Vibration, View } from 'react-native';
import { useQueries, useQuery } from '@tanstack/react-query';
import { Feather } from '@expo/vector-icons';
import { careApi } from '../api/careApi';
import { CareAlert } from '../api/contracts';
import { familyCare, FamilyMessage } from '../api/familyCare';
import { Contact, loadInbox } from '../api/inbox';
import { useColors } from '../theme/useTheme';
import { shadows } from '../theme/colors';
import { useAccessibilityStore } from '../accessibility/useAccessibilityStore';
import { useOriginalLabels } from '../localization/original';
import { getNativeNotifications } from './nativeNotifications';
import { playAlertSound, playMessageSound } from './soundAlerts';
import { CareText as Text, CareTouchable as TouchableOpacity } from '../../components/CareText';

export type BannerTargetTab = 'alerts' | 'family' | 'home' | 'profile' | 'inbox';

interface BannerItem {
  id: string;
  tone: 'danger' | 'warning' | 'success' | 'info';
  title: string;
  body: string;
  target: BannerTargetTab;
  actionLabel: string;
}

const Notifications = getNativeNotifications();
let channelsConfigured = false;

async function ensureNotificationChannels() {
  if (!Notifications || Platform.OS !== 'android' || channelsConfigured) return;
  channelsConfigured = true;
  try {
    await Notifications.setNotificationChannelAsync('alerts', {
      name: 'Cảnh báo khẩn & Sức khỏe',
      importance: Notifications.AndroidImportance.MAX,
      sound: 'default',
    });
    await Notifications.setNotificationChannelAsync('messages', {
      name: 'Tin nhắn gia đình',
      importance: Notifications.AndroidImportance.HIGH,
      sound: 'default',
    });
  } catch {
    /* Channel setup best-effort */
  }
}

function caregiverAlertTitle(alert: CareAlert, tr: (s: string) => string) {
  if (alert.alertType === 'EMERGENCY' || alert.severity === 'CRITICAL') {
    return tr('Tín hiệu khẩn cấp SOS');
  }
  switch (alert.alertType) {
    case 'MISSED_MEDICATION':
      return tr('Cảnh báo chưa uống thuốc');
    case 'MISSED_CHECKIN':
      return tr('Cảnh báo chưa điểm danh');
    case 'CHECKIN_CONCERN':
      return tr('Cảnh báo sức khỏe bất thường');
    default:
      return tr('Cảnh báo sức khỏe mới');
  }
}

function notifyDevice(
  title: string,
  body: string,
  kind: 'alert' | 'message',
  urgent: boolean,
) {
  if (Platform.OS !== 'web' && !process.env.JEST_WORKER_ID) {
    try {
      Vibration.vibrate(
        urgent ? [0, 320, 140, 320] : kind === 'alert' ? [0, 220, 100, 220] : 160,
      );
    } catch {
      /* Vibration unavailable on unsupported simulator/runtime */
    }
  }

  if (kind === 'alert') {
    void playAlertSound(urgent);
  } else {
    void playMessageSound();
  }

  if (Notifications) {
    void ensureNotificationChannels();
    void Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        sound: 'default',
        ...(Platform.OS === 'android'
          ? { channelId: kind === 'alert' ? 'alerts' : 'messages' }
          : {}),
      },
      trigger: null,
    }).catch(() => {});
  }
}

export function LiveCareBanner({
  userId,
  role,
  alerts,
  onOpenTarget,
}: {
  userId: number | null;
  role: 'ELDERLY' | 'CAREGIVER' | null;
  alerts: CareAlert[] | undefined;
  onOpenTarget: (target: BannerTargetTab) => void;
}) {
  const colors = useColors();
  const { fs } = useAccessibilityStore();
  const tr = useOriginalLabels();
  const [banner, setBanner] = useState<BannerItem | null>(null);

  const familyQuery = useQuery({
    queryKey: ['family', userId],
    enabled: userId !== null,
    queryFn: careApi.family,
    refetchInterval: 4000,
  });

  const inboxQuery = useQuery({
    queryKey: ['inbox', userId],
    enabled: userId !== null,
    refetchInterval: 4000,
    retry: false,
    queryFn: async ({ signal }): Promise<Contact[]> => {
      try {
        return await loadInbox(userId!, signal);
      } catch {
        return [];
      }
    },
  });

  const acceptedPeers = useMemo(
    () => (familyQuery.data ?? []).filter((f) => f.status === 'ACCEPTED'),
    [familyQuery.data],
  );

  const chatQueries = useQueries({
    queries: acceptedPeers.map((rel) => ({
      queryKey: ['familyChat', userId, rel.member.id],
      enabled: userId !== null,
      refetchInterval: 3000,
      retry: false,
      queryFn: async (): Promise<FamilyMessage[]> => {
        try {
          const api = familyCare(userId!);
          if (typeof api.messages !== 'function') return [];
          return await api.messages(rel.member.id);
        } catch {
          return [];
        }
      },
    })),
  });

  const seenOwnerRef = useRef<number | null>(null);
  const alertsSeededRef = useRef(false);
  const seenAlertsRef = useRef<Map<number, { callStatus: string | null; isResolved: boolean }>>(new Map());
  const linksSeededRef = useRef(false);
  const seenLinksRef = useRef<Map<number, string>>(new Map());
  const chatSeededRef = useRef<Set<number>>(new Set());
  const seenMsgUidsRef = useRef<Set<string>>(new Set());
  const friendInboxSeededRef = useRef(false);
  const seenFriendSentRef = useRef<Map<string, string>>(new Map());

  // Reset tracking when account switches
  useEffect(() => {
    if (seenOwnerRef.current !== userId) {
      seenOwnerRef.current = userId;
      alertsSeededRef.current = false;
      seenAlertsRef.current = new Map();
      linksSeededRef.current = false;
      seenLinksRef.current = new Map();
      chatSeededRef.current = new Set();
      seenMsgUidsRef.current = new Set();
      friendInboxSeededRef.current = false;
      seenFriendSentRef.current = new Map();
      setBanner(null);
    }
  }, [userId]);

  // Monitor live CareAlerts (SOS / health concerns / caregiver call acceptance)
  useEffect(() => {
    if (!userId || !role || !alerts) return;
    if (!alertsSeededRef.current) {
      const initial = new Map<number, { callStatus: string | null; isResolved: boolean }>();
      for (const a of alerts) {
        initial.set(a.id, { callStatus: a.callStatus ?? null, isResolved: a.isResolved });
      }
      seenAlertsRef.current = initial;
      alertsSeededRef.current = true;
      return;
    }

    let nextBanner: BannerItem | null = null;
    for (const a of alerts) {
      const prev = seenAlertsRef.current.get(a.id);
      if (!prev) {
        if (role === 'CAREGIVER' && !a.isResolved) {
          const urgent = a.alertType === 'EMERGENCY' || a.severity === 'CRITICAL';
          const title = caregiverAlertTitle(a, tr);
          const body = `${a.elderlyName ? `${a.elderlyName}: ` : ''}${a.description}`;
          nextBanner = {
            id: `alert-${a.id}`,
            tone: urgent ? 'danger' : 'warning',
            title,
            body,
            target: 'alerts',
            actionLabel: tr('Xem cảnh báo'),
          };
        }
      } else if (role === 'ELDERLY' && a.alertType === 'EMERGENCY') {
        if (prev.callStatus !== 'CALLING' && a.callStatus === 'CALLING') {
          const title = tr('Người thân đang gọi cho cụ');
          const body = a.callOwnerName
            ? `${a.callOwnerName} ${tr('đã tiếp nhận SOS và đang gọi hỗ trợ.')}`
            : tr('Người thân đã tiếp nhận yêu cầu trợ giúp của cụ.');
          nextBanner = {
            id: `sos-call-${a.id}`,
            tone: 'success',
            title,
            body,
            target: 'home',
            actionLabel: tr('Xem'),
          };
        } else if (!prev.isResolved && a.isResolved) {
          const title = tr('Yêu cầu SOS đã được hỗ trợ');
          const body = a.callOwnerName
            ? `${a.callOwnerName} ${tr('đã xác nhận hỗ trợ xong.')}`
            : tr('Gia đình đã xác nhận tiếp nhận yêu cầu.');
          nextBanner = {
            id: `sos-done-${a.id}`,
            tone: 'success',
            title,
            body,
            target: 'home',
            actionLabel: tr('Xem'),
          };
        }
      }
      seenAlertsRef.current.set(a.id, {
        callStatus: a.callStatus ?? null,
        isResolved: a.isResolved,
      });
    }

    if (nextBanner) {
      setBanner(nextBanner);
      notifyDevice(
        nextBanner.title,
        nextBanner.body,
        role === 'CAREGIVER' ? 'alert' : 'message',
        nextBanner.tone === 'danger',
      );
    }
  }, [alerts, role, tr, userId]);

  // Monitor live Family link changes
  useEffect(() => {
    const list = familyQuery.data;
    if (!userId || !role || !list) return;
    if (!linksSeededRef.current) {
      const init = new Map<number, string>();
      for (const rel of list) init.set(rel.relationshipId, rel.status);
      seenLinksRef.current = init;
      linksSeededRef.current = true;
      return;
    }

    let nextBanner: BannerItem | null = null;
    for (const rel of list) {
      const prevStatus = seenLinksRef.current.get(rel.relationshipId);
      if (role === 'ELDERLY' && !prevStatus && rel.status === 'PENDING') {
        nextBanner = {
          id: `link-pending-${rel.relationshipId}`,
          tone: 'info',
          title: tr('Lời mời liên kết gia đình'),
          body: `${rel.member.fullName} ${tr('muốn kết nối chăm sóc với cụ.')}`,
          target: 'profile',
          actionLabel: tr('Mở hồ sơ'),
        };
      } else if (role === 'CAREGIVER' && prevStatus !== 'ACCEPTED' && rel.status === 'ACCEPTED') {
        nextBanner = {
          id: `link-accepted-${rel.relationshipId}`,
          tone: 'success',
          title: tr('Đã đồng ý liên kết'),
          body: `${rel.member.fullName} ${tr('đã đồng ý kết nối gia đình.')}`,
          target: 'family',
          actionLabel: tr('Xem'),
        };
      }
      seenLinksRef.current.set(rel.relationshipId, rel.status);
    }

    if (nextBanner) {
      setBanner(nextBanner);
      notifyDevice(nextBanner.title, nextBanner.body, 'message', false);
    }
  }, [familyQuery.data, role, tr, userId]);

  // Monitor live Family Chat messages (text + voice + image) across all tabs
  const latestChatSignature = chatQueries
    .map((q, i) => `${acceptedPeers[i]?.member.id ?? 0}:${q.data?.at(-1)?.uid ?? ''}`)
    .join('|');

  useEffect(() => {
    if (!userId || !role) return;
    let nextBanner: BannerItem | null = null;
    acceptedPeers.forEach((rel, index) => {
      const q = chatQueries[index];
      const list = q?.data;
      if (!list) return;
      if (!chatSeededRef.current.has(rel.member.id)) {
        for (const m of list) seenMsgUidsRef.current.add(m.uid);
        chatSeededRef.current.add(rel.member.id);
        return;
      }
      for (const m of list) {
        if (seenMsgUidsRef.current.has(m.uid)) continue;
        seenMsgUidsRef.current.add(m.uid);
        if (m.sender !== userId) {
          nextBanner = {
            id: `msg-${m.uid}`,
            tone: 'info',
            title: `${tr('Tin nhắn từ')} ${rel.member.fullName}`,
            body:
              m.kind === 'TEXT' && m.text
                ? m.text
                : m.kind === 'IMAGE'
                  ? tr('Vừa gửi một hình ảnh mới.')
                  : tr('Vừa gửi một tin nhắn thoại mới.'),
            target: 'inbox',
            actionLabel: tr('Xem ngay'),
          };
        }
      }
    });
    if (nextBanner) {
      setBanner(nextBanner);
      notifyDevice(
        (nextBanner as BannerItem).title,
        (nextBanner as BannerItem).body,
        'message',
        false,
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [latestChatSignature, role, userId]);

  // Monitor live Friend Chat messages via inbox updates
  const friendSignature = (inboxQuery.data ?? [])
    .filter((c) => c.kind === 'FRIEND')
    .map((c) => `${c.handle}:${c.lastSent ?? ''}:${c.preview ?? ''}`)
    .join('|');

  useEffect(() => {
    const contacts = (inboxQuery.data ?? []).filter((c) => c.kind === 'FRIEND');
    if (!userId || !role) return;
    if (!friendInboxSeededRef.current) {
      for (const c of contacts) {
        if (c.lastSent) seenFriendSentRef.current.set(c.handle, c.lastSent);
      }
      friendInboxSeededRef.current = true;
      return;
    }

    let nextBanner: BannerItem | null = null;
    for (const c of contacts) {
      if (!c.lastSent) continue;
      const prevSent = seenFriendSentRef.current.get(c.handle);
      if (prevSent !== c.lastSent) {
        seenFriendSentRef.current.set(c.handle, c.lastSent);
        if (c.preview) {
          nextBanner = {
            id: `friend-msg-${c.handle}-${c.lastSent}`,
            tone: 'info',
            title: `${tr('Tin nhắn từ')} ${c.name || `Bạn ${c.handle.slice(0, 5).toUpperCase()}`}`,
            body: c.preview,
            target: 'inbox',
            actionLabel: tr('Xem ngay'),
          };
        }
      }
    }
    if (nextBanner) {
      setBanner(nextBanner);
      notifyDevice(nextBanner.title, nextBanner.body, 'message', false);
    }
  }, [friendSignature, inboxQuery.data, role, tr, userId]);

  // Auto-hide non-urgent banners after 7s
  useEffect(() => {
    if (!banner || banner.tone === 'danger') return;
    const timer = setTimeout(() => setBanner(null), 7000);
    return () => clearTimeout(timer);
  }, [banner]);

  if (!banner) return null;

  const palette =
    banner.tone === 'danger'
      ? { bg: colors.danger, border: colors.dangerBorder, text: colors.dangerText, icon: 'alert-octagon' as const }
      : banner.tone === 'warning'
        ? { bg: colors.warning, border: colors.warningBorder, text: colors.warningText, icon: 'alert-triangle' as const }
        : banner.tone === 'success'
          ? { bg: colors.success, border: colors.successBorder, text: colors.successText, icon: 'check-circle' as const }
          : { bg: colors.primaryLight, border: colors.primary, text: colors.primary, icon: 'message-circle' as const };

  return (
    <View style={[styles.banner, { backgroundColor: palette.bg, borderColor: palette.border }]}>
      <View style={styles.iconCol}>
        <Feather name={palette.icon} size={20} color={palette.text} />
      </View>
      <View style={styles.textCol}>
        <Text style={[styles.title, { color: palette.text, fontSize: fs(13.5) }]} numberOfLines={1}>
          {banner.title}
        </Text>
        <Text style={[styles.body, { color: colors.textPrimary, fontSize: fs(12.5) }]} numberOfLines={2}>
          {banner.body}
        </Text>
      </View>
      <TouchableOpacity
        style={[styles.actionBtn, { backgroundColor: palette.text }]}
        onPress={() => {
          const target = banner.target;
          setBanner(null);
          onOpenTarget(target);
        }}
        activeOpacity={0.8}
      >
        <Text style={[styles.actionText, { color: '#FFFFFF', fontSize: fs(12) }]} numberOfLines={1}>
          {banner.actionLabel}
        </Text>
      </TouchableOpacity>
      <TouchableOpacity
        style={styles.closeBtn}
        onPress={() => setBanner(null)}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        accessibilityLabel="Đóng thông báo"
      >
        <Feather name="x" size={16} color={colors.textSecondary} />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 12,
    marginTop: 6,
    marginBottom: 4,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 16,
    borderWidth: 1.5,
    gap: 10,
    ...shadows.card,
  },
  iconCol: {
    flexShrink: 0,
  },
  textCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  title: {
    fontWeight: '800',
  },
  body: {
    fontWeight: '500',
  },
  actionBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    flexShrink: 0,
  },
  actionText: {
    fontWeight: '800',
  },
  closeBtn: {
    padding: 2,
    flexShrink: 0,
  },
});
