import { useState } from "react";
import { View, Linking, Alert, StyleSheet } from "react-native";
import { useTranslation } from "react-i18next";
import { useQuery, useQueries, useQueryClient } from "@tanstack/react-query";
import { Feather } from "@expo/vector-icons";
import { Body, Button, Notice } from "../../components/CareUI";
import { useConnection, careKeys } from "../../core/notifications/CareUpdatesRuntime";
import { useAuthStore } from "../../core/auth/useAuthStore";
import { familyCare } from "../../core/api/familyCare";
import { careApi } from "../../core/api/careApi";
import { useFamily } from "../caregiver/queries";
import { VoiceBox } from "./VoiceBox";
import { useColors } from "../../core/theme/useTheme";
import { useAccessibilityStore } from "../../core/accessibility/useAccessibilityStore";
import { CareText as Text } from "../../components/CareText";

export function FamilyPanel({
  selected,
  medication,
  checkinFailed,
  statusOnly = false,
}: {
  selected?: number;
  medication?: "cached" | "failed";
  checkinFailed?: boolean;
  statusOnly?: boolean;
}) {
  const cache = useQueryClient();
  const [retrying, setRetrying] = useState(false);
  const { t } = useTranslation();
  const owner = useAuthStore((s) => s.userId);
  const senior = useAuthStore((s) => s.role === "ELDERLY");
  const connected = useConnection((s) => s.connected);
  const family = useFamily();
  const [open, setOpen] = useState<number>();
  const alerts = useQuery({
    queryKey: ["alerts", owner],
    queryFn: careApi.alerts,
    enabled: !!owner && senior,
  });
  const sos = alerts.data?.find(
    (x) => x.alertType === "EMERGENCY" && !x.isResolved,
  );
  const peers =
    family.data?.filter(
      (f) => f.status === "ACCEPTED" && (senior || selected === f.member.id),
    ) ?? [];
  const histories = useQueries({
    queries: (statusOnly ? [] : peers).map(({ member }) => {
      const api = familyCare(owner!);
      return {
        queryKey: ["voice", owner, member.id],
        enabled: !!owner && !family.isError,
        queryFn: async () => {
          if (typeof api.messages === "function") {
            const list = await api.messages(member.id);
            const last = list.at(-1);
            return last ? [{ id: last.id, sender: last.sender, sent: last.sent, kind: last.kind, text: last.text }] : [];
          }
          return api.history(member.id);
        },
        gcTime: 0,
      };
    }),
  });
  if (!owner) return null;
  const partial =
    family.isError || (senior && alerts.isError) || medication || checkinFailed;
  const sosBanner =
    sos && (sos.callStatus === "CALLING" || sos.callStatus === "UNREACHED");
  if (statusOnly && !sosBanner && !partial) return null;
  const local = process.env.EXPO_PUBLIC_LOCAL_PREVIEW === "true";
  const retry = async () => {
    setRetrying(true);
    try {
      await Promise.all(
        careKeys.map(
          (key) =>
            cache.invalidateQueries(
              { queryKey: [key, owner], refetchType: "active" },
              { cancelRefetch: false },
            ),
        ),
      );
    } finally {
      setRetrying(false);
    }
  };
  const details = [
    connected !== owner
      ? t(local ? "usbDisconnected" : "retryCare")
      : t("partialCare"),
    medication === "cached"
      ? t("cachedCare")
      : medication === "failed"
        ? t("missingMeds")
        : "",
    checkinFailed ? t("missingCheckin") : "",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <View style={{ gap: 8, marginBottom: statusOnly ? 16 : 0 }}>
      {sosBanner && sos && (
        <Notice
          tone="warning"
          text={t(
            sos.callStatus === "CALLING" ? "claimed" : "missedCall",
            { name: sos.callOwnerName },
          )}
        />
      )}
      {partial ? (
        <>
          <Notice tone="warning" text={details} />
          <Button
            title={t("retry")}
            busy={retrying}
            variant="secondary"
            onPress={() => void retry()}
          />
        </>
      ) : (
        <Body>{t(connected === owner ? "connectedCare" : "retryCare")}</Body>
      )}
      {!statusOnly && !family.isError &&
        peers.map(({ member }, index) => (
          <View key={member.id} style={{ gap: 8 }}>
            <Button
              variant="secondary"
              title={
                open === member.id
                  ? t("closeVoice")
                  : t("voiceWith", { name: member.fullName })
              }
              onPress={() =>
                setOpen(open === member.id ? undefined : member.id)
              }
            />
            {open !== member.id &&
              !histories[index].isError &&
              histories[index].data?.[0]?.sender === member.id && (
                <Body>
                  {(histories[index].data[0] as { kind?: string; text?: string | null }).kind === "TEXT" &&
                  (histories[index].data[0] as { text?: string | null }).text
                    ? `${member.fullName}: "${(histories[index].data[0] as { text?: string | null }).text}" · ${new Date(histories[index].data[0].sent).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
                    : t("lastVoice", {
                        at: new Date(
                          histories[index].data[0].sent,
                        ).toLocaleString(),
                      })}
                </Body>
              )}
            {open === member.id && <VoiceBox owner={owner} peer={member.id} />}
          </View>
        ))}
    </View>
  );
}

export function Report({ peer, owner }: { peer: number; owner: number }) {
  const { t } = useTranslation();
  const colors = useColors();
  const { fs } = useAccessibilityStore();
  const q = useQuery({
    queryKey: ["report", owner, peer],
    queryFn: () => familyCare(owner).report(peer),
    refetchInterval: 60000,
  });
  const r = q.data;
  return (
    <View style={reportStyles.wrap}>
      <View style={reportStyles.headerRow}>
        <View style={[reportStyles.iconWrap, { backgroundColor: colors.primaryLight }]}>
          <Feather name="bar-chart-2" size={16} color={colors.primary} />
        </View>
        <Text style={[reportStyles.title, { color: colors.textPrimary, fontSize: Math.min(fs(16), 19) }]}>
          {t("reportTitle")}
        </Text>
      </View>
      {q.isPending && (
        <Text style={[reportStyles.bodyText, { color: colors.textSecondary, fontSize: fs(13.5) }]}>
          {t("careLoading")}
        </Text>
      )}
      {q.isError && (
        <Button title={t("reloadCare")} onPress={() => void q.refetch()} />
      )}
      {r && (
        <>
          <View style={[reportStyles.statsBox, { backgroundColor: colors.surfaceWarm, borderColor: colors.borderLight }]}>
            <Text style={[reportStyles.bodyText, { color: colors.textPrimary, fontSize: fs(13.5) }]}>
              {t("reportCounts", {
                ...r,
                at: new Date(q.dataUpdatedAt).toLocaleString(),
              })}
            </Text>
            <View style={[reportStyles.medLine, { borderTopColor: colors.borderLight }]}>
              <Feather name="check-circle" size={14} color={colors.primary} style={{ marginRight: 6 }} />
              <Text style={[reportStyles.medText, { color: colors.textPrimary, fontSize: fs(13.5) }]}>
                {r.due ? t("reportMeds", r) : t("noDue")}
              </Text>
            </View>
          </View>
          {r.medicationTrend === "CHANGE" && (
            <Notice tone="warning" text={t("medChange", r)} />
          )}
          <Notice
            tone={r.trend === "CHANGE" ? "warning" : undefined}
            text={t("trend" + r.trend)}
          />
        </>
      )}
    </View>
  );
}

const reportStyles = StyleSheet.create({
  wrap: {
    gap: 10,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  iconWrap: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 10,
  },
  title: {
    fontWeight: "800",
    flex: 1,
    minWidth: 0,
  },
  statsBox: {
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    gap: 8,
  },
  bodyText: {
    lineHeight: 20,
  },
  medLine: {
    flexDirection: "row",
    alignItems: "center",
    paddingTop: 8,
    borderTopWidth: 1,
  },
  medText: {
    fontWeight: "700",
    flex: 1,
  },
});

export function MapLink({ id, owner }: { id: number; owner: number }) {
  const { t } = useTranslation();
  const q = useQuery({
    queryKey: ["position", owner, id],
    queryFn: () => familyCare(owner).position(id),
    gcTime: 0,
    refetchInterval: 30000,
  });
  const p = q.data?.[0];
  if (q.isError)
    return <Button title={t("reloadCare")} onPress={() => void q.refetch()} />;
  if (!p || Date.now() - Date.parse(p.shared) >= 3600000) return null;
  return (
    <Button
      title={t("openMap", { at: new Date(p.shared).toLocaleTimeString() })}
      onPress={() => {
        void Linking.openURL(
          "https://www.google.com/maps/search/?api=1&query=" +
            p.latitude +
            "," +
            p.longitude,
        ).catch(() => Alert.alert(t("mapFail")));
      }}
    />
  );
}
