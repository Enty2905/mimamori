import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { careApi } from '../../core/api/careApi';
import { useAuthStore } from '../../core/auth/useAuthStore';
import '../../core/localization/i18n';
import { CaregiverAlertsScreen } from './CaregiverAlertsScreen';

jest.mock('../../core/api/careApi', () => ({
  careApi: {
    alerts: jest.fn(),
    resolve: jest.fn(),
    coordinateCall: jest.fn(),
  },
}));

const sampleAlerts = [
  {
    id: 1,
    elderlyId: 2,
    elderlyName: 'Nguyễn Văn Ba',
    alertType: 'MISSED_MEDICATION',
    severity: 'HIGH' as const,
    description: "Bác Nguyễn Văn Ba chưa xác nhận uống thuốc 'Amlodipine 5mg' lúc 08:00.",
    isResolved: false,
    isRead: false,
    createdAt: new Date().toISOString(),
  },
  {
    id: 2,
    elderlyId: 2,
    elderlyName: 'Nguyễn Văn Ba',
    alertType: 'CHECKIN_CONCERN',
    severity: 'HIGH' as const,
    description: 'Bác báo mệt và chóng mặt trong phần điểm danh sáng nay.',
    isResolved: false,
    isRead: false,
    createdAt: new Date().toISOString(),
  },
  {
    id: 3,
    elderlyId: 2,
    elderlyName: 'Nguyễn Văn Ba',
    alertType: 'EMERGENCY',
    severity: 'CRITICAL' as const,
    description: 'Người cao tuổi vừa bấm nút SOS khẩn cấp.',
    isResolved: true,
    isRead: true,
    createdAt: '2026-12-01T08:00:00Z',
  },
];

beforeEach(() => {
  jest.clearAllMocks();
  useAuthStore.setState({ userId: 10, role: 'CAREGIVER', ready: true });
  jest.mocked(careApi.alerts).mockResolvedValue(sampleAlerts);
  jest.mocked(careApi.resolve).mockResolvedValue({ ...sampleAlerts[0], isResolved: true });
});

test('shows compact titles initially, filters by category, and reveals details only when tapped', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = await render(
    <QueryClientProvider client={client}>
      <CaregiverAlertsScreen />
    </QueryClientProvider>,
  );

  expect(await view.findByText('Chưa xác nhận uống thuốc')).toBeTruthy();
  expect(view.getByText('Điểm danh có dấu hiệu bất thường')).toBeTruthy();
  // Descriptions and resolve buttons are hidden until an alert row is tapped
  expect(view.queryByText(/Amlodipine 5mg/)).toBeNull();
  expect(view.queryByText('Xác nhận đã kiểm tra & xử lý')).toBeNull();

  // Filter to Điểm danh only
  await fireEvent.press(view.getByText('Điểm danh (1)'));
  expect(view.queryByText('Chưa xác nhận uống thuốc')).toBeNull();
  expect(view.getByText('Điểm danh có dấu hiệu bất thường')).toBeTruthy();

  // Back to Tất cả and tap medication alert to open details modal
  await fireEvent.press(view.getByText('Tất cả (2)'));
  await fireEvent.press(view.getByRole('button', { name: 'Chưa xác nhận uống thuốc' }));

  expect(await view.findByText(/Amlodipine 5mg/)).toBeTruthy();
  expect(view.getByText('Xác nhận đã kiểm tra & xử lý')).toBeTruthy();

  await fireEvent.press(view.getByText('Xác nhận đã kiểm tra & xử lý'));
  await waitFor(() => expect(careApi.resolve).toHaveBeenCalledWith(1));

  await view.unmount();
  client.clear();
});
