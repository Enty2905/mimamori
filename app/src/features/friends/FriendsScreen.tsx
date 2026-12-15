import { useMutation, useQuery } from "@tanstack/react-query";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Pressable, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  Body,
  Button,
  Heading,
  Loading,
  Notice,
  Screen,
  Section,
  layout,
} from "../../components/CareUI";
import { ApiError } from "../../core/api/client";
import { useAuthStore } from "../../core/auth/useAuthStore";
import { useColors } from "../../core/theme/useTheme";
import {
  Action,
  Change,
  Hobby,
  LocationUnavailable,
  Person,
  hobbies,
  loadCircle,
  updateCircle,
} from "./api/friends";

const interests = {
  WALK: ["walk", "friendsWalk"],
  GARDEN: ["flower-tulip-outline", "friendsGarden"],
  MUSIC: ["music-note-outline", "friendsMusic"],
} as const;
const labels = {
  INVITE: "friendsInvite",
  ACCEPT: "friendsAccept",
  DECLINE: "friendsDecline",
  CANCEL: "friendsCancel",
  REMOVE: "friendsRemove",
  BLOCK: "friendsBlock",
  UNBLOCK: "friendsUnblock",
  HELLO: "friendsGreet",
} as const;
const groups = [
  ["friendsIncoming", ["RECEIVED"]],
  ["friendsNear", ["CLOSE", "NEAR"]],
  ["friendsList", ["FRIEND"]],
  ["friendsOutgoing", ["SENT"]],
  ["friendsBlocked", ["BLOCKED"]],
] as const;
const actions: Record<Person["status"], Action[]> = {
  CLOSE: ["INVITE", "BLOCK"],
  NEAR: ["INVITE", "BLOCK"],
  SENT: ["CANCEL", "BLOCK"],
  RECEIVED: ["ACCEPT", "DECLINE", "BLOCK"],
  FRIEND: ["HELLO", "REMOVE", "BLOCK"],
  BLOCKED: ["UNBLOCK"],
};

export function FriendsScreen() {
  const owner = useAuthStore((s) => s.userId);
  return owner ? <CircleScreen key={owner} owner={owner} /> : null;
}

