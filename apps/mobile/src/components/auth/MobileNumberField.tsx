import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ViewStyle,
  StyleProp,
  Platform,
} from 'react-native';
import { X } from 'lucide-react-native';

interface MobileNumberFieldProps {
  value: string;
  onChangeText: (text: string) => void;
  label?: string;
  error?: string | null;
  onClear?: () => void;
  autoFocus?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

export const MobileNumberField: React.FC<MobileNumberFieldProps> = ({
  value,
  onChangeText,
  label = 'Mobile Number',
  error,
  onClear,
  autoFocus = false,
  disabled = false,
  style,
}) => {
  const [isFocused, setIsFocused] = useState(false);

  const cleanDigits = value.replace(/[^0-9]/g, '').slice(0, 10);

  const handleChangeText = (raw: string) => {
    const digitsOnly = raw.replace(/[^0-9]/g, '').slice(0, 10);
    onChangeText(digitsOnly);
  };

  const handleClear = () => {
    onChangeText('');
    if (onClear) onClear();
  };

  return (
    <View style={[styles.wrapper, style]}>
      {label ? <Text style={styles.label}>{label}</Text> : null}

      <View
        style={[
          styles.container,
          isFocused && styles.containerFocused,
          error ? styles.containerError : null,
          disabled ? styles.containerDisabled : null,
        ]}
      >
        <View style={styles.countryCodeWrap}>
          <Text style={styles.countryCode}>+91</Text>
        </View>

        <View style={styles.divider} />

        <TextInput
          style={styles.input}
          placeholder="Enter 10-digit number"
          placeholderTextColor="#94A3B8"
          keyboardType="phone-pad"
          maxLength={10}
          value={cleanDigits}
          onChangeText={handleChangeText}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
          autoFocus={autoFocus}
          editable={!disabled}
          accessibilityLabel="Mobile Number"
        />

        {cleanDigits.length > 0 && !disabled && (
          <TouchableOpacity
            style={styles.clearBtn}
            onPress={handleClear}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityLabel="Clear"
          >
            <X size={16} color="#94A3B8" strokeWidth={2} />
          </TouchableOpacity>
        )}
      </View>

      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
    marginBottom: 16,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: '#334155',
    marginBottom: 6,
  },
  container: {
    height: 52,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
  },
  containerFocused: {
    borderColor: '#F4510B',
  },
  containerError: {
    borderColor: '#EF4444',
  },
  containerDisabled: {
    backgroundColor: '#F8FAFC',
    opacity: 0.6,
  },
  countryCodeWrap: {
    paddingRight: 10,
    justifyContent: 'center',
  },
  countryCode: {
    fontSize: 15,
    fontWeight: '600',
    color: '#0F172A',
  },
  divider: {
    width: 1,
    height: 20,
    backgroundColor: '#E2E8F0',
    marginRight: 12,
  },
  input: {
    flex: 1,
    fontSize: 15,
    color: '#0F172A',
    fontWeight: '500',
    letterSpacing: 0.5,
    paddingVertical: Platform.OS === 'ios' ? 4 : 0,
  },
  clearBtn: {
    padding: 4,
  },
  errorText: {
    fontSize: 12,
    color: '#EF4444',
    marginTop: 4,
    marginLeft: 2,
    fontWeight: '500',
  },
});
