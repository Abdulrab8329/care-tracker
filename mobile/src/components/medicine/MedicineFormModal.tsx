import React, { useState, useEffect, useRef } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Platform,
  Alert,
  Image,
  ActivityIndicator,
  PermissionsAndroid,
} from 'react-native';
import {
  X,
  Pill,
  Clock,
  Plus,
  Trash2,
  AlertCircle,
  Check,
  Camera,
  Image as ImageIcon,
} from 'lucide-react-native';
import {
  launchCamera,
  launchImageLibrary,
} from 'react-native-image-picker';
import {
  Medicine,
  MedicineFormData,
  MedicineType,
  FoodInstruction,
  RecurrenceType,
} from '../../types/medicine';
import { Patient } from '../../types/patient';
import { AppButton } from '../common/AppButton';
import { KeyboardAwareModalSheet } from '../common/KeyboardAwareModalSheet';
import { MedicineService } from '../../services/api/medicineService';
import { NativeAlarmService } from '../../services/notifications/nativeAlarmService';
import { usePatientStore } from '../../store/usePatientStore';
import { colors } from '../../theme/colors';
import { spacing, borderRadius } from '../../theme/spacing';

interface MedicineFormModalProps {
  visible: boolean;
  onClose: () => void;
  onSave: (data: MedicineFormData) => Promise<boolean | any>;
  patient: Patient;
  initialMedicine?: Medicine | null;
}

const MEDICINE_TYPES: { type: MedicineType; label: string }[] = [
  { type: 'tablet', label: 'Tablet' },
  { type: 'capsule', label: 'Capsule' },
  { type: 'syrup', label: 'Syrup' },
  { type: 'drops', label: 'Drops' },
  { type: 'injection', label: 'Injection' },
  { type: 'inhaler', label: 'Inhaler' },
  { type: 'other', label: 'Other' },
];

const STRENGTH_PRESETS_BY_TYPE: Record<MedicineType, string[]> = {
  tablet: ['250 mg', '500 mg', '650 mg', '1 gm', '5 mg', '10 mg'],
  capsule: ['250 mg', '500 mg', '400 mg', '20 mg', '40 mg'],
  syrup: ['5 ml', '10 ml', '15 ml', '2.5 ml'],
  drops: ['1 drop', '2 drops', '3 drops', '5 drops'],
  injection: ['1 ml', '2 ml', '5 ml', '10 IU', '20 IU'],
  inhaler: ['1 puff', '2 puffs', '100 mcg', '200 mcg'],
  other: ['1 sachet', '1 patch', '1 scoop', 'Apply thin layer'],
};

const FOOD_INSTRUCTIONS: { value: FoodInstruction; label: string }[] = [
  { value: 'none', label: 'No food restriction' },
  { value: 'after', label: 'After Food' },
  { value: 'before', label: 'Before Food' },
  { value: 'with', label: 'With Food' },
];

const WEEKDAY_NAMES = [
  { day: 1, label: 'Mon' },
  { day: 2, label: 'Tue' },
  { day: 3, label: 'Wed' },
  { day: 4, label: 'Thu' },
  { day: 5, label: 'Fri' },
  { day: 6, label: 'Sat' },
  { day: 0, label: 'Sun' },
];

const TIMING_PRESETS = [
  {
    label: '1x Daily',
    timings: [{ time: '08:00', dosageQuantity: '1 dose', label: 'Morning' }],
  },
  {
    label: '2x Daily',
    timings: [
      { time: '08:00', dosageQuantity: '1 dose', label: 'Morning' },
      { time: '20:00', dosageQuantity: '1 dose', label: 'Night' },
    ],
  },
  {
    label: '3x Daily',
    timings: [
      { time: '08:00', dosageQuantity: '1 dose', label: 'Morning' },
      { time: '13:00', dosageQuantity: '1 dose', label: 'Afternoon' },
      { time: '20:00', dosageQuantity: '1 dose', label: 'Night' },
    ],
  },
];

