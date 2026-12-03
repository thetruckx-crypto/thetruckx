import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  SafeAreaView,
  ScrollView,
  RefreshControl,
  ActivityIndicator,
  Alert,
  Modal,
  Image,
  Linking,
} from 'react-native';
import {
  ChevronLeft,
  FileText,
  ShieldCheck,
  CreditCard,
  Upload,
  Camera,
  Image as ImageIcon,
  FileUp,
  Eye,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Lock,
  X,
} from 'lucide-react-native';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import { driverService } from '../../../services/driverService';
import { supabase } from '../../../supabase';
import { getSecureDocumentSignedUrl } from '../../../utils/mobileStorageHelper';

interface DriverDocumentsScreenProps {
  initialMobile: string;
  driverId?: string;
  onBack: () => void;
  onNavigateCorrection?: () => void;
}

type DocDisplayStatus =
  | 'APPROVED'
  | 'PENDING'
  | 'REJECTED'
  | 'EXPIRED'
  | 'RENEWAL_REQUIRED'
  | 'NOT_UPLOADED';

interface DocDefinition {
  docType: string;
  title: string;
  subtitle: string;
  icon: 'DL' | 'KYC' | 'MED' | 'POLICE';
}

const DRIVER_DOCUMENT_DEFINITIONS: DocDefinition[] = [
  {
    docType: 'DRIVING_LICENCE',
    title: 'Commercial Driving Licence (DL)',
    subtitle: 'Front/back clear scan or renewed licence copy',
    icon: 'DL',
  },
  {
    docType: 'AADHAR_CARD',
    title: 'Aadhaar Identity Proof (UIDAI)',
    subtitle: 'Government-issued identity verification',
    icon: 'KYC',
  },
  {
    docType: 'MEDICAL_FITNESS',
    title: 'Medical Fitness Certificate (Form 1A)',
    subtitle: 'Annual commercial driver medical fitness record',
    icon: 'MED',
  },
  {
    docType: 'POLICE_VERIFICATION',
    title: 'Police Clearance Verification',
    subtitle: 'State police background clearance certificate',
    icon: 'POLICE',
  },
];

function resolveDocumentStatus(
  doc: any | undefined,
  fallbackExpiry?: string | null
): { status: DocDisplayStatus; label: string; bg: string; color: string; border: string } {
  if (!doc || !doc.fileUrl) {
    return {
      status: 'NOT_UPLOADED',
      label: 'Pending Upload',
      bg: '#FFF7ED',
      color: '#EA580C',
      border: '#FED7AA',
    };
  }

  const rawStatus = String(doc.status || 'PENDING').toUpperCase();
  const expiryStr = doc.expiryDate || fallbackExpiry;

  if (expiryStr) {
    const expiryDate = new Date(expiryStr);
    if (!isNaN(expiryDate.getTime())) {
      const now = new Date();
      const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
      if (expiryDate.getTime() < now.getTime()) {
        return {
          status: 'EXPIRED',
          label: 'Expired',
          bg: '#FEF2F2',
          color: '#DC2626',
          border: '#FECACA',
        };
      }
      if (expiryDate.getTime() - now.getTime() <= thirtyDaysMs && rawStatus === 'APPROVED') {
        return {
          status: 'RENEWAL_REQUIRED',
          label: 'Renewal Required',
          bg: '#FFFBEB',
          color: '#D97706',
          border: '#FDE68A',
        };
      }
    }
  }

  if (rawStatus === 'APPROVED' || rawStatus === 'VERIFIED') {
    return {
      status: 'APPROVED',
      label: 'Approved',
      bg: '#ECFDF5',
      color: '#059669',
      border: '#A7F3D0',
    };
  }

  if (rawStatus === 'REJECTED') {
    return {
      status: 'REJECTED',
      label: 'Rejected',
      bg: '#FEF2F2',
      color: '#DC2626',
      border: '#FECACA',
    };
  }

  if (rawStatus === 'EXPIRED') {
    return {
      status: 'EXPIRED',
      label: 'Expired',
      bg: '#FEF2F2',
      color: '#DC2626',
      border: '#FECACA',
    };
  }

  if (rawStatus === 'RENEWAL_REQUIRED') {
    return {
      status: 'RENEWAL_REQUIRED',
      label: 'Renewal Required',
      bg: '#FFFBEB',
      color: '#D97706',
      border: '#FDE68A',
    };
  }

  return {
    status: 'PENDING',
    label: 'Pending',
    bg: '#FFF7ED',
    color: '#EA580C',
    border: '#FED7AA',
  };
}

