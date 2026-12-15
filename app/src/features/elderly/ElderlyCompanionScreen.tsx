import { useOriginalLabels } from '../../core/localization/original';
import { useColors } from '../../core/theme/useTheme';
import { CareText as Text, CareTouchable as TouchableOpacity } from '../../components/CareText';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  StyleSheet,
  FlatList,
  ScrollView,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  useWindowDimensions,
  Image,
  Modal,
  Alert,
  Linking,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Feather } from '@expo/vector-icons';
import { colors as baseColors, shadows } from '../../core/theme/colors';
import { useAccessibilityStore } from '../../core/accessibility/useAccessibilityStore';
import { useCompanion } from './useCompanion';
import { Notice, Button } from '../../components/CareUI';
import * as Speech from 'expo-speech';
import { useTranslation } from 'react-i18next';
import { AIAvatar } from '../../components/AIAvatar';
import { VoiceControlPanel } from '../../components/VoiceControlPanel';
import { useVoiceRecognition } from '../../core/voice/useVoiceRecognition';
import { sanitizeTextForSpeech } from '../../core/voice/voiceSpeechService';

const QUICK_PROMPTS = [
  'companionTalk',
  'companionOfflineHelp',
  'companionNotificationHelp',
] as const;

const DEFAULT_MEDICINE_QUESTION = 'Đây là thuốc gì? Công dụng và cách dùng như thế nào?';
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/heic',
  'image/heif',
]);

interface SelectedMedicineImage {
  uri: string;
  base64: string;
  mimeType: string;
}

function resolveMessageImageUri(msg: {
  imageBase64?: string | null;
  imageMimeType?: string | null;
}): string | null {
  if (!msg.imageBase64) return null;
  if (msg.imageBase64.startsWith('data:')) return msg.imageBase64;
  return `data:${msg.imageMimeType || 'image/jpeg'};base64,${msg.imageBase64}`;
}

