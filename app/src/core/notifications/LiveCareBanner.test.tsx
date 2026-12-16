import React from 'react';
import { act, render, fireEvent, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { LiveCareBanner } from './LiveCareBanner';
import { CareAlert } from '../api/contracts';
import { careApi } from '../api/careApi';
import { playAlertSound, playMessageSound, stopReminderLoopSound } from './soundAlerts';
import { computeDueReminders, confirmDueReminder } from '../routines/useElderlyReminderEngine';
import { useCareRoutineStore } from '../routines/useCareRoutineStore';
import { apiClient } from '../api/client';

jest.mock('./soundAlerts', () => ({
  playAlertSound: jest.fn(),
  playMessageSound: jest.fn(),
  startReminderLoopSound: jest.fn(),
  stopReminderLoopSound: jest.fn(),
}));

jest.mock('../api/client', () => ({
  ...jest.requireActual('../api/client'),
  apiClient: jest.fn(async () => ({ success: true, data: {} })),
}));

jest.mock('../api/careApi', () => ({
  careApi: {
    family: jest.fn(async () => []),
  },
}));

let mockFamilyMessages: Array<{
  uid: string;
  kind: 'TEXT' | 'VOICE' | 'IMAGE';
  id: number;
  sender: number;
  text: string | null;
  sent: string;
}> = [];

const mockMessagesFn = jest.fn(async () => mockFamilyMessages);

jest.mock('../api/familyCare', () => ({
  familyCare: () => ({
    messages: mockMessagesFn,
  }),
}));

const baseAlert: CareAlert = {
  id: 1,
  elderlyId: 2,
  elderlyName: 'Nguyễn Văn Ba',
  alertType: 'EMERGENCY',
  severity: 'CRITICAL',
  description: 'Người thân yêu cầu được hỗ trợ khẩn cấp.',
  isResolved: false,
  isRead: false,
  createdAt: '2026-12-15T10:00:00Z',
  callStatus: null,
  callOwnerName: null,
};

beforeEach(() => {
  jest.clearAllMocks();
  mockFamilyMessages = [];
});

describe('LiveCareBanner & Sound Alerts', () => {
  test('caregiver gets real-time SOS banner and urgent alert sound when SOS alert arrives', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
    jest.mocked(careApi.family).mockResolvedValue([]);
    const onOpenTarget = jest.fn();

    const view = await render(
      <QueryClientProvider client={client}>
        <LiveCareBanner userId={7} role="CAREGIVER" alerts={[]} onOpenTarget={onOpenTarget} />
      </QueryClientProvider>,
    );

    expect(view.queryByText('Tín hiệu khẩn cấp SOS')).toBeNull();

    await view.rerender(
      <QueryClientProvider client={client}>
        <LiveCareBanner userId={7} role="CAREGIVER" alerts={[baseAlert]} onOpenTarget={onOpenTarget} />
      </QueryClientProvider>,
    );

    expect(view.getByText('Tín hiệu khẩn cấp SOS')).toBeTruthy();
    expect(view.getByText(/Nguyễn Văn Ba:/)).toBeTruthy();
    expect(playAlertSound).toHaveBeenCalledWith(true);

    await fireEvent.press(view.getByText('Xem cảnh báo'));
    expect(onOpenTarget).toHaveBeenCalledWith('alerts');

    await view.unmount();
    client.clear();
  });

  test('caregiver and elderly receive new message banner with message sound routing to inbox', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
    const member = {
      id: 2,
      username: 'ong_ba',
      fullName: 'Nguyễn Văn Ba',
      email: 'elder@example.invalid',
      role: 'ELDERLY' as const,
    };
    jest.mocked(careApi.family).mockResolvedValue([
      { relationshipId: 10, status: 'ACCEPTED', member },
    ]);
    mockFamilyMessages = [
      { uid: 'm1', kind: 'TEXT', id: 1, sender: 2, text: 'Con ăn cơm chưa?', sent: '2026-12-16T08:00:00Z' },
    ];
    const onOpenTarget = jest.fn();

    const view = await render(
      <QueryClientProvider client={client}>
        <LiveCareBanner userId={7} role="CAREGIVER" alerts={[]} onOpenTarget={onOpenTarget} />
      </QueryClientProvider>,
    );

    await waitFor(() => expect(mockMessagesFn).toHaveBeenCalled());

    mockFamilyMessages = [
      ...mockFamilyMessages,
      { uid: 'm2', kind: 'TEXT', id: 2, sender: 2, text: 'Ông mới đo huyết áp xong', sent: '2026-12-16T08:05:00Z' },
    ];
    await act(async () => {
      await client.invalidateQueries({ queryKey: ['familyChat', 7, 2] });
    });

    expect(await view.findByText('Tin nhắn từ Nguyễn Văn Ba')).toBeTruthy();
    expect(view.getByText('Ông mới đo huyết áp xong')).toBeTruthy();
    expect(playMessageSound).toHaveBeenCalled();

    await fireEvent.press(view.getByText('Xem ngay'));
    expect(onOpenTarget).toHaveBeenCalledWith('inbox');

    await view.unmount();
    client.clear();
  });

  test('elderly gets live reassurance banner immediately when caregiver claims SOS call', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
    jest.mocked(careApi.family).mockResolvedValue([]);
    const onOpenTarget = jest.fn();

    const view = await render(
      <QueryClientProvider client={client}>
        <LiveCareBanner userId={2} role="ELDERLY" alerts={[baseAlert]} onOpenTarget={onOpenTarget} />
      </QueryClientProvider>,
    );

    expect(view.queryByText('Người thân đang gọi cho cụ')).toBeNull();

    await view.rerender(
      <QueryClientProvider client={client}>
        <LiveCareBanner
          userId={2}
          role="ELDERLY"
          alerts={[{ ...baseAlert, callStatus: 'CALLING', callOwnerName: 'Nguyễn Thị Hoa' }]}
          onOpenTarget={onOpenTarget}
        />
      </QueryClientProvider>,
    );

    expect(view.getByText('Người thân đang gọi cho cụ')).toBeTruthy();
    expect(view.getByText(/Nguyễn Thị Hoa/)).toBeTruthy();
    expect(playMessageSound).toHaveBeenCalled();

    await view.unmount();
    client.clear();
  });

  test('computes due medication reminders at exact time and stops alarm sound when confirmed', async () => {
    const due = computeDueReminders(
      [
        {
          id: 51,
          medicationName: 'Amlodipine 5mg',
          dosage: '1 viên',
          scheduledTime: '2026-12-16T08:00:00',
          status: 'PENDING',
          instructions: 'Uống sau ăn sáng',
        },
        {
          id: 52,
          medicationName: 'Metformin 500mg',
          dosage: '1 viên',
          scheduledTime: '2026-12-16T20:00:00',
          status: 'PENDING',
          canceled: false,
        },
        {
          id: 53,
          medicationName: 'Canceled Med',
          dosage: '1 viên',
          scheduledTime: '2026-12-16T07:00:00',
          status: 'PENDING',
          canceled: true,
        },
      ],
      null,
      '08:05',
    );

    expect(due).toHaveLength(1);
    expect(due[0]).toMatchObject({
      key: 'MEDICATION:51',
      title: 'ĐẾN GIỜ UỐNG THUỐC',
      confirmLabel: 'Tôi đã uống',
    });

    await confirmDueReminder(due[0]);
    expect(stopReminderLoopSound).toHaveBeenCalled();
    expect(apiClient).toHaveBeenCalledWith(
      '/api/medications/logs/51/confirm',
      expect.objectContaining({ method: 'POST' }),
    );
    useCareRoutineStore.getState().resetStore();
  });
});
