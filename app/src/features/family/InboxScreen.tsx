import { useState } from "react";
import { Pressable, View, StyleSheet, ScrollView } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { router } from "expo-router";
import {
  Body,
  Heading,
  Button,
  Loading,
  Notice,
} from "../../components/CareUI";
import { useColors } from "../../core/theme/useTheme";
import { type Contact, loadInbox } from "../../core/api/inbox";
import { ChatRoom } from "./ChatRoom";
import { ProfileButton } from "../../components/ProfileButton";

const keyOf = (c: Contact) => c.kind + ":" + c.handle;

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
  const list = useQuery({
    queryKey: ["inbox", owner],
    queryFn: ({ signal }) => loadInbox(owner, signal),
    refetchInterval: selected ? 8000 : 4000,
    gcTime: 0,
    staleTime: 0,
    retry: false,
    networkMode: "always",
  });
  const family = (list.data ?? []).filter((c) => c.kind === "FAMILY");
  const friends = senior
    ? (list.data ?? []).filter((c) => c.kind === "FRIEND")
    : [];
  const current = [...family, ...friends].find((c) => keyOf(c) === selected);
  const name = (c: Contact) =>
    c.kind === "FRIEND"
      ? t("friendsName", { code: c.handle.slice(0, 5).toUpperCase() })
      : c.name || t("inboxFamily");
  const pinnedTitle = t(senior ? "inboxGuardians" : "inboxFamily");
  const rows = (items: Contact[]) =>
    items.map((c) => {
      const pinned = c.kind === "FAMILY";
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
          key={keyOf(c)}
          accessibilityRole="button"
          accessibilityLabel={[
            name(c),
            pinned ? pinnedTitle : t("friendsList"),
            stamp,
          ]
            .filter(Boolean)
            .join(", ")}
          onPress={() => setSelected(keyOf(c))}
          style={({ pressed }) => [
            styles.row,
            {
              borderColor: colors.border,
              backgroundColor: pinned ? colors.primaryLight : colors.surface,
              opacity: pressed ? 0.7 : 1,
            },
          ]}
        >
          <View
            style={[
              styles.avatar,
              {
                backgroundColor: pinned ? colors.primary : colors.primaryLight,
              },
            ]}
          >
            <MaterialCommunityIcons
              name={pinned ? "pin" : "account-outline"}
              size={23}
              color={pinned ? colors.textInverse : colors.primary}
            />
          </View>
          <View style={styles.details}>
            <View style={styles.line}>
              <Body style={[styles.bold, { flex: 1 }]} numberOfLines={1}>
                {name(c)}
              </Body>
              {!!stamp && (
                <Body size={15} style={{ color: colors.textSecondary }}>
                  {stamp}
                </Body>
              )}
            </View>
            <Body
              numberOfLines={1}
              size={18}
              style={{ color: colors.textSecondary }}
            >
              {c.preview ?? t(c.lastSent ? "inboxAudio" : "inboxStart")}
            </Body>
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
        offline={list.isError}
        onBack={() => setSelected(undefined)}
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
    minHeight: 72,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 12,
    borderRadius: 14,
  },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
  },
  details: { flex: 1, gap: 1 },
  bold: { fontWeight: "700" },
});