function formatReadableMessage(raw: string): string {
  return raw
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/\*{1,3}([^*\n]+?)\*{1,3}/g, '$1')
    .replace(/\*/g, '')
    .replace(/`/g, '')
    .replace(/^\s*-\s+/gm, '• ')
    .trim();
}

export const ElderlyCompanionScreen: React.FC = () => {
  const tr = useOriginalLabels();
  const colors = useColors();
  const styles = buildStyles(colors);

  const { fs } = useAccessibilityStore();
  const { width } = useWindowDimensions();
  const chat = useCompanion();
  const { t, i18n } = useTranslation();
  const { messages, loading, sending } = chat;

  const [inputText, setInputText] = useState('');
  const [selectedImage, setSelectedImage] = useState<SelectedMedicineImage | null>(null);
  const [photoPickerVisible, setPhotoPickerVisible] = useState(false);
  const [pickingImage, setPickingImage] = useState(false);
  const [previewImageUri, setPreviewImageUri] = useState<string | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [continuousMode, setContinuousMode] = useState(false);

  const selectedImageRef = useRef<SelectedMedicineImage | null>(null);

  const continuousModeRef = useRef(false);
  const pendingAutoSpeakRef = useRef(false);
  const mountedRef = useRef(true);
  const nextTurnTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startListeningRef = useRef<() => Promise<void>>(async () => {});
  const prevSendingRef = useRef(sending);

  const flatListRef = useRef<FlatList>(null);
  const reversedMessages = useMemo(() => [...messages].reverse(), [messages]);
  const lastReply = [...messages]
    .reverse()
    .find((item) => item.sender === 'AI' || item.sender === 'ASSISTANT');
  const canRead = speaking || Boolean(!sending && lastReply?.content.trim());

  const clearNextTurnTimer = useCallback(() => {
    if (nextTurnTimerRef.current !== null) {
      clearTimeout(nextTurnTimerRef.current);
      nextTurnTimerRef.current = null;
    }
  }, []);

  const detectSpeechLang = useCallback(
    (text: string) =>
      /[\u3040-\u30ff\u3400-\u9fff]/u.test(text)
        ? 'ja-JP'
        : /[đăâêôơư\u1ea0-\u1ef9]/iu.test(text)
          ? 'vi-VN'
          : i18n.language === 'ja'
            ? 'ja-JP'
            : 'vi-VN',
    [i18n.language]
  );

  const handleSendMessage = useCallback(
    async (value?: string, imageOverride?: SelectedMedicineImage | null) => {
      const imageToSend = imageOverride !== undefined ? imageOverride : selectedImageRef.current;
      const hasImage = Boolean(imageToSend);
      const rawText = (value ?? inputText).trim();
      const text = rawText || (hasImage ? DEFAULT_MEDICINE_QUESTION : '');
      if ((!text && !hasImage) || sending) return false;
      setInputText('');
      if (hasImage) setSelectedImage(null);
      const ok =
        hasImage && imageToSend
          ? await chat.send(text, imageToSend)
          : await chat.send(text);
      if (!ok) {
        if (rawText) setInputText(rawText);
        if (hasImage && imageToSend) setSelectedImage(imageToSend);
      }
      return ok;
    },
    [chat, inputText, sending]
  );

  useEffect(() => {
    selectedImageRef.current = selectedImage;
  }, [selectedImage]);

  const showPermissionAlert = useCallback((title: string, message: string) => {
    Alert.alert(
      title,
      message,
      Platform.OS === 'web'
        ? [{ text: 'Đóng', style: 'cancel' }]
        : [
            { text: 'Đóng', style: 'cancel' },
            {
              text: 'Mở Cài đặt',
              onPress: () => {
                void Linking.openSettings().catch(() => {});
              },
            },
          ]
    );
  }, []);

  const handlePickedResult = useCallback((result: ImagePicker.ImagePickerResult) => {
    if (result.canceled || !result.assets || result.assets.length === 0) return;
    const asset = result.assets[0];
    if (!asset.base64) {
      Alert.alert(
        'Không thể đọc ảnh',
        'Cháu chưa đọc được dữ liệu từ ảnh này. Ông/bà vui lòng chọn hoặc chụp lại ảnh khác nhé.'
      );
      return;
    }
    const approxBytes = Math.floor((asset.base64.length * 3) / 4);
    if (approxBytes > MAX_IMAGE_BYTES) {
      Alert.alert(
        'Ảnh hơi lớn',
        'Dung lượng ảnh vượt quá 10MB. Ông/bà vui lòng chọn ảnh khác hoặc chụp lại gần hơn nhé.'
      );
      return;
    }
    const rawMime = asset.mimeType?.toLowerCase() || 'image/jpeg';
    const mimeType = ALLOWED_IMAGE_MIME_TYPES.has(rawMime) ? rawMime : 'image/jpeg';
    setSelectedImage({ uri: asset.uri, base64: asset.base64, mimeType });
  }, []);

  const handlePickFromCamera = useCallback(async () => {
    setPhotoPickerVisible(false);
    if (Platform.OS === 'ios') await new Promise((r) => setTimeout(r, 180));
    try {
      setPickingImage(true);
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        showPermissionAlert(
          'Cần quyền máy ảnh',
          'Mimamori AI cần quyền máy ảnh để chụp ảnh hộp thuốc hoặc đơn thuốc giúp cụ. Cụ hãy mở Cài đặt để bật quyền Máy ảnh nhé.'
        );
        return;
      }
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        base64: true,
        quality: 0.6,
        allowsEditing: false,
      });
      if (mountedRef.current) handlePickedResult(result);
    } catch {
      Alert.alert(
        'Không mở được máy ảnh',
        'Thiết bị hiện chưa mở được máy ảnh. Ông/bà có thể thử chọn ảnh từ thư viện nhé.'
      );
    } finally {
      if (mountedRef.current) setPickingImage(false);
    }
  }, [handlePickedResult, showPermissionAlert]);

  const handlePickFromLibrary = useCallback(async () => {
    setPhotoPickerVisible(false);
    if (Platform.OS === 'ios') await new Promise((r) => setTimeout(r, 180));
    try {
      setPickingImage(true);
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        showPermissionAlert(
          'Cần quyền thư viện ảnh',
          'Mimamori AI cần quyền thư viện ảnh để cụ chọn ảnh hộp thuốc hoặc đơn thuốc. Cụ hãy mở Cài đặt để bật quyền Ảnh nhé.'
        );
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        base64: true,
        quality: 0.6,
        allowsEditing: false,
      });
      if (mountedRef.current) handlePickedResult(result);
    } catch {
      Alert.alert(
        'Không mở được thư viện ảnh',
        'Cháu chưa mở được thư viện ảnh lúc này. Ông/bà vui lòng thử lại nhé.'
      );
    } finally {
      if (mountedRef.current) setPickingImage(false);
    }
  }, [handlePickedResult, showPermissionAlert]);

  const handleOpenPhotoPicker = useCallback(() => {
    if (sending || pickingImage) return;
    setPhotoPickerVisible(true);
  }, [pickingImage, sending]);

  const handleFinalTranscript = useCallback(
    (transcript: string) => {
      if (continuousModeRef.current) {
        pendingAutoSpeakRef.current = true;
        void handleSendMessage(transcript).then((ok) => {
          if (!ok) {
            pendingAutoSpeakRef.current = false;
            continuousModeRef.current = false;
            setContinuousMode(false);
          }
        });
        return;
      }
      setInputText((prev) => (prev.trim() ? `${prev.trim()} ${transcript}` : transcript));
    },
    [handleSendMessage]
  );

  const {
    state: voiceState,
    interimText,
    errorMessage,
    audioLevel,
    sttEngine,
    permissionDenied,
    startListening,
    stopListening,
    cancelListening,
    resetState: resetVoiceState,
  } = useVoiceRecognition({
    lang: i18n.language.startsWith('ja') ? 'ja-JP' : 'vi-VN',
    maxDurationMs: 60_000,
    onFinalTranscript: handleFinalTranscript,
  });

  const beginListening = useCallback(async () => {
    clearNextTurnTimer();
    try {
      await Speech.stop();
    } catch {
      /* ignore */
    }
    if (mountedRef.current) setSpeaking(false);
    await startListening();
  }, [clearNextTurnTimer, startListening]);

  useEffect(() => {
    startListeningRef.current = beginListening;
  }, [beginListening]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      continuousModeRef.current = false;
      pendingAutoSpeakRef.current = false;
      clearNextTurnTimer();
      void Speech.stop();
    };
  }, [clearNextTurnTimer]);

  // Turn off continuous mode automatically if speech recognition encounters an error
  useEffect(() => {
    if (voiceState === 'error' && continuousModeRef.current) {
      continuousModeRef.current = false;
      setContinuousMode(false);
      clearNextTurnTimer();
    }
  }, [voiceState, clearNextTurnTimer]);

  // Auto-speak AI reply when sending finishes during continuous voice conversation
  useEffect(() => {
    const justFinished = prevSendingRef.current && !sending;
    prevSendingRef.current = sending;
    if (!justFinished || !pendingAutoSpeakRef.current) return;
    pendingAutoSpeakRef.current = false;

    if (chat.error || !lastReply?.content.trim()) {
      continuousModeRef.current = false;
      setContinuousMode(false);
      return;
    }

    const spokenText = sanitizeTextForSpeech(lastReply.content) || lastReply.content;
    const language = detectSpeechLang(spokenText);
    setSpeaking(true);

    const scheduleNextTurn = () => {
      if (!mountedRef.current) return;
      setSpeaking(false);
      if (continuousModeRef.current) {
        clearNextTurnTimer();
        nextTurnTimerRef.current = setTimeout(() => {
          nextTurnTimerRef.current = null;
          if (mountedRef.current && continuousModeRef.current) {
            void startListeningRef.current();
          }
        }, 350);
      }
    };

    Speech.speak(spokenText, {
      language,
      onDone: scheduleNextTurn,
      onStopped: () => {
        if (mountedRef.current) setSpeaking(false);
      },
      onError: () => {
        if (!mountedRef.current) return;
        setSpeaking(false);
        continuousModeRef.current = false;
        setContinuousMode(false);
      },
    });
  }, [sending, chat.error, lastReply, detectSpeechLang, clearNextTurnTimer]);

  const handleVoicePress = async () => {
    if (speaking) {
      await Speech.stop();
      setSpeaking(false);
      return;
    }
    if (!canRead || !lastReply) return;
    const spokenText = sanitizeTextForSpeech(lastReply.content) || lastReply.content;
    const language = detectSpeechLang(spokenText);
    setSpeaking(true);
    Speech.speak(spokenText, {
      language,
      onDone: () => {
        if (mountedRef.current) setSpeaking(false);
      },
      onStopped: () => {
        if (mountedRef.current) setSpeaking(false);
      },
      onError: () => {
        if (mountedRef.current) setSpeaking(false);
      },
    });
  };

  const toggleContinuousVoice = async () => {
    if (continuousMode) {
      continuousModeRef.current = false;
      pendingAutoSpeakRef.current = false;
      setContinuousMode(false);
      clearNextTurnTimer();
      await cancelListening();
      await Speech.stop();
      setSpeaking(false);
      resetVoiceState();
      return;
    }
    continuousModeRef.current = true;
    setContinuousMode(true);
    await beginListening();
  };

  const endContinuousMode = () => {
    continuousModeRef.current = false;
    pendingAutoSpeakRef.current = false;
    setContinuousMode(false);
    clearNextTurnTimer();
    void cancelListening();
    void Speech.stop();
    setSpeaking(false);
    resetVoiceState();
  };

  const formatMessageTime = (isoString: string) => {
    try {
      const date = new Date(isoString);
      return date.toLocaleTimeString(i18n.language === 'ja' ? 'ja-JP' : 'vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '';
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 70 : 0}
      style={styles.container}
    >
      {/* Companion Bar Header */}
      <View style={styles.topBar}>
        <View style={styles.topBarMain}>
          <AIAvatar size={44} />
          <View style={styles.topBarInfo}>
            <Text style={[styles.companionName, { fontSize: fs(18) }]} numberOfLines={1}>
              {tr('Trợ lý Mimamori AI')}
            </Text>
            <View style={styles.onlineBadgeRow}>
              <View style={styles.greenPulse} />
              <Text style={[styles.onlineStatusText, { fontSize: fs(12) }]} numberOfLines={1}>
                {tr('Trò chuyện cùng Mimamori')}
              </Text>
            </View>
          </View>
        </View>
        <View style={styles.topActions}>
          <TouchableOpacity
            style={[styles.voiceTalkPill, continuousMode && styles.voiceTalkPillActive]}
            onPress={() => void toggleContinuousVoice()}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel={t('voiceTalkBtn')}
          >
            <Feather
              name={continuousMode ? 'phone-off' : 'mic'}
              size={14}
              color={continuousMode ? '#FFFFFF' : colors.primary}
              style={{ marginRight: 5 }}
            />
            <Text
              numberOfLines={1}
              style={[
                styles.voiceHeaderText,
                { fontSize: fs(12.5) },
                continuousMode && { color: '#FFFFFF' },
              ]}
            >
              {continuousMode ? tr('Tắt thoại') : t('voiceTalkBtn')}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.voiceHeaderPill, !canRead && { opacity: 0.45 }]}
            disabled={!canRead}
            onPress={() => void handleVoicePress()}
            activeOpacity={0.7}
          >
            <Feather name="volume-2" size={14} color={colors.primary} style={{ marginRight: 5 }} />
            <Text numberOfLines={1} style={[styles.voiceHeaderText, { fontSize: fs(12.5) }]}>
              {t(speaking ? 'stopSpeaking' : 'readAloud')}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {chat.error && (
        <>
          <Notice tone="danger" text={t('error')} />
          <Button title={t('retry')} onPress={chat.reload} />
        </>
      )}
      {sending && (
        <View style={styles.sendingBanner}>
          <ActivityIndicator size="small" color={colors.primary} />
          <Text style={[styles.sendingBannerText, { fontSize: fs(13.5) }]}>
            {chat.sendingHasImage
              ? tr('Mimamori đang đọc ảnh thuốc...')
              : tr('Mimamori đang trả lời...')}
          </Text>
          <TouchableOpacity onPress={chat.cancel} style={styles.sendingCancelBtn}>
            <Text style={[styles.sendingCancelText, { fontSize: fs(13) }]}>{t('cancel')}</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Messages Feed: inverted when non-empty so newest message opens at bottom immediately without scrolling animation */}
      {loading ? (
        <View style={styles.centerLoading}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={[styles.loadingText, { fontSize: fs(14) }]}>
            {tr('Đang chuẩn bị cuộc trò chuyện...')}
          </Text>
        </View>
      ) : (
        <FlatList
          ref={flatListRef}
          inverted={messages.length > 0}
          data={messages.length > 0 ? reversedMessages : []}
          keyExtractor={(item, idx) => `${item.id}_${idx}`}
          contentContainerStyle={styles.messageList}
          ListEmptyComponent={
            <View style={styles.emptyWelcome}>
              <AIAvatar size={64} />
              <Text style={[styles.emptyWelcomeTitle, { fontSize: fs(20) }]}>{tr('Kính chào cụ!')}</Text>
              <Text style={[styles.emptyWelcomeSub, { fontSize: fs(14) }]}>
                {tr(
                  'Cháu là trợ lý Mimamori AI. Cụ có thể nhấn nút micro để nói chuyện, chụp ảnh hộp thuốc để cháu đọc giúp, hoặc hỏi bất kỳ điều gì với cháu nhé!'
                )}
              </Text>
            </View>
          }
          renderItem={({ item }) => {
            const isUser = item.sender === 'USER';
            const timeStr = formatMessageTime(item.createdAt);
            const messageImageUri = resolveMessageImageUri(item);

            return (
              <View style={[styles.messageRow, isUser ? styles.userRow : styles.aiRow]}>
                {!isUser && (
                  <View style={styles.aiMessageAvatar}>
                    <Feather name="smile" size={14} color={colors.primary} />
                  </View>
                )}

                <View style={styles.bubbleCol}>
                  <View style={[styles.bubble, isUser ? styles.userBubble : styles.aiBubble]}>
                    {messageImageUri ? (
                      <TouchableOpacity
                        style={styles.messageImageWrap}
                        onPress={() => setPreviewImageUri(messageImageUri)}
                        activeOpacity={0.85}
                        accessibilityRole="button"
                        accessibilityLabel="Xem phóng to ảnh thuốc đã gửi"
                      >
                        <Image
                          source={{ uri: messageImageUri }}
                          style={styles.messageImageThumb}
                          resizeMode="cover"
                        />
                        <View style={styles.messageImageBadge}>
                          <Feather name="maximize-2" size={11} color="#FFFFFF" />
                          <Text style={[styles.messageImageBadgeText, { fontSize: fs(11) }]}>
                            {tr('Xem ảnh')}
                          </Text>
                        </View>
                      </TouchableOpacity>
                    ) : item.messageType === 'MEDICINE_IMAGE' ? (
                      <View style={styles.messageImageFallbackTag}>
                        <Feather
                          name="image"
                          size={13}
                          color={isUser ? '#FFFFFF' : colors.primary}
                        />
                        <Text
                          style={[
                            styles.messageImageFallbackText,
                            { fontSize: fs(12) },
                            isUser && { color: '#FFFFFF' },
                          ]}
                        >
                          {tr('Ảnh thuốc đã gửi')}
                        </Text>
                      </View>
                    ) : null}

                    <Text
                      style={[
                        styles.messageText,
                        { fontSize: fs(20) },
                        isUser ? styles.userText : styles.aiText,
                      ]}
                    >
                      {isUser ? item.content : formatReadableMessage(item.content)}
                    </Text>
                  </View>
                  {timeStr ? (
                    <Text
                      style={[
                        styles.timestamp,
                        { fontSize: fs(11) },
                        isUser ? styles.timeRight : styles.timeLeft,
                      ]}
                    >
                      {timeStr}
                    </Text>
                  ) : null}
                </View>
              </View>
            );
          }}
        />
      )}

      {/* Suggested Quick Question Chips */}
      <View style={styles.suggestionsContainer}>
        <View style={styles.suggestionsHeaderRow}>
          <Feather name="help-circle" size={13} color={colors.primary} style={{ marginRight: 5 }} />
          <Text style={[styles.suggestionsHeader, { fontSize: fs(12) }]}>
            {tr('Gợi ý trò chuyện cùng trợ lý:')}
          </Text>
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}
        >
          {QUICK_PROMPTS.map((prompt) => (
            <TouchableOpacity
              key={prompt}
              style={[styles.suggestionChip, { maxWidth: width - 48 }]}
              onPress={() => void handleSendMessage(t(prompt))}
              disabled={sending || !chat.conversation}
              activeOpacity={0.7}
            >
              <Text style={[styles.suggestionChipText, { fontSize: fs(13) }]}>{t(prompt)}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {/* Voice Conversation, Input & Medicine Photo Control Panel */}
      <VoiceControlPanel
        voiceState={voiceState}
        interimText={interimText}
        errorMessage={errorMessage}
        permissionDenied={permissionDenied}
        audioLevel={audioLevel}
        sttEngine={sttEngine}
        inputText={inputText}
        onChangeInputText={setInputText}
        onSend={() => void handleSendMessage()}
        sending={sending || !chat.conversation}
        continuousMode={continuousMode}
        isSpeaking={speaking}
        onStartListening={() => void beginListening()}
        onStopListening={() => void stopListening()}
        onCancelListening={() => void cancelListening()}
        onRetryListening={() => void beginListening()}
        onDismissError={resetVoiceState}
        onEndContinuousMode={endContinuousMode}
        selectedImage={selectedImage ? { uri: selectedImage.uri, mimeType: selectedImage.mimeType } : null}
        onOpenImagePicker={handleOpenPhotoPicker}
        onClearSelectedImage={() => setSelectedImage(null)}
        pickingImage={pickingImage}
      />

      {/* Medicine Photo Source Action Sheet Modal */}
      <Modal
        visible={photoPickerVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setPhotoPickerVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { fontSize: fs(18) }]}>
                {tr('Hỏi về thuốc qua hình ảnh')}
              </Text>
              <TouchableOpacity
                style={styles.modalCloseBtn}
                onPress={() => setPhotoPickerVisible(false)}
                accessibilityRole="button"
                accessibilityLabel="Đóng chọn ảnh thuốc"
              >
                <Feather name="x" size={20} color={colors.textPrimary} />
              </TouchableOpacity>
            </View>

            <Text style={[styles.photoSheetDesc, { fontSize: fs(14) }]}>
              {tr('Cụ chụp hộp thuốc, vỉ thuốc hoặc đơn thuốc (kể cả chữ tiếng Anh) để cháu đọc tên và giải thích công dụng, cách dùng cho cụ nhé.')}
            </Text>

            <View style={styles.photoOptionList}>
              <TouchableOpacity
                style={[styles.photoOptionBtn, styles.photoOptionPrimary]}
                onPress={() => void handlePickFromCamera()}
                activeOpacity={0.82}
                accessibilityRole="button"
                accessibilityLabel="Chụp ảnh trực tiếp"
              >
                <View style={[styles.photoOptionIconWrap, styles.photoOptionIconPrimary]}>
                  <Feather name="camera" size={24} color="#FFFFFF" />
                </View>
                <View style={styles.photoOptionTextCol}>
                  <Text style={[styles.photoOptionTitle, { fontSize: fs(16) }]}>
                    {tr('Chụp ảnh trực tiếp')}
                  </Text>
                  <Text style={[styles.photoOptionSub, { fontSize: fs(12.5) }]}>
                    {tr('Mở máy ảnh để chụp ngay hộp thuốc hoặc vỉ thuốc')}
                  </Text>
                </View>
                <Feather name="chevron-right" size={20} color={colors.primary} />
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.photoOptionBtn}
                onPress={() => void handlePickFromLibrary()}
                activeOpacity={0.82}
                accessibilityRole="button"
                accessibilityLabel="Chọn từ thư viện"
              >
                <View style={[styles.photoOptionIconWrap, styles.photoOptionIconSecondary]}>
                  <Feather name="image" size={24} color={colors.primary} />
                </View>
                <View style={styles.photoOptionTextCol}>
                  <Text style={[styles.photoOptionTitle, { fontSize: fs(16) }]}>
                    {tr('Chọn từ thư viện')}
                  </Text>
                  <Text style={[styles.photoOptionSub, { fontSize: fs(12.5) }]}>
                    {tr('Chọn ảnh thuốc có sẵn trong thư viện ảnh của máy')}
                  </Text>
                </View>
                <Feather name="chevron-right" size={20} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              style={styles.photoSheetCancelBtn}
              onPress={() => setPhotoPickerVisible(false)}
              activeOpacity={0.8}
            >
              <Text style={[styles.photoSheetCancelText, { fontSize: fs(15) }]}>{tr('Đóng')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Full-Screen Medicine Photo Preview Modal */}
      <Modal
        visible={previewImageUri !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setPreviewImageUri(null)}
      >
        <View style={styles.imagePreviewBackdrop}>
          <TouchableOpacity
            style={styles.imagePreviewCloseBtn}
            onPress={() => setPreviewImageUri(null)}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Đóng xem ảnh"
          >
            <Feather name="x" size={22} color="#FFFFFF" />
            <Text style={[styles.imagePreviewCloseText, { fontSize: fs(15) }]}>{tr('Đóng')}</Text>
          </TouchableOpacity>

          {previewImageUri && (
            <Image
              source={{ uri: previewImageUri }}
              style={styles.imagePreviewFull}
              resizeMode="contain"
            />
          )}
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
};

const buildStyles = (colors: typeof baseColors) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    topBar: {
      paddingHorizontal: 14,
      paddingTop: 10,
      paddingBottom: 10,
      gap: 10,
      backgroundColor: colors.surface,
      borderBottomWidth: 1,
      borderBottomColor: colors.borderLight,
      ...shadows.subtle,
    },
    topBarMain: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    topBarInfo: {
      flex: 1,
      marginLeft: 10,
      minWidth: 0,
    },
    topActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    companionName: {
      fontWeight: '800',
      color: colors.textPrimary,
    },
    onlineBadgeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: 2,
    },
    greenPulse: {
      width: 7,
      height: 7,
      borderRadius: 3.5,
      backgroundColor: colors.primary,
      marginRight: 6,
    },
    onlineStatusText: {
      color: colors.textSecondary,
      fontWeight: '500',
    },
    voiceTalkPill: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primaryLight,
      paddingHorizontal: 10,
      paddingVertical: 8,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: colors.primary,
    },
    voiceTalkPillActive: {
      backgroundColor: colors.dangerText,
      borderColor: colors.dangerText,
    },
    voiceHeaderPill: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primaryLight,
      paddingHorizontal: 10,
      paddingVertical: 8,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    voiceHeaderText: {
      color: colors.primary,
      fontWeight: '700',
    },
    centerLoading: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    loadingText: {
      marginTop: 12,
      color: colors.textSecondary,
    },
    messageList: {
      paddingHorizontal: 16,
      paddingVertical: 16,
    },
    emptyWelcome: {
      alignItems: 'center',
      paddingVertical: 40,
      paddingHorizontal: 20,
    },
    emptyWelcomeTitle: {
      fontWeight: '800',
      color: colors.textPrimary,
      marginTop: 14,
      marginBottom: 6,
    },
    emptyWelcomeSub: {
      color: colors.textSecondary,
      textAlign: 'center',
    },
    messageRow: {
      flexDirection: 'row',
      marginBottom: 14,
      alignItems: 'flex-end',
    },
    userRow: {
      justifyContent: 'flex-end',
    },
    aiRow: {
      justifyContent: 'flex-start',
    },
    aiMessageAvatar: {
      width: 28,
      height: 28,
      borderRadius: 14,
      backgroundColor: colors.primaryLight,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: 8,
      marginBottom: 4,
    },
    bubbleCol: {
      maxWidth: '82%',
    },
    bubble: {
      borderRadius: 18,
      paddingHorizontal: 16,
      paddingVertical: 12,
    },
    userBubble: {
      backgroundColor: colors.primary,
      borderBottomRightRadius: 4,
    },
    aiBubble: {
      backgroundColor: colors.surface,
      borderBottomLeftRadius: 4,
      borderWidth: 1,
      borderColor: colors.borderLight,
      ...shadows.subtle,
    },
    messageText: {},
    userText: {
      color: colors.textInverse,
      fontWeight: '500',
    },
    aiText: {
      color: colors.textPrimary,
    },
    timestamp: {
      color: colors.textMuted,
      marginTop: 4,
    },
    timeRight: {
      textAlign: 'right',
      marginRight: 4,
    },
    timeLeft: {
      textAlign: 'left',
      marginLeft: 4,
    },
    suggestionsContainer: {
      paddingHorizontal: 16,
      paddingVertical: 8,
      backgroundColor: colors.surfaceWarm,
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    suggestionsHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: 6,
    },
    suggestionsHeader: {
      fontWeight: '700',
      color: colors.textSecondary,
    },
    chipsRow: {
      gap: 8,
      paddingVertical: 4,
    },
    suggestionChip: {
      backgroundColor: colors.surface,
      borderRadius: 14,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderWidth: 1,
      borderColor: colors.border,
    },
    suggestionChipText: {
      color: colors.textPrimary,
      fontWeight: '600',
    },
    sendingBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 14,
      paddingVertical: 8,
      backgroundColor: colors.primaryLight,
      borderBottomWidth: 1,
      borderBottomColor: colors.borderLight,
    },
    sendingBannerText: {
      flex: 1,
      color: colors.primary,
      fontWeight: '700',
    },
    sendingCancelBtn: {
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 10,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    sendingCancelText: {
      color: colors.textPrimary,
      fontWeight: '700',
    },
    messageImageWrap: {
      marginBottom: 8,
      borderRadius: 12,
      overflow: 'hidden',
      position: 'relative',
      backgroundColor: 'rgba(0,0,0,0.08)',
    },
    messageImageThumb: {
      width: 210,
      height: 156,
      borderRadius: 12,
    },
    messageImageBadge: {
      position: 'absolute',
      right: 8,
      bottom: 8,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: 'rgba(38, 51, 45, 0.78)',
      borderRadius: 10,
      paddingHorizontal: 8,
      paddingVertical: 4,
    },
    messageImageBadgeText: {
      color: '#FFFFFF',
      fontWeight: '700',
    },
    messageImageFallbackTag: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginBottom: 6,
    },
    messageImageFallbackText: {
      fontWeight: '600',
      color: colors.textSecondary,
    },
    modalBackdrop: {
      flex: 1,
      backgroundColor: 'rgba(15, 23, 42, 0.55)',
      justifyContent: 'flex-end',
    },
    modalSheet: {
      backgroundColor: colors.surface,
      borderTopLeftRadius: 26,
      borderTopRightRadius: 26,
      paddingHorizontal: 20,
      paddingTop: 18,
      paddingBottom: 28,
      gap: 12,
      ...shadows.elevated,
    },
    modalHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    modalTitle: {
      fontWeight: '800',
      color: colors.textPrimary,
      flex: 1,
    },
    modalCloseBtn: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: colors.surfaceWarm,
      alignItems: 'center',
      justifyContent: 'center',
    },
    photoSheetDesc: {
      color: colors.textSecondary,
      lineHeight: 20,
    },
    photoOptionList: {
      gap: 10,
      marginTop: 4,
    },
    photoOptionBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      padding: 14,
      borderRadius: 18,
      backgroundColor: colors.surfaceWarm,
      borderWidth: 1,
      borderColor: colors.border,
    },
    photoOptionPrimary: {
      backgroundColor: colors.primaryLight,
      borderColor: colors.primary,
    },
    photoOptionIconWrap: {
      width: 46,
      height: 46,
      borderRadius: 23,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    photoOptionIconPrimary: {
      backgroundColor: colors.primary,
    },
    photoOptionIconSecondary: {
      backgroundColor: colors.surface,
    },
    photoOptionTextCol: {
      flex: 1,
      minWidth: 0,
    },
    photoOptionTitle: {
      fontWeight: '800',
      color: colors.textPrimary,
    },
    photoOptionSub: {
      color: colors.textSecondary,
      marginTop: 2,
    },
    photoSheetCancelBtn: {
      marginTop: 4,
      alignItems: 'center',
      paddingVertical: 12,
      borderRadius: 14,
      backgroundColor: colors.surfaceWarm,
    },
    photoSheetCancelText: {
      fontWeight: '700',
      color: colors.textSecondary,
    },
    imagePreviewBackdrop: {
      flex: 1,
      backgroundColor: 'rgba(0, 0, 0, 0.92)',
      justifyContent: 'center',
      alignItems: 'center',
      padding: 16,
    },
    imagePreviewCloseBtn: {
      position: 'absolute',
      top: 52,
      right: 20,
      zIndex: 10,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: 'rgba(255, 255, 255, 0.16)',
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: 20,
    },
    imagePreviewCloseText: {
      color: '#FFFFFF',
      fontWeight: '700',
    },
    imagePreviewFull: {
      width: '100%',
      height: '78%',
    },
  });