export const DriverDocumentsScreen: React.FC<DriverDocumentsScreenProps> = ({
  initialMobile,
  driverId,
  onBack,
}) => {
  const [profile, setProfile] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [uploadingDocType, setUploadingDocType] = useState<string | null>(null);
  const [pickerTarget, setPickerTarget] = useState<DocDefinition | null>(null);
  const [previewDoc, setPreviewDoc] = useState<{ title: string; url: string; isPdf: boolean } | null>(
    null
  );

  const loadDocs = useCallback(async () => {
    try {
      const data = await driverService.getDriverProfile(driverId, initialMobile);
      setProfile(data);
    } catch {
      // Keep current state
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [driverId, initialMobile]);

  useEffect(() => {
    loadDocs();
  }, [loadDocs]);

  useEffect(() => {
    const activeId = profile?.id || driverId;
    if (!activeId) return;

    const channel = supabase
      .channel(`driver_documents_${activeId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'documents', filter: `reference_id=eq.${activeId}` },
        () => loadDocs()
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'drivers', filter: `id=eq.${activeId}` },
        () => loadDocs()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [profile?.id, driverId, loadDocs]);

  const handleRefresh = () => {
    setRefreshing(true);
    loadDocs();
  };

  const submitPickedFile = async (
    target: DocDefinition,
    uri: string,
    fileName?: string,
    mimeType?: string
  ) => {
    const activeId = profile?.id || driverId;
    if (!activeId) {
      Alert.alert('Account Not Found', 'Unable to identify driver account for upload.');
      return;
    }

    const existingDoc = findMatchingDoc(target.docType);

    setPickerTarget(null);
    setUploadingDocType(target.docType);
    try {
      const res = await driverService.reuploadDriverDocument(
        activeId,
        existingDoc?.id || '',
        target.docType,
        uri,
        target.docType === 'DRIVING_LICENCE' ? profile?.licenceExpiryDate : undefined,
        { fileName, mimeType }
      );
      if (res.success) {
        Alert.alert('Document Submitted', res.message);
        await loadDocs();
      } else {
        Alert.alert('Upload Failed', res.message || 'Could not upload document.');
      }
    } catch (err: any) {
      Alert.alert('Upload Error', err?.message || 'Unable to upload document.');
    } finally {
      setUploadingDocType(null);
    }
  };

  const handleCaptureCamera = async () => {
    if (!pickerTarget) return;
    const target = pickerTarget;
    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Camera Permission Required', 'Please allow camera access to capture your document.');
        return;
      }
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        quality: 0.85,
      });
      if (!result.canceled && result.assets && result.assets[0]?.uri) {
        const asset = result.assets[0];
        await submitPickedFile(
          target,
          asset.uri,
          asset.fileName || `${target.docType.toLowerCase()}.jpg`,
          asset.mimeType || 'image/jpeg'
        );
      }
    } catch (err: any) {
      Alert.alert('Camera Error', err?.message || 'Unable to open camera.');
    }
  };

  const handlePickGallery = async () => {
    if (!pickerTarget) return;
    const target = pickerTarget;
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Gallery Permission Required', 'Please allow photo library access to select an image.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        quality: 0.85,
      });
      if (!result.canceled && result.assets && result.assets[0]?.uri) {
        const asset = result.assets[0];
        await submitPickedFile(
          target,
          asset.uri,
          asset.fileName || `${target.docType.toLowerCase()}.jpg`,
          asset.mimeType || 'image/jpeg'
        );
      }
    } catch (err: any) {
      Alert.alert('Gallery Error', err?.message || 'Unable to open photo gallery.');
    }
  };

  const handlePickPdfOrFile = async () => {
    if (!pickerTarget) return;
    const target = pickerTarget;
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['application/pdf', 'image/*'],
        copyToCacheDirectory: true,
      });
      if (!result.canceled && result.assets && result.assets[0]?.uri) {
        const asset = result.assets[0];
        await submitPickedFile(
          target,
          asset.uri,
          asset.name || `${target.docType.toLowerCase()}.pdf`,
          asset.mimeType || 'application/pdf'
        );
      }
    } catch (err: any) {
      Alert.alert('File Picker Error', err?.message || 'Unable to pick document file.');
    }
  };

  const handlePreviewDoc = async (title: string, doc: any) => {
    if (!doc?.fileUrl) return;
    try {
      const signed = await getSecureDocumentSignedUrl(doc.fileUrl);
      const url = signed || doc.fileUrl;
      const isPdf = url.toLowerCase().includes('.pdf');
      if (isPdf) {
        await Linking.openURL(url);
        return;
      }
      setPreviewDoc({ title, url, isPdf: false });
    } catch {
      Alert.alert('Preview Unavailable', 'Unable to load document preview.');
    }
  };

  const findMatchingDoc = (docType: string) => {
    const docs = profile?.documents || [];
    const aliasMap: Record<string, string[]> = {
      DRIVING_LICENCE: ['DRIVING_LICENCE', 'LICENCE'],
      AADHAR_CARD: ['AADHAR_CARD', 'AADHAAR'],
      MEDICAL_FITNESS: ['MEDICAL_FITNESS', 'FITNESS'],
      POLICE_VERIFICATION: ['POLICE_VERIFICATION', 'PERMIT'],
    };
    const aliases = aliasMap[docType] || [docType];
    return docs.find(
      (d: any) =>
        aliases.includes(String(d.docType || '').toUpperCase()) ||
        String(d.fileName || '').toUpperCase().startsWith(`${docType}:`)
    );
  };

  const dlDoc = findMatchingDoc('DRIVING_LICENCE');
  const dlStatusInfo = resolveDocumentStatus(dlDoc, profile?.licenceExpiryDate);
  const driverVerificationRaw = String(profile?.status || 'PENDING').toUpperCase();
  const driverStatusBadge =
    driverVerificationRaw === 'APPROVED' || driverVerificationRaw === 'VERIFIED'
      ? { label: 'Verified Driver', bg: '#ECFDF5', color: '#059669' }
      : driverVerificationRaw === 'REJECTED'
        ? { label: 'Verification Rejected', bg: '#FEF2F2', color: '#DC2626' }
        : { label: 'Licence Pending Verification', bg: '#FFF7ED', color: '#EA580C' };

  return (
    <SafeAreaView style={styles.safeArea}>
      {/* Top Header */}
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backBtn} onPress={onBack} accessibilityLabel="Back">
          <ChevronLeft size={22} color="#0F172A" />
        </TouchableOpacity>
        <Text style={styles.topBarTitle}>Driver Documents</Text>
        <View style={{ width: 38 }} />
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor="#F05A22" />
        }
      >
        <View style={styles.headingWrap}>
          <Text style={styles.titleText}>
            Driver <Text style={styles.orangeText}>Credentials & KYC</Text>
          </Text>
          <Text style={styles.subText}>
            Upload, preview, or renew your driving licence and compliance documents using Camera, Gallery, or PDF.
          </Text>
        </View>

        {loading ? (
          <View style={{ padding: 40, alignItems: 'center' }}>
            <ActivityIndicator size="large" color="#F05A22" />
          </View>
        ) : (
          <>
            {/* Main DL Credential Card (Clean TRUCKX White + Orange + Navy Theme) */}
            <View style={styles.dlCard}>
              <View style={styles.dlCardTop}>
                <View style={styles.dlBadge}>
                  <CreditCard size={13} color="#FFFFFF" />
                  <Text style={styles.dlBadgeText}>COMMERCIAL DRIVING LICENCE</Text>
                </View>
                <View style={[styles.statusBadge, { backgroundColor: driverStatusBadge.bg }]}>
                  {driverVerificationRaw === 'APPROVED' ? (
                    <ShieldCheck size={13} color={driverStatusBadge.color} />
                  ) : (
                    <Clock size={13} color={driverStatusBadge.color} />
                  )}
                  <Text style={[styles.statusBadgeText, { color: driverStatusBadge.color }]}>
                    {driverStatusBadge.label}
                  </Text>
                </View>
              </View>

              <Text style={styles.dlNumber}>
                {profile?.licenceNumber || 'Licence Pending'}
              </Text>
              <Text style={styles.dlPilotName}>
                Driver: {profile?.fullName || 'Not provided'}
              </Text>

              <View style={styles.dlFooter}>
                <View>
                  <Text style={styles.dlSubLabel}>VALIDITY EXPIRY</Text>
                  <Text style={styles.dlSubVal}>
                    {profile?.licenceExpiryDate || 'Not set'}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={styles.dlSubLabel}>CONNECTED TRANSPORTER</Text>
                  <Text style={styles.dlSubVal} numberOfLines={1}>
                    {profile?.vendorName || 'Independent Driver'}
                  </Text>
                </View>
              </View>

              {(dlStatusInfo.status !== 'APPROVED' || !profile?.licenceNumber) && (
                <TouchableOpacity
                  style={styles.dlRenewBtn}
                  onPress={() => setPickerTarget(DRIVER_DOCUMENT_DEFINITIONS[0])}
                  disabled={uploadingDocType === 'DRIVING_LICENCE'}
                  activeOpacity={0.85}
                >
                  <Camera size={16} color="#FFFFFF" />
                  <Text style={styles.dlRenewBtnText}>
                    {dlDoc?.fileUrl ? 'Upload Renewed Driving Licence' : 'Capture / Upload Driving Licence'}
                  </Text>
                </TouchableOpacity>
              )}
            </View>

            {/* Document Verification Roster */}
            <View style={styles.sectionHeadingWrap}>
              <Text style={styles.sectionHeading}>Documents On Record</Text>
            </View>

            <View style={styles.docRoster}>
              {DRIVER_DOCUMENT_DEFINITIONS.map((def) => {
                const doc = findMatchingDoc(def.docType);
                const statusInfo = resolveDocumentStatus(
                  doc,
                  def.docType === 'DRIVING_LICENCE' ? profile?.licenceExpiryDate : undefined
                );
                const isUploading = uploadingDocType === def.docType;
                const needsAction =
                  statusInfo.status === 'PENDING' ||
                  statusInfo.status === 'REJECTED' ||
                  statusInfo.status === 'EXPIRED' ||
                  statusInfo.status === 'RENEWAL_REQUIRED' ||
                  statusInfo.status === 'NOT_UPLOADED';

                return (
                  <View key={def.docType} style={styles.docItemCard}>
                    <View style={styles.docTopRow}>
                      <View style={styles.docIconWrap}>
                        {statusInfo.status === 'APPROVED' ? (
                          <CheckCircle2 size={18} color="#059669" />
                        ) : statusInfo.status === 'REJECTED' || statusInfo.status === 'EXPIRED' ? (
                          <AlertTriangle size={18} color="#DC2626" />
                        ) : (
                          <FileText size={18} color="#F05A22" />
                        )}
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.docTitle}>{def.title}</Text>
                        <Text style={styles.docSub}>{def.subtitle}</Text>
                      </View>
                      <View
                        style={[
                          styles.docStatusPill,
                          { backgroundColor: statusInfo.bg, borderColor: statusInfo.border },
                        ]}
                      >
                        <Text style={[styles.docStatusText, { color: statusInfo.color }]}>
                          {statusInfo.label}
                        </Text>
                      </View>
                    </View>

                    {doc?.rejectionReason ? (
                      <View style={styles.rejectionBox}>
                        <Text style={styles.rejectionText}>Reason: {doc.rejectionReason}</Text>
                      </View>
                    ) : null}

                    {doc?.uploadedAt ? (
                      <Text style={styles.uploadedDateText}>
                        Updated: {new Date(doc.uploadedAt).toLocaleDateString()}
                        {doc?.expiryDate ? ` • Expiry: ${doc.expiryDate}` : ''}
                      </Text>
                    ) : null}

                    <View style={styles.docActionsRow}>
                      {doc?.fileUrl ? (
                        <TouchableOpacity
                          style={styles.previewBtn}
                          onPress={() => handlePreviewDoc(def.title, doc)}
                          activeOpacity={0.8}
                        >
                          <Eye size={14} color="#0F172A" />
                          <Text style={styles.previewBtnText}>Preview</Text>
                        </TouchableOpacity>
                      ) : null}

                      <TouchableOpacity
                        style={[
                          styles.uploadActionBtn,
                          !needsAction && styles.replaceActionBtn,
                          isUploading && { opacity: 0.6 },
                        ]}
                        onPress={() => setPickerTarget(def)}
                        disabled={Boolean(uploadingDocType)}
                        activeOpacity={0.85}
                      >
                        {isUploading ? (
                          <ActivityIndicator size="small" color={needsAction ? '#FFFFFF' : '#F05A22'} />
                        ) : (
                          <>
                            {doc?.fileUrl ? (
                              <RefreshCw size={14} color={needsAction ? '#FFFFFF' : '#F05A22'} />
                            ) : (
                              <Upload size={14} color="#FFFFFF" />
                            )}
                            <Text
                              style={[
                                styles.uploadActionText,
                                !needsAction && styles.replaceActionText,
                              ]}
                            >
                              {!doc?.fileUrl
                                ? 'Upload'
                                : statusInfo.status === 'REJECTED'
                                  ? 'Resubmit'
                                  : statusInfo.status === 'EXPIRED' || statusInfo.status === 'RENEWAL_REQUIRED'
                                    ? 'Renew'
                                    : 'Replace'}
                            </Text>
                          </>
                        )}
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              })}
            </View>

            {/* Compliance Guarantee */}
            <View style={styles.complianceCard}>
              <Lock size={16} color="#F05A22" />
              <Text style={styles.complianceText}>
                All uploaded documents are securely stored and synced in real time with THE TRUCKX compliance verification desk.
              </Text>
            </View>
          </>
        )}
      </ScrollView>

      {/* Upload Source Picker Modal (Camera / Gallery / PDF) */}
      <Modal
        visible={Boolean(pickerTarget)}
        transparent
        animationType="fade"
        onRequestClose={() => setPickerTarget(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.pickerModalCard}>
            <View style={styles.pickerHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.pickerTitle}>Upload {pickerTarget?.title}</Text>
                <Text style={styles.pickerSub}>Choose how you want to upload this document</Text>
              </View>
              <TouchableOpacity
                style={styles.modalCloseIconBtn}
                onPress={() => setPickerTarget(null)}
                accessibilityLabel="Close upload options"
              >
                <X size={18} color="#0F172A" />
              </TouchableOpacity>
            </View>

            <TouchableOpacity style={styles.pickerOptionBtn} onPress={handleCaptureCamera} activeOpacity={0.85}>
              <View style={[styles.pickerOptionIcon, { backgroundColor: '#FFF7ED' }]}>
                <Camera size={20} color="#F05A22" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.pickerOptionTitle}>Capture with Camera</Text>
                <Text style={styles.pickerOptionSub}>Take a live photo of your licence or document</Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity style={styles.pickerOptionBtn} onPress={handlePickGallery} activeOpacity={0.85}>
              <View style={[styles.pickerOptionIcon, { backgroundColor: '#EFF6FF' }]}>
                <ImageIcon size={20} color="#2563EB" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.pickerOptionTitle}>Choose from Gallery</Text>
                <Text style={styles.pickerOptionSub}>Select a saved image from your device</Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity style={styles.pickerOptionBtn} onPress={handlePickPdfOrFile} activeOpacity={0.85}>
              <View style={[styles.pickerOptionIcon, { backgroundColor: '#ECFDF5' }]}>
                <FileUp size={20} color="#059669" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.pickerOptionTitle}>Upload PDF / File</Text>
                <Text style={styles.pickerOptionSub}>Select a PDF or document file from storage</Text>
              </View>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Image Preview Modal */}
      <Modal
        visible={Boolean(previewDoc)}
        transparent
        animationType="fade"
        onRequestClose={() => setPreviewDoc(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.previewModalCard}>
            <View style={styles.pickerHeader}>
              <Text style={[styles.pickerTitle, { flex: 1 }]} numberOfLines={1}>
                {previewDoc?.title}
              </Text>
              <TouchableOpacity
                style={styles.modalCloseIconBtn}
                onPress={() => setPreviewDoc(null)}
                accessibilityLabel="Close preview"
              >
                <X size={18} color="#0F172A" />
              </TouchableOpacity>
            </View>
            {previewDoc?.url ? (
              <Image
                source={{ uri: previewDoc.url }}
                style={styles.previewImage}
                resizeMode="contain"
              />
            ) : null}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  topBarTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 40,
  },
  headingWrap: {
    marginBottom: 16,
  },
  titleText: {
    fontSize: 22,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 4,
  },
  orangeText: {
    color: '#F05A22',
  },
  subText: {
    fontSize: 12.5,
    color: '#64748B',
    lineHeight: 18,
  },
  dlCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#FED7AA',
    padding: 16,
    marginBottom: 20,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  dlCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
  },
  dlBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F05A22',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 6,
  },
  dlBadgeText: {
    color: '#FFFFFF',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 6,
  },
  statusBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  dlNumber: {
    color: '#F05A22',
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: 1,
    marginBottom: 4,
  },
  dlPilotName: {
    color: '#0F172A',
    fontSize: 13.5,
    fontWeight: '600',
    marginBottom: 14,
  },
  dlFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    paddingTop: 12,
  },
  dlSubLabel: {
    color: '#64748B',
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  dlSubVal: {
    color: '#0F172A',
    fontSize: 12.5,
    fontWeight: '700',
    marginTop: 2,
    maxWidth: 165,
  },
  dlRenewBtn: {
    marginTop: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#F05A22',
    paddingVertical: 11,
    borderRadius: 10,
  },
  dlRenewBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  sectionHeadingWrap: {
    marginBottom: 10,
  },
  sectionHeading: {
    color: '#0F172A',
    fontSize: 14,
    fontWeight: '700',
  },
  docRoster: {
    gap: 12,
    marginBottom: 18,
  },
  docItemCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 14,
  },
  docTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  docIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  docTitle: {
    color: '#0F172A',
    fontSize: 13.5,
    fontWeight: '700',
  },
  docSub: {
    color: '#64748B',
    fontSize: 11.5,
    marginTop: 2,
  },
  docStatusPill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
  },
  docStatusText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  rejectionBox: {
    marginTop: 8,
    backgroundColor: '#FEF2F2',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  rejectionText: {
    color: '#DC2626',
    fontSize: 11.5,
    fontWeight: '600',
  },
  uploadedDateText: {
    marginTop: 8,
    fontSize: 11,
    color: '#64748B',
  },
  docActionsRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  previewBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  previewBtnText: {
    color: '#0F172A',
    fontSize: 12,
    fontWeight: '600',
  },
  uploadActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F05A22',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 8,
  },
  replaceActionBtn: {
    backgroundColor: '#FFF7ED',
    borderWidth: 1,
    borderColor: '#F05A22',
  },
  uploadActionText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  replaceActionText: {
    color: '#F05A22',
  },
  complianceCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: '#FFF7ED',
    borderWidth: 1,
    borderColor: '#FFEDD5',
    borderRadius: 12,
    padding: 12,
  },
  complianceText: {
    flex: 1,
    color: '#0F172A',
    fontSize: 11.5,
    lineHeight: 17,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  pickerModalCard: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  pickerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
    gap: 10,
  },
  pickerTitle: {
    fontSize: 15.5,
    fontWeight: '800',
    color: '#0F172A',
  },
  pickerSub: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  modalCloseIconBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickerOptionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
    marginBottom: 10,
  },
  pickerOptionIcon: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickerOptionTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#0F172A',
  },
  pickerOptionSub: {
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 1,
  },
  previewModalCard: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
  },
  previewImage: {
    width: '100%',
    height: 360,
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
  },
});
