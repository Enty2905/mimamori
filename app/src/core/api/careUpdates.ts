import { ApiError, apiResponse } from './client';
import { SseParser } from './sse';

export async function listenForCareUpdates(owner: number, signal: AbortSignal, refresh: () => void) {
  const response = await apiResponse('/api/care/updates', {
    signal, sessionOwner: owner, headers: {Accept: 'text/event-stream'},
  });
  if (!response.ok || !response.body || !response.headers.get('content-type')?.includes('text/event-stream'))
    throw new ApiError(response.status, 'LIVE_SYNC_UNAVAILABLE');
  const reader = response.body.getReader();
  const abort = () => { void reader.cancel().catch(() => {}); };
  const parser = new SseParser();
  const decoder = new TextDecoder();
  let timer = setTimeout(abort, 15_000);
  signal.addEventListener('abort', abort, {once: true});
  try {
    while (!signal.aborted) {
      const {done, value} = await reader.read();
      if (done || signal.aborted) break;
      clearTimeout(timer);
      timer = setTimeout(abort, 15_000);
      for (const event of parser.feed(decoder.decode(value, {stream: true}))) {
        if (event.event === 'ready' || event.event === 'changed') refresh();
      }
    }
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', abort);
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