export function CircleScreen({ owner }: { owner: number }) {
  const { t } = useTranslation();
  const colors = useColors();
  const [choice, setChoice] = useState<Hobby>();
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  const list = useQuery({
    queryKey: ["friends", owner],
    queryFn: ({ signal }) => loadCircle(owner, signal),
    staleTime: 0,
    gcTime: 0,
    refetchInterval: 15000,
    retry: false,
    networkMode: "always",
  });
  const change = useMutation({
    networkMode: "always",
    mutationFn: (input: Change) => {
      const controller = new AbortController();
      active.current = controller;
      return updateCircle(owner, input, controller.signal);
    },
    onSettled: async () => {
      await list.refetch();
    },
  });
  const { data } = list;
  const busy = change.isPending;
  const stale = list.isError || list.isPaused;
  const selected = choice ?? data?.hobby ?? "WALK";
  const visible = !!data?.secondsLeft;
  const alias = (id: string) =>
    t("friendsName", { code: id.slice(0, 5).toUpperCase() });

  function act(person: Person, action: Action) {
    const run = () => change.mutate({ action, handle: person.handle });
    if (action === "BLOCK" || action === "REMOVE") {
      Alert.alert(
        t("friendsConfirm", {
          action: t(labels[action]),
          name: alias(person.handle),
        }),
        person.status === "FRIEND" ? t("inboxSafety") : t("friendsBlockInfo"),
        [
          { text: t("cancel"), style: "cancel" },
          { text: t(labels[action]), style: "destructive", onPress: run },
        ],
      );
    } else run();
  }

  return (
    <SafeAreaView style={[styles.full, { backgroundColor: colors.background }]}>
      <Screen>
        <Button
          title={t("back")}
          variant="secondary"
          onPress={() =>
            router.canGoBack() ? router.back() : router.replace("/")
          }
        />
        <Heading>{t("nearbyTitle")}</Heading>
        {list.isPending && <Loading />}
        {stale && <Notice tone="warning" text={t("friendsLoad")} />}
        {change.isError && (
          <Notice
            tone="danger"
            text={t(
              change.error instanceof LocationUnavailable
                ? "friendsLocation"
                : change.error instanceof ApiError &&
                    change.error.status === 429
                  ? "friendsWait"
                  : "friendsFail",
            )}
          />
        )}
        {change.isSuccess && !stale && (
          <Body accessibilityLiveRegion="polite">{t("friendsSaved")}</Body>
        )}
        {data && !stale && (
          <>
            {data.handle && (
              <Body>{t("friendsAlias", { name: alias(data.handle) })}</Body>
            )}
            {visible ? (
              <>
                <Notice
                  tone="success"
                  text={t("friendsVisible", {
                    minutes: Math.ceil(data.secondsLeft / 60),
                  })}
                />
                <Body>{t(interests[data.hobby][1])}</Body>
              </>
            ) : (
              <>
                <Body style={styles.strong}>{t("friendsHidden")}</Body>
                <Body>{t("friendsIntro")}</Body>
                <View accessibilityRole="radiogroup" style={layout.row}>
                  {hobbies.map((h) => {
                    const checked = selected === h;
                    return (
                      <Pressable
                        key={h}
                        accessibilityRole="radio"
                        accessibilityState={{ checked, disabled: busy }}
                        accessibilityLabel={t(interests[h][1])}
                        disabled={busy}
                        onPress={() => setChoice(h)}
                        style={({ pressed }) => [
                          styles.choice,
                          {
                            borderColor: checked
                              ? colors.primary
                              : colors.border,
                            backgroundColor: checked
                              ? colors.surfaceMuted
                              : colors.surface,
                            opacity: pressed ? 0.65 : 1,
                          },
                        ]}
                      >
                        <MaterialCommunityIcons
                          name={checked ? "check-circle" : interests[h][0]}
                          size={26}
                          color={colors.primary}
                        />
                        <Body style={styles.flex}>{t(interests[h][1])}</Body>
                      </Pressable>
                    );
                  })}
                </View>
                <Body>{t("friendsPrivacy")}</Body>
                <Button
                  title={t("friendsShow")}
                  disabled={busy}
                  busy={busy && change.variables?.action === "SHOW"}
                  onPress={() =>
                    change.mutate({ action: "SHOW", hobby: selected })
                  }
                />
              </>
            )}
          </>
        )}
        {(visible || stale) && (
          <Button
            title={t("friendsHide")}
            disabled={busy}
            onPress={() => change.mutate({ action: "HIDE" })}
          />
        )}
        <Button
          title={t(stale ? "retry" : "friendsRefresh")}
          variant="secondary"
          disabled={busy || list.isFetching}
          onPress={() => void list.refetch()}
        />
        {data &&
          !stale &&
          groups.map(([title, statuses]) => {
            const people = data.people.filter((p) =>
              statuses.some((s) => s === p.status),
            );
            if (!people.length)
              return title === "friendsNear" && visible ? (
                <Body key={title}>{t("friendsEmpty")}</Body>
              ) : null;
            return (
              <View key={title} style={layout.stack}>
                <Heading>
                  {t(title)} ({people.length})
                </Heading>
                {people.map((p) => (
                  <Section key={p.handle}>
                    <View style={layout.row}>
                      <MaterialCommunityIcons
                        name={interests[p.hobby][0]}
                        color={colors.primary}
                        size={32}
                      />
                      <Body style={styles.strong}>
                        {alias(p.handle)} · {t(interests[p.hobby][1])}
                      </Body>
                    </View>
                    {(p.status === "CLOSE" || p.status === "NEAR") && (
                      <Body>
                        {t(
                          p.status === "CLOSE" ? "friendsClose" : "friendsFar",
                        )}
                      </Body>
                    )}
                    {p.greeted && (
                      <Notice tone="success" text={t("friendsHello")} />
                    )}
                    {p.status === "FRIEND" && (
                      <Button
                        title={t("inboxTitle")}
                        onPress={() =>
                          router.push({
                            pathname: "/friend-chat",
                            params: { handle: p.handle },
                          })
                        }
                      />
                    )}
                    <View style={layout.row}>
                      {actions[p.status].map((a) =>
                        a === "HELLO" && p.sent ? (
                          <Body key={a}>{t("friendsSent")}</Body>
                        ) : (
                          <Button
                            key={a}
                            title={t(labels[a])}
                            variant={
                              ["INVITE", "ACCEPT", "HELLO"].includes(a)
                                ? "primary"
                                : "secondary"
                            }
                            disabled={busy}
                            onPress={() => act(p, a)}
                          />
                        ),
                      )}
                    </View>
                  </Section>
                ))}
              </View>
            );
          })}
        <Body>{t("friendsSafe")}</Body>
      </Screen>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  full: { flex: 1 },
  strong: { fontWeight: "700", flexShrink: 1 },
  flex: { flexShrink: 1 },
  choice: {
    minHeight: 56,
    flexGrow: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderWidth: 2,
    borderRadius: 16,
    padding: 12,
  },
});
