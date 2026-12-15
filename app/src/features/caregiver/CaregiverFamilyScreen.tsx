import {useOriginalLabels} from '../../core/localization/original';
import {useColors} from '../../core/theme/useTheme';
import {CareText as Text, CareTouchable as TouchableOpacity} from '../../components/CareText';
import React, { useState } from 'react';
import {
  View,
    StyleSheet,
  ScrollView,
    Modal,
  TextInput,
  ActivityIndicator,
  Alert,
  Image,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { colors as baseColors, shadows } from '../../core/theme/colors';
import { getAvatarSource } from '../../core/theme/avatar';
import { useSession } from '../../core/auth/useSession';
import {careApi} from '../../core/api/careApi';
import {useFamily, useSelectedElderly} from './queries';
import {FamilyLinks} from './FamilyLinks';
import {FamilyPanel} from '../family/FamilyPanel';
import {Notice,Button} from '../../components/CareUI';

export const CaregiverFamilyScreen: React.FC = () => {
  const tr=useOriginalLabels();
  const colors=useColors();
  const styles=buildStyles(colors);

  const { user, logout, demoLogin } = useSession();
  const family=useFamily();
  const selected = useSelectedElderly();
  const members=family.data ?? [];
  const loading=family.isPending;
  const [modalVisible, setModalVisible] = useState(false);
  const [elderlyUsername, setElderlyUsername] = useState('');
  const [relationship, setRelationship] = useState('Bố');
  const [linking, setLinking] = useState(false);

  const fetchMembers=()=>family.refetch();

  const handleLink = async () => {
    if (!elderlyUsername.trim()) {
      Alert.alert(tr("Thiếu thông tin"), tr("Vui lòng nhập tên đăng nhập của người cao tuổi"));
      return;
    }

    try {
      setLinking(true);
      await careApi.link(elderlyUsername.trim());
      {
        Alert.alert(tr("Đã gửi lời mời"), tr("Người cao tuổi cần đồng ý trong mục Người thân trên hồ sơ."));
        setModalVisible(false);
        setElderlyUsername('');
        fetchMembers();
      }
    } catch (err: unknown) {
      Alert.alert(tr("Lỗi"), (err instanceof Error ? err.message : '') || 'Không thể liên kết tài khoản');
    } finally {
      setLinking(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.contentContainer} showsVerticalScrollIndicator={false}>
      {/* Caregiver Profile Banner */}
      <View style={styles.profileCard}>
        <View style={styles.avatarCircle}>
          <Image source={getAvatarSource(user?.avatarUrl, 'CAREGIVER')} style={styles.accountAvatar} />
        </View>
        <Text style={styles.userName}>{user?.fullName || tr("Người chăm sóc")}</Text>
        <Text style={styles.userUsername}>{tr("@")}{user?.username}</Text>
        <View style={styles.roleBadge}>
          <Feather name="shield" size={12} color={colors.primary} style={{ marginRight: 4 }} />
          <Text style={styles.roleBadgeText}>{tr("VAI TRÒ: NGƯỜI CHĂM SÓC / GIA ĐÌNH")}</Text>
        </View>
      </View>

      {family.isError && <><Notice tone="danger" text={tr("Không thể tải liên kết.")} /><Button title={tr("Thử lại")} onPress={()=>{void fetchMembers();}} /></>}
      {/* Linked Elderly Members */}
      <View style={styles.sectionCard}>
        <View style={styles.sectionHeader}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Feather name="user-check" size={18} color={colors.primary} style={{ marginRight: 6 }} />
            <Text style={styles.sectionTitle}>{tr("Người thân đang giám sát")}</Text>
          </View>
          <TouchableOpacity style={styles.addBtn} onPress={() => setModalVisible(true)} activeOpacity={0.8}>
            <Feather name="plus" size={14} color={colors.textInverse} style={{ marginRight: 4 }} />
            <Text style={styles.addBtnText}>{tr("Thêm liên kết")}</Text>
          </TouchableOpacity>
        </View>

        {loading ? (
          <ActivityIndicator color={colors.primary} style={{ marginVertical: 20 }} />
        ) : members.length === 0 ? (
          <View style={styles.emptyBox}>
            <Feather name="users" size={24} color={colors.textMuted} style={{ marginBottom: 6 }} />
            <Text style={styles.emptyText}>{tr("Chưa liên kết với người cao tuổi nào.")}</Text>
          </View>
        ) : (
          members.map((item) => (
            <View key={item.relationshipId} style={styles.memberCard}>
              <View style={styles.memberAvatar}>
                <Feather name="user" size={20} color={colors.primary} />
              </View>
              <View style={styles.memberInfo}>
                <Text style={styles.memberName}>{item.member.fullName}</Text>
                <Text style={styles.memberSub}>{tr("@")}{item.member.username}{tr(" • Quan hệ: ")}{item.relationshipType}
                </Text>
                <View style={styles.connectedTag}>
                  <Feather name="check" size={12} color={colors.successText} style={{ marginRight: 4 }} />
                  <Text style={styles.connectedText}>{item.status==='ACCEPTED' ? tr("Đã đồng ý liên kết") : tr("Đang chờ người thân đồng ý")}</Text>
                </View>
              </View>
            </View>
          ))
        )}
      </View>

      <FamilyLinks />
      {selected.id && <View style={{ marginBottom: 16 }}><FamilyPanel selected={selected.id} /></View>}
      {/* Demo Role Switcher */}
      {process.env.EXPO_PUBLIC_DEMO_MODE === 'true' && <View style={styles.sectionCard}>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
          <Feather name="repeat" size={16} color={colors.primary} style={{ marginRight: 6 }} />
          <Text style={styles.sectionTitle}>{tr("Chuyển đổi vai trò trải nghiệm")}</Text>
        </View>
        <Text style={styles.sectionDesc}>{tr("Nhấn nút bên dưới để chuyển sang giao diện Người cao tuổi (Elderly App):")}</Text>
        <TouchableOpacity
          style={styles.switchRoleBtn}
          onPress={() => demoLogin('ELDERLY')}
          activeOpacity={0.8}
        >
          <Feather name="user" size={16} color={colors.textInverse} style={{ marginRight: 6 }} />
          <Text style={styles.switchRoleText}>{tr("Chuyển sang vai trò: Người cao tuổi")}</Text>
        </TouchableOpacity>
      </View>

      }
      {/* Logout */}
      <TouchableOpacity
        style={styles.logoutBtn}
        onPress={() => {
          Alert.alert(tr("Đăng xuất"), tr("Bạn có chắc chắn muốn đăng xuất?"), [
            { text: tr("Hủy"), style: 'cancel' },
            { text: tr("Đăng xuất"), style: 'destructive', onPress: () => logout() },
          ]);
        }}
        activeOpacity={0.8}
      >
        <Feather name="log-out" size={16} color={colors.dangerText} style={{ marginRight: 6 }} />
        <Text style={styles.logoutText}>{tr("Đăng xuất khỏi tài khoản")}</Text>
      </TouchableOpacity>

      {/* Modal Link Elderly */}
      <Modal visible={modalVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeaderRow}>
              <Text style={styles.modalTitle}>{tr("Liên kết người cao tuổi mới")}</Text>
              <TouchableOpacity onPress={() => setModalVisible(false)} activeOpacity={0.7}>
                <Feather name="x" size={20} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <Text style={styles.modalLabel}>{tr("Tên đăng nhập của cụ *")}</Text>
            <View style={styles.modalInputWrap}>
              <Feather name="at-sign" size={16} color={colors.textSecondary} style={{ marginRight: 8 }} />
              <TextInput
                style={styles.modalInput}
                placeholder={tr("Ví dụ: ong_ba hoặc Huyn")}
                value={elderlyUsername}
                onChangeText={setElderlyUsername}
                autoCapitalize="none"
                placeholderTextColor={colors.textMuted}
              />
            </View>

            <Text style={styles.modalLabel}>{tr("Mối quan hệ *")}</Text>
            <View style={styles.modalInputWrap}>
              <Feather name="heart" size={16} color={colors.textSecondary} style={{ marginRight: 8 }} />
              <TextInput
                style={styles.modalInput}
                placeholder={tr("Ví dụ: Bố, Mẹ, Ông, Bà...")}
                value={relationship}
                onChangeText={setRelationship}
                placeholderTextColor={colors.textMuted}
              />
            </View>

            <View style={styles.modalBtnRow}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setModalVisible(false)}
                disabled={linking}
              >
                <Text style={styles.cancelBtnText}>{tr("Hủy")}</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.saveBtn}
                onPress={handleLink}
                disabled={linking}
              >
                {linking ? (
                  <ActivityIndicator color={colors.textInverse} size="small" />
                ) : (
                  <Text style={styles.saveBtnText}>{tr("Tạo kết nối")}</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
};

const buildStyles = (colors: typeof baseColors) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  contentContainer: {
    padding: 16,
  },
  profileCard: {
    backgroundColor: colors.surface,
    padding: 20,
    borderRadius: 22,
    alignItems: 'center',
    marginBottom: 16,
    borderWidth: 1,
    borderColor: colors.borderLight,
    ...shadows.subtle,
  },
  avatarCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
    borderWidth: 2,
    borderColor: colors.primary,
    overflow: 'hidden',
  },
  accountAvatar: {width: '100%', height: '100%'},
  userName: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  userUsername: {
    fontSize: 13,
    color: colors.textSecondary,
    marginTop: 2,
    marginBottom: 8,
  },
  roleBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primaryLight,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
  },
  roleBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.primary,
  },
  sectionCard: {
    backgroundColor: colors.surface,
    borderRadius: 20,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: colors.borderLight,
    ...shadows.subtle,
  },
  sectionHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  sectionDesc: {
    fontSize: 12.5,
    color: colors.textSecondary,
    marginVertical: 8,

  },
  addBtn: {
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 12,
  },
  addBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textInverse,
  },
  emptyBox: {
    paddingVertical: 20,
    alignItems: 'center',
  },
  emptyText: {
    color: colors.textSecondary,
    fontSize: 13,
  },
  memberCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceWarm,
    padding: 14,
    borderRadius: 16,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  memberAvatar: {
    width: 44,
    minHeight: 56,
    borderRadius: 22,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  memberInfo: {
    flex: 1,
  },
  memberName: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  memberSub: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
    marginBottom: 4,
  },
  connectedTag: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.success,
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  connectedText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.successText,
  },
  switchRoleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    borderRadius: 14,
    paddingVertical: 12,
    marginTop: 6,
  },
  switchRoleText: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.textInverse,
  },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.danger,
    borderRadius: 16,
    paddingVertical: 14,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
    marginBottom: 30,
  },
  logoutText: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.dangerText,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(38, 51, 45, 0.6)',
    justifyContent: 'center',
    padding: 20,
  },
  modalContent: {
    backgroundColor: colors.surface,
    borderRadius: 24,
    padding: 20,
    ...shadows.elevated,
  },
  modalHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  modalLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
    marginTop: 10,
    marginBottom: 6,
  },
  modalInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceWarm,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
  },
  modalInput: {
    flex: 1,
    paddingVertical: 11,
    color: colors.textPrimary,
    fontSize: 14,
  },
  modalBtnRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 22,
  },
  cancelBtn: {
    flex: 1,
    backgroundColor: colors.surfaceWarm,
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: 'center',
  },
  cancelBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  saveBtn: {
    flex: 1,
    backgroundColor: colors.primary,
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: 'center',
  },
  saveBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.textInverse,
  },
});
