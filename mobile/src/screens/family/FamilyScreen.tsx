import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  Switch,
  TouchableOpacity,
  Alert,
  RefreshControl,
  Modal,
} from 'react-native';
import {
  Users,
  UserPlus,
  Plus,
  Edit2,
  Bell,
  BellOff,
  Check,
  Trash2,
  LogOut,
  Phone,
  HeartHandshake,
  Shield,
  Heart,
  Baby,
  User,
  KeyRound,
  X,
} from 'lucide-react-native';
import { usePatientManagement } from '../../hooks/usePatientManagement';
import { useAuthStore } from '../../store/useAuthStore';
import { usePatientStore } from '../../store/usePatientStore';
import { Card } from '../../components/common/Card';
import { PatientAvatar } from '../../components/common/PatientAvatar';
import { AppButton } from '../../components/common/AppButton';
import { AppInput } from '../../components/common/AppInput';
import { PatientFormModal } from '../../components/patient/PatientFormModal';
import { InviteCaretakerModal } from '../../components/patient/InviteCaretakerModal';
import { EditProfileModal } from '../../components/patient/EditProfileModal';
import { InvitationService } from '../../services/api/invitationService';
import { Patient, PatientRelation } from '../../types/patient';
import { colors } from '../../theme/colors';
import { spacing, borderRadius } from '../../theme/spacing';

