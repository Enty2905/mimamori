import { useState } from 'react';
import { Linking, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Body, Button, Notice } from '../../components/CareUI';
import { careApi } from '../../core/api/careApi';
import { ApiError } from '../../core/api/client';
import type { CareAlert } from '../../core/api/contracts';

function useFamilyCall(id: number, owner: number | null) {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: (status: 'CALLING' | 'REACHED' | 'UNREACHED') => careApi.coordinateCall(id, status),
    onSettled: async () => {
      await Promise.all([
        cache.invalidateQueries({queryKey: ['alerts', owner]}),
        cache.invalidateQueries({queryKey: ['overview', owner]}),
      ]);
    },
  });
}

export function CallActions({alert, owner}: {alert: CareAlert; owner: number | null}) {
  const {t, i18n} = useTranslation();
  const call = useFamilyCall(alert.id, owner);
  const [dialFailed, setDialFailed] = useState(false);
  const calling = alert.callStatus === 'CALLING';
  const mine = calling && alert.callOwnerId === owner;
  const number = alert.elderlyPhone?.replace(/[\s().-]/g, '') ?? '';
  const time = alert.callUpdatedAt ? new Date(alert.callUpdatedAt).toLocaleString(i18n.language) : '';
  const label = alert.callStatus === 'REACHED' ? 'reachedFamily' : calling ? 'callingFamily' : 'unreachedFamily';
  return <View style={{gap: 8}}>
    {alert.callStatus && <Body accessibilityLiveRegion="polite">{t(label, {name: alert.callOwnerName, time})}</Body>}
    {!alert.isResolved && (!calling || alert.callAvailable) &&
      <Button title={t('familyCall')} busy={call.isPending} onPress={() => call.mutate('CALLING')} />}
    {!alert.isResolved && mine && <>
      {/^\+?\d{3,18}$/.test(number)
        ? <Button title={t('dialFamily', {name: alert.elderlyName})} onPress={() => {
          setDialFailed(false);
          void Linking.openURL('tel:' + number).catch(() => setDialFailed(true));
        }} />
        : <Body>{t('noFamilyPhone')}</Body>}
      {dialFailed && <Notice text={t('callDialFailed')} />}
      <Button title={t('callReached')} busy={call.isPending && call.variables === 'REACHED'} disabled={call.isPending} onPress={() => call.mutate('REACHED')} />
      <Button title={t('callUnreached')} variant="secondary" busy={call.isPending && call.variables === 'UNREACHED'} disabled={call.isPending} onPress={() => call.mutate('UNREACHED')} />
    </>}
    {call.isError && <Notice tone="danger" text={t(call.error instanceof ApiError && call.error.status === 409 ? 'callConflict' : 'error')} />}
  </View>;
}
