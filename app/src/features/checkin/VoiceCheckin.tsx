import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { BackHeader, Body, Button, Notice } from '../../components/CareUI';
import { useOriginalLabels } from '../../core/localization/original';
import { shadows } from '../../core/theme/colors';
import { useColors } from '../../core/theme/useTheme';
import { useVoiceRecognition } from '../../core/voice/useVoiceRecognition';
import { fields, parseVoiceDraft, type Answers, type Field } from './voiceDraft';

interface Props {
  questions: { title: string; options: { id: string; label: string }[] }[];
  onBack: () => void;
  onSubmit: (values: Answers) => Promise<void>;
  submitting: boolean;
  embedded?: boolean;
}

export function VoiceCheckin({
  questions,
  onBack,
  onSubmit,
  submitting,
  embedded = false,
}: Props) {
  const { t, i18n } = useTranslation();
  const tr = useOriginalLabels();
  const colors = useColors();
  const [answers, setAnswers] = useState<Partial<Answers>>({});
  const [editing, setEditing] = useState<Field>();
  const voice = useVoiceRecognition({
    lang: i18n.language.startsWith('ja') ? 'ja-JP' : 'vi-VN',
    onFinalTranscript: text => {
      setAnswers(parseVoiceDraft(text));
      setEditing(undefined);
    },
  });
  const listening = voice.state === 'listening';
  const processing = voice.state === 'recognizing';
  const busy = listening || processing || submitting;
  const missing = fields.find(field => !answers[field]);
  const active = editing ?? missing;
  const question = active ? questions[fields.indexOf(active)] : undefined;

  const content = (
    <View style={styles.root}>
      {!embedded && (
        <BackHeader
          title={t('voiceCheckin')}
          disabled={submitting}
          onBack={onBack}
        />
      )}

      <View style={[styles.heroCard, { backgroundColor: colors.surface, borderColor: colors.borderLight }]}>
        <View style={[styles.micBadge, { backgroundColor: listening ? colors.danger : colors.primaryLight }]}>
          <MaterialCommunityIcons
            name={listening ? 'microphone' : 'microphone-outline'}
            size={32}
            color={listening ? colors.dangerText : colors.primaryDark}
            accessible={false}
          />
        </View>
        {embedded && (
          <Body size={20} style={{ fontWeight: '800', textAlign: 'center', color: colors.textPrimary }}>
            {t('voiceCheckin')}
          </Body>
        )}
        <Body size={15} style={{ textAlign: 'center', color: colors.textSecondary }}>
          {t('voiceHint')}
        </Body>
        {voice.sttEngine === 'cloud-fallback' && (
          <Body size={13} style={{ textAlign: 'center', color: colors.textSecondary }}>
            {t('voiceCloud')}
          </Body>
        )}
        {voice.sttEngine === 'unavailable' ? (
          <Notice text={t('voiceNoMic')} />
        ) : (
          <View style={{ width: '100%' }}>
            <Button
              title={t(listening ? 'voiceStop' : processing ? 'voiceWait' : 'voiceStart')}
              disabled={processing || submitting}
              onPress={() => {
                void (listening ? voice.stopListening() : voice.startListening());
              }}
            />
          </View>
        )}
        {voice.state === 'error' && (
          <View style={{ width: '100%' }}>
            <Notice text={t(voice.permissionDenied ? 'voicePermission' : 'voiceError')} />
          </View>
        )}
        {Boolean(voice.interimText || voice.recognizedText) && (
          <View style={[styles.transcriptBox, { backgroundColor: colors.surfaceWarm, borderColor: colors.border }]}>
            <Body size={15} style={{ color: colors.textPrimary }}>
              {t('voiceHeard', { text: voice.interimText || voice.recognizedText })}
            </Body>
          </View>
        )}
      </View>

      <View style={[styles.reviewCard, { backgroundColor: colors.surface, borderColor: colors.borderLight }]}>
        <Body size={19} style={{ fontWeight: '800', color: colors.textPrimary }}>
          {t('voiceReview')}
        </Body>
        {Boolean(missing) && (
          <Body size={14} style={{ color: colors.textSecondary }}>
            {t('voiceMissingHint')}
          </Body>
        )}

        <View style={{ gap: 10 }}>
          {fields.map((field, index) => {
            const selected = questions[index].options.find(option => option.id === answers[field]);
            const isOpen = field === active && question;
            const fieldTitle = t('voiceField_' + field) + ' · ' + (selected ? tr(selected.label) : t('voiceMissing'));
            return (
              <View key={field} style={{ gap: 8 }}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={fieldTitle}
                  accessibilityState={{ disabled: busy }}
                  disabled={busy}
                  onPress={() => setEditing(field)}
                  style={({ pressed }) => [
                    styles.fieldRow,
                    {
                      borderColor: isOpen
                        ? colors.primary
                        : selected
                          ? colors.successText
                          : colors.border,
                      backgroundColor: selected
                        ? colors.primaryLight
                        : pressed
                          ? colors.surfaceWarm
                          : colors.background,
                    },
                  ]}
                >
                  <MaterialCommunityIcons
                    name={selected ? 'check-circle' : 'circle-outline'}
                    size={22}
                    color={selected ? colors.successText : colors.textSecondary}
                    accessible={false}
                  />
                  <Body
                    size={16}
                    style={{
                      flex: 1,
                      fontWeight: selected ? '700' : '600',
                      color: colors.textPrimary,
                    }}
                  >
                    {fieldTitle}
                  </Body>
                  <MaterialCommunityIcons
                    name={isOpen ? 'chevron-up' : 'chevron-down'}
                    size={20}
                    color={colors.textSecondary}
                    accessible={false}
                  />
                </Pressable>

                {Boolean(isOpen) && question && (
                  <View style={[styles.optionsPanel, { backgroundColor: colors.surfaceWarm, borderColor: colors.borderLight }]}>
                    <Body size={15} style={{ fontWeight: '700', color: colors.textPrimary }}>
                      {tr(question.title)}
                    </Body>
                    <View style={{ gap: 8 }}>
                      {question.options
                        .filter((option, i, options) => options.findIndex(other => other.id === option.id) === i)
                        .map(option => (
                          <Button
                            key={option.id}
                            title={tr(option.label)}
                            variant="secondary"
                            disabled={busy}
                            onPress={() => {
                              setAnswers(current => ({ ...current, [field]: option.id }));
                              setEditing(undefined);
                            }}
                          />
                        ))}
                    </View>
                  </View>
                )}
              </View>
            );
          })}
        </View>

        <Button
          title={t('voiceSave')}
          busy={submitting}
          disabled={busy || !!missing}
          onPress={() => {
            const { mood, physicalHealth, sleepQuality, appetite } = answers;
            if (mood && physicalHealth && sleepQuality && appetite) {
              void onSubmit({ mood, physicalHealth, sleepQuality, appetite });
            }
          }}
        />
      </View>
    </View>
  );

  if (embedded) return content;

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scrollWrap}>
      {content}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scrollWrap: {
    padding: 16,
    paddingBottom: 32,
  },
  root: {
    gap: 16,
  },
  heroCard: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 18,
    alignItems: 'center',
    gap: 12,
    ...shadows.subtle,
  },
  micBadge: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  transcriptBox: {
    width: '100%',
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
  },
  reviewCard: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 18,
    gap: 12,
    ...shadows.subtle,
  },
  fieldRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 54,
    borderRadius: 14,
    borderWidth: 1.5,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  optionsPanel: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
    gap: 10,
  },
});
