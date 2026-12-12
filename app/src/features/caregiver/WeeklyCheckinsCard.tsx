import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Body, Button, Heading } from '../../components/CareUI';
import type { careApi } from '../../core/api/careApi';

type Week = NonNullable<Awaited<ReturnType<typeof careApi.overview>>['weeklyCheckins']>;

export function WeeklyCheckinsCard({week}: {week: Week}) {
  const {t, i18n} = useTranslation();
  const [expanded, setExpanded] = useState<string>();
  const format = new Intl.DateTimeFormat(i18n.language, {day: 'numeric', month: 'numeric', timeZone: 'UTC'});
  const date = (iso: string) => format.format(new Date(iso + 'T12:00:00Z'));
  return <View style={{gap: 8}}>
    <Heading>{t('weekTitle')}</Heading>
    <Body>{t('weekRange', {from: date(week.fromDate), to: date(week.toDate), days: week.daysReported})}</Body>
    {week.topics.length === 0 && <Body>{t(week.daysReported ? 'weekQuiet' : 'weekEmpty')}</Body>}
    {week.topics.map(({field, dates}) => <View key={field}>
      <Body>{t('week_' + field, {hits: dates.length, days: week.daysReported})}</Body>
      <Button title={t(expanded === field ? 'weekHide' : 'weekDates')} variant="secondary"
        onPress={() => setExpanded(expanded === field ? undefined : field)} />
      {expanded === field && <Body>{dates.map(date).join(' · ')}</Body>}
    </View>)}
  </View>;
}
