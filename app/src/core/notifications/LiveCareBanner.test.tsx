import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { LiveCareBanner } from './LiveCareBanner';
import { CareAlert } from '../api/contracts';
import { careApi } from '../api/careApi';

jest.mock('../api/careApi', () => ({
  careApi: {
    family: jest.fn(async () => []),
  },
}));

jest.mock('../api/familyCare', () => ({
  familyCare: () => ({
    messages: jest.fn(async () => []),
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

describe('LiveCareBanner', () => {
  test('caregiver gets real-time SOS banner when a new alert arrives after initial load', async () => {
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
    await fireEvent.press(view.getByText('Xem cảnh báo'));
    expect(onOpenTarget).toHaveBeenCalledWith('alerts');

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

    await view.unmount();
    client.clear();
  });
});
