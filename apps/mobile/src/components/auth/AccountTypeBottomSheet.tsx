import React from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  TouchableWithoutFeedback,
  Platform,
} from 'react-native';
import { Check, X } from 'lucide-react-native';
import { MobileRole } from '../../types';

interface AccountTypeBottomSheetProps {
  visible: boolean;
  selectedRole: MobileRole;
  onSelectRole: (role: MobileRole) => void;
  onClose: () => void;
}

export const AccountTypeBottomSheet: React.FC<AccountTypeBottomSheetProps> = ({
  visible,
  selectedRole,
  onSelectRole,
  onClose,
}) => {
  const options: { role: MobileRole; label: string; desc: string }[] = [
    { role: 'CLIENT', label: 'Client', desc: 'Book and manage freight shipments' },
    { role: 'VENDOR', label: 'Vendor / Transporter', desc: 'Place bids and manage fleet' },
    { role: 'DRIVER', label: 'Driver', desc: 'View assigned trips and upload ePOD' },
  ];

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <TouchableWithoutFeedback onPress={onClose}>
        <View style={styles.overlay}>
          <TouchableWithoutFeedback>
            <View style={styles.modalCard}>
              {/* Header */}
              <View style={styles.header}>
                <Text style={styles.title}>Select Account Type</Text>
                <TouchableOpacity
                  onPress={onClose}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  accessibilityLabel="Close"
                >
                  <X size={20} color="#64748B" strokeWidth={2} />
                </TouchableOpacity>
              </View>

              {/* Options List */}
              <View style={styles.list}>
                {options.map((item) => {
                  const isSelected = selectedRole === item.role;
                  return (
                    <TouchableOpacity
                      key={item.role}
                      style={[styles.row, isSelected && styles.rowSelected]}
                      onPress={() => {
                        onSelectRole(item.role);
                        onClose();
                      }}
                      activeOpacity={0.7}
                    >
                      <View style={styles.textWrap}>
                        <Text style={[styles.label, isSelected && styles.labelSelected]}>
                          {item.label}
                        </Text>
                        <Text style={styles.desc}>{item.desc}</Text>
                      </View>
                      {isSelected && (
                        <Check size={18} color="#F4510B" strokeWidth={2.5} />
                      )}
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          </TouchableWithoutFeedback>
        </View>
      </TouchableWithoutFeedback>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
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
    padding: 20,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.15,
        shadowRadius: 12,
      },
      android: {
        elevation: 6,
      },
    }),
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
  },
  list: {
    marginTop: 4,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: 8,
    marginVertical: 2,
  },
  rowSelected: {
    backgroundColor: '#FFF7ED',
  },
  textWrap: {
    flex: 1,
    paddingRight: 10,
  },
  label: {
    fontSize: 15,
    fontWeight: '600',
    color: '#1E293B',
    marginBottom: 2,
  },
  labelSelected: {
    color: '#F4510B',
  },
  desc: {
    fontSize: 12,
    color: '#64748B',
  },
});
