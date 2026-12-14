import { useState } from "react";
import { View, Linking, Alert } from "react-native";
import { useTranslation } from "react-i18next";
import { useQuery, useQueries } from "@tanstack/react-query";
import { Body, Button, Heading, Notice } from "../../components/CareUI";
import { useAuthStore } from "../../core/auth/useAuthStore";
import { useConnection } from "../../core/notifications/CareUpdatesRuntime";
import { familyCare } from "../../core/api/familyCare";
import { careApi } from "../../core/api/careApi";
import { useFamily } from "../caregiver/queries";
import { VoiceBox } from "./VoiceBox";

export function FamilyPanel({ selected }: { selected?: number }) {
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
    queries: peers.map(({ member }) => ({
      queryKey: ["voice", owner, member.id],
      enabled: !!owner && !family.isError,
      queryFn: () => familyCare(owner!).history(member.id),
      gcTime: 0,
    })),
  });
  if (!owner) return null;
  return (
    <View style={{ gap: 8 }}>
      {sos && (
        <Notice
          tone="warning"
          text={t(
            sos.callStatus === "CALLING"
              ? "claimed"
              : sos.callStatus === "UNREACHED"
                ? "missedCall"
                : "waitingCall",
            { name: sos.callOwnerName },
          )}
        />
      )}
      <Body>{t(connected === owner ? "connectedCare" : "retryCare")}</Body>
      {senior && alerts.isError && (
        <Button title={t("reloadCare")} onPress={() => void alerts.refetch()} />
      )}
      {family.isError ? (
        <Button title={t("reloadCare")} onPress={() => void family.refetch()} />
      ) : (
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
                  {t("lastVoice", {
                    at: new Date(
                      histories[index].data[0].sent,
                    ).toLocaleString(),
                  })}
                </Body>
              )}
            {open === member.id && <VoiceBox owner={owner} peer={member.id} />}
          </View>
        ))
      )}
    </View>
  );
}

export function Report({ peer, owner }: { peer: number; owner: number }) {
  const { t } = useTranslation();
  const q = useQuery({
    queryKey: ["report", owner, peer],
    queryFn: () => familyCare(owner).report(peer),
    refetchInterval: 60000,
  });
  const r = q.data;
  return (
    <View style={{ gap: 8 }}>
      <Heading>{t("reportTitle")}</Heading>
      {q.isPending && <Body>{t("careLoading")}</Body>}
      {q.isError && (
        <Button title={t("reloadCare")} onPress={() => void q.refetch()} />
      )}
      {r && (
        <>
          <Body>
            {t("reportCounts", {
              ...r,
              at: new Date(q.dataUpdatedAt).toLocaleString(),
            })}
          </Body>
          <Body>{r.due ? t("reportMeds", r) : t("noDue")}</Body>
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
