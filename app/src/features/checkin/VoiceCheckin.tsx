import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Body, Button, Heading, Notice } from '../../components/CareUI';
import { useOriginalLabels } from '../../core/localization/original';
import { useVoiceRecognition } from '../../core/voice/useVoiceRecognition';
import { fields, parseVoiceDraft, type Answers, type Field } from './voiceDraft';

interface Props {
  questions: {title: string; options: {id: string; label: string}[]}[];
  onBack: () => void;
  onSubmit: (values: Answers) => Promise<void>;
  submitting: boolean;
}

export function VoiceCheckin({questions, onBack, onSubmit, submitting}: Props) {
  const {t, i18n} = useTranslation();
  const tr = useOriginalLabels();
  const [answers, setAnswers] = useState<Partial<Answers>>({});
  const [editing, setEditing] = useState<Field>();
  const voice = useVoiceRecognition({
    lang: i18n.language.startsWith('ja') ? 'ja-JP' : 'vi-VN',
    onFinalTranscript: text => { setAnswers(parseVoiceDraft(text)); setEditing(undefined); },
  });
  const listening = voice.state === 'listening';
  const processing = voice.state === 'recognizing';
  const busy = listening || processing || submitting;
  const missing = fields.find(field => !answers[field]);
  const active = editing ?? missing;
  const question = active ? questions[fields.indexOf(active)] : undefined;
  return <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{padding: 16, gap: 12}}>
    <Heading>{t('voiceCheckin')}</Heading>
    <Body>{t('voiceHint')}</Body>
    {voice.sttEngine === 'cloud-fallback' && <Body>{t('voiceCloud')}</Body>}
    {voice.sttEngine === 'unavailable' ? <Notice text={t('voiceNoMic')} /> :
      <Button title={t(listening ? 'voiceStop' : processing ? 'voiceWait' : 'voiceStart')}
        disabled={processing || submitting} onPress={() => { void (listening ? voice.stopListening() : voice.startListening()); }} />}
    {voice.state === 'error' && <Notice text={t(voice.permissionDenied ? 'voicePermission' : 'voiceError')} />}
    {(voice.interimText || voice.recognizedText) && <Body>{t('voiceHeard', {text: voice.interimText || voice.recognizedText})}</Body>}
    <Heading>{t('voiceReview')}</Heading>
    {missing && <Body>{t('voiceMissingHint')}</Body>}
    {fields.map((field, index) => {
      const selected = questions[index].options.find(option => option.id === answers[field]);
      return <View key={field} style={{gap: 6}}>
        <Button title={t('voiceField_' + field) + ' · ' + (selected ? tr(selected.label) : t('voiceMissing'))}
          variant="secondary" disabled={busy} onPress={() => setEditing(field)} />
        {field === active && question && <>
          <Body>{tr(question.title)}</Body>
          {question.options.filter((option, i, options) => options.findIndex(other => other.id === option.id) === i).map(option =>
            <Button key={option.id} title={tr(option.label)} variant="secondary" disabled={busy} onPress={() => {
              setAnswers(current => ({...current, [field]: option.id}));
              setEditing(undefined);
            }} />)}
        </>}
      </View>;
    })}
    <Button title={t('voiceSave')} busy={submitting} disabled={busy || !!missing} onPress={() => {
      const {mood, physicalHealth, sleepQuality, appetite} = answers;
      if (mood && physicalHealth && sleepQuality && appetite) void onSubmit({mood, physicalHealth, sleepQuality, appetite});
    }} />
    <Button title={t('back')} variant="secondary" disabled={submitting} onPress={onBack} />
  </ScrollView>;
}
