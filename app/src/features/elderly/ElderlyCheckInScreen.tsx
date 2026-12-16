import {useOriginalLabels,signalLabel} from '../../core/localization/original';
import {useColors} from '../../core/theme/useTheme';
import {CareText as Text, CareTouchable as TouchableOpacity} from '../../components/CareText';
import React, { useEffect, useRef, useState } from 'react';
import {
  View,
    StyleSheet,
    TextInput,
  ActivityIndicator,
  Alert,
  ScrollView,
} from 'react-native';
import { Feather, Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { BackIconButton } from '../../components/CareUI';
import { colors as baseColors, shadows } from '../../core/theme/colors';
import { useAccessibilityStore } from '../../core/accessibility/useAccessibilityStore';
import { useAuthStore } from '../../core/auth/useAuthStore';
import { submitCheckin } from '../checkin/api';
import { VoiceCheckin } from '../checkin/VoiceCheckin';
import type { Answers } from '../checkin/voiceDraft';
import { HeartRateTracker } from '../heart-rate/HeartRateScreen';
import { CheckIn } from '../../core/api/contracts';

interface CheckInOption {
  id: string;
  label: string;
  desc: string;
  iconType: 'feather' | 'ionicons';
  iconName: React.ComponentProps<typeof Feather>['name'] | React.ComponentProps<typeof Ionicons>['name'];
  iconBg: string;
  iconColor: string;
  iconBorder: string;
  cardActiveBorder: string;
  cardActiveBg: string;
}

interface Question {
  step: number;
  title: string;
  subtitle: string;
  category: string;
  options: CheckInOption[];
}

const QUESTIONS: Question[] = [
  {
    step: 1,
    title: 'Hôm nay tâm trạng của cụ thế nào ạ?',
    subtitle: 'Hãy chọn cảm xúc gần với cụ nhất vào lúc này',
    category: 'TÂM TRẠNG',
    options: [
      {
        id: 'GOOD',
        label: 'Vui vẻ, phấn khởi',
        desc: 'Tinh thần thoải mái, vui tươi tràn đầy',
        iconType: 'feather',
        iconName: 'smile',
        iconBg: '#FFE4E6',
        iconColor: '#E11D48',
        iconBorder: '#FDA4AF',
        cardActiveBorder: '#E11D48',
        cardActiveBg: '#FFF1F2',
      },
      {
        id: 'NORMAL',
        label: 'Bình thường, an yên',
        desc: 'Một ngày yên bình, tâm an ổn định',
        iconType: 'feather',
        iconName: 'sun',
        iconBg: '#FEF3C7',
        iconColor: '#D97706',
        iconBorder: '#FDE68A',
        cardActiveBorder: '#D97706',
        cardActiveBg: '#FFFBEB',
      },
      {
        id: 'TIRED',
        label: 'Hơi mệt, uể oải',
        desc: 'Cần nghỉ ngơi, thả lỏng nhiều hơn',
        iconType: 'feather',
        iconName: 'coffee',
        iconBg: '#FFEDD5',
        iconColor: '#EA580C',
        iconBorder: '#FED7AA',
        cardActiveBorder: '#EA580C',
        cardActiveBg: '#FFF7ED',
      },
      {
        id: 'POOR',
        label: 'Buồn bã, lo lắng',
        desc: 'Có chuyện bận lòng muốn tâm sự cùng con cháu',
        iconType: 'ionicons',
        iconName: 'cloud-outline',
        iconBg: '#EDE9FE',
        iconColor: '#7C3AED',
        iconBorder: '#DDD6FE',
        cardActiveBorder: '#7C3AED',
        cardActiveBg: '#F5F3FF',
      },
    ],
  },
  {
    step: 2,
    title: 'Thể trạng trong người cụ ra sao?',
    subtitle: 'Đánh giá mức độ khỏe khoắn của cơ thể hôm nay',
    category: 'THỂ TRẠNG',
    options: [
      {
        id: 'GOOD',
        label: 'Rất khỏe mạnh',
        desc: 'Đi lại, vận động nhẹ nhàng tốt',
        iconType: 'ionicons',
        iconName: 'fitness-outline',
        iconBg: '#DCFCE7',
        iconColor: '#16A34A',
        iconBorder: '#86EFAC',
        cardActiveBorder: '#16A34A',
        cardActiveBg: '#F0FDF4',
      },
      {
        id: 'NORMAL',
        label: 'Bình thường, ổn định',
        desc: 'Không có vấn đề gì đáng ngại',
        iconType: 'feather',
        iconName: 'activity',
        iconBg: '#E0F2FE',
        iconColor: '#0284C7',
        iconBorder: '#BAE6FD',
        cardActiveBorder: '#0284C7',
        cardActiveBg: '#F0F9FF',
      },
      {
        id: 'PAIN',
        label: 'Đau nhức cơ khớp',
        desc: 'Mỏi lưng, đau khớp hoặc nhức đầu nhẹ',
        iconType: 'ionicons',
        iconName: 'bandage-outline',
        iconBg: '#FFEDD5',
        iconColor: '#EA580C',
        iconBorder: '#FED7AA',
        cardActiveBorder: '#EA580C',
        cardActiveBg: '#FFF7ED',
      },
      {
        id: 'DIZZY',
        label: 'Chóng mặt, choáng váng',
        desc: 'Cần ngồi nghỉ ngơi, theo dõi thêm',
        iconType: 'feather',
        iconName: 'alert-triangle',
        iconBg: '#FEE2E2',
        iconColor: '#DC2626',
        iconBorder: '#FECACA',
        cardActiveBorder: '#DC2626',
        cardActiveBg: '#FEF2F2',
      },
    ],
  },
  {
    step: 3,
    title: 'Đêm qua cụ ngủ có ngon giấc không?',
    subtitle: 'Chất lượng giấc ngủ rất quan trọng với sức khỏe',
    category: 'GIẤC NGỦ',
    options: [
      {
        id: 'GOOD',
        label: 'Ngủ sâu, ngon giấc',
        desc: 'Ngủ đủ giấc, sáng dậy khoan khoái tỉnh táo',
        iconType: 'feather',
        iconName: 'moon',
        iconBg: '#EEF2FF',
        iconColor: '#4F46E5',
        iconBorder: '#C7D2FE',
        cardActiveBorder: '#4F46E5',
        cardActiveBg: '#F5F7FF',
      },
      {
        id: 'NORMAL',
        label: 'Ngủ đủ giấc, ổn định',
        desc: 'Giấc ngủ êm đềm, không bị gián đoạn',
        iconType: 'feather',
        iconName: 'check-circle',
        iconBg: '#CCFBF1',
        iconColor: '#0D9488',
        iconBorder: '#99F6E4',
        cardActiveBorder: '#0D9488',
        cardActiveBg: '#F0FDFA',
      },
      {
        id: 'POOR',
        label: 'Ngủ chập chờn',
        desc: 'Dễ thức giấc nửa đêm, khó ngủ lại',
        iconType: 'ionicons',
        iconName: 'bed-outline',
        iconBg: '#FEF3C7',
        iconColor: '#D97706',
        iconBorder: '#FDE68A',
        cardActiveBorder: '#D97706',
        cardActiveBg: '#FFFBEB',
      },
      {
        id: 'INSOMNIA',
        label: 'Khó ngủ, mất ngủ',
        desc: 'Trằn trọc nhiều tiếng đồng hồ trong đêm',
        iconType: 'feather',
        iconName: 'eye',
        iconBg: '#FCE7F3',
        iconColor: '#DB2777',
        iconBorder: '#FBCFE8',
        cardActiveBorder: '#DB2777',
        cardActiveBg: '#FDF2F8',
      },
    ],
  },
  {
    step: 4,
    title: 'Hôm nay cụ ăn uống thế nào?',
    subtitle: 'Tình hình ăn uống và lời nhắn gửi gia đình',
    category: 'ĂN UỐNG',
    options: [
      {
        id: 'GOOD',
        label: 'Ăn uống rất ngon miệng',
        desc: 'Ăn hết khẩu phần cơm, tiêu hóa êm',
        iconType: 'ionicons',
        iconName: 'restaurant-outline',
        iconBg: '#DCFCE7',
        iconColor: '#16A34A',
        iconBorder: '#86EFAC',
        cardActiveBorder: '#16A34A',
        cardActiveBg: '#F0FDF4',
      },
      {
        id: 'NORMAL',
        label: 'Ăn vừa phải, no đủ',
        desc: 'Ăn uống lượng vừa đủ với cơ thể',
        iconType: 'feather',
        iconName: 'coffee',
        iconBg: '#FEF9C3',
        iconColor: '#CA8A04',
        iconBorder: '#FDE047',
        cardActiveBorder: '#CA8A04',
        cardActiveBg: '#FEFCE8',
      },
      {
        id: 'LESS',
        label: 'Ăn ít hơn ngày thường',
        desc: 'Ăn nửa bát, cảm thấy nhanh no',
        iconType: 'ionicons',
        iconName: 'nutrition-outline',
        iconBg: '#FFEDD5',
        iconColor: '#EA580C',
        iconBorder: '#FED7AA',
        cardActiveBorder: '#EA580C',
        cardActiveBg: '#FFF7ED',
      },
      {
        id: 'POOR',
        label: 'Chán ăn, mệt mỏi',
        desc: 'Không thấy đói, chỉ ăn qua loa vài thìa',
        iconType: 'feather',
        iconName: 'alert-circle',
        iconBg: '#FEE2E2',
        iconColor: '#DC2626',
        iconBorder: '#FECACA',
        cardActiveBorder: '#DC2626',
        cardActiveBg: '#FEF2F2',
      },
    ],
  },
];

interface Props {
  onSuccess?: () => void;
}

export const ElderlyCheckInScreen: React.FC<Props> = ({ onSuccess }) => {
  const { t } = useTranslation();
  const tr=useOriginalLabels();
  const colors=useColors();
  const styles=buildStyles(colors);

  const { fs } = useAccessibilityStore();
  const owner = useAuthStore((s) => s.userId);
  const [mode, setMode] = useState<'manual' | 'voice' | 'vitals'>('manual');
  const [currentStep, setCurrentStep] = useState(1);
  const questionScroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  useEffect(() => {
    questionScroll.current?.scrollTo({ y: 0, animated: false });
  }, [currentStep, mode]);
  const [mood, setMood] = useState('NORMAL');
  const [physicalHealth, setPhysicalHealth] = useState('NORMAL');
  const [sleepQuality, setSleepQuality] = useState('GOOD');
  const [appetite, setAppetite] = useState('NORMAL');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [voiceMode, setVoiceMode] = useState(false);
  const submission = useRef(false);
  const [completedResult, setCompletedResult] = useState<CheckIn | null>(null);

  const totalSteps = 4;
  const currentQuestion = QUESTIONS[currentStep - 1];

  const getSelectedValue = () => {
    switch (currentStep) {
      case 1:
        return mood;
      case 2:
        return physicalHealth;
      case 3:
        return sleepQuality;
      case 4:
        return appetite;
      default:
        return '';
    }
  };

  const handleSelectOption = (value: string) => {
    switch (currentStep) {
      case 1:
        setMood(value);
        break;
      case 2:
        setPhysicalHealth(value);
        break;
      case 3:
        setSleepQuality(value);
        break;
      case 4:
        setAppetite(value);
        break;
    }
  };

  const handleNext = () => {
    if (currentStep < totalSteps) {
      setCurrentStep((prev) => prev + 1);
    } else {
      handleSubmit();
    }
  };

  const handleBack = () => {
    if (currentStep > 1) {
      setCurrentStep((prev) => prev - 1);
    }
  };

  const handleSubmit = async (answers: Answers = {mood, physicalHealth, sleepQuality, appetite}) => {
    if (submission.current) return;
    submission.current = true;
    try {
      setSubmitting(true);
      const res = await submitCheckin({
          ...answers,
          notes: notes.trim() || undefined,
        });

      if (res.success && res.data) {
        setCompletedResult(res.data);
      }
    } catch (err: unknown) {
      Alert.alert(tr("Lỗi gửi điểm danh"), (err instanceof Error ? err.message : '') || 'Không thể gửi điểm danh lúc này.');
    } finally {
      submission.current = false;
      setSubmitting(false);
    }
  };

  if (completedResult) {
    return (
      <ScrollView style={styles.container} contentContainerStyle={styles.completedContainer}>
        {/* Screen 7: Header bar */}
        <View style={styles.completedHeaderBar}>
          <BackIconButton
            onPress={() => {
              if (onSuccess) onSuccess();
            }}
          />
          <View style={styles.headerTagPill}>
            <Text style={styles.headerTagText}>{tr("Hoàn thành điểm danh")}</Text>
          </View>
          <View style={{ width: 44 }} />
        </View>

        {/* Celebratory Check Circle with Confetti Petals */}
        <View style={styles.confettiArea}>
          {/* Confetti Petals */}
          <View style={[styles.petal, styles.petalTopLeft]} />
          <View style={[styles.petal, styles.petalTopRight]} />
          <View style={[styles.petal, styles.petalMidLeft]} />
          <View style={[styles.petal, styles.petalMidRight]} />
          <View style={[styles.petal, styles.petalBottomLeft]} />
          <View style={[styles.petal, styles.petalBottomRight]} />

          {/* Big Green Circle with Checkmark */}
          <View style={styles.celebrationCircle}>
            <Feather name="check" size={56} color={colors.textInverse} />
          </View>
        </View>

        {/* Headline & Subtitle */}
        <Text style={[styles.completedHeadline, { fontSize: fs(24) }]}>{tr("Đã ghi nhận")}{'\n'}{tr("thông tin sức khỏe!")}</Text>
        <Text style={[styles.completedSubhead, { fontSize: fs(14.5) }]}>{tr("Cảm ơn ông/bà đã chia sẻ.")}{'\n'}{tr("Gia đình sẽ nhận được cập nhật.")}</Text>

        {/* Summary Card (Soft Green) */}
        <View style={styles.screen7SummaryCard}>
          <Text style={[styles.screen7SummaryTitle, { fontSize: fs(20) }]}>{tr("Tóm tắt hôm nay:")}</Text>
          <Text style={[styles.screen7SummaryItem, { fontSize: fs(14.5) }]}>{tr("• Tâm trạng: ")}<Text style={styles.screen7SummaryVal}>{signalLabel(completedResult.mood || mood)}</Text>
          </Text>
          <Text style={[styles.screen7SummaryItem, { fontSize: fs(14.5) }]}>{tr("• Thể trạng: ")}<Text style={styles.screen7SummaryVal}>{signalLabel(completedResult.physicalHealth || physicalHealth)}</Text>
          </Text>
          {completedResult.sleepQuality ? (
            <Text style={[styles.screen7SummaryItem, { fontSize: fs(14.5) }]}>{tr("• Giấc ngủ: ")}<Text style={styles.screen7SummaryVal}>{signalLabel(completedResult.sleepQuality)}</Text>
            </Text>
          ) : null}
          {completedResult.appetite ? (
            <Text style={[styles.screen7SummaryItem, { fontSize: fs(14.5) }]}>{tr("• Ăn uống: ")}<Text style={styles.screen7SummaryVal}>{signalLabel(completedResult.appetite)}</Text>
            </Text>
          ) : null}
        </View>

        {completedResult.aiAnalysisSummary ? (
          <View style={styles.aiFeedbackBox}>
            <View style={styles.aiFeedbackHeader}>
              <Feather name="smile" size={16} color={colors.primary} style={{ marginRight: 6 }} />
              <Text style={[styles.aiFeedbackTitle, { fontSize: fs(13) }]}>{tr("Lời nhắn từ Trợ lý AI")}</Text>
            </View>
            <Text style={[styles.aiFeedbackText, { fontSize: fs(13.5) }]}>
              {completedResult.aiAnalysisSummary}
            </Text>
          </View>
        ) : null}

        {/* Quick measure heart rate & blood pressure right after check-in */}
        <TouchableOpacity
          style={[styles.secondaryActionBtn, { borderColor: colors.primary, backgroundColor: colors.surface }]}
          onPress={() => {
            setCompletedResult(null);
            setMode('vitals');
          }}
          activeOpacity={0.8}
        >
          <MaterialCommunityIcons name="heart-pulse" size={18} color={colors.primary} style={{ marginRight: 8 }} />
          <Text style={[styles.secondaryActionText, { color: colors.primary, fontSize: fs(15) }]}>
            {t('measureHeartRateNow')}
          </Text>
        </TouchableOpacity>

        {/* Primary Action Button: Về trang chủ */}
        <TouchableOpacity
          style={styles.screen7DoneBtn}
          onPress={() => {
            if (onSuccess) onSuccess();
          }}
          activeOpacity={0.8}
        >
          <Text style={[styles.screen7DoneBtnText, { fontSize: fs(15.5) }]}>{tr("Về trang chủ")}</Text>
        </TouchableOpacity>
      </ScrollView>
    );
  }

  const selectedValue = getSelectedValue();
  const modeTabs = [
    { key: 'manual' as const, label: t('checkinModeManual'), icon: 'clipboard-check-outline' as const },
    { key: 'voice' as const, label: t('checkinModeVoice'), icon: 'microphone-outline' as const },
    { key: 'vitals' as const, label: t('checkinModeVitals'), icon: 'heart-pulse' as const },
  ];

  return (
    <ScrollView ref={questionScroll} style={styles.container} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
      {/* Unified Daily Check-in Hub Header + Mode Switcher */}
      <View style={styles.hubHeader}>
        <Text style={[styles.hubTitle, { fontSize: fs(23) }]}>{t('checkinHubTitle')}</Text>
        <Text style={[styles.hubSubtitle, { fontSize: fs(13.5) }]}>{t('checkinHubSub')}</Text>

        <View style={styles.segmentWrap} accessibilityRole="tablist">
          {modeTabs.map((tab) => {
            const active = mode === tab.key;
            return (
              <TouchableOpacity
                key={tab.key}
                style={[styles.segmentTab, active && styles.segmentTabActive]}
                onPress={() => setMode(tab.key)}
                activeOpacity={0.8}
                accessibilityRole="tab"
                accessibilityLabel={tab.label}
                accessibilityState={{ selected: active }}
              >
                <MaterialCommunityIcons
                  name={tab.icon}
                  size={18}
                  color={active ? colors.textInverse : colors.textSecondary}
                />
                <Text
                  style={[
                    styles.segmentLabel,
                    { fontSize: fs(13) },
                    active && styles.segmentLabelActive,
                  ]}
                  numberOfLines={1}
                >
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {mode === 'voice' ? (
        <VoiceCheckin
          embedded
          questions={QUESTIONS}
          onBack={() => setMode('manual')}
          submitting={submitting}
          onSubmit={handleSubmit}
        />
      ) : mode === 'vitals' ? (
        owner !== null ? <HeartRateTracker owner={owner} showTitle /> : null
      ) : (
        <>
          {/* Step Indicator Header */}
          <View style={styles.stepHeader}>
            <View style={styles.stepBadgeRow}>
              {currentStep > 1 && (
                <BackIconButton onPress={handleBack} disabled={submitting} />
              )}
              <View style={styles.stepBadge}>
                <Text style={[styles.stepBadgeText, { fontSize: fs(12) }]}>
                  {tr(currentQuestion.category)}{tr(" • BƯỚC ")}{currentStep}{tr("/")}{totalSteps}
                </Text>
              </View>
            </View>
            <Text style={[styles.questionTitle, { fontSize: fs(21) }]}>
              {tr(currentQuestion.title)}
            </Text>
            <Text style={[styles.questionSubtitle, { fontSize: fs(13.5) }]}>
              {tr(currentQuestion.subtitle)}
            </Text>

            {/* Step Progress Bar */}
            <View style={styles.progressBar}>
              <View
                style={[
                  styles.progressFill,
                  { width: `${(currentStep / totalSteps) * 100}%` },
                ]}
              />
            </View>
          </View>

      {/* Options List with Dynamic Custom-Colored Icons & Matching Borders */}
      <View style={styles.optionsList}>
        {currentQuestion.options.map((opt) => {
          const isSelected = selectedValue === opt.id;
          return (
            <TouchableOpacity
              key={opt.id}
              style={[
                styles.optionCard,
                isSelected && {
                  borderColor: colors.background === baseColors.background ? opt.cardActiveBorder : colors.border,
                  backgroundColor: colors.background === baseColors.background ? opt.cardActiveBg : colors.surfaceWarm,
                },
              ]}
              onPress={() => handleSelectOption(opt.id)}
              activeOpacity={0.75}
              accessibilityRole="radio"
              accessibilityState={{ selected: isSelected }}
            >
              {/* Dynamic Icon Circle with Custom Background and Matching Border */}
              <View
                style={[
                  styles.optionIconCircle,
                  {
                    backgroundColor: colors.background === baseColors.background ? opt.iconBg : colors.surfaceWarm,
                    borderColor: colors.background === baseColors.background ? opt.iconBorder : colors.border,
                    borderWidth: 1.5,
                  },
                ]}
              >
                {opt.iconType === 'feather' ? (
                  <Feather
                    name={opt.iconName as React.ComponentProps<typeof Feather>['name']}
                    size={22}
                    color={opt.iconColor}
                  />
                ) : (
                  <Ionicons
                    name={opt.iconName as React.ComponentProps<typeof Ionicons>['name']}
                    size={22}
                    color={opt.iconColor}
                  />
                )}
              </View>

              <View style={styles.optionTextCol}>
                <Text
                  style={[
                    styles.optionLabel,
                    { fontSize: fs(20) },
                    isSelected && { color: colors.background === baseColors.background ? opt.iconColor : colors.textPrimary, fontWeight: '800' },
                  ]}
                >
                  {tr(opt.label)}
                </Text>
                <Text style={[styles.optionDesc, { fontSize: fs(12.5) }]}>
                  {tr(opt.desc)}
                </Text>
              </View>

              <View style={styles.radioWrapper}>
                <Ionicons
                  name={isSelected ? 'radio-button-on' : 'radio-button-off'}
                  size={22}
                  color={isSelected ? opt.iconColor : colors.border}
                />
              </View>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Step 4 Extra Note Box */}
      {currentStep === 4 && (
        <View style={styles.noteSection}>
          <Text style={[styles.noteLabel, { fontSize: fs(13.5) }]}>{tr("Ghi chú thêm cho con cháu hoặc bác sĩ (nếu có):")}</Text>
          <TextInput
            style={[styles.noteInput, { fontSize: fs(14) }]}
            placeholder={tr("Ví dụ: Cụ thấy đau lưng nhẹ, sáng nay ăn cháo hạt sen...")}
            value={notes}
            onChangeText={setNotes}
            placeholderTextColor={colors.textMuted}
            multiline
            numberOfLines={3}
            textAlignVertical="top"
          />
        </View>
      )}

      {/* Navigation Action Button */}
      <View style={styles.btnRow}>
        <TouchableOpacity
          style={[styles.nextBtn, { flex: 1 }]}
          onPress={handleNext}
          disabled={submitting}
          activeOpacity={0.8}
        >
          {submitting ? (
            <ActivityIndicator color={colors.textInverse} size="small" />
          ) : (
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={[styles.nextBtnText, { fontSize: fs(15) }]}>
                {currentStep === totalSteps ? tr("Gửi điểm danh") : tr("Tiếp theo")}
              </Text>
              <Feather
                name={currentStep === totalSteps ? 'check' : 'arrow-right'}
                size={16}
                color={colors.textInverse}
                style={{ marginLeft: 6 }}
              />
            </View>
          )}
        </TouchableOpacity>
      </View>
        </>
      )}

      <View style={{ height: 40 }} />
    </ScrollView>
  );
};

const buildStyles = (colors: typeof baseColors) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scrollContent: {
    paddingHorizontal: 18,
    paddingTop: 14,
  },
  hubHeader: {
    marginBottom: 18,
  },
  hubTitle: {
    fontWeight: '900',
    color: colors.textPrimary,
    marginBottom: 2,
  },
  hubSubtitle: {
    color: colors.textSecondary,
    marginBottom: 14,
  },
  segmentWrap: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceWarm,
    borderRadius: 16,
    padding: 4,
    gap: 4,
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  segmentTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 46,
    paddingHorizontal: 6,
    borderRadius: 12,
  },
  segmentTabActive: {
    backgroundColor: colors.primary,
    ...shadows.subtle,
  },
  segmentLabel: {
    fontWeight: '700',
    color: colors.textSecondary,
  },
  segmentLabelActive: {
    color: colors.textInverse,
  },
  stepHeader: {
    marginBottom: 20,
  },
  stepBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 10,
  },
  stepBadge: {
    backgroundColor: colors.primaryLight,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    alignSelf: 'flex-start',
  },
  stepBadgeText: {
    fontWeight: '800',
    color: colors.primary,
    letterSpacing: 0.5,
  },
  questionTitle: {
    fontWeight: '800',
    color: colors.textPrimary,

    marginBottom: 4,
  },
  questionSubtitle: {
    color: colors.textSecondary,
    marginBottom: 14,
  },
  progressBar: {
    height: 6,
    backgroundColor: colors.surfaceWarm,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: colors.primary,
    borderRadius: 3,
  },
  optionsList: {
    gap: 12,
    marginBottom: 20,
  },
  optionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: 20,
    padding: 16,
    borderWidth: 1.5,
    borderColor: colors.borderLight,
    minHeight: 68,
    ...shadows.subtle,
  },
  optionCardSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryLight,
  },
  optionIconCircle: {
    width: 44,
    minHeight: 56,
    borderRadius: 22,
    backgroundColor: colors.surfaceWarm,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  optionIconCircleSelected: {
    backgroundColor: colors.surface,
  },
  optionTextCol: {
    flex: 1,
  },
  optionLabel: {
    fontWeight: '700',
    color: colors.textPrimary,
    marginBottom: 2,
  },
  optionLabelSelected: {
    color: colors.primary,
    fontWeight: '800',
  },
  optionDesc: {
    color: colors.textSecondary,
  },
  radioWrapper: {
    paddingLeft: 8,
  },
  noteSection: {
    marginBottom: 20,
  },
  noteLabel: {
    fontWeight: '700',
    color: colors.textPrimary,
    marginBottom: 8,
  },
  noteInput: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    minHeight: 80,
    color: colors.textPrimary,
  },
  btnRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 6,
  },
  backBtn: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: colors.surfaceWarm,
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backBtnText: {
    fontWeight: '700',
    color: colors.textSecondary,
  },
  nextBtn: {
    flex: 2,
    flexDirection: 'row',
    backgroundColor: colors.primary,
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nextBtnText: {
    fontWeight: '800',
    color: colors.textInverse,
  },
  completedContainer: {
    padding: 20,
    paddingTop: 10,
    minHeight: '100%',
    backgroundColor: colors.background,
  },
  completedHeaderBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 20,
  },
  backBtnCircle: {
    width: 40,
    minHeight: 56,
    borderRadius: 20,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.subtle,
  },
  headerTagPill: {
    backgroundColor: colors.background === baseColors.background ? '#3E5C4B' : colors.surfaceWarm,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 16,
  },
  headerTagText: {
    color: colors.textInverse,
    fontWeight: '700',
    fontSize: 12,
  },
  confettiArea: {
    width: '100%',
    height: 180,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    marginVertical: 10,
  },
  celebrationCircle: {
    width: 110,
    height: 110,
    borderRadius: 55,
    backgroundColor: colors.background === baseColors.background ? '#75B884' : colors.surfaceWarm,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.card,
  },
  petal: {
    position: 'absolute',
    borderRadius: 8,
  },
  petalTopLeft: {
    top: 20,
    left: '26%',
    width: 10,
    height: 16,
    backgroundColor: colors.background === baseColors.background ? '#F6D06F' : colors.surfaceWarm,
    transform: [{ rotate: '-35deg' }],
  },
  petalTopRight: {
    top: 30,
    right: '25%',
    width: 14,
    height: 14,
    backgroundColor: colors.background === baseColors.background ? '#F9B277' : colors.surfaceWarm,
    transform: [{ rotate: '40deg' }],
  },
  petalMidLeft: {
    top: 75,
    left: '18%',
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: colors.background === baseColors.background ? '#85C292' : colors.surfaceWarm,
  },
  petalMidRight: {
    top: 85,
    right: '18%',
    width: 12,
    height: 18,
    backgroundColor: colors.background === baseColors.background ? '#75B884' : colors.surfaceWarm,
    transform: [{ rotate: '-50deg' }],
  },
  petalBottomLeft: {
    bottom: 25,
    left: '24%',
    width: 12,
    height: 14,
    backgroundColor: colors.background === baseColors.background ? '#F6D06F' : colors.surfaceWarm,
    transform: [{ rotate: '20deg' }],
  },
  petalBottomRight: {
    bottom: 25,
    right: '24%',
    width: 10,
    height: 16,
    backgroundColor: colors.background === baseColors.background ? '#85C292' : colors.surfaceWarm,
    transform: [{ rotate: '-25deg' }],
  },
  completedHeadline: {
    fontWeight: '900',
    color: colors.textPrimary,
    textAlign: 'center',

    marginBottom: 10,
  },
  completedSubhead: {
    color: colors.textSecondary,
    textAlign: 'center',

    marginBottom: 24,
  },
  screen7SummaryCard: {
    backgroundColor: colors.background === baseColors.background ? '#EDF5EF' : colors.surfaceWarm,
    borderRadius: 20,
    padding: 18,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: colors.background === baseColors.background ? '#D4E6D9' : colors.border,
  },
  screen7SummaryTitle: {
    fontWeight: '800',
    color: colors.textPrimary,
    marginBottom: 8,
  },
  screen7SummaryItem: {
    color: colors.textSecondary,
    marginBottom: 6,
  },
  screen7SummaryVal: {
    fontWeight: '700',
    color: colors.textPrimary,
  },
  screen7DoneBtn: {
    backgroundColor: colors.background === baseColors.background ? '#456B58' : colors.surfaceWarm,
    borderRadius: 24,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.subtle,
  },
  secondaryActionBtn: {
    flexDirection: 'row',
    borderRadius: 24,
    borderWidth: 1.5,
    paddingVertical: 13,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  secondaryActionText: {
    fontWeight: '800',
  },
  screen7DoneBtnText: {
    color: colors.textInverse,
    fontWeight: '800',
  },
  successCard: {
    backgroundColor: colors.surface,
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.borderLight,
    ...shadows.card,
  },
  successIconCircle: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  successTitle: {
    fontWeight: '900',
    color: colors.textPrimary,
    marginBottom: 6,
    textAlign: 'center',
  },
  successSubtitle: {
    color: colors.textSecondary,
    textAlign: 'center',

    marginBottom: 20,
  },
  summaryList: {
    width: '100%',
    backgroundColor: colors.surfaceWarm,
    borderRadius: 16,
    padding: 14,
    marginBottom: 16,
    gap: 8,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  summaryLabel: {
    color: colors.textSecondary,
    fontWeight: '600',
  },
  summaryValue: {
    fontWeight: '800',
    color: colors.textPrimary,
  },
  aiFeedbackBox: {
    width: '100%',
    backgroundColor: colors.primaryLight,
    borderRadius: 16,
    padding: 14,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  aiFeedbackHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  aiFeedbackTitle: {
    fontWeight: '800',
    color: colors.primary,
  },
  aiFeedbackText: {
    color: colors.textPrimary,

  },
  doneBtn: {
    width: '100%',
    backgroundColor: colors.primary,
    borderRadius: 16,
    paddingVertical: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneBtnText: {
    color: colors.textInverse,
    fontWeight: '800',
  },
});
