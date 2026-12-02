import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  SafeAreaView,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Alert,
} from 'react-native';
import { ArrowLeft, Edit2 } from 'lucide-react-native';
import { BrandLogoHeader } from '../../../components/BrandLogoHeader';
import {
  PrimaryButton,
  OTPInput,
  ErrorMessage,
} from '../../../components/auth';
import { authService } from '../../../services/authService';
import { MobileRole } from '../../../types';

interface OtpScreenProps {
  mobileNumber: string;
  testCode?: string;
  role?: MobileRole;
  purpose?: 'LOGIN' | 'REGISTRATION';
  onBack: () => void;
  onVerifiedNewUser: () => void;
  onVerifiedExistingUser: (role: MobileRole, profile: any, accountStatus: string) => void;
}

export const OtpScreen: React.FC<OtpScreenProps> = ({
  mobileNumber,
  testCode = typeof __DEV__ !== 'undefined' && __DEV__ ? '123456' : undefined,
  role = 'CLIENT',
  purpose = 'LOGIN',
  onBack,
  onVerifiedNewUser,
  onVerifiedExistingUser,
}) => {
  const [otp, setOtp] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(30);
  const [canResend, setCanResend] = useState(false);
  const isVerifyingRef = React.useRef(false);
  const isResendingRef = React.useRef(false);

  useEffect(() => {
    if (secondsLeft <= 0) {
      setCanResend(true);
      return;
    }
    const timer = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setCanResend(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [secondsLeft]);

  const formatTimer = (sec: number) => {
    const mm = Math.floor(sec / 60).toString().padStart(2, '0');
    const ss = (sec % 60).toString().padStart(2, '0');
    return `${mm}:${ss}`;
  };

  const handleOtpChange = (val: string) => {
    setOtp(val);
    if (errorMessage) setErrorMessage(null);
  };

  const verifyCode = async (codeToVerify?: string) => {
    if (loading || isVerifyingRef.current) return;

    const code = (codeToVerify || otp).trim();
    if (code.length !== 6 && code.length !== 5) {
      setErrorMessage('Please enter the 6-digit verification code.');
      return;
    }

    isVerifyingRef.current = true;
    setLoading(true);
    setErrorMessage(null);

    try {
      const res = await authService.verifyOtp(mobileNumber, code, role, purpose);
      if ((res as any).roleConflict) {
        setErrorMessage(`Account is registered under ${(res as any).previousRole || 'another role'}.`);
        Alert.alert(
          'Existing Registration Detected',
          `You have previously registered as ${(res as any).previousRole || 'another role'}. Please contact Admin to change your account role.`,
          [{ text: 'OK' }]
        );
        return;
      }

      if (purpose === 'REGISTRATION') {
        onVerifiedNewUser();
        return;
      }

      if (res.isExistingUser && res.existingRole) {
        onVerifiedExistingUser(
          res.existingRole,
          res.userProfile,
          (res as any).accountStatus || 'ACTIVE'
        );
      } else {
        onVerifiedExistingUser(
          role,
          res.userProfile || {
            id: `${role.toLowerCase()}-${mobileNumber}`,
            fullName: `${role} User`,
            companyName: role === 'CLIENT' ? 'Client Enterprise' : 'Transport Firm',
          },
          'ACTIVE'
        );
      }
    } catch (err: any) {
      const msg = err.message || '';
      if (msg.includes('WRONG_ROLE')) {
        const cleanMsg = msg.replace('WRONG_ROLE: ', '');
        setErrorMessage(cleanMsg);
        Alert.alert('Role Mismatch', cleanMsg, [{ text: 'OK', onPress: onBack }]);
      } else {
        const isDevMode = typeof __DEV__ !== 'undefined' && __DEV__;
        setErrorMessage(msg || (isDevMode ? 'Invalid code. Try 123456 to continue.' : 'Invalid or expired verification code.'));
      }
    } finally {
      isVerifyingRef.current = false;
      setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (!canResend || loading || isResendingRef.current) return;
    isResendingRef.current = true;
    setErrorMessage(null);
    try {
      await authService.sendOtp(mobileNumber, purpose, role);
      setSecondsLeft(30);
      setCanResend(false);
      setOtp('');
      Alert.alert('Code Sent', `A new verification code has been sent to +91 ${mobileNumber}`);
    } catch (err: any) {
      setErrorMessage(err.message || 'Unable to resend OTP.');
    } finally {
      isResendingRef.current = false;
    }
  };

  const cleanPhone = mobileNumber.replace(/[^0-9]/g, '').slice(-10);
  const formattedPhone = cleanPhone.length === 10
    ? `+91 ${cleanPhone.slice(0, 5)} ${cleanPhone.slice(5)}`
    : `+91 ${cleanPhone}`;

  const isCodeComplete = otp.length === 6 || otp.length === 5;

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

          {/* Centered Brand Header */}
          <View style={styles.headerSection}>
            <BrandLogoHeader size="auth" theme="light" style={styles.logo} />
            <Text style={styles.title}>Verification Code</Text>
            <Text style={styles.subtitle}>
              Enter the 6-digit code sent to
            </Text>

            {/* Phone Number Row with Edit */}
            <View style={styles.phoneRow}>
              <Text style={styles.phoneText}>{formattedPhone}</Text>
              <TouchableOpacity
                onPress={onBack}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                style={styles.editBtn}
                accessibilityLabel="Change phone number"
              >
                <Edit2 size={13} color="#F4510B" strokeWidth={2.2} />
                <Text style={styles.editText}>Edit</Text>
              </TouchableOpacity>
            </View>

            {/* Discreet Testing Helper */}
            {testCode ? (
              <View style={styles.testCodeWrap}>
                <Text style={styles.testCodeText}>
                  Test Code: <Text style={styles.testCodeBold}>{testCode}</Text>
                </Text>
              </View>
            ) : null}
          </View>

          {/* Clean Form */}
          <View style={styles.form}>
            {/* 6-Digit OTP Boxes */}
            <OTPInput
              length={6}
              value={otp}
              onChange={handleOtpChange}
              onComplete={(code: string) => verifyCode(code)}
              error={!!errorMessage}
            />

            {/* Resend Option */}
            <View style={styles.resendRow}>
              <Text style={styles.resendText}>Didn't receive the code? </Text>
              {canResend ? (
                <TouchableOpacity onPress={handleResendOtp} disabled={loading} activeOpacity={0.7}>
                  <Text style={styles.resendLink}>Resend</Text>
                </TouchableOpacity>
              ) : (
                <Text style={styles.timerText}>{formatTimer(secondsLeft)}</Text>
              )}
            </View>

            {/* Error Message */}
            {errorMessage ? (
              <ErrorMessage
                message={errorMessage}
                onDismiss={() => setErrorMessage(null)}
              />
            ) : null}

            {/* Primary Action Button */}
            <PrimaryButton
              title="Verify & Continue"
              onPress={() => verifyCode()}
              loading={loading}
              disabled={loading || !isCodeComplete}
              showArrow
              style={styles.verifyBtn}
            />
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
    textAlign: 'center',
  },
  phoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 6,
    gap: 8,
  },
  phoneText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#0F172A',
  },
  editBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    backgroundColor: '#FFF7ED',
  },
  editText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#F4510B',
  },
  testCodeWrap: {
    marginTop: 10,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
  },
  testCodeText: {
    fontSize: 11,
    color: '#64748B',
  },
  testCodeBold: {
    fontWeight: '700',
    color: '#0F172A',
  },
  form: {
    width: '100%',
  },
  resendRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 18,
    marginBottom: 24,
  },
  resendText: {
    fontSize: 13,
    color: '#64748B',
  },
  resendLink: {
    fontSize: 13,
    fontWeight: '700',
    color: '#F4510B',
  },
  timerText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#F4510B',
  },
  verifyBtn: {
    height: 50,
    borderRadius: 10,
    backgroundColor: '#F4510B',
  },
});
