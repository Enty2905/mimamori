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
    sending: false, sendingHasImage: false, loading: false, error: false, reload: jest.fn(), cancel: jest.fn(), send,
  });
  const view = await render(<ElderlyCompanionScreen />);
  await fireEvent.press(view.getByText(question));
  expect(send).toHaveBeenCalledWith(question);
  await fireEvent.press(view.getByText(i18n.t('readAloud')));
  expect(Speech.speak).toHaveBeenCalledWith(reply, expect.objectContaining({language: voice}));
  await view.unmount();
});

test('shows voice conversation button and orders messages with newest anchored immediately', async () => {
  await changeLanguage('vi');
  const send = jest.fn().mockResolvedValue(true);
  jest.mocked(useCompanion).mockReturnValue({
    conversation: { id: 1, title: 'Mimamori' },
    messages: [
      { id: 1, sender: 'USER', content: 'Tin cũ nhất', createdAt: '2026-01-01T01:00:00Z' },
      { id: 2, sender: 'AI', content: 'Tin mới nhất', createdAt: '2026-01-01T01:05:00Z' },
    ],
    sending: false, sendingHasImage: false, loading: false, error: false, reload: jest.fn(), cancel: jest.fn(), send,
  });
  const view = await render(<ElderlyCompanionScreen />);
  expect(view.getByLabelText('Nhấn để nói chuyện với trợ lý Mimamori')).toBeTruthy();
  expect(view.getByLabelText('Chụp ảnh hoặc chọn ảnh thuốc từ thư viện')).toBeTruthy();
  expect(view.getByText('Đọc trả lời')).toBeTruthy();
  expect(view.queryByText('Nói chuyện AI')).toBeNull();
  expect(view.getByText('Tin mới nhất')).toBeTruthy();
  await view.unmount();
});

test('shows attached medicine photo thumbnail in conversation history', async () => {
  await changeLanguage('vi');
  jest.mocked(useCompanion).mockReturnValue({
    conversation: { id: 1, title: 'Mimamori' },
    messages: [
      {
        id: 1,
        sender: 'USER',
        content: 'Đây là thuốc gì?',
        messageType: 'MEDICINE_IMAGE',
        imageBase64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
        imageMimeType: 'image/png',
        createdAt: '2026-01-01T01:00:00Z',
      },
    ],
    sending: false, sendingHasImage: false, loading: false, error: false, reload: jest.fn(), cancel: jest.fn(), send: jest.fn(),
  });
  const view = await render(<ElderlyCompanionScreen />);
  expect(view.getByLabelText('Xem phóng to ảnh thuốc đã gửi')).toBeTruthy();
  expect(view.getByText('Xem ảnh')).toBeTruthy();
  await view.unmount();
});

test('removes markdown asterisks from AI medicine replies', async () => {
  await changeLanguage('vi');
  jest.mocked(useCompanion).mockReturnValue({
    conversation: { id: 1, title: 'Mimamori' },
    messages: [
      {
        id: 2,
        sender: 'AI',
        content: '**1. Tên thuốc:** **Yumangel**\n- Công dụng: Giảm đau dạ dày.',
        createdAt: '2026-01-01T01:02:00Z',
      },
    ],
    sending: false, sendingHasImage: false, loading: false, error: false, reload: jest.fn(), cancel: jest.fn(), send: jest.fn(),
  });
  const view = await render(<ElderlyCompanionScreen />);
  expect(view.queryByText(/\*\*/)).toBeNull();
  expect(view.getByText(/1\. Tên thuốc: Yumangel/)).toBeTruthy();
  expect(view.getByText(/• Công dụng: Giảm đau dạ dày\./)).toBeTruthy();
  await view.unmount();
});
