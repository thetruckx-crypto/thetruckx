import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  SafeAreaView,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Alert,
} from 'react-native';
import { ArrowLeft, ArrowRight } from 'lucide-react-native';
import { vendorService } from '../../../services/vendorService';
import { RegistrationUpdateHeaderBanner } from '../../../components/RegistrationUpdateHeaderBanner';

interface VendorRegistrationScreenProps {
  initialMobile?: string;
  onBack: () => void;
  onNext: (data: { transporterName: string; contactPerson: string; phone: string; pan: string; gstin: string }) => void;
  onAlreadyRegistered?: () => void;
  isUpdateMode?: boolean;
  onlyIncompleteSteps?: boolean;
  incompleteStepsCount?: number;
  currentIncompleteStepNumber?: number;
  missingFields?: string[];
  onToggleViewAllSteps?: () => void;
}
export const VendorRegistrationScreen: React.FC<VendorRegistrationScreenProps> = ({
  initialMobile = '',
  onBack,
  onNext,
  onAlreadyRegistered,
  isUpdateMode = false,
  onlyIncompleteSteps = true,
  incompleteStepsCount = 0,
  currentIncompleteStepNumber = 1,
  missingFields,
  onToggleViewAllSteps,
}) => {
  const [transporterName, setTransporterName] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [phone, setPhone] = useState(initialMobile);
  const [pan, setPan] = useState('');
  const [gstin, setGstin] = useState('');
  const [focusedField, setFocusedField] = useState<string | null>(null);
  useEffect(() => {
    (async () => {
      const draft = await vendorService.getDraftForm();
      if (draft?.transporterName) setTransporterName(draft.transporterName);
      if (draft?.contactPerson) setContactPerson(draft.contactPerson);
      if (draft?.phone) setPhone(draft.phone);
      if (draft?.pan) setPan(draft.pan);
      if (draft?.gstin) setGstin(draft.gstin);
    })();
  }, []);
  const handleContinue = async () => {
    if (!transporterName.trim()) {
      Alert.alert('Required Field', 'Please enter your Transport Enterprise / Firm Name.');
      return;
    }
    if (!contactPerson.trim()) {
      Alert.alert('Required Field', 'Please enter the Authorized Contact Person Name.');
      return;
    }
    const cleanPhone = phone.replace(/[^0-9]/g, '');
    if (!cleanPhone || cleanPhone.length < 10) {
      Alert.alert('Required Field', 'Please enter a valid 10-digit Mobile Number.');
      return;
    }
    await vendorService.saveDraftForm({
      transporterName: transporterName.trim(),
      contactPerson: contactPerson.trim(),
      phone: cleanPhone.slice(-10),
      pan: pan.trim().toUpperCase(),
      gstin: gstin.trim().toUpperCase(),
    });

    onNext({
      transporterName: transporterName.trim(),
      contactPerson: contactPerson.trim(),
      phone: cleanPhone.slice(-10),
      pan: pan.trim().toUpperCase(),
      gstin: gstin.trim().toUpperCase(),
    });
  };
  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.keyboardView}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContainer}
          bounces={false}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Top Bar with Back Arrow and Step Badge */}
          <View style={styles.topBar}>
            <TouchableOpacity
              style={styles.backBtn}
              onPress={onBack}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              accessibilityLabel="Back"
            >
              <ArrowLeft size={22} color="#0F172A" strokeWidth={2} />
            </TouchableOpacity>

            <View style={styles.stepBadge}>
              <Text style={styles.stepBadgeText}>Step 1 of 7</Text>
            </View>
          </View>

          {/* Clean Progress Bar */}
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: '14%' }]} />
          </View>

          {/* Update Mode Banner (if active) */}
          {isUpdateMode && (
            <RegistrationUpdateHeaderBanner
              isUpdateMode={isUpdateMode}
              onlyIncompleteSteps={onlyIncompleteSteps}
              stepIndex={1}
              totalSteps={7}
              incompleteStepsCount={incompleteStepsCount}
              currentIncompleteStepNumber={currentIncompleteStepNumber}
              missingFields={missingFields}
              onToggleViewAllSteps={onToggleViewAllSteps}
            />
          )}
          {/* Header Section */}
          <View style={styles.headerSection}>
            <Text style={styles.title}>Transporter Enrollment</Text>
            <Text style={styles.subtitle}>
              Register your fleet company to receive national freight contracts
            </Text>
          </View>
          {/* Clean Form */}
          <View style={styles.form}>
            {/* Firm Name */}
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>
                Transport / Firm Name <Text style={styles.required}>*</Text>
              </Text>
              <TextInput
                style={[
                  styles.input,
                  focusedField === 'transporterName' && styles.inputFocused,
                ]}
                placeholder="e.g. Guwahati Express Roadways"
                placeholderTextColor="#94A3B8"
                value={transporterName}
                onChangeText={setTransporterName}
                onFocus={() => setFocusedField('transporterName')}
                onBlur={() => setFocusedField(null)}
              />
            </View>

            {/* Contact Person */}
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>
                Authorized Person Name <Text style={styles.required}>*</Text>
              </Text>
              <TextInput
                style={[
                  styles.input,
                  focusedField === 'contactPerson' && styles.inputFocused,
                ]}
                placeholder="e.g. Rajesh Kalita"
                placeholderTextColor="#94A3B8"
                value={contactPerson}
                onChangeText={setContactPerson}
                onFocus={() => setFocusedField('contactPerson')}
                onBlur={() => setFocusedField(null)}
              />
            </View>

            {/* Official Mobile Number */}
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>
                Official Mobile Number <Text style={styles.required}>*</Text>
              </Text>
              <View
                style={[
                  styles.phoneRow,
                  focusedField === 'phone' && styles.inputFocused,
                ]}
              >
                <Text style={styles.phonePrefix}>+91</Text>
                <View style={styles.phoneDivider} />
                <TextInput
                  style={styles.phoneInput}
                  placeholder="Enter 10-digit number"
                  placeholderTextColor="#94A3B8"
                  value={phone}
                  onChangeText={setPhone}
                  keyboardType="phone-pad"
                  maxLength={10}
                  onFocus={() => setFocusedField('phone')}
                  onBlur={() => setFocusedField(null)}
                />
              </View>
            </View>

            {/* Company / Proprietor PAN */}
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Company / Proprietor PAN</Text>
              <TextInput
                style={[
                  styles.input,
                  focusedField === 'pan' && styles.inputFocused,
                ]}
                placeholder="10-digit PAN (e.g. ABCDE1234F)"
                placeholderTextColor="#94A3B8"
                value={pan}
                onChangeText={(t) => setPan(t.toUpperCase())}
                autoCapitalize="characters"
                maxLength={10}
                onFocus={() => setFocusedField('pan')}
                onBlur={() => setFocusedField(null)}
              />
            </View>

            {/* GSTIN */}
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>GSTIN (Optional)</Text>
              <TextInput
                style={[
                  styles.input,
                  focusedField === 'gstin' && styles.inputFocused,
                ]}
                placeholder="15-digit GSTIN (optional)"
                placeholderTextColor="#94A3B8"
                value={gstin}
                onChangeText={(t) => setGstin(t.toUpperCase())}
                autoCapitalize="characters"
                maxLength={15}
                onFocus={() => setFocusedField('gstin')}
                onBlur={() => setFocusedField(null)}
              />
            </View>

            {/* Primary Action Button */}
            <TouchableOpacity
              style={styles.continueBtn}
              onPress={handleContinue}
              activeOpacity={0.85}
            >
              <Text style={styles.continueBtnText}>Continue</Text>
              <ArrowRight size={18} color="#FFFFFF" strokeWidth={2.4} />
            </TouchableOpacity>

            {/* Already Registered Link */}
            {onAlreadyRegistered && (
              <View style={styles.footerRow}>
                <Text style={styles.footerText}>Already registered? </Text>
                <TouchableOpacity onPress={onAlreadyRegistered} activeOpacity={0.7}>
                  <Text style={styles.footerLink}>Check Status</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  keyboardView: {
    flex: 1,
  },
  scrollContainer: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingBottom: 40,
  },
  topBar: {
    paddingTop: Platform.OS === 'android' ? 12 : 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
  stepBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
  },
  stepBadgeText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#475569',
  },
  progressTrack: {
    height: 3,
    backgroundColor: '#F1F5F9',
    borderRadius: 1.5,
    marginBottom: 24,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#F4510B',
  },
  headerSection: {
    marginBottom: 28,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    color: '#0F172A',
    letterSpacing: -0.4,
  },
  subtitle: {
    fontSize: 14,
    color: '#64748B',
    marginTop: 6,
    lineHeight: 20,
  },
  form: {
    width: '100%',
  },
  fieldGroup: {
    marginBottom: 18,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: '#334155',
    marginBottom: 6,
  },
  required: {
    color: '#F4510B',
  },
  input: {
    height: 50,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 14,
    fontSize: 15,
    color: '#0F172A',
    fontWeight: '500',
  },
  inputFocused: {
    borderColor: '#F4510B',
  },
  phoneRow: {
    height: 50,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
  },
  phonePrefix: {
    fontSize: 15,
    fontWeight: '600',
    color: '#0F172A',
  },
  phoneDivider: {
    width: 1,
    height: 20,
    backgroundColor: '#E2E8F0',
    marginHorizontal: 12,
  },
  phoneInput: {
    flex: 1,
    fontSize: 15,
    color: '#0F172A',
    fontWeight: '500',
    letterSpacing: 0.5,
    paddingVertical: Platform.OS === 'ios' ? 4 : 0,
  },
  continueBtn: {
    height: 50,
    borderRadius: 10,
    backgroundColor: '#F4510B',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
    gap: 8,
  },
  continueBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 20,
  },
  footerText: {
    fontSize: 14,
    color: '#64748B',
  },
  footerLink: {
    fontSize: 14,
    fontWeight: '700',
    color: '#F4510B',
  },
});
