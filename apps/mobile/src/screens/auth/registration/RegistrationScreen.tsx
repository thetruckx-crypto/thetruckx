import React, { useState } from 'react';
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
  ActivityIndicator,
  Alert,
} from 'react-native';
import {
  ArrowLeft,
  ArrowRight,
  Check,
} from 'lucide-react-native';
import { BrandLogoHeader } from '../../../components/BrandLogoHeader';
import { authService } from '../../../services/authService';
import { MobileRole } from '../../../types';

interface RegistrationScreenProps {
  initialRole?: MobileRole;
  onBack: () => void;
  onGoToLogin: () => void;
  onRegisterSuccess: (
    phone: string,
    role: MobileRole,
    testCode?: string,
    draft?: {
      fullName: string;
      designation?: string;
      email: string;
      companyName?: string;
      companyPhone?: string;
      contactPhone?: string;
      otpDestination?: 'CONTACT_PERSON' | 'COMPANY_PHONE';
    }
  ) => void;
  onViewTerms: () => void;
}

export const RegistrationScreen: React.FC<RegistrationScreenProps> = ({
  initialRole = 'CLIENT',
  onBack,
  onGoToLogin,
  onRegisterSuccess,
  onViewTerms,
}) => {
  const [role] = useState<MobileRole>(initialRole);

  const [companyName, setCompanyName] = useState('');
  const [fullName, setFullName] = useState('');
  const [designation, setDesignation] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [companyPhone, setCompanyPhone] = useState('');
  const [otpDestination, setOtpDestination] = useState<'CONTACT_PERSON' | 'COMPANY_PHONE'>('CONTACT_PERSON');
  const [emailAddress, setEmailAddress] = useState('');
  const [agreeTerms, setAgreeTerms] = useState(true);
  const [loading, setLoading] = useState(false);

  const [focusedField, setFocusedField] = useState<string | null>(null);
  const [errors, setErrors] = useState<{ [key: string]: string }>({});

  const validateIndianPhone = (phone: string): boolean => {
    const clean = phone.replace(/\D/g, '').slice(-10);
    return clean.length === 10 && /^[6-9]\d{9}$/.test(clean);
  };

  const validateEmail = (email: string): boolean => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email.trim());
  };

  const selectedOtpNumber =
    otpDestination === 'CONTACT_PERSON'
      ? contactPhone.replace(/\D/g, '').slice(-10)
      : companyPhone.replace(/\D/g, '').slice(-10);

  const handleRegister = async () => {
    const newErrors: { [key: string]: string } = {};

    if (!companyName.trim()) {
      newErrors.companyName = 'Company Name is required.';
    }
    if (!fullName.trim()) {
      newErrors.fullName = 'Contact Person Name is required.';
    }
    if (!designation.trim()) {
      newErrors.designation = 'Designation is required.';
    }
    if (!contactPhone.trim()) {
      newErrors.contactPhone = 'Contact Phone is required.';
    } else if (!validateIndianPhone(contactPhone)) {
      newErrors.contactPhone = 'Please enter a valid 10-digit mobile number.';
    }
    if (!companyPhone.trim()) {
      newErrors.companyPhone = 'Company Contact Number is required.';
    } else if (!validateIndianPhone(companyPhone)) {
      newErrors.companyPhone = 'Please enter a valid 10-digit mobile number.';
    }
    if (!emailAddress.trim()) {
      newErrors.emailAddress = 'Company Email ID is required.';
    } else if (!validateEmail(emailAddress)) {
      newErrors.emailAddress = 'Please enter a valid company email address.';
    }

    if (!agreeTerms) {
      newErrors.agreeTerms = 'Please accept the Terms & Privacy Policy to proceed.';
    }

    setErrors(newErrors);

    if (Object.keys(newErrors).length > 0) {
      const firstError = Object.values(newErrors)[0];
      Alert.alert('Required Field', firstError);
      return;
    }

    const targetPhone = selectedOtpNumber;

    setLoading(true);
    try {
      const checkRes = await authService.checkMobileRegistration(targetPhone, role);

      if (checkRes.isRegisteredOtherRole && checkRes.status !== 'DEACTIVATED') {
        const otherRole = checkRes.otherRole || 'another';
        const formattedRole = otherRole.charAt(0).toUpperCase() + otherRole.slice(1).toLowerCase();
        Alert.alert(
          'Registration Restricted',
          `This mobile number is already registered under the ${formattedRole} role. You cannot register under another role using the same mobile number.`
        );
        setLoading(false);
        return;
      }

      if (checkRes.isRegistered && checkRes.status === 'APPROVED') {
        Alert.alert(
          'Account Already Registered',
          `An active Client account already exists for +91 ${targetPhone}. Please proceed to login with OTP.`,
          [{ text: 'Go to Login', onPress: onGoToLogin }]
        );
        setLoading(false);
        return;
      }

      onRegisterSuccess(targetPhone, role, undefined, {
        fullName: fullName.trim(),
        designation: designation.trim(),
        email: emailAddress.trim().toLowerCase(),
        companyName: companyName.trim(),
        companyPhone: companyPhone.replace(/\D/g, '').slice(-10),
        contactPhone: contactPhone.replace(/\D/g, '').slice(-10),
        otpDestination,
      });
    } catch (err: any) {
      Alert.alert('Registration Notice', err.message || 'Unable to proceed. Please try again.');
    } finally {
      setLoading(false);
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

            <View style={styles.roleBadge}>
              <Text style={styles.roleBadgeText}>Client Account</Text>
            </View>
          </View>

          {/* Centered Brand Header */}
          <View style={styles.headerSection}>
            <BrandLogoHeader size="auth" theme="light" style={styles.logo} />
            <Text style={styles.title}>Create Client Account</Text>
            <Text style={styles.subtitle}>
              Register your organization to book & manage freight loads
            </Text>
          </View>

          {/* Clean Form */}
          <View style={styles.form}>
            {/* 1. Company Name */}
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>
                Company / Entity Name <Text style={styles.required}>*</Text>
              </Text>
              <TextInput
                style={[
                  styles.input,
                  focusedField === 'companyName' && styles.inputFocused,
                  errors.companyName ? styles.inputError : null,
                ]}
                placeholder="e.g. Acme Industrial Corp"
                placeholderTextColor="#94A3B8"
                value={companyName}
                onChangeText={(t) => {
                  setCompanyName(t);
                  if (errors.companyName) setErrors((prev) => ({ ...prev, companyName: '' }));
                }}
                onFocus={() => setFocusedField('companyName')}
                onBlur={() => setFocusedField(null)}
                autoCapitalize="words"
              />
              {errors.companyName ? <Text style={styles.errorText}>{errors.companyName}</Text> : null}
            </View>

            {/* 2. Logistics Contact Person Name */}
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>
                Logistics Contact Person <Text style={styles.required}>*</Text>
              </Text>
              <TextInput
                style={[
                  styles.input,
                  focusedField === 'fullName' && styles.inputFocused,
                  errors.fullName ? styles.inputError : null,
                ]}
                placeholder="Full name of contact person"
                placeholderTextColor="#94A3B8"
                value={fullName}
                onChangeText={(t) => {
                  setFullName(t);
                  if (errors.fullName) setErrors((prev) => ({ ...prev, fullName: '' }));
                }}
                onFocus={() => setFocusedField('fullName')}
                onBlur={() => setFocusedField(null)}
                autoCapitalize="words"
              />
              {errors.fullName ? <Text style={styles.errorText}>{errors.fullName}</Text> : null}
            </View>

            {/* 2b. Contact Person Designation */}
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>
                Contact Person Designation <Text style={styles.required}>*</Text>
              </Text>
              <TextInput
                style={[
                  styles.input,
                  focusedField === 'designation' && styles.inputFocused,
                  errors.designation ? styles.inputError : null,
                ]}
                placeholder="e.g. Logistics Manager / Procurement Head"
                placeholderTextColor="#94A3B8"
                value={designation}
                onChangeText={(t) => {
                  setDesignation(t);
                  if (errors.designation) setErrors((prev) => ({ ...prev, designation: '' }));
                }}
                onFocus={() => setFocusedField('designation')}
                onBlur={() => setFocusedField(null)}
              />
              {errors.designation ? <Text style={styles.errorText}>{errors.designation}</Text> : null}
            </View>

            {/* 3. Contact Person Phone Number */}
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>
                Contact Person Mobile <Text style={styles.required}>*</Text>
              </Text>
              <View
                style={[
                  styles.phoneRow,
                  focusedField === 'contactPhone' && styles.inputFocused,
                  errors.contactPhone ? styles.inputError : null,
                ]}
              >
                <Text style={styles.phonePrefix}>+91</Text>
                <View style={styles.phoneDivider} />
                <TextInput
                  style={styles.phoneInput}
                  placeholder="10-digit mobile number"
                  placeholderTextColor="#94A3B8"
                  value={contactPhone}
                  onChangeText={(t) => {
                    setContactPhone(t);
                    if (errors.contactPhone) setErrors((prev) => ({ ...prev, contactPhone: '' }));
                  }}
                  keyboardType="phone-pad"
                  maxLength={10}
                  onFocus={() => setFocusedField('contactPhone')}
                  onBlur={() => setFocusedField(null)}
                />
              </View>
              {errors.contactPhone ? <Text style={styles.errorText}>{errors.contactPhone}</Text> : null}
            </View>

            {/* 4. Company Contact Number */}
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>
                Company Official Phone <Text style={styles.required}>*</Text>
              </Text>
              <View
                style={[
                  styles.phoneRow,
                  focusedField === 'companyPhone' && styles.inputFocused,
                  errors.companyPhone ? styles.inputError : null,
                ]}
              >
                <Text style={styles.phonePrefix}>+91</Text>
                <View style={styles.phoneDivider} />
                <TextInput
                  style={styles.phoneInput}
                  placeholder="Official landline or mobile"
                  placeholderTextColor="#94A3B8"
                  value={companyPhone}
                  onChangeText={(t) => {
                    setCompanyPhone(t);
                    if (errors.companyPhone) setErrors((prev) => ({ ...prev, companyPhone: '' }));
                  }}
                  keyboardType="phone-pad"
                  maxLength={10}
                  onFocus={() => setFocusedField('companyPhone')}
                  onBlur={() => setFocusedField(null)}
                />
              </View>
              {errors.companyPhone ? <Text style={styles.errorText}>{errors.companyPhone}</Text> : null}
            </View>

            {/* 5. OTP Destination Selection */}
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>
                Receive Verification OTP On <Text style={styles.required}>*</Text>
              </Text>
              <View style={styles.otpChoiceContainer}>
                <TouchableOpacity
                  style={[
                    styles.otpChoiceCard,
                    otpDestination === 'CONTACT_PERSON' && styles.otpChoiceCardActive,
                  ]}
                  onPress={() => setOtpDestination('CONTACT_PERSON')}
                  activeOpacity={0.8}
                >
                  <View style={[styles.radioCircle, otpDestination === 'CONTACT_PERSON' && styles.radioCircleActive]}>
                    {otpDestination === 'CONTACT_PERSON' && <View style={styles.radioDot} />}
                  </View>
                  <View style={styles.otpChoiceTextWrap}>
                    <Text style={styles.otpChoiceTitle}>Contact Person</Text>
                    <Text style={styles.otpChoiceSub} numberOfLines={1}>
                      {contactPhone.trim() ? `+91 ${contactPhone.trim()}` : 'Enter number above'}
                    </Text>
                  </View>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.otpChoiceCard,
                    otpDestination === 'COMPANY_PHONE' && styles.otpChoiceCardActive,
                  ]}
                  onPress={() => setOtpDestination('COMPANY_PHONE')}
                  activeOpacity={0.8}
                >
                  <View style={[styles.radioCircle, otpDestination === 'COMPANY_PHONE' && styles.radioCircleActive]}>
                    {otpDestination === 'COMPANY_PHONE' && <View style={styles.radioDot} />}
                  </View>
                  <View style={styles.otpChoiceTextWrap}>
                    <Text style={styles.otpChoiceTitle}>Company Phone</Text>
                    <Text style={styles.otpChoiceSub} numberOfLines={1}>
                      {companyPhone.trim() ? `+91 ${companyPhone.trim()}` : 'Enter number above'}
                    </Text>
                  </View>
                </TouchableOpacity>
              </View>
            </View>

            {/* 6. Company Email Address */}
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>
                Company Email Address <Text style={styles.required}>*</Text>
              </Text>
              <TextInput
                style={[
                  styles.input,
                  focusedField === 'emailAddress' && styles.inputFocused,
                  errors.emailAddress ? styles.inputError : null,
                ]}
                placeholder="logistics@company.com"
                placeholderTextColor="#94A3B8"
                value={emailAddress}
                onChangeText={(t) => {
                  setEmailAddress(t);
                  if (errors.emailAddress) setErrors((prev) => ({ ...prev, emailAddress: '' }));
                }}
                keyboardType="email-address"
                autoCapitalize="none"
                onFocus={() => setFocusedField('emailAddress')}
                onBlur={() => setFocusedField(null)}
              />
              {errors.emailAddress ? <Text style={styles.errorText}>{errors.emailAddress}</Text> : null}
            </View>

            {/* 7. Terms & Privacy Checkbox */}
            <TouchableOpacity
              style={styles.consentRow}
              onPress={() => setAgreeTerms(!agreeTerms)}
              activeOpacity={0.7}
            >
              <View style={[styles.checkbox, agreeTerms && styles.checkboxActive]}>
                {agreeTerms && <Check size={12} color="#FFFFFF" strokeWidth={3} />}
              </View>
              <Text style={styles.consentText}>
                I agree to THE TRUCKX{' '}
                <Text style={styles.linkText} onPress={onViewTerms}>
                  Terms & Privacy Policy
                </Text>
              </Text>
            </TouchableOpacity>

            {/* Submit Action Button */}
            <TouchableOpacity
              style={styles.continueBtn}
              onPress={handleRegister}
              disabled={loading}
              activeOpacity={0.85}
            >
              {loading ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <>
                  <Text style={styles.continueBtnText}>Continue to Registration</Text>
                  <ArrowRight size={18} color="#FFFFFF" strokeWidth={2.4} />
                </>
              )}
            </TouchableOpacity>

            {/* Footer Link: Already have an account? Sign In */}
            <View style={styles.footerRow}>
              <Text style={styles.footerText}>Already have an account? </Text>
              <TouchableOpacity onPress={onGoToLogin} activeOpacity={0.7}>
                <Text style={styles.footerLink}>Sign In</Text>
              </TouchableOpacity>
            </View>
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
    marginBottom: 16,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
  roleBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
  },
  roleBadgeText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#475569',
  },
  headerSection: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 28,
  },
  logo: {
    marginBottom: 20,
    alignSelf: 'center',
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    color: '#0F172A',
    letterSpacing: -0.4,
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
  inputError: {
    borderColor: '#EF4444',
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
  otpChoiceContainer: {
    gap: 10,
    marginTop: 2,
  },
  otpChoiceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
  },
  otpChoiceCardActive: {
    borderColor: '#F4510B',
    backgroundColor: '#FFF7ED',
  },
  radioCircle: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  radioCircleActive: {
    borderColor: '#F4510B',
  },
  radioDot: {
    width: 9,
    height: 9,
    borderRadius: 4.5,
    backgroundColor: '#F4510B',
  },
  otpChoiceTextWrap: {
    flex: 1,
  },
  otpChoiceTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#0F172A',
  },
  otpChoiceSub: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 1,
  },
  consentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 12,
  },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  checkboxActive: {
    backgroundColor: '#F4510B',
    borderColor: '#F4510B',
  },
  consentText: {
    fontSize: 13,
    color: '#64748B',
    flex: 1,
  },
  linkText: {
    color: '#F4510B',
    fontWeight: '600',
  },
  continueBtn: {
    height: 50,
    borderRadius: 10,
    backgroundColor: '#F4510B',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 14,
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
  errorText: {
    fontSize: 12,
    color: '#EF4444',
    marginTop: 4,
    marginLeft: 2,
    fontWeight: '500',
  },
});
