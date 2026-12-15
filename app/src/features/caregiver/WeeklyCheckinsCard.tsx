import { useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Feather } from '@expo/vector-icons';
import { useColors } from '../../core/theme/useTheme';
import { useAccessibilityStore } from '../../core/accessibility/useAccessibilityStore';
import { CareText as Text, CareTouchable as TouchableOpacity } from '../../components/CareText';
import type { careApi } from '../../core/api/careApi';

type Week = NonNullable<Awaited<ReturnType<typeof careApi.overview>>['weeklyCheckins']>;

export function WeeklyCheckinsCard({ week }: { week: Week }) {
  const { t, i18n } = useTranslation();
  const colors = useColors();
  const { fs } = useAccessibilityStore();
  const [expanded, setExpanded] = useState<string>();
  const format = new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'numeric', timeZone: 'UTC' });
  const date = (iso: string) => format.format(new Date(iso + 'T12:00:00Z'));

  return (
    <View style={styles.wrap}>
      <View style={styles.headerRow}>
        <View style={[styles.iconWrap, { backgroundColor: colors.primaryLight }]}>
          <Feather name="calendar" size={16} color={colors.primary} />
        </View>
        <View style={styles.titleCol}>
          <Text style={[styles.title, { color: colors.textPrimary, fontSize: Math.min(fs(16), 19) }]}>
            {t('weekTitle')}
          </Text>
          <Text style={[styles.rangeText, { color: colors.textSecondary, fontSize: fs(12.5) }]}>
            {t('weekRange', { from: date(week.fromDate), to: date(week.toDate), days: week.daysReported })}
          </Text>
        </View>
      </View>

      {week.topics.length === 0 && (
        <View style={[styles.infoBox, { backgroundColor: colors.surfaceWarm, borderColor: colors.borderLight }]}>
          <Text style={[styles.infoText, { color: colors.textPrimary, fontSize: fs(13.5) }]}>
            {t(week.daysReported ? 'weekQuiet' : 'weekEmpty')}
          </Text>
        </View>
      )}

      {week.topics.map(({ field, dates }) => {
        const isOpen = expanded === field;
        return (
          <View
            key={field}
            style={[styles.topicCard, { backgroundColor: colors.surfaceWarm, borderColor: colors.borderLight }]}
          >
            <Text style={[styles.topicText, { color: colors.textPrimary, fontSize: fs(13.5) }]}>
              {t('week_' + field, { hits: dates.length, days: week.daysReported })}
            </Text>
            <TouchableOpacity
              style={[styles.toggleBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
              onPress={() => setExpanded(isOpen ? undefined : field)}
              activeOpacity={0.75}
            >
              <Feather
                name={isOpen ? 'chevron-up' : 'chevron-down'}
                size={14}
                color={colors.primary}
                style={{ marginRight: 5 }}
              />
              <Text style={[styles.toggleText, { color: colors.primary, fontSize: fs(12.5) }]}>
                {t(isOpen ? 'weekHide' : 'weekDates')}
              </Text>
            </TouchableOpacity>
            {isOpen && (
              <Text style={[styles.datesText, { color: colors.textSecondary, fontSize: fs(12.5) }]}>
                {dates.map(date).join(' · ')}
              </Text>
            )}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  iconWrap: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
    flexShrink: 0,
  },
  titleCol: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontWeight: '800',
  },
  rangeText: {
    marginTop: 2,
    fontWeight: '500',
  },
  infoBox: {
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
  },
  infoText: {
    lineHeight: 19,
  },
  topicCard: {
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    gap: 8,
  },
  topicText: {
    fontWeight: '600',
    lineHeight: 19,
  },
  toggleBtn: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
  },
  toggleText: {
    fontWeight: '700',
  },
  datesText: {
    fontWeight: '600',
  },
});
