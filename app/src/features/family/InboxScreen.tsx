import { useState } from "react";
import { Image, Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { router } from "expo-router";
import {
  Body,
  Button,
  Heading,
  Loading,
  Notice,
} from "../../components/CareUI";
import { useColors } from "../../core/theme/useTheme";
import { getAvatarSource } from "../../core/theme/avatar";
import { type Contact, loadInbox } from "../../core/api/inbox";
import Storage from "../../core/storage/kvStore";
import { ChatRoom } from "./ChatRoom";
import { ProfileButton } from "../../components/ProfileButton";

const keyOf = (c: Contact) => c.kind + ":" + c.handle;

function loadFlagMap(key: string): Record<string, boolean> {
  try {
    const raw = Storage.getItemSync(key);
    return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

function saveFlagMap(key: string, value: Record<string, boolean>) {
  try {
    Storage.setItemSync(key, JSON.stringify(value));
  } catch {
    // Ignore storage persistence errors on restricted contexts.
  }
}

export function InboxScreen({
  owner,
  senior,
  onProfile,
}: {
  owner: number;
  senior: boolean;
  onProfile?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const colors = useColors();
  const [selected, setSelected] = useState<string>();
  const [openMediaOnEnter, setOpenMediaOnEnter] = useState(false);
  const [pinOverrides, setPinOverrides] = useState<Record<string, boolean>>(() =>
    loadFlagMap(`inbox.pins.${owner}`),
  );
  const [mutedMap, setMutedMap] = useState<Record<string, boolean>>(() =>
    loadFlagMap(`inbox.mutes.${owner}`),
  );
  const [menuContact, setMenuContact] = useState<Contact | null>(null);

  const list = useQuery({
    queryKey: ["inbox", owner],
    queryFn: ({ signal }) => loadInbox(owner, signal),
    refetchInterval: selected ? 8000 : 4000,
    gcTime: 0,
    staleTime: 0,
    retry: false,
    networkMode: "always",
  });

  const isPinned = (c: Contact) => {
    const k = keyOf(c);
    return k in pinOverrides ? pinOverrides[k] : c.kind === "FAMILY";
  };

  const togglePin = (c: Contact) => {
    const k = keyOf(c);
    const next = { ...pinOverrides, [k]: !isPinned(c) };
    setPinOverrides(next);
    saveFlagMap(`inbox.pins.${owner}`, next);
  };

  const toggleMute = (c: Contact) => {
    const k = keyOf(c);
    const next = { ...mutedMap, [k]: !mutedMap[k] };
    setMutedMap(next);
    saveFlagMap(`inbox.mutes.${owner}`, next);
  };

  const sortPinnedFirst = (items: Contact[]) =>
    [...items].sort((a, b) => Number(isPinned(b)) - Number(isPinned(a)));

  const family = sortPinnedFirst((list.data ?? []).filter((c) => c.kind === "FAMILY"));
  const friends = senior
    ? sortPinnedFirst((list.data ?? []).filter((c) => c.kind === "FRIEND"))
    : [];
  const current = [...family, ...friends].find((c) => keyOf(c) === selected);

  const name = (c: Contact) =>
    c.kind === "FRIEND"
      ? t("friendsName", { code: c.handle.slice(0, 5).toUpperCase() })
      : c.name || t("inboxFamily");

  const avatarFor = (c: Contact) =>
    getAvatarSource(
      c.avatarUrl,
      c.peerRole ?? (c.kind === "FRIEND" ? "ELDERLY" : senior ? "CAREGIVER" : "ELDERLY"),
    );

  const pinnedTitle = t(senior ? "inboxGuardians" : "inboxFamily");

  const rows = (items: Contact[]) =>
    items.map((c) => {
      const k = keyOf(c);
      const pinned = isPinned(c);
      const muted = !!mutedMap[k];
      const date = c.lastSent ? new Date(c.lastSent) : null;
      const stamp =
        date?.toLocaleString(
          i18n.language,
          date.toDateString() === new Date().toDateString()
            ? { hour: "2-digit", minute: "2-digit", hour12: false }
            : { day: "2-digit", month: "2-digit" },
        ) ?? "";

      return (
        <Pressable
          key={k}
          accessibilityRole="button"
          accessibilityLabel={[
            name(c),
            pinned ? pinnedTitle : t("friendsList"),
            stamp,
          ]
            .filter(Boolean)
            .join(", ")}
          onPress={() => {
            setOpenMediaOnEnter(false);
            setSelected(k);
          }}
          style={({ pressed }) => [
            styles.row,
            {
              borderColor: pinned ? colors.primary : colors.border,
              backgroundColor: pinned ? colors.primaryLight : colors.surface,
              opacity: pressed ? 0.78 : 1,
            },
          ]}
        >
          <View style={[styles.avatarWrap, { borderColor: colors.borderLight }]}>
            <Image source={avatarFor(c)} style={styles.avatarImg} resizeMode="cover" />
          </View>

          <View style={styles.details}>
            <View style={styles.topLine}>
              <Body style={[styles.bold, { flex: 1 }]} numberOfLines={1}>
                {name(c)}
              </Body>
              {muted && (
                <MaterialCommunityIcons
                  name="bell-off-outline"
                  size={15}
                  color={colors.textSecondary}
                />
              )}
              {!!stamp && (
                <Body size={13.5} style={{ color: colors.textSecondary }}>
                  {stamp}
                </Body>
              )}
            </View>
            <Body
              numberOfLines={1}
              size={16.5}
              style={{ color: colors.textSecondary }}
            >
              {c.preview ?? t(c.lastSent ? "inboxAudio" : "inboxStart")}
            </Body>
          </View>

          <View style={styles.trailingActions}>
            <Pressable
              hitSlop={6}
              accessibilityLabel={t(pinned ? "inboxUnpin" : "inboxPin")}
              onPress={(e) => {
                e.stopPropagation?.();
                togglePin(c);
              }}
              style={({ pressed }) => [
                styles.iconActionBtn,
                {
                  backgroundColor: pinned ? colors.primary : colors.surfaceWarm,
                  opacity: pressed ? 0.7 : 1,
                },
              ]}
            >
              <MaterialCommunityIcons
                name={pinned ? "pin" : "pin-outline"}
                size={18}
                color={pinned ? colors.textInverse : colors.textSecondary}
              />
            </Pressable>

            <Pressable
              hitSlop={6}
              accessibilityLabel={t("inboxMoreOptions")}
              onPress={(e) => {
                e.stopPropagation?.();
                setMenuContact(c);
              }}
              style={({ pressed }) => [
                styles.iconActionBtn,
                {
                  backgroundColor: colors.surfaceWarm,
                  opacity: pressed ? 0.7 : 1,
                },
              ]}
            >
              <MaterialCommunityIcons
                name="dots-vertical"
                size={19}
                color={colors.textPrimary}
              />
            </Pressable>
          </View>
        </Pressable>
      );
    });

  if (selected && current)
    return (
      <ChatRoom
        key={selected}
        owner={owner}
        peer={
          current.kind === "FAMILY" ? Number(current.handle) : current.handle
        }
        name={name(current)}
        avatarSource={avatarFor(current)}
        pinned={isPinned(current)}
        initialMediaOpen={openMediaOnEnter}
        offline={list.isError}
        onBack={() => {
          setOpenMediaOnEnter(false);
          setSelected(undefined);
        }}
      />
    );

  return (
    <View style={{ flex: 1 }}>
      <View
        style={[styles.line, styles.header, { borderColor: colors.border }]}
      >
        <Heading>{t("inboxTitle")}</Heading>
        {onProfile && <ProfileButton onPress={onProfile} />}
      </View>
      <ScrollView contentContainerStyle={styles.list}>
        {list.isPending && <Loading />}
        {list.isError ? (
          <>
            <Notice tone="warning" text={t("inboxError")} />
            <Button title={t("retry")} onPress={() => void list.refetch()} />
          </>
        ) : (
          list.data && (
            <>
              {selected && <Notice tone="warning" text={t("inboxGone")} />}
              <View style={styles.group}>
                <Body
                  style={[styles.bold, { color: colors.primary }]}
                  accessibilityRole="header"
                >
                  {pinnedTitle}
                </Body>
                {family.length ? (
                  rows(family)
                ) : (
                  <Body>{t("inboxNoFamily")}</Body>
                )}
              </View>
              {senior && (
                <View style={styles.group}>
                  <Body
                    style={[styles.bold, { color: colors.primary }]}
                    accessibilityRole="header"
                  >
                    {t("friendsList")}
                  </Body>
                  {friends.length ? (
                    rows(friends)
                  ) : (
                    <Body>{t("inboxNoFriends")}</Body>
                  )}
                  <Button
                    variant="secondary"
                    title={t("nearbyTitle")}
                    onPress={() => router.push("/friends")}
                  />
                </View>
              )}
            </>
          )
        )}
      </ScrollView>

      <Modal
        visible={!!menuContact}
        transparent
        animationType="fade"
        onRequestClose={() => setMenuContact(null)}
      >
        <Pressable style={styles.sheetBackdrop} onPress={() => setMenuContact(null)}>
          {menuContact && (
            <Pressable
              style={[
                styles.sheetCard,
                { backgroundColor: colors.surface, borderColor: colors.borderLight },
              ]}
              onPress={() => {}}
            >
              <View style={styles.sheetHeader}>
                <Image source={avatarFor(menuContact)} style={styles.sheetAvatar} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Body style={styles.bold} numberOfLines={1}>
                    {name(menuContact)}
                  </Body>
                  <Body size={13.5} style={{ color: colors.textSecondary }}>
                    {isPinned(menuContact) ? t("inboxPinnedBadge") : t("inboxFriend")}
                  </Body>
                </View>
              </View>

              <Pressable
                style={[styles.sheetOption, { backgroundColor: colors.surfaceWarm }]}
                onPress={() => {
                  const target = menuContact;
                  setMenuContact(null);
                  setOpenMediaOnEnter(false);
                  setSelected(keyOf(target));
                }}
              >
                <MaterialCommunityIcons name="message-text-outline" size={20} color={colors.primary} />
                <Body size={16} style={styles.sheetOptionText}>Mở cuộc trò chuyện</Body>
              </Pressable>

              <Pressable
                style={[styles.sheetOption, { backgroundColor: colors.surfaceWarm }]}
                onPress={() => {
                  togglePin(menuContact);
                  setMenuContact(null);
                }}
              >
                <MaterialCommunityIcons
                  name={isPinned(menuContact) ? "pin-off-outline" : "pin-outline"}
                  size={20}
                  color={colors.primary}
                />
                <Body size={16} style={styles.sheetOptionText}>
                  {t(isPinned(menuContact) ? "inboxUnpin" : "inboxPin")}
                </Body>
              </Pressable>

              <Pressable
                style={[styles.sheetOption, { backgroundColor: colors.surfaceWarm }]}
                onPress={() => {
                  const target = menuContact;
                  setMenuContact(null);
                  setOpenMediaOnEnter(true);
                  setSelected(keyOf(target));
                }}
              >
                <MaterialCommunityIcons name="image-multiple-outline" size={20} color={colors.primary} />
                <Body size={16} style={styles.sheetOptionText}>
                  {t("inboxMediaTitle")}
                </Body>
              </Pressable>

              <Pressable
                style={[styles.sheetOption, { backgroundColor: colors.surfaceWarm }]}
                onPress={() => {
                  toggleMute(menuContact);
                  setMenuContact(null);
                }}
              >
                <MaterialCommunityIcons
                  name={mutedMap[keyOf(menuContact)] ? "bell-outline" : "bell-off-outline"}
                  size={20}
                  color={colors.textPrimary}
                />
                <Body size={16} style={styles.sheetOptionText}>
                  {t(mutedMap[keyOf(menuContact)] ? "inboxUnmute" : "inboxMute")}
                </Body>
              </Pressable>

              <Button variant="secondary" title={t("cancel")} onPress={() => setMenuContact(null)} />
            </Pressable>
          )}
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingLeft: 18,
    paddingRight: 8,
    minHeight: 56,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  line: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  list: {
    padding: 16,
    gap: 18,
    maxWidth: 800,
    width: "100%",
    alignSelf: "center",
  },
  group: { gap: 8 },
  row: {
    minHeight: 74,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 11,
    borderRadius: 16,
    borderWidth: 1,
  },
  avatarWrap: {
    width: 48,
    height: 48,
    borderRadius: 24,
    overflow: "hidden",
    borderWidth: 1,
    flexShrink: 0,
  },
  avatarImg: {
    width: "100%",
    height: "100%",
  },
  details: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  topLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  bold: { fontWeight: "700" },
  trailingActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flexShrink: 0,
  },
  iconActionBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.45)",
    justifyContent: "flex-end",
    padding: 16,
  },
  sheetCard: {
    borderRadius: 22,
    padding: 16,
    gap: 10,
    borderWidth: 1,
  },
  sheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingBottom: 6,
  },
  sheetAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
  },
  sheetOption: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderRadius: 14,
  },
  sheetOptionText: {
    fontWeight: "600",
    flex: 1,
  },
});