export function FamilyScreen() {
  const {
    patients,
    selectedPatientId,
    caretakers,
    selectPatient,
    createPatient,
    updatePatient,
    toggleDeviceAlarm,
    inviteCaretaker,
    revokeCaretaker,
  } = usePatientManagement();

  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const updateProfile = useAuthStore((s) => s.updateProfile);
  const fetchLivePatients = usePatientStore((s) => s.fetchLivePatients);
  const fetchLiveCaretakers = usePatientStore((s) => s.fetchLiveCaretakers);

  const [refreshing, setRefreshing] = useState(false);

  // Modal States
  const [isPatientModalVisible, setIsPatientModalVisible] = useState(false);
  const [editingPatient, setEditingPatient] = useState<Patient | null>(null);

  const [isInviteModalVisible, setIsInviteModalVisible] = useState(false);
  const [invitingForPatient, setInvitingForPatient] = useState<Patient | null>(null);

  const [isEditProfileModalVisible, setIsEditProfileModalVisible] = useState(false);

  const [isJoinCodeModalVisible, setIsJoinCodeModalVisible] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [joinCodeError, setJoinCodeError] = useState('');
  const [isJoiningWithCode, setIsJoiningWithCode] = useState(false);

  const handleJoinCodeChange = (text: string) => {
    let clean = text.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (clean.length > 8 && clean.startsWith('CT')) {
      clean = clean.slice(2);
    }
    if (clean.length > 8) {
      clean = clean.slice(0, 8);
    }
    if (clean.length > 4) {
      setJoinCode(`CT-${clean.slice(0, 4)}-${clean.slice(4)}`);
    } else if (clean.length > 0) {
      setJoinCode(`CT-${clean}`);
    } else {
      setJoinCode('');
    }
    if (joinCodeError) setJoinCodeError('');
  };

  const handleJoinWithCode = async () => {
    const raw = joinCode.replace(/[^A-Z0-9]/g, '');
    if (raw.length < 8) {
      setJoinCodeError('Enter a valid 8-character code (e.g. CT-8K4P-92MX)');
      return;
    }
    setIsJoiningWithCode(true);
    setJoinCodeError('');
    try {
      const res = await InvitationService.acceptInvitationByCode(joinCode);
      await fetchLivePatients();
      setIsJoinCodeModalVisible(false);
      setJoinCode('');
      Alert.alert(
        'Joined Successfully',
        `You are now connected to ${res.patient?.name || 'this family member'}'s medicine schedule.`
      );
    } catch (err: any) {
      setJoinCodeError(
        err?.response?.data?.error?.message ||
          err?.message ||
          'Invalid or expired invitation code'
      );
    } finally {
      setIsJoiningWithCode(false);
    }
  };

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchLivePatients();
    if (selectedPatientId) {
      await fetchLiveCaretakers(selectedPatientId);
    }
    setRefreshing(false);
  }, [selectedPatientId, fetchLivePatients, fetchLiveCaretakers]);

  const handleOpenAddPatient = () => {
    setEditingPatient(null);
    setIsPatientModalVisible(true);
  };

  const handleOpenEditPatient = (patient: Patient) => {
    setEditingPatient(patient);
    setIsPatientModalVisible(true);
  };

  const handleOpenInviteCaretaker = (patient: Patient) => {
    setInvitingForPatient(patient);
    setIsInviteModalVisible(true);
  };

  const handleConfirmRevoke = (patientId: string, caretakerId: string, name: string) => {
    Alert.alert(
      'Revoke Caretaker Access',
      `Are you sure you want to remove caretaking access for ${name}? They will no longer be able to view or manage medicine reminders for this family member.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Revoke Access',
          style: 'destructive',
          onPress: () => revokeCaretaker(patientId, caretakerId),
        },
      ]
    );
  };

  const getRelationIcon = (relation: PatientRelation) => {
    switch (relation) {
      case 'mother':
        return HeartHandshake;
      case 'father':
        return Shield;
      case 'spouse':
        return Heart;
      case 'child':
        return Baby;
      case 'self':
        return User;
      default:
        return Users;
    }
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          colors={[colors.primary]}
        />
      }
    >
      {/* User Account Bar */}
      <Card style={styles.userCard}>
        <View style={styles.userRow}>
          <View style={styles.userAvatar}>
            <Text style={styles.userInitial}>
              {user?.name?.charAt(0) || 'U'}
            </Text>
          </View>
          <View style={styles.userInfo}>
            <View style={styles.userNameRow}>
              <Text style={styles.userName}>{user?.name || 'Set Your Name'}</Text>
              <TouchableOpacity
                onPress={() => setIsEditProfileModalVisible(true)}
                activeOpacity={0.7}
                style={styles.editProfilePill}
              >
                <Edit2 size={12} color={colors.primary} />
                <Text style={styles.editProfileText}>Edit</Text>
              </TouchableOpacity>
            </View>
            <View style={styles.phoneRow}>
              <Phone size={12} color={colors.textSecondary} strokeWidth={2} />
              <Text style={styles.userPhone}>
                {user?.phone || ''}
              </Text>
            </View>
          </View>
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={logout}
            style={styles.logoutBtn}
          >
            <LogOut size={14} color={colors.primaryDark} strokeWidth={2} style={styles.logoutIcon} />
            <Text style={styles.logoutText}>Log Out</Text>
          </TouchableOpacity>
        </View>
      </Card>

      {/* Responsive Section Header */}
      <View style={styles.header}>
        <View style={styles.headerTextContainer}>
          <Text style={styles.headerSub}>MANAGED PROFILES</Text>
          <Text style={styles.title}>Family Members & Care</Text>
        </View>
        <View style={styles.headerActions}>
          <TouchableOpacity
            style={styles.joinCodeBtn}
            activeOpacity={0.8}
            onPress={() => {
              setJoinCode('');
              setJoinCodeError('');
              setIsJoinCodeModalVisible(true);
            }}
          >
            <KeyRound size={14} color={colors.primary} strokeWidth={2.3} />
            <Text style={styles.joinCodeBtnText}>Join</Text>
          </TouchableOpacity>
          <AppButton
            title="Add Member"
            icon={<Plus size={16} color="#FFFFFF" strokeWidth={2.5} />}
            size="sm"
            fullWidth={false}
            onPress={handleOpenAddPatient}
            style={styles.addBtn}
          />
        </View>
      </View>

      {/* Patient Profiles List */}
      {patients.map((patient) => {
        const isSelected = patient.id === selectedPatientId;
        const patientCaretakers = caretakers[patient.id] || [];
        const RelationIcon = getRelationIcon(patient.relation);
        const currentYear = new Date().getFullYear();
        const calculatedAge = patient.birthYear
          ? currentYear - patient.birthYear
          : null;

        return (
          <Card
            key={patient.id}
            style={[
              styles.patientCard,
              isSelected && styles.patientCardSelected,
            ]}
          >
            {/* Patient Header Row */}
            <View style={styles.patientTop}>
              <PatientAvatar
                name={patient.name}
                color={patient.colour}
                size={50}
                isSelected={isSelected}
              />
              <View style={styles.patientDetails}>
                <Text style={styles.patientName} numberOfLines={1}>
                  {patient.name}
                </Text>
                <View style={styles.badgeRow}>
                  <View style={styles.relationBadge}>
                    <RelationIcon
                      size={12}
                      color={colors.primaryDark}
                      strokeWidth={2}
                      style={styles.relationIcon}
                    />
                    <Text style={styles.relationText}>
                      {patient.relation.toUpperCase()}
                    </Text>
                  </View>
                  {calculatedAge && (
                    <Text style={styles.ageBadge}>{calculatedAge} yrs</Text>
                  )}
                </View>
              </View>

              <View style={styles.patientActionBtns}>
                <TouchableOpacity
                  activeOpacity={0.7}
                  onPress={() => handleOpenEditPatient(patient)}
                  style={styles.iconBtn}
                >
                  <Edit2 size={16} color={colors.textSecondary} strokeWidth={2} />
                </TouchableOpacity>

                <TouchableOpacity
                  activeOpacity={0.7}
                  onPress={() => selectPatient(patient.id)}
                  style={[
                    styles.selectBtn,
                    isSelected && styles.selectBtnActive,
                  ]}
                >
                  {isSelected ? (
                    <>
                      <Check size={14} color="#FFFFFF" strokeWidth={3} />
                      <Text style={styles.selectBtnTextActive}>Active</Text>
                    </>
                  ) : (
                    <Text style={styles.selectBtnText}>Select</Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>

            {/* Device-Specific Alarm Toggle (Strictly independent per patient) */}
            <View style={styles.alarmToggleRow}>
              <View style={styles.alarmIconWrapper}>
                {patient.alarmsEnabledOnThisDevice ? (
                  <Bell size={18} color={colors.primary} strokeWidth={2.2} />
                ) : (
                  <BellOff size={18} color={colors.textMuted} strokeWidth={2} />
                )}
              </View>
              <View style={styles.alarmInfo}>
                <Text style={styles.alarmLabel}>
                  Ring Alarms on this Phone
                </Text>
                <Text style={styles.alarmSub}>
                  {patient.alarmsEnabledOnThisDevice
                    ? 'Active — This phone sounds loud alarms for doses'
                    : 'Muted on this device only'}
                </Text>
              </View>
              <Switch
                value={patient.alarmsEnabledOnThisDevice}
                onValueChange={() => {
                  toggleDeviceAlarm(patient.id);
                }}
                trackColor={{ false: colors.cardBorder, true: colors.primary }}
                thumbColor="#FFFFFF"
              />
            </View>

            {/* Caretakers Section */}
            <View style={styles.caretakerSection}>
              <View style={styles.caretakerHeader}>
                <Text style={styles.caretakerTitle}>
                  CARETAKERS ({patientCaretakers.length})
                </Text>
                <TouchableOpacity
                  activeOpacity={0.75}
                  onPress={() => handleOpenInviteCaretaker(patient)}
                  style={styles.inviteBtn}
                >
                  <UserPlus size={16} color={colors.primary} strokeWidth={2.4} />
                  <Text style={styles.inviteLink}>Invite Caretaker</Text>
                </TouchableOpacity>
              </View>

              {patientCaretakers.length === 0 ? (
                <Text style={styles.emptyCaretakerText}>
                  No other caretakers added.
                </Text>
              ) : (
                patientCaretakers.map((c) => (
                  <View key={c.id} style={styles.caretakerRow}>
                    <View style={styles.caretakerInfo}>
                      <Text style={styles.caretakerName}>{c.name}</Text>
                      <Text style={styles.caretakerMeta}>
                        {c.relation} • {c.phone}
                      </Text>
                    </View>
                    <View style={styles.caretakerRight}>
                      <View
                        style={[
                          styles.statusPill,
                          c.status === 'active'
                            ? styles.statusPillActive
                            : styles.statusPillPending,
                        ]}
                      >
                        <Text
                          style={[
                            styles.statusPillText,
                            c.status === 'active'
                              ? styles.statusPillTextActive
                              : styles.statusPillTextPending,
                          ]}
                        >
                          {c.status === 'active' ? 'Active' : 'Pending Invite'}
                        </Text>
                      </View>

                      {/* Do not allow revoking self/primary creator */}
                      {c.relation !== 'Self' && c.relation !== 'Creator' && (
                        <TouchableOpacity
                          activeOpacity={0.7}
                          onPress={() =>
                            handleConfirmRevoke(patient.id, c.id, c.name)
                          }
                          style={styles.revokeBtn}
                        >
                          <Trash2 size={14} color={colors.statusMissed} strokeWidth={2} />
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                ))
              )}
            </View>
          </Card>
        );
      })}

      {/* Patient Add/Edit Modal */}
      <PatientFormModal
        visible={isPatientModalVisible}
        editingPatient={editingPatient}
        onClose={() => setIsPatientModalVisible(false)}
        onSave={async (data) => {
          if (editingPatient) {
            return updatePatient(editingPatient.id, data);
          } else {
            const created = await createPatient(data);
            return !!created;
          }
        }}
      />

      {/* Caretaker Invite Modal */}
      <InviteCaretakerModal
        visible={isInviteModalVisible}
        patientId={invitingForPatient?.id}
        patientName={invitingForPatient?.name || 'Family Member'}
        onClose={() => setIsInviteModalVisible(false)}
        onInvite={async (data) => {
          if (!invitingForPatient) return false;
          return inviteCaretaker(invitingForPatient.id, data);
        }}
      />

      {/* Edit Caretaker Profile Modal */}
      <EditProfileModal
        visible={isEditProfileModalVisible}
        initialName={user?.name || ''}
        onClose={() => setIsEditProfileModalVisible(false)}
        onSave={async (newName) => {
          const ok = await updateProfile(newName);
          if (ok && selectedPatientId) {
            await fetchLiveCaretakers(selectedPatientId);
          }
          return ok;
        }}
      />

      {/* Join with Invitation Code Modal */}
      <Modal
        visible={isJoinCodeModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setIsJoinCodeModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Join with Invitation Code</Text>
              <TouchableOpacity
                onPress={() => setIsJoinCodeModalVisible(false)}
                style={styles.modalCloseBtn}
              >
                <X size={20} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>
            <Text style={styles.modalSub}>
              Enter the 8-character code shared by your caretaker or family member.
            </Text>
            <AppInput
              label="Invitation Code"
              placeholder="CT-XXXX-XXXX"
              value={joinCode}
              onChangeText={handleJoinCodeChange}
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={14}
              error={joinCodeError}
            />
            <AppButton
              title={isJoiningWithCode ? 'Joining...' : 'Join Profile'}
              onPress={handleJoinWithCode}
              disabled={isJoiningWithCode}
              size="lg"
            />
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    padding: spacing.lg,
    paddingBottom: 60,
  },
  userCard: {
    marginBottom: spacing.lg,
    backgroundColor: colors.primaryLight,
    borderColor: colors.primaryBorder,
    padding: spacing.md,
  },
  userRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  userAvatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
  },
  userInitial: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '800',
  },
  userInfo: {
    flex: 1,
  },
  userName: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  userNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  editProfilePill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: borderRadius.full,
    gap: 3,
  },
  editProfileText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primary,
  },
  phoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  userPhone: {
    fontSize: 12,
    color: colors.textSecondary,
    fontWeight: '500',
  },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: borderRadius.sm,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.primaryBorder,
  },
  logoutIcon: {
    marginRight: 4,
  },
  logoutText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primaryDark,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
    gap: spacing.sm,
  },
  headerTextContainer: {
    flex: 1,
    marginRight: spacing.xs,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  joinCodeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: borderRadius.md,
    backgroundColor: colors.primaryLight,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
  },
  joinCodeBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.primary,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  modalCard: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.xl,
    padding: spacing.xl,
    borderWidth: 1,
    borderColor: colors.cardBorder,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.xs,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  modalCloseBtn: {
    padding: 4,
  },
  modalSub: {
    fontSize: 13,
    color: colors.textSecondary,
    marginBottom: spacing.md,
    lineHeight: 18,
  },
  headerSub: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primary,
    letterSpacing: 0.5,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.textPrimary,
    letterSpacing: -0.3,
  },
  addBtn: {
    alignSelf: 'center',
  },
  patientCard: {
    marginBottom: spacing.md,
    padding: spacing.md,
  },
  patientCardSelected: {
    borderColor: colors.primary,
    borderWidth: 1.5,
  },
  patientTop: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  patientDetails: {
    flex: 1,
    marginLeft: spacing.md,
    marginRight: spacing.xs,
  },
  patientName: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  relationBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primaryLight,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  relationIcon: {
    marginRight: 4,
  },
  relationText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.primaryDark,
  },
  ageBadge: {
    fontSize: 11,
    color: colors.textMuted,
    fontWeight: '500',
  },
  patientActionBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  iconBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: borderRadius.sm,
    backgroundColor: colors.background,
    gap: 4,
  },
  selectBtnActive: {
    backgroundColor: colors.primary,
  },
  selectBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  selectBtnTextActive: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  alarmToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.background,
    padding: spacing.md,
    borderRadius: borderRadius.md,
    marginBottom: spacing.md,
  },
  alarmIconWrapper: {
    marginRight: spacing.sm,
  },
  alarmInfo: {
    flex: 1,
    marginRight: spacing.sm,
  },
  alarmLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  alarmSub: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 2,
    lineHeight: 15,
  },
  caretakerSection: {
    borderTopWidth: 1,
    borderTopColor: colors.divider,
    paddingTop: spacing.sm,
  },
  caretakerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xs + 2,
  },
  caretakerTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.textMuted,
    letterSpacing: 0.5,
  },
inviteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 2,
  },
  inviteLink: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  emptyCaretakerText: {
    fontSize: 12,
    color: colors.textMuted,
    fontStyle: 'italic',
    paddingVertical: 4,
  },
  caretakerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors.divider,
  },
  caretakerInfo: {
    flex: 1,
    marginRight: spacing.sm,
  },
  caretakerName: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  caretakerMeta: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 1,
  },
  caretakerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  statusPill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  statusPillActive: {
    backgroundColor: colors.statusTakenBg,
  },
  statusPillPending: {
    backgroundColor: colors.statusDueBg,
  },
  statusPillText: {
    fontSize: 10,
    fontWeight: '700',
  },
  statusPillTextActive: {
    color: colors.statusTaken,
  },
  statusPillTextPending: {
    color: '#A16207',
  },
  revokeBtn: {
    padding: 6,
    backgroundColor: '#FEE2E2',
    borderRadius: borderRadius.sm,
  },
});
