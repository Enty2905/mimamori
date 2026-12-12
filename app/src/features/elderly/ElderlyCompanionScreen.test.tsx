import { fireEvent, render } from '@testing-library/react-native';
import * as Speech from 'expo-speech';
import i18n, { changeLanguage } from '../../core/localization/i18n';
import { ElderlyCompanionScreen } from './ElderlyCompanionScreen';
import { useCompanion } from './useCompanion';

jest.mock('./useCompanion');
jest.mock('expo-speech', () => ({ speak: jest.fn(), stop: jest.fn() }));

test.each([
  ['vi', 'Mất mạng thì tôi có xác nhận uống thuốc được không?', 'ご一緒にお話ししましょう。', 'ja-JP'],
  ['ja', 'インターネットにつながらない時も、薬を飲んだことを記録できますか？', 'Cháu đang lắng nghe cụ.', 'vi-VN'],
] as const)('sends the displayed help question in %s and reads the reply in its own language', async (locale, question, reply, voice) => {
  await changeLanguage(locale);
  const send = jest.fn().mockResolvedValue(true);
  jest.mocked(useCompanion).mockReturnValue({
    conversation: { id: 1, title: 'Mimamori' },
    messages: [{ id: 1, sender: 'AI', content: reply, createdAt: '2026-01-01T01:00:00Z' }],
    sending: false, loading: false, error: false, reload: jest.fn(), cancel: jest.fn(), send,
  });
  const view = await render(<ElderlyCompanionScreen />);
  await fireEvent.press(view.getByText(question));
  expect(send).toHaveBeenCalledWith(question);
  await fireEvent.press(view.getByText(i18n.t('readAloud')));
  expect(Speech.speak).toHaveBeenCalledWith(reply, expect.objectContaining({language: voice}));
  await view.unmount();
});
