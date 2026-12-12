import { fireEvent, render, screen } from '@testing-library/react-native';
import { useVoiceRecognition } from '../../core/voice/useVoiceRecognition';
import { VoiceCheckin } from './VoiceCheckin';

jest.mock('../../core/voice/useVoiceRecognition');

test('fills known answers, asks for the rest, and sends only after explicit confirmation', async () => {
  const submit = jest.fn().mockResolvedValue(undefined);
  jest.mocked(useVoiceRecognition).mockImplementation(options => ({
    state: 'idle', interimText: '', recognizedText: '', errorMessage: null, audioLevel: 0,
    sttEngine: 'native', permissionDenied: false, stopListening: jest.fn(), cancelListening: jest.fn(), resetState: jest.fn(),
    startListening: async () => options?.onFinalTranscript?.('Đêm qua mẹ ngủ chập chờn, sáng nay vẫn ăn ngon'),
  }));
  await render(<VoiceCheckin questions={[
    {title: 'Tâm trạng?', options: [{id: 'NORMAL', label: 'Bình thường'}]},
    {title: 'Thể trạng?', options: [{id: 'GOOD', label: 'Khỏe'}]},
    {title: 'Giấc ngủ?', options: [{id: 'POOR', label: 'Ngủ chập chờn'}]},
    {title: 'Ăn uống?', options: [{id: 'GOOD', label: 'Ăn ngon'}]},
  ]} onBack={jest.fn()} onSubmit={submit} submitting={false} />);
  await fireEvent.press(screen.getByRole('button', {name: 'Bắt đầu nói'}));
  expect(screen.getByRole('button', {name: 'Giấc ngủ · Ngủ chập chờn'})).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', {name: 'Bình thường'}));
  await fireEvent.press(screen.getByRole('button', {name: 'Khỏe'}));
  expect(submit).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', {name: 'Xác nhận và gửi điểm danh'}));
  expect(submit).toHaveBeenCalledWith({mood: 'NORMAL', physicalHealth: 'GOOD', sleepQuality: 'POOR', appetite: 'GOOD'});
});
