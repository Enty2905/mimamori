import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import * as Crypto from 'expo-crypto';
import { conversationApi, ChatMessage } from '../../core/api/conversationApi';
import { useAuthStore } from '../../core/auth/useAuthStore';
import { queryClient } from '../../core/api/queryClient';

export interface CompanionImagePayload {
  uri: string;
  base64: string;
  mimeType: string;
}

export function useCompanion() {
  const owner = useAuthStore((state) => state.userId);
  const active = useQuery({
    queryKey: ['conversation', owner],
    enabled: owner !== null,
    queryFn: ({ signal }) => conversationApi.active(signal),
  });
  const id = active.data?.id;
  const history = useQuery({
    queryKey: ['messages', owner, id],
    enabled: !!id,
    queryFn: ({ signal }) => conversationApi.messages(id!, signal),
  });
  const [sending, setSending] = useState(false);
  const [sendingHasImage, setSendingHasImage] = useState(false);
  const [draft, setDraft] = useState<ChatMessage[]>([]);
  const [error, setError] = useState(false);
  const flight = useRef<AbortController | null>(null);
  const retry = useRef<{ text: string; id: string } | null>(null);
  useEffect(() => () => { flight.current?.abort(); }, [owner]);

  async function send(text: string, image?: CompanionImagePayload) {
    const hasImage = Boolean(image);
    const trimmed = text.trim() || (hasImage ? 'Đây là thuốc gì? Công dụng và cách dùng như thế nào?' : '');
    if (!id || flight.current || (!trimmed && !hasImage)) return false;

    const controller = new AbortController();
    flight.current = controller;
    setSending(true);
    setSendingHasImage(hasImage);
    setError(false);

    const user: ChatMessage = {
      id: -1,
      sender: 'USER',
      content: trimmed,
      createdAt: new Date().toISOString(),
      messageType: hasImage ? 'MEDICINE_IMAGE' : 'TEXT',
      imageBase64: image?.base64 ?? null,
      imageMimeType: image?.mimeType ?? null,
    };
    setDraft([user]);

    if (hasImage && image) {
      try {
        await conversationApi.sendMedicineImage(id, {
          imageBase64: image.base64,
          mimeType: image.mimeType,
          content: trimmed,
        });
        await queryClient.invalidateQueries({ queryKey: ['messages', owner, id] });
        setDraft([]);
        return true;
      } catch {
        setError(true);
        setDraft([]);
        await history.refetch();
        return false;
      } finally {
        flight.current = null;
        setSending(false);
        setSendingHasImage(false);
      }
    }

    const requestId = retry.current?.text === trimmed ? retry.current.id : Crypto.randomUUID();
    retry.current = { text: trimmed, id: requestId };
    let partial = '';
    try {
      await conversationApi.stream(
        id,
        trimmed,
        requestId,
        (delta) => {
          partial += delta;
          setDraft([user, { id: -2, sender: 'AI', content: partial, createdAt: user.createdAt }]);
        },
        controller.signal,
      );
      await queryClient.invalidateQueries({ queryKey: ['messages', owner, id] });
      retry.current = null;
      setDraft([]);
      return true;
    } catch {
      setError(true);
      setDraft([]);
      await history.refetch();
      return false;
    } finally {
      flight.current = null;
      setSending(false);
      setSendingHasImage(false);
    }
  }

  return {
    conversation: active.data,
    messages: [...(history.data ?? []), ...draft],
    sending,
    sendingHasImage,
    loading: active.isPending || (!!id && history.isPending),
    error: error || active.isError || history.isError,
    reload: () => {
      void active.refetch();
      void history.refetch();
    },
    send,
    cancel: () => flight.current?.abort(),
  };
}
