import { useEffect, useState } from 'react';
import { Linking, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Body, Button, Field, Notice } from './CareUI';
import { careApi } from '../core/api/careApi';
import { useProfile } from '../features/profile/queries';
import { cacheEmergencyPhone, emergencyPhone, readEmergencyPhone } from '../features/profile/emergencyPhone';

export function SOSContact({owner}: {owner: number}) {
  const {t} = useTranslation();
  const client = useQueryClient();
  const profile = useProfile();
  const profileKnown = profile.data?.id === owner;
  const profilePhone = emergencyPhone(profile.data?.emergencyContact);
  const queryKey = ['emergencyPhone', owner];
  const stored = useQuery({queryKey, queryFn: () => readEmergencyPhone(owner), networkMode: 'always'});
  const phone = profileKnown ? profilePhone : stored.data;
  const [draft, setDraft] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  const [dialFailed, setDialFailed] = useState(false);
  const [offlineSaveFailed, setOfflineSaveFailed] = useState(false);

  useEffect(() => {
    if (!profileKnown || stored.isPending || stored.data === profilePhone) return;
    void cacheEmergencyPhone(owner, profilePhone).then(() => {
      client.setQueryData(['emergencyPhone', owner], profilePhone);
      setOfflineSaveFailed(false);
    }).catch(() => setOfflineSaveFailed(true));
  }, [client, owner, profileKnown, profilePhone, stored.data, stored.isPending]);

  const save = useMutation({
    networkMode: 'always',
    onMutate: () => client.cancelQueries({queryKey: ['profile', owner], exact: true}),
    mutationFn: (number: string) => careApi.saveProfile({emergencyContact: number}, owner),
    onSuccess: async updated => {
      if (updated.id !== owner) return;
      const number = emergencyPhone(updated.emergencyContact);
      client.setQueryData(['profile', owner], updated);
      try {
        await cacheEmergencyPhone(owner, number);
        client.setQueryData(['emergencyPhone', owner], number);
        setOfflineSaveFailed(false);
      } catch {
        setOfflineSaveFailed(true);
      }
      setDraft(null);
    },
  });

  if (!profileKnown && stored.isPending) return <Body>{t('sosPhoneLoading')}</Body>;
  return <View style={{gap: 10, width: '100%'}}>
    {phone && draft === null ? <>
      <Button title={t('sosCallFamily')} onPress={() => {
        setDialFailed(false);
        void Linking.openURL('tel:' + phone).catch(() => setDialFailed(true));
      }} />
      <Body size={18} style={{textAlign: 'center'}}>{phone}</Body>
      <Button title={t('sosChangePhone')} variant="secondary" onPress={() => {
        save.reset();
        setDraft(phone);
        setInvalid(false);
      }} />
    </> : <>
      <Field label={t('sosPhoneLabel')} keyboardType="phone-pad" maxLength={30} value={draft ?? ''}
        editable={!save.isPending} error={invalid} onChangeText={value => {setDraft(value); setInvalid(false);}} />
      {invalid && <Notice tone="danger" text={t('sosInvalidPhone')} />}
      <Button title={t('sosSavePhone')} busy={save.isPending} onPress={() => {
        const number = emergencyPhone(draft);
        if (!number) { setInvalid(true); return; }
        save.mutate(number);
      }} />
      {phone && <Button title={t('cancel')} variant="secondary" disabled={save.isPending} onPress={() => {
        save.reset();
        setDraft(null);
      }} />}
    </>}
    {save.isError && <Notice tone="danger" text={t('sosPhoneSaveFailed')} />}
    {offlineSaveFailed && <Notice text={t('sosPhoneOfflineFailed')} />}
    {dialFailed && <Notice tone="danger" text={t('callDialFailed')} />}
  </View>;
}
