import { fetch } from 'expo/fetch';
import { sessionTokens } from '../storage/sessionTokens';
import { listenForCareUpdates } from './careUpdates';

test('refreshes on connect and change, ignores heartbeats, and cancels the stream on sign-out', async () => {
  await sessionTokens.save({userId: 71, role: 'CAREGIVER', accessToken: 'synthetic-live-access', refreshToken: 'synthetic-live-refresh'});
  const cancel = jest.fn();
  const body = new ReadableStream({
    start(controller) {
      const encoder = new TextEncoder();
      controller.enqueue(encoder.encode('event:ready\ndata:{}\n\nevent:heart'));
      controller.enqueue(encoder.encode('beat\ndata:{}\n\nevent:changed\ndata:{}\n\n'));
    },
    cancel,
  });
  jest.mocked(fetch).mockResolvedValue({ok: true, status: 200, body,
    headers: new Headers({'content-type': 'text/event-stream'}),
  } as Awaited<ReturnType<typeof fetch>>);
  const connection = new AbortController();
  const refresh = jest.fn(() => {
    if (refresh.mock.calls.length === 2) connection.abort();
  });
  try {
    await listenForCareUpdates(71, connection.signal, refresh);
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(new Headers(jest.mocked(fetch).mock.calls[0][1]?.headers).get('Authorization')).toBe('Bearer synthetic-live-access');
  } finally {
    await sessionTokens.clear();
  }
});
