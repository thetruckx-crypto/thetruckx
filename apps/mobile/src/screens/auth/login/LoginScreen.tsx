import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  SafeAreaView,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Modal,
  Alert,
} from 'react-native';
import {
  ArrowLeft,
  ArrowRight,
  TriangleAlert,
  RefreshCw,
  UserPlus,
  X,
} from 'lucide-react-native';
import { BrandLogoHeader } from '../../../components/BrandLogoHeader';
import {
  PrimaryButton,
  CustomCheckbox,
  MobileNumberField,
  AccountTypeSelector,
  AccountTypeBottomSheet,
  ErrorMessage,
} from '../../../components/auth';
import { authService, AuthSessionData } from '../../../services/authService';
import { MobileRole } from '../../../types';

interface LoginScreenProps {
  initialMobile?: string;
  selectedRole?: MobileRole;
  onBack: () => void;
  onContinueToOtp: (phone: string, purpose: 'LOGIN' | 'REGISTRATION', testCode?: string) => void;
  onLoginSuccess: (session: AuthSessionData) => void;
  onRoleChanged: (role: MobileRole) => void;
  onRegisterPress?: () => void;
  onNavigateToRegistration?: (role: MobileRole, mobile: string) => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  initialMobile = '',
  selectedRole = 'CLIENT',
  onBack,
  onContinueToOtp,
  onRoleChanged,
  onRegisterPress,
  onNavigateToRegistration,
}) => {
  const [mobileNumber, setMobileNumber] = useState(initialMobile || '');
  const [rememberMe, setRememberMe] = useState(true);
  const [role, setRole] = useState<MobileRole>(selectedRole);
  const [isRoleSheetVisible, setIsRoleSheetVisible] = useState(false);

  const [loading, setLoading] = useState(false);
  const [inlineError, setInlineError] = useState<string | null>(null);

  const [showNotRegisteredModal, setShowNotRegisteredModal] = useState(false);
  const [showWrongRoleModal, setShowWrongRoleModal] = useState(false);
  const [registeredOtherRole, setRegisteredOtherRole] = useState<MobileRole | null>(null);

  const roleLabels: Record<MobileRole, string> = {
    CLIENT: 'Client',
    VENDOR: 'Vendor',
    DRIVER: 'Driver',
  };

  const handleSelectRole = (newRole: MobileRole) => {
    setRole(newRole);
    onRoleChanged(newRole);
    setIsRoleSheetVisible(false);
    if (inlineError) setInlineError(null);
  };

  const cleanPhone = mobileNumber.replace(/[^0-9]/g, '').slice(-10);
  const isMobileValid = cleanPhone.length === 10;

  const handleMobileChange = (val: string) => {
    setMobileNumber(val);
    if (inlineError) setInlineError(null);
  };

  const handleLogin = async () => {
    if (!isMobileValid) {
      setInlineError('Please enter a valid 10-digit mobile number.');
      return;
    }

    setLoading(true);
    setInlineError(null);

    try {
      const check = await authService.checkMobileRegistration(cleanPhone, role);

      if (check.isRegisteredOtherRole && check.status !== 'DEACTIVATED') {
        setRegisteredOtherRole(check.otherRole || null);
        setShowWrongRoleModal(true);
        setLoading(false);
        return;
      }

      if (!check.isRegistered && check.status === 'NOT_REGISTERED') {
        setShowNotRegisteredModal(true);
        setLoading(false);
        return;
      }

      const res = await authService.sendOtp(cleanPhone, 'LOGIN', role);
      const isDevMode = typeof __DEV__ !== 'undefined' && __DEV__;
      onContinueToOtp(cleanPhone, 'LOGIN', res.testCode || (isDevMode ? '123456' : undefined));
    } catch (err: any) {
      const msg = err.message || '';
      if (msg.includes('WRONG_ROLE')) {
        setInlineError(msg);
      } else if (typeof __DEV__ !== 'undefined' && __DEV__) {
        onContinueToOtp(cleanPhone, 'LOGIN', '123456');
      } else {
        setInlineError(msg || 'Unable to send verification code. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterPress = () => {
    if (onNavigateToRegistration) {
      onNavigateToRegistration(role, cleanPhone);
    } else if (onRegisterPress) {
      onRegisterPress();
    }
  };

  const handleTryAgain = () => {
    setShowNotRegisteredModal(false);
    setShowWrongRoleModal(false);
  };

  const handleSwitchToRegisteredRole = () => {
    if (registeredOtherRole) {
      handleSelectRole(registeredOtherRole);
      setShowWrongRoleModal(false);
    }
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
          {/* Top Bar with Back Arrow */}
          <View style={styles.topBar}>
            <TouchableOpacity
              style={styles.backBtn}
              onPress={onBack}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              accessibilityLabel="Back"
            >
              <ArrowLeft size={22} color="#0F172A" strokeWidth={2} />
            </TouchableOpacity>
          </View>

          {/* Clean Brand Header */}
          <View style={styles.headerSection}>
            <BrandLogoHeader size="auth" theme="light" style={styles.logo} />
            <Text style={styles.title}>Welcome back</Text>
            <Text style={styles.subtitle}>
              Sign in with your mobile number to continue
            </Text>
          </View>

          {/* Clean Form */}
          <View style={styles.form}>
            {/* Account Type Selector */}
            <AccountTypeSelector
              selectedRole={role}
              onPress={() => setIsRoleSheetVisible(true)}
            />

            {/* Mobile Number Field */}
            <MobileNumberField
              value={mobileNumber}
              onChangeText={handleMobileChange}
              error={inlineError || undefined}
            />

            {/* Remember Me */}
            <View style={styles.rememberRow}>
              <CustomCheckbox
                checked={rememberMe}
                onChange={setRememberMe}
                label="Remember me"
              />
            </View>

            {/* Error Message */}
            {inlineError ? (
              <ErrorMessage
                message={inlineError}
                onDismiss={() => setInlineError(null)}
              />
            ) : null}

            {/* Primary Action Button */}
            <PrimaryButton
              title="Get OTP"
              onPress={handleLogin}
              loading={loading}
              disabled={!isMobileValid || loading}
              showArrow
              style={styles.loginBtn}
            />

            {/* Register Link Footer */}
            <View style={styles.registerRow}>
              <Text style={styles.registerText}>Don't have an account? </Text>
              <TouchableOpacity onPress={handleRegisterPress} activeOpacity={0.7}>
                <Text style={styles.registerLink}>Register</Text>
              </TouchableOpacity>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Account Type Bottom Sheet */}
      <AccountTypeBottomSheet
        visible={isRoleSheetVisible}
        selectedRole={role}
        onSelectRole={handleSelectRole}
        onClose={() => setIsRoleSheetVisible(false)}
      />

      {/* Not Registered Modal */}
      <Modal
        visible={showNotRegisteredModal}
        transparent
        animationType="fade"
        onRequestClose={handleTryAgain}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <TouchableOpacity
              style={styles.modalCloseBtn}
              onPress={handleTryAgain}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <X size={18} color="#64748B" strokeWidth={2} />
            </TouchableOpacity>

            <View style={styles.modalIconWrap}>
              <TriangleAlert size={28} color="#F4510B" strokeWidth={2} />
            </View>

            <Text style={styles.modalTitle}>Not Registered</Text>
            <Text style={styles.modalMessage}>
              No {roleLabels[role]} account found for +91 {cleanPhone}. Please register to continue.
            </Text>

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.modalPrimaryBtn}
                onPress={() => {
                  setShowNotRegisteredModal(false);
                  handleRegisterPress();
                }}
                activeOpacity={0.8}
              >
                <UserPlus size={16} color="#FFFFFF" strokeWidth={2} />
                <Text style={styles.modalPrimaryBtnText}>Register Now</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.modalSecondaryBtn}
                onPress={handleTryAgain}
                activeOpacity={0.8}
              >
                <Text style={styles.modalSecondaryBtnText}>Try Another Number</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Role Mismatch Modal */}
      <Modal
        visible={showWrongRoleModal}
        transparent
        animationType="fade"
        onRequestClose={handleTryAgain}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <TouchableOpacity
              style={styles.modalCloseBtn}
              onPress={handleTryAgain}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <X size={18} color="#64748B" strokeWidth={2} />
            </TouchableOpacity>

            <View style={styles.modalIconWrap}>
              <TriangleAlert size={28} color="#F4510B" strokeWidth={2} />
            </View>

            <Text style={styles.modalTitle}>Different Role Detected</Text>
            <Text style={styles.modalMessage}>
              +91 {cleanPhone} is registered under {registeredOtherRole ? roleLabels[registeredOtherRole] : 'another'} account.
            </Text>

            <View style={styles.modalActions}>
              {registeredOtherRole && (
                <TouchableOpacity
                  style={styles.modalPrimaryBtn}
                  onPress={handleSwitchToRegisteredRole}
                  activeOpacity={0.8}
                >
                  <Text style={styles.modalPrimaryBtnText}>
                    Switch to {roleLabels[registeredOtherRole]}
                  </Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity
                style={styles.modalSecondaryBtn}
                onPress={handleTryAgain}
                activeOpacity={0.8}
              >
                <Text style={styles.modalSecondaryBtnText}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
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
    paddingBottom: 32,
  },
  topBar: {
    paddingTop: Platform.OS === 'android' ? 12 : 8,
    marginBottom: 20,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerSection: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 32,
  },
  logo: {
    marginBottom: 20,
    alignSelf: 'center',
  },
  title: {
    fontSize: 26,
    fontWeight: '700',
    color: '#0F172A',
    letterSpacing: -0.5,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 14,
    color: '#64748B',
    marginTop: 6,
    lineHeight: 20,
    textAlign: 'center',
  },
  form: {
    width: '100%',
  },
  rememberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 24,
    marginTop: 2,
  },
  loginBtn: {
    height: 50,
    borderRadius: 10,
    backgroundColor: '#F4510B',
  },
  registerRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 24,
  },
  registerText: {
    fontSize: 14,
    color: '#64748B',
  },
  registerLink: {
    fontSize: 14,
    fontWeight: '700',
    color: '#F4510B',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  modalCard: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 22,
    alignItems: 'center',
    position: 'relative',
  },
  modalCloseBtn: {
    position: 'absolute',
    top: 14,
    right: 14,
  },
  modalIconWrap: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: '#FFF7ED',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 14,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 6,
  },
  modalMessage: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 18,
  },
  modalActions: {
    width: '100%',
    gap: 8,
  },
  modalPrimaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 44,
    backgroundColor: '#F4510B',
    borderRadius: 10,
    gap: 6,
  },
  modalPrimaryBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  modalSecondaryBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    height: 40,
    borderRadius: 10,
  },
  modalSecondaryBtnText: {
    fontSize: 13,
    fontWeight: '500',
    color: '#64748B',
  },
});
