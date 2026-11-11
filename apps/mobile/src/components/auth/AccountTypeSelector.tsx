import React from 'react';
import {
  TouchableOpacity,
  View,
  Text,
  StyleSheet,
  ViewStyle,
  StyleProp,
} from 'react-native';
import { ChevronDown } from 'lucide-react-native';
import { MobileRole } from '../../types';

interface AccountTypeSelectorProps {
  selectedRole: MobileRole;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}

export const AccountTypeSelector: React.FC<AccountTypeSelectorProps> = ({
  selectedRole,
  onPress,
  style,
}) => {
  const roleNames: Record<MobileRole, string> = {
    CLIENT: 'Client',
    VENDOR: 'Vendor / Transporter',
    DRIVER: 'Driver',
  };

  return (
    <View style={[styles.wrapper, style]}>
      <Text style={styles.label}>Account Type</Text>
      <TouchableOpacity
        style={styles.inputContainer}
        onPress={onPress}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={`Account type: ${roleNames[selectedRole]}. Tap to change.`}
      >
        <Text style={styles.valueText}>{roleNames[selectedRole]}</Text>
        <ChevronDown size={18} color="#64748B" strokeWidth={2} />
      </TouchableOpacity>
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
  inputContainer: {
    height: 52,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  valueText: {
    fontSize: 15,
    fontWeight: '500',
    color: '#0F172A',
  },
});