export function MedicineFormModal({
  visible,
  onClose,
  onSave,
  patient,
  initialMedicine,
}: MedicineFormModalProps) {
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const isEditing = Boolean(initialMedicine);

  const [name, setName] = useState('');
  const [type, setType] = useState<MedicineType>('tablet');
  const [strengthText, setStrengthText] = useState('');
  const [foodInstruction, setFoodInstruction] = useState<FoodInstruction>('after');
  const [recurrenceType, setRecurrenceType] = useState<RecurrenceType>('daily');
  const [intervalDays, setIntervalDays] = useState(2);
  const [selectedWeekdays, setSelectedWeekdays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [timings, setTimings] = useState<
    { id?: string; time: string; dosageQuantity: string; label?: string }[]
  >([{ time: '08:00', dosageQuantity: '1 tablet', label: 'Morning' }]);
  const [prescribedBy, setPrescribedBy] = useState('');
  const [clinicName, setClinicName] = useState('');
  const [notes, setNotes] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [uploadStatusText, setUploadStatusText] = useState<string | null>(null);

  // Photo upload state
  const [selectedImage, setSelectedImage] = useState<{
    uri: string;
    type: string;
    fileName: string;
  } | null>(null);
  const [existingImageUrl, setExistingImageUrl] = useState<string | null>(null);
  const [removeExistingImage, setRemoveExistingImage] = useState(false);

  // Prepopulate when opening in edit mode
  useEffect(() => {
    if (initialMedicine) {
      setName(initialMedicine.name);
      setType(initialMedicine.type);
      setStrengthText(initialMedicine.strengthText || '');
      setFoodInstruction(initialMedicine.foodInstruction || 'none');
      setPrescribedBy(initialMedicine.prescribedBy || '');
      setClinicName(initialMedicine.clinicName || '');
      setNotes(initialMedicine.notes || '');
      setExistingImageUrl(initialMedicine.imageUrl || null);
      setSelectedImage(null);
      setRemoveExistingImage(false);

      const sch = initialMedicine.schedules[0];
      if (sch) {
        setRecurrenceType(sch.recurrenceType);
        setIntervalDays(sch.intervalDays || 2);
        setSelectedWeekdays(sch.selectedWeekdays || [1, 2, 3, 4, 5]);
      }

      const allTimings = initialMedicine.schedules.flatMap<{
        id?: string;
        time: string;
        dosageQuantity: string;
        label?: string;
      }>((s) =>
        s.timings && s.timings.length > 0
          ? s.timings.map((t) => ({
              id: t.id,
              time: t.time,
              dosageQuantity: t.dosageQuantity || '1 dose',
              label: t.label,
            }))
          : (s.timesOfDay || []).map((time, idx) => ({
              time,
              dosageQuantity: '1 dose',
              label: idx === 0 ? 'Morning' : 'Night',
            }))
      );
      if (allTimings.length > 0) {
        setTimings(allTimings);
      }
    } else {
      // Default reset
      setName('');
      setType('tablet');
      setStrengthText('');
      setFoodInstruction('after');
      setRecurrenceType('daily');
      setIntervalDays(2);
      setSelectedWeekdays([1, 2, 3, 4, 5]);
      setTimings([{ time: '08:00', dosageQuantity: '1 tablet', label: 'Morning' }]);
      setPrescribedBy('');
      setClinicName('');
      setNotes('');
      setExistingImageUrl(null);
      setSelectedImage(null);
      setRemoveExistingImage(false);
    }
    setError(null);
    setUploadStatusText(null);
  }, [initialMedicine, visible]);

  const requestCameraPermission = async (): Promise<boolean> => {
    if (Platform.OS !== 'android') return true;
    try {
      const isAlreadyGranted = await PermissionsAndroid.check(
        PermissionsAndroid.PERMISSIONS.CAMERA
      );
      if (isAlreadyGranted) return true;

      const granted = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.CAMERA,
        {
          title: 'Camera Permission',
          message:
            'CareTracker needs camera access to take a photo of your medicine for visual identification.',
          buttonPositive: 'Allow',
          buttonNegative: 'Cancel',
        }
      );
      return granted === PermissionsAndroid.RESULTS.GRANTED;
    } catch (err) {
      console.warn('Camera permission request error:', err);
      return false;
    }
  };

  const handleLaunchCamera = async () => {
    const hasPermission = await requestCameraPermission();
    if (!hasPermission) {
      Alert.alert(
        'Camera Permission',
        'Camera permission was not granted. If you just installed the app update, please rebuild the app (npm run android) so Android recognizes the new camera permission.'
      );
      return;
    }

    try {
      const result = await launchCamera({
        mediaType: 'photo',
        cameraType: 'back',
        maxWidth: 1200,
        maxHeight: 1200,
        quality: 0.8,
        saveToPhotos: false,
      });

      if (result.didCancel) return;
      if (result.errorCode) {
        Alert.alert('Camera Error', result.errorMessage || 'Unable to open camera');
        return;
      }

      if (result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        if (asset.uri) {
          setSelectedImage({
            uri: asset.uri,
            type: asset.type || 'image/jpeg',
            fileName: asset.fileName || `medicine_${Date.now()}.jpg`,
          });
          setRemoveExistingImage(false);
        }
      }
    } catch (err: any) {
      const msg = err?.message || String(err);
      if (msg.includes('of null') || msg.includes('undefined')) {
        Alert.alert(
          'Rebuild Required',
          'The newly installed camera library requires an Android rebuild to link native modules. Please run "npm run android" in your terminal.'
        );
      } else {
        Alert.alert('Camera Error', msg);
      }
    }
  };

  const handleLaunchGallery = async () => {
    try {
      const result = await launchImageLibrary({
        mediaType: 'photo',
        selectionLimit: 1,
        maxWidth: 1200,
        maxHeight: 1200,
        quality: 0.8,
      });

      if (result.didCancel) return;
      if (result.errorCode) {
        Alert.alert('Gallery Error', result.errorMessage || 'Unable to open gallery');
        return;
      }

      if (result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        if (asset.uri) {
          setSelectedImage({
            uri: asset.uri,
            type: asset.type || 'image/jpeg',
            fileName: asset.fileName || `medicine_${Date.now()}.jpg`,
          });
          setRemoveExistingImage(false);
        }
      }
    } catch (err: any) {
      const msg = err?.message || String(err);
      if (msg.includes('of null') || msg.includes('undefined')) {
        Alert.alert(
          'Rebuild Required',
          'The newly installed image picker library requires an Android rebuild to link native modules. Please run "npm run android" in your terminal.'
        );
      } else {
        Alert.alert('Gallery Error', msg);
      }
    }
  };

  const handleRemovePhoto = () => {
    setSelectedImage(null);
    if (existingImageUrl) {
      setRemoveExistingImage(true);
      setExistingImageUrl(null);
    }
  };

  const handleToggleWeekday = (day: number) => {
    setSelectedWeekdays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
  };

  const handleAddTiming = () => {
    const nextSlot =
      timings.length === 1
        ? { time: '20:00', dosageQuantity: '1 ' + type, label: 'Night' }
        : timings.length === 2
        ? { time: '13:00', dosageQuantity: '1 ' + type, label: 'Afternoon' }
        : { time: '17:00', dosageQuantity: '1 ' + type, label: 'Evening' };

    setTimings((prev) => [...prev, nextSlot]);
  };

  const handleRemoveTiming = (index: number) => {
    if (timings.length <= 1) return;
    setTimings((prev) => prev.filter((_, i) => i !== index));
  };

  const handleTimingChange = (
    index: number,
    field: 'time' | 'dosageQuantity' | 'label',
    value: string
  ) => {
    setTimings((prev) =>
      prev.map((t, i) => (i === index ? { ...t, [field]: value } : t))
    );
  };

  const handleApplyPreset = (presetTimings: typeof timings) => {
    setTimings(
      presetTimings.map((t) => ({
        ...t,
        dosageQuantity: t.dosageQuantity.replace('dose', type),
      }))
    );
  };

  const handleSubmit = async () => {
    if (!name.trim() || name.trim().length < 2) {
      setError('Please enter a valid medicine name (min 2 characters)');
      return;
    }
    if (!strengthText.trim()) {
      setError('Please specify strength or dose amount (e.g. 500 mg, 1 tablet)');
      return;
    }
    if (timings.length === 0) {
      setError('Please add at least one dose timing');
      return;
    }
    if (recurrenceType === 'specific_weekdays' && selectedWeekdays.length === 0) {
      setError('Please select at least one weekday for this schedule');
      return;
    }

    setSubmitting(true);
    setUploadStatusText('Saving medicine details...');
    setError(null);

    const formData: MedicineFormData = {
      name: name.trim(),
      type,
      strengthText: strengthText.trim(),
      foodInstruction,
      recurrenceType,
      intervalDays: recurrenceType === 'every_n_days' ? intervalDays : undefined,
      selectedWeekdays:
        recurrenceType === 'specific_weekdays' ? selectedWeekdays : undefined,
      timings,
      prescribedBy: prescribedBy.trim() || undefined,
      clinicName: clinicName.trim() || undefined,
      notes: notes.trim() || undefined,
    };

    try {
      const savedMedicine = await onSave(formData);
      if (!savedMedicine) {
        throw new Error('Failed to save medicine');
      }

      const targetMedicineId =
        typeof savedMedicine === 'object' && savedMedicine?.id
          ? savedMedicine.id
          : initialMedicine?.id;

      // Handle Image Upload if a new local image was selected
      if (targetMedicineId && selectedImage) {
        try {
          setUploadStatusText('Uploading medicine photo to Cloudinary...');
          const uploadParams = await MedicineService.getUploadSignature(targetMedicineId);
          const uploadRes = await MedicineService.uploadToCloudinary(uploadParams, selectedImage);
          setUploadStatusText('Verifying photo with server...');
          const confirmedMed = await MedicineService.confirmImageUpload(
            targetMedicineId,
            uploadRes.public_id
          );
          // Update patient store with verified medicine image
          usePatientStore.getState().updateMedicine(targetMedicineId, confirmedMed);
          usePatientStore.getState().fetchLiveTodayDoses(patient.id);
        } catch (imgErr: any) {
          console.warn('[IMAGE UPLOAD ERROR]', imgErr);
          Alert.alert(
            'Photo Notice',
            'Medicine details were saved successfully, but uploading the photo encountered an issue. You can re-upload the photo by editing this medicine.'
          );
        }
      } else if (targetMedicineId && removeExistingImage && initialMedicine?.imageUrl) {
        // Handle Image Deletion
        try {
          setUploadStatusText('Removing photo...');
          await MedicineService.deleteMedicineImage(targetMedicineId);
          usePatientStore.getState().fetchLiveMedicines(patient.id);
          usePatientStore.getState().fetchLiveTodayDoses(patient.id);
        } catch (delErr: any) {
          console.warn('[IMAGE DELETE ERROR]', delErr);
        }
      }

      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to save medicine');
    } finally {
      setSubmitting(false);
      setUploadStatusText(null);
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
    >
      <KeyboardAwareModalSheet sheetStyle={styles.modalCard}>
          {/* Header */}
          <View style={styles.modalHeader}>
            <View style={styles.headerTitleGroup}>
              <View style={styles.patientBadge}>
                <View
                  style={[
                    styles.patientDot,
                    { backgroundColor: patient.colour || colors.primary },
                  ]}
                />
                <Text style={styles.patientName}>{patient.name}</Text>
              </View>
              <Text style={styles.modalTitle}>
                {isEditing ? 'Edit Medicine Schedule' : 'Add New Medicine'}
              </Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={styles.closeBtn}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <X size={20} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          {/* Form Content */}
          <ScrollView
            ref={scrollRef}
            style={styles.scrollArea}
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {error && (
              <View style={styles.errorBanner}>
                <AlertCircle size={16} color="#DC2626" />
                <Text style={styles.errorText}>{error}</Text>
              </View>
            )}

            {/* SECTION 1: MEDICINE IDENTITY */}
            <View style={styles.section}>
              <Text style={styles.sectionHeading}>MEDICINE DETAILS</Text>

              {/* Medicine Name */}
              <Text style={styles.label}>
                Medicine Name <Text style={styles.required}>*</Text>
              </Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. Metformin, Telmisartan, Atorvastatin"
                placeholderTextColor={colors.textMuted}
                value={name}
                onChangeText={(t) => {
                  setName(t);
                  if (error) setError(null);
                }}
              />

              {/* Form / Type Selector */}
              <Text style={styles.label}>Medicine Type</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipsRow}
              >
                {MEDICINE_TYPES.map((t) => {
                  const isSelected = type === t.type;
                  return (
                    <TouchableOpacity
                      key={t.type}
                      style={[styles.typeChip, isSelected && styles.typeChipSelected]}
                      onPress={() => setType(t.type)}
                      activeOpacity={0.8}
                    >
                      <Pill
                        size={14}
                        color={isSelected ? colors.primaryDark : colors.textSecondary}
                      />
                      <Text
                        style={[
                          styles.typeChipText,
                          isSelected && styles.typeChipTextSelected,
                        ]}
                      >
                        {t.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              {/* Dynamic Strength / Unit Presets + Manual Input */}
              <Text style={styles.label}>
                Strength / Unit <Text style={styles.required}>*</Text>
              </Text>
              <View style={styles.strengthChipsRow}>
                {STRENGTH_PRESETS_BY_TYPE[type].map((preset) => {
                  const isSelected = strengthText.trim().toLowerCase() === preset.toLowerCase();
                  return (
                    <TouchableOpacity
                      key={preset}
                      style={[styles.foodChip, isSelected && styles.foodChipSelected]}
                      onPress={() => {
                        setStrengthText(preset);
                        if (error) setError(null);
                      }}
                      activeOpacity={0.8}
                    >
                      {isSelected && (
                        <Check size={12} color={colors.primary} strokeWidth={2.5} />
                      )}
                      <Text
                        style={[
                          styles.foodChipText,
                          isSelected && styles.foodChipTextSelected,
                        ]}
                      >
                        {preset}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <TextInput
                style={styles.input}
                placeholder={`Or enter custom ${type} strength (e.g. ${STRENGTH_PRESETS_BY_TYPE[type][0]})`}
                placeholderTextColor={colors.textMuted}
                value={strengthText}
                onChangeText={(t) => {
                  setStrengthText(t);
                  if (error) setError(null);
                }}
              />

              {/* Food Instruction */}
              <Text style={styles.label}>Food Instruction</Text>
              <View style={styles.foodRow}>
                {FOOD_INSTRUCTIONS.map((fi) => {
                  const isSelected = foodInstruction === fi.value;
                  return (
                    <TouchableOpacity
                      key={fi.value}
                      style={[styles.foodChip, isSelected && styles.foodChipSelected]}
                      onPress={() => setFoodInstruction(fi.value)}
                      activeOpacity={0.8}
                    >
                      {isSelected && (
                        <Check size={12} color={colors.primary} strokeWidth={2.5} />
                      )}
                      <Text
                        style={[
                          styles.foodChipText,
                          isSelected && styles.foodChipTextSelected,
                        ]}
                      >
                        {fi.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* SECTION 1B: MEDICINE PHOTO (Elder Recognition & Visual Verification) */}
            <View style={styles.section}>
              <Text style={styles.sectionHeading}>MEDICINE PHOTO</Text>
              <Text style={styles.sectionSub}>
                Upload a clear photo so elder family members can recognize this medicine visually on the Today screen.
              </Text>

              {selectedImage || (existingImageUrl && !removeExistingImage) ? (
                <View style={styles.photoPreviewCard}>
                  <Image
                    source={{ uri: selectedImage?.uri || existingImageUrl! }}
                    style={styles.photoPreviewImage}
                    resizeMode="cover"
                  />
                  <View style={styles.photoActionOverlay}>
                    <TouchableOpacity
                      style={styles.photoPillBtn}
                      onPress={handleLaunchCamera}
                      activeOpacity={0.8}
                    >
                      <Camera size={14} color="#FFFFFF" />
                      <Text style={styles.photoPillText}>Camera</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.photoPillBtn}
                      onPress={handleLaunchGallery}
                      activeOpacity={0.8}
                    >
                      <ImageIcon size={14} color="#FFFFFF" />
                      <Text style={styles.photoPillText}>Gallery</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[styles.photoPillBtn, styles.photoPillRemove]}
                      onPress={handleRemovePhoto}
                      activeOpacity={0.8}
                    >
                      <Trash2 size={14} color="#EF4444" />
                      <Text style={[styles.photoPillText, { color: '#EF4444' }]}>
                        Remove
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : (
                <View style={styles.uploadPlaceholderBox}>
                  <View style={styles.uploadPlaceholderCircle}>
                    <Camera size={30} color={colors.primary} />
                  </View>
                  <Text style={styles.uploadTitle}>No Photo Added</Text>
                  <Text style={styles.uploadSub}>
                    Take a photo of the pill, bottle or packaging
                  </Text>
                  <View style={styles.uploadButtonsRow}>
                    <TouchableOpacity
                      style={styles.uploadOptionBtn}
                      onPress={handleLaunchCamera}
                      activeOpacity={0.8}
                    >
                      <Camera size={16} color={colors.primary} />
                      <Text style={styles.uploadOptionBtnText}>Take Photo</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.uploadOptionBtn}
                      onPress={handleLaunchGallery}
                      activeOpacity={0.8}
                    >
                      <ImageIcon size={16} color={colors.primary} />
                      <Text style={styles.uploadOptionBtnText}>Choose from Gallery</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}
            </View>

            {/* SECTION 2: RECURRENCE SCHEDULE */}
            <View style={styles.section}>
              <Text style={styles.sectionHeading}>RECURRENCE SCHEDULE</Text>

              {/* Recurrence Mode Selector */}
              <View style={styles.recurrenceTabs}>
                <TouchableOpacity
                  style={[
                    styles.recurrenceTab,
                    recurrenceType === 'daily' && styles.recurrenceTabActive,
                  ]}
                  onPress={() => setRecurrenceType('daily')}
                >
                  <Text
                    style={[
                      styles.recurrenceTabText,
                      recurrenceType === 'daily' && styles.recurrenceTabTextActive,
                    ]}
                  >
                    Every Day
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.recurrenceTab,
                    recurrenceType === 'specific_weekdays' &&
                      styles.recurrenceTabActive,
                  ]}
                  onPress={() => setRecurrenceType('specific_weekdays')}
                >
                  <Text
                    style={[
                      styles.recurrenceTabText,
                      recurrenceType === 'specific_weekdays' &&
                        styles.recurrenceTabTextActive,
                    ]}
                  >
                    Selected Days
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.recurrenceTab,
                    recurrenceType === 'every_n_days' &&
                      styles.recurrenceTabActive,
                  ]}
                  onPress={() => setRecurrenceType('every_n_days')}
                >
                  <Text
                    style={[
                      styles.recurrenceTabText,
                      recurrenceType === 'every_n_days' &&
                        styles.recurrenceTabTextActive,
                    ]}
                  >
                    Every N Days
                  </Text>
                </TouchableOpacity>
              </View>

              {/* Sub-selector for Selected Weekdays */}
              {recurrenceType === 'specific_weekdays' && (
                <View style={styles.weekdaysContainer}>
                  <Text style={styles.subLabel}>Tap to select days of the week:</Text>
                  <View style={styles.weekdaysRow}>
                    {WEEKDAY_NAMES.map((w) => {
                      const isSelected = selectedWeekdays.includes(w.day);
                      return (
                        <TouchableOpacity
                          key={w.day}
                          style={[
                            styles.weekdayCircle,
                            isSelected && styles.weekdayCircleSelected,
                          ]}
                          onPress={() => handleToggleWeekday(w.day)}
                        >
                          <Text
                            style={[
                              styles.weekdayText,
                              isSelected && styles.weekdayTextSelected,
                            ]}
                          >
                            {w.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              )}

              {/* Sub-selector for Every N Days */}
              {recurrenceType === 'every_n_days' && (
                <View style={styles.intervalBox}>
                  <Text style={styles.subLabel}>Repeat Interval (in days):</Text>
                  <View style={styles.intervalRow}>
                    <TouchableOpacity
                      style={styles.stepperBtn}
                      onPress={() => setIntervalDays((v) => Math.max(2, v - 1))}
                    >
                      <Text style={styles.stepperBtnText}>-</Text>
                    </TouchableOpacity>
                    <View style={styles.intervalDisplay}>
                      <Text style={styles.intervalVal}>Every {intervalDays} Days</Text>
                      <Text style={styles.intervalHint}>
                        {intervalDays === 2
                          ? '(Alternate days)'
                          : `(Takes every ${intervalDays}th day)`}
                      </Text>
                    </View>
                    <TouchableOpacity
                      style={styles.stepperBtn}
                      onPress={() => setIntervalDays((v) => v + 1)}
                    >
                      <Text style={styles.stepperBtnText}>+</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}
            </View>

            {/* SECTION 3: DOSE TIMINGS & INDEPENDENT QUANTITIES */}
            <View style={styles.section}>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionHeading}>
                  DOSE TIMINGS & QUANTITIES
                </Text>
                <TouchableOpacity
                  style={styles.addTimingHeaderBtn}
                  onPress={handleAddTiming}
                >
                  <Plus size={14} color={colors.primary} strokeWidth={2.5} />
                  <Text style={styles.addTimingHeaderText}>Add Dose</Text>
                </TouchableOpacity>
              </View>

              {/* Quick Presets */}
              <View style={styles.presetRow}>
                <Text style={styles.presetLabel}>Presets:</Text>
                {TIMING_PRESETS.map((p) => (
                  <TouchableOpacity
                    key={p.label}
                    style={styles.presetChip}
                    onPress={() => handleApplyPreset(p.timings)}
                  >
                    <Text style={styles.presetChipText}>{p.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              {/* Timings List */}
              {timings.map((t, idx) => (
                <View key={t.id || idx} style={styles.timingCard}>
                  <View style={styles.timingCardHeader}>
                    <View style={styles.timingNumberBadge}>
                      <Clock size={12} color={colors.primary} />
                      <Text style={styles.timingNumberText}>Dose #{idx + 1}</Text>
                    </View>
                    {timings.length > 1 && (
                      <TouchableOpacity
                        onPress={() => handleRemoveTiming(idx)}
                        style={styles.removeTimingBtn}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <Trash2 size={14} color={colors.error || '#EF4444'} />
                      </TouchableOpacity>
                    )}
                  </View>

                  <View style={styles.timingInputsRow}>
                    {/* Time Picker Button (Native Android Alarm Clock Modal) */}
                    <View style={styles.timingInputCol}>
                      <Text style={styles.timingInputLabel}>Alarm Time</Text>
                      <TouchableOpacity
                        style={styles.timePickerBtn}
                        activeOpacity={0.75}
                        onPress={async () => {
                          const picked = await NativeAlarmService.openTimePicker(t.time);
                          if (picked) {
                            handleTimingChange(idx, 'time', picked);
                          }
                        }}
                      >
                        <Clock size={14} color={colors.primary} />
                        <Text style={styles.timePickerBtnText}>
                          {(() => {
                            const [h, m] = (t.time || '08:00').split(':').map((n) => parseInt(n, 10) || 0);
                            const period = h >= 12 ? 'PM' : 'AM';
                            const h12 = h % 12 || 12;
                            return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`;
                          })()}
                        </Text>
                      </TouchableOpacity>
                    </View>

                    {/* Quantity Input (Independent per timing!) */}
                    <View style={styles.timingInputCol}>
                      <Text style={styles.timingInputLabel}>Dose Quantity</Text>
                      <TextInput
                        style={styles.timingInput}
                        value={t.dosageQuantity}
                        onChangeText={(val) =>
                          handleTimingChange(idx, 'dosageQuantity', val)
                        }
                        placeholder="1 tablet"
                        placeholderTextColor={colors.textMuted}
                      />
                    </View>

                    {/* Label (Morning / Afternoon / Night) */}
                    <View style={[styles.timingInputCol, styles.timingInputColSmall]}>
                      <Text style={styles.timingInputLabel}>Slot Label</Text>
                      <TextInput
                        style={styles.timingInput}
                        value={t.label || ''}
                        onChangeText={(val) => handleTimingChange(idx, 'label', val)}
                        placeholder="Morning"
                        placeholderTextColor={colors.textMuted}
                      />
                    </View>
                  </View>
                </View>
              ))}
            </View>

            {/* SECTION 4: DOCTOR & CLINIC NOTES (OPTIONAL) */}
            <View style={styles.section}>
              <Text style={styles.sectionHeading}>
                PRESCRIBED BY & CLINIC (OPTIONAL)
              </Text>

              <Text style={styles.label}>Doctor / Physician Name</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. Dr. V. Ramanathan"
                placeholderTextColor={colors.textMuted}
                value={prescribedBy}
                onChangeText={setPrescribedBy}
                onFocus={() => setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 120)}
              />

              <Text style={styles.label}>Clinic / Hospital Name</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. City Diabetes Care"
                placeholderTextColor={colors.textMuted}
                value={clinicName}
                onChangeText={setClinicName}
                onFocus={() => setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 120)}
              />

              <Text style={styles.label}>Instructions & Notes</Text>
              <TextInput
                style={[styles.input, styles.notesInput]}
                placeholder="e.g. Drink with full glass of water. Do not crush."
                placeholderTextColor={colors.textMuted}
                value={notes}
                onChangeText={setNotes}
                multiline
                numberOfLines={3}
                onFocus={() => setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 120)}
              />
            </View>
          </ScrollView>

          {/* Upload Status Banner */}
          {uploadStatusText && (
            <View style={styles.uploadStatusBanner}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.uploadStatusBannerText}>{uploadStatusText}</Text>
            </View>
          )}

          {/* Footer Actions */}
          <View style={styles.modalFooter}>
            <TouchableOpacity
              style={styles.cancelBtn}
              onPress={onClose}
              disabled={submitting}
            >
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </TouchableOpacity>

            <View style={styles.submitBtnContainer}>
              <AppButton
                title={
                  submitting
                    ? 'Saving...'
                    : isEditing
                    ? 'Save Changes'
                    : 'Add Prescription'
                }
                onPress={handleSubmit}
                loading={submitting}
              />
            </View>
          </View>
      </KeyboardAwareModalSheet>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '92%',
    paddingBottom: Platform.OS === 'ios' ? 24 : 12,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.cardBorder,
  },
  headerTitleGroup: {
    flex: 1,
  },
  patientBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 2,
  },
  patientDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  patientName: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
    textTransform: 'uppercase',
  },
  modalTitle: {
    fontSize: 19,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  closeBtn: {
    padding: 6,
    borderRadius: 20,
    backgroundColor: colors.background,
  },
  scrollArea: {
    maxHeight: 520,
  },
  scrollContent: {
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FEE2E2',
    padding: spacing.sm,
    borderRadius: borderRadius.md,
    marginBottom: spacing.md,
  },
  errorText: {
    flex: 1,
    color: '#991B1B',
    fontSize: 13,
    fontWeight: '600',
  },
  section: {
    marginBottom: spacing.lg,
    paddingBottom: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.cardBorder,
  },
  sectionHeading: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.textSecondary,
    letterSpacing: 0.6,
    marginBottom: spacing.sm,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  addTimingHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primaryLight,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  addTimingHeaderText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
    marginTop: spacing.sm,
    marginBottom: 4,
  },
  subLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
    marginBottom: spacing.xs,
  },
  required: {
    color: colors.error,
  },
  input: {
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    fontSize: 15,
    color: colors.textPrimary,
  },
  notesInput: {
    minHeight: 64,
    textAlignVertical: 'top',
  },
  chipsRow: {
    flexDirection: 'row',
    gap: 6,
    paddingVertical: 4,
  },
  typeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: borderRadius.md,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.cardBorder,
  },
  typeChipSelected: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.primary,
  },
  typeChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  typeChipTextSelected: {
    color: colors.primaryDark,
    fontWeight: '700',
  },
  foodRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
  },
  foodChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: borderRadius.sm,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.cardBorder,
  },
  foodChipSelected: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.primary,
  },
  foodChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  foodChipTextSelected: {
    color: colors.primaryDark,
    fontWeight: '700',
  },
  recurrenceTabs: {
    flexDirection: 'row',
    backgroundColor: colors.background,
    padding: 3,
    borderRadius: borderRadius.md,
    marginBottom: spacing.sm,
  },
  recurrenceTab: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: borderRadius.sm,
  },
  recurrenceTabActive: {
    backgroundColor: colors.surface,
    elevation: 1,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 2,
  },
  recurrenceTabText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  recurrenceTabTextActive: {
    color: colors.primary,
    fontWeight: '800',
  },
  weekdaysContainer: {
    marginTop: spacing.xs,
  },
  weekdaysRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  weekdayCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekdayCircleSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  weekdayText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  weekdayTextSelected: {
    color: '#FFFFFF',
  },
  intervalBox: {
    marginTop: spacing.xs,
  },
  intervalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginTop: 4,
  },
  stepperBtn: {
    width: 40,
    height: 40,
    borderRadius: borderRadius.md,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperBtnText: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.primary,
  },
  intervalDisplay: {
    flex: 1,
    alignItems: 'center',
  },
  intervalVal: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  intervalHint: {
    fontSize: 11,
    color: colors.textSecondary,
  },
  presetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: spacing.sm,
  },
  presetLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textMuted,
  },
  presetChip: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: borderRadius.sm,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.cardBorder,
  },
  presetChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primary,
  },
  timingCard: {
    backgroundColor: colors.background,
    borderRadius: borderRadius.md,
    padding: spacing.sm,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.cardBorder,
  },
  timingCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  timingNumberBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  timingNumberText: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.primary,
    textTransform: 'uppercase',
  },
  removeTimingBtn: {
    padding: 2,
  },
  timingInputsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  timingInputCol: {
    flex: 1,
  },
  timingInputColSmall: {
    flex: 0.9,
  },
  timingInputLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.textSecondary,
    marginBottom: 2,
  },
  timingInput: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    borderRadius: borderRadius.sm,
    paddingHorizontal: 8,
    paddingVertical: 6,
    fontSize: 13,
    color: colors.textPrimary,
    fontWeight: '600',
  },
  timePickerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.primaryLight,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    borderRadius: borderRadius.sm,
    paddingHorizontal: 8,
    paddingVertical: 7,
  },
  timePickerBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.primary,
  },
  modalFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.cardBorder,
  },
  cancelBtn: {
    paddingVertical: 12,
    paddingHorizontal: spacing.md,
  },
  cancelBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  submitBtnContainer: {
    flex: 1,
  },
  sectionSub: {
    fontSize: 12,
    color: colors.textSecondary,
    marginBottom: spacing.md,
    lineHeight: 16,
  },
  photoPreviewCard: {
    borderRadius: borderRadius.lg,
    overflow: 'hidden',
    backgroundColor: '#0F172A',
    borderWidth: 1.5,
    borderColor: colors.cardBorder,
    position: 'relative',
  },
  photoPreviewImage: {
    width: '100%',
    height: 190,
  },
  photoActionOverlay: {
    position: 'absolute',
    bottom: 10,
    left: 10,
    right: 10,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
  },
  photoPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: borderRadius.full,
  },
  photoPillRemove: {
    backgroundColor: 'rgba(254, 226, 226, 0.9)',
  },
  photoPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  uploadPlaceholderBox: {
    backgroundColor: colors.background,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    borderStyle: 'dashed',
    borderRadius: borderRadius.lg,
    padding: spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  uploadPlaceholderCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  uploadTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  uploadSub: {
    fontSize: 12,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: 2,
    marginBottom: spacing.md,
  },
  uploadButtonsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  uploadOptionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: borderRadius.md,
  },
  uploadOptionBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.primary,
  },
  uploadStatusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.primaryLight,
    paddingVertical: 8,
    paddingHorizontal: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.primaryBorder,
  },
  uploadStatusBannerText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.primaryDark,
  },
  strengthChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: spacing.sm,
  },
});
