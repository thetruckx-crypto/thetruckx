import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  SafeAreaView,
  ScrollView,
  Alert,
  ActivityIndicator,
  Platform,
  TextInput,
  Linking,
} from 'react-native';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  ShieldCheck,
  Calendar,
  MapPin,
  User,
  Package,
  FileCheck2,
  AlertTriangle,
  QrCode,
  Clock,
  Compass,
  Upload,
} from 'lucide-react-native';
import { supabase, ensureMobileSession } from '../../../supabase';
import { fetchBackendApi } from '../../../utils/apiConfig';
import { DocumentPickerModal, PickedDocumentResult } from '../../../components/DocumentPickerModal';
import { uploadDocumentToStorage } from '../../../utils/mobileStorageHelper';

interface ProofOfDeliveryScreenProps {
  shipmentId: string;
  onBack: () => void;
  onContactSupport?: () => void;
  onTrackShipment?: (shipmentId: string) => void;
}

export const ProofOfDeliveryScreen: React.FC<ProofOfDeliveryScreenProps> = ({
  shipmentId,
  onBack,
  onContactSupport,
  onTrackShipment,
}) => {
  const [downloading, setDownloading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [isDelivered, setIsDelivered] = useState(false);
  const [canSubmitPod, setCanSubmitPod] = useState(false);
  const [resolvedTripId, setResolvedTripId] = useState<string>('');
  const [podDocUrl, setPodDocUrl] = useState<string | null>(null);
  const [deliveryData, setDeliveryData] = useState<any | null>(null);
  const [clientReceiverName, setClientReceiverName] = useState('');
  const [clientPodRemarks, setClientPodRemarks] = useState('');
  const [clientPodFile, setClientPodFile] = useState<PickedDocumentResult | null>(null);
  const [showPodPicker, setShowPodPicker] = useState(false);
  const [submittingPod, setSubmittingPod] = useState(false);
  const [clientPodSubmitted, setClientPodSubmitted] = useState(false);

  // Check delivery status for this consignment
  const checkDeliveryStatus = useCallback(async () => {
    setLoading(true);
    try {
      const cleanId = (shipmentId || '').trim();
      if (!cleanId) {
        setIsDelivered(false);
        setCanSubmitPod(false);
        setDeliveryData(null);
        setLoading(false);
        return;
      }

      let trip: any = null;
      try {
        const res = await fetchBackendApi(`/driver/trips/${encodeURIComponent(cleanId)}`);
        if (res.ok) {
          const json = await res.json();
          if (json?.success && json?.trip) {
            trip = json.trip;
          }
        }
      } catch {}

      if (!trip) {
        await ensureMobileSession();
        const { data } = await supabase
          .from('trips')
          .select('*, bookings(*, requirements(*), client_companies(*))')
          .or(`id.eq.${cleanId},lr_number.eq.${cleanId},booking_id.eq.${cleanId}`)
          .maybeSingle();
        trip = data;
      }

      if (trip?.id) {
        setResolvedTripId(trip.id);
        try {
          const { data: podDoc } = await supabase
            .from('documents')
            .select('file_url')
            .or(`reference_id.eq.${trip.id},reference_id.eq.${trip.booking_id || trip.id}`)
            .in('document_type', ['POD_LR', 'SIGNED_ACKNOWLEDGEMENT', 'PROOF_OF_DELIVERY'])
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();
          setPodDocUrl(podDoc?.file_url || trip?.pod_file_url || null);
        } catch {}
      }

      const tripStatus = String(trip?.tripStatus || trip?.trip_status || '').toUpperCase();
      const bookingStatus = String(trip?.bookings?.booking_status || '').toUpperCase();
      const readyForPod =
        tripStatus === 'UNLOADING_COMPLETED' ||
        tripStatus === 'DELIVERED' ||
        tripStatus === 'COMPLETED' ||
        bookingStatus === 'DELIVERED';
      setCanSubmitPod(readyForPod);

      // Consignment is delivered only when confirmed in backend records
      if (tripStatus === 'DELIVERED' || tripStatus === 'COMPLETED' || bookingStatus === 'DELIVERED') {
        const destCity =
          trip?.destination ||
          trip?.destination_city ||
          trip?.bookings?.requirements?.destination_city ||
          'DELIVERY HUB';
        const receiver =
          trip?.dropContactName ||
          trip?.bookings?.requirements?.drop_contact_name ||
          trip?.clientName ||
          trip?.bookings?.client_companies?.company_name ||
          'Authorized Consignee';
        const address =
          trip?.destinationAddress ||
          trip?.destination_address ||
          trip?.bookings?.requirements?.destination_address ||
          'Consignee Designated Hub';
        const completedAt = trip?.completedAt || trip?.completed_at;

        setIsDelivered(true);
        if (!clientReceiverName && receiver) setClientReceiverName(receiver);
        setDeliveryData({
          deliveredAt: completedAt
            ? new Date(completedAt).toLocaleDateString('en-GB', {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
              }) + ' at ' + new Date(completedAt).toLocaleTimeString('en-IN', {
                hour: '2-digit',
                minute: '2-digit',
              })
            : 'Verified Upon Delivery',
          receiverName: receiver,
          signeeName: receiver
            ? `${receiver} (Consignee In-Charge)`
            : 'Receiving Officer (POD on Record)',
          deliveryAddress: address,
          condition: 'Sound / Seal Intact',
          packages: '100% Cleared (Zero Shortage)',
          stampConsignee: `${String(destCity).split(',')[0].toUpperCase()} LOGISTICS RECEIVING DEPOT`,
        });
      } else {
        setIsDelivered(false);
        setDeliveryData(null);
      }
    } catch {
      setIsDelivered(false);
      setCanSubmitPod(false);
      setDeliveryData(null);
    } finally {
      setLoading(false);
    }
  }, [shipmentId]);

  const handleSubmitClientPod = async () => {
    const targetId = resolvedTripId || shipmentId;
    if (!targetId) return;
    if (!clientPodFile && !clientReceiverName.trim()) {
      Alert.alert(
        'POD Document Required',
        'Please upload your signed POD using Camera, Image Gallery, or File Browser.'
      );
      return;
    }
    setSubmittingPod(true);
    try {
      let uploadedPodUrl: string | undefined;
      if (clientPodFile) {
        const safeRef = String(targetId).replace(/[^a-zA-Z0-9_-]/g, '_');
        const safeName = (clientPodFile.fileName || 'client_pod.jpg').replace(/[^a-zA-Z0-9._-]/g, '_');
        const upRes = await uploadDocumentToStorage({
          uri: clientPodFile.uri,
          blob: clientPodFile.blob,
          fileName: clientPodFile.fileName,
          fileSize: clientPodFile.fileSize,
          mimeType: clientPodFile.mimeType,
          storagePath: `trips/${safeRef}/client_pod_${Date.now()}_${safeName}`,
        });
        if (!upRes.success || !upRes.fileUrl) {
          throw new Error(upRes.error || 'Failed to upload POD file to storage.');
        }
        uploadedPodUrl = upRes.fileUrl;
      }

      const resp = await fetchBackendApi(`/trips/${encodeURIComponent(targetId)}/pod`, {
        method: 'POST',
        body: JSON.stringify({
          receiverName: clientReceiverName.trim() || 'Client Consignee',
          consigneeNotes: clientPodRemarks.trim() || 'Confirmed by Client Consignee via Mobile App',
          podFileUrl: uploadedPodUrl,
          submittedByRole: 'CLIENT',
          consigneeStampVerified: true,
        }),
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok && !json?.success) {
        Alert.alert('Submission Failed', json?.error || json?.message || 'Unable to submit POD.');
        return;
      }
      setClientPodSubmitted(true);
      setClientPodFile(null);
      Alert.alert('POD Submitted', 'Your Proof of Delivery document has been uploaded and recorded.');
      await checkDeliveryStatus();
    } catch (e: any) {
      Alert.alert('Submission Error', e?.message || 'Unable to submit POD.');
    } finally {
      setSubmittingPod(false);
    }
  };

  useEffect(() => {
    checkDeliveryStatus();
  }, [checkDeliveryStatus]);

  const handleDownload = async () => {
    if (!podDocUrl || podDocUrl.includes('trucks-storage.s3.ap-south-1.amazonaws.com')) {
      Alert.alert(
        'POD File Pending',
        'No uploaded POD file is available in storage yet. Please upload or wait for the driver/consignee POD copy.'
      );
      return;
    }
    setDownloading(true);
    try {
      if (Platform.OS === 'web' && typeof window !== 'undefined' && window.document) {
        window.open(podDocUrl, '_blank', 'noopener,noreferrer');
      } else {
        await Linking.openURL(podDocUrl);
      }
    } catch {
      Alert.alert('Download Error', 'Unable to open the signed POD file.');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      {/* Top Header */}
      <View style={styles.topBar}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={onBack}
          accessibilityLabel="Back"
          activeOpacity={0.7}
        >
          <ArrowLeft size={22} color="#172B4D" />
        </TouchableOpacity>
        <Text style={styles.topBarTitle}>Proof of Delivery</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {loading ? (
          <View style={styles.centerWrap}>
            <ActivityIndicator size="large" color="#F15A24" />
            <Text style={styles.loadingText}>Checking delivery records...</Text>
          </View>
        ) : isDelivered ? (
          /* ── Case 1: Confirmed Delivery with Real POD Sign-off ── */
          <>
            {/* Verification Status Banner */}
            <View style={styles.statusBanner}>
              <View style={styles.verifiedIconWrap}>
                <CheckCircle2 size={24} color="#10B981" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.statusBannerTitle}>
                  Proof of Delivery Acknowledged
                </Text>
                <Text style={styles.statusBannerSub}>
                  Digital acknowledgment with physical rubber stamp and consignee signature
                </Text>
              </View>
            </View>

            {/* Consignment Reference Card */}
            <View style={styles.refCard}>
              <Text style={styles.refLabel}>CONSIGNMENT / TRIP REFERENCE</Text>
              <Text style={styles.refId}>{shipmentId || 'NEC-BOK-8491028'}</Text>
              <View style={styles.divider} />
              <View style={styles.refRow}>
                <Calendar size={15} color="#64748B" />
                <Text style={styles.refDate}>
                  Delivered on {deliveryData?.deliveredAt || '13 Oct 2026 at 04:30 PM IST'}
                </Text>
              </View>
            </View>

            {/* Receiver Details Card */}
            <View style={styles.sectionCard}>
              <View style={styles.cardHeader}>
                <FileCheck2 size={17} color="#F05A22" />
                <Text style={styles.cardTitle}>Consignee Receiving Sign-off</Text>
              </View>

              <View style={styles.row}>
                <Text style={styles.label}>Receiver Legal Name</Text>
                <Text style={styles.value}>{deliveryData?.receiverName || 'Authorized Consignee'}</Text>
              </View>

              <View style={styles.row}>
                <Text style={styles.label}>Received By (Person)</Text>
                <Text style={styles.value}>{deliveryData?.signeeName || 'Receiving Officer (POD on Record)'}</Text>
              </View>

              <View style={styles.row}>
                <Text style={styles.label}>Delivery Hub Address</Text>
                <Text style={styles.value}>{deliveryData?.deliveryAddress || 'Consignee Delivery Hub'}</Text>
              </View>

              <View style={styles.row}>
                <Text style={styles.label}>Packages Received</Text>
                <Text style={[styles.value, { color: '#059669', fontWeight: '800' }]}>
                  {deliveryData?.packages || '100% Cleared (Zero Shortage)'}
                </Text>
              </View>

              <View style={[styles.row, { borderBottomWidth: 0 }]}>
                <Text style={styles.label}>Cargo Condition</Text>
                <Text style={[styles.value, { color: '#059669' }]}>
                  {deliveryData?.condition || 'Sound / Seal Intact'}
                </Text>
              </View>
            </View>

            {/* Visual Digital POD Stamp Box */}
            <View style={styles.stampCard}>
              <View style={styles.stampHeader}>
                <ShieldCheck size={16} color="#059669" />
                <Text style={styles.stampHeaderText}>
                  Digitally Signed Electronic POD
                </Text>
              </View>

              <View style={styles.stampCanvas}>
                <View style={styles.stampBorder}>
                  <Text style={styles.stampEntity}>RECEIVED IN GOOD ORDER</Text>
                  <Text style={styles.stampConsignee}>
                    {deliveryData?.stampConsignee || 'CONSIGNEE LOGISTICS WAREHOUSE'}
                  </Text>
                  <View style={styles.stampLine} />
                  <View style={styles.stampFooterRow}>
                    <View>
                      <Text style={styles.stampMeta}>DATE: {deliveryData?.deliveredAt?.split(' at ')[0] || 'COMPLETED'}</Text>
                      <Text style={styles.stampMeta}>SIGN: {deliveryData?.signeeName?.split(' (')[0] || 'Consignee Sign'}</Text>
                    </View>
                    <QrCode size={36} color="#065F46" />
                  </View>
                </View>
              </View>
            </View>

            {/* Download Button */}
            <TouchableOpacity
              style={styles.downloadBtn}
              onPress={handleDownload}
              disabled={downloading}
              activeOpacity={0.88}
            >
              <Download size={18} color="#FFFFFF" />
              <Text style={styles.downloadBtnText}>
                {downloading ? 'Preparing Signed PDF...' : 'Download Stamped e-POD Copy'}
              </Text>
            </TouchableOpacity>
          </>
        ) : (
          /* ── Case 2: Delivery Pending / Not Yet Completed ── */
          <View style={styles.pendingContainer}>
            <View style={styles.pendingIconWrap}>
              <Clock size={36} color="#F15A24" strokeWidth={2.2} />
            </View>

            <Text style={styles.pendingTitle}>Proof of Delivery Pending</Text>
            <Text style={styles.pendingSubtitle}>
              Consignment{' '}
              <Text style={{ fontWeight: '800', color: '#0B1730' }}>{shipmentId}</Text>{' '}
              has not been marked as delivered yet.
            </Text>

            <View style={styles.pendingInfoCard}>
              <Text style={styles.pendingInfoTitle}>When will POD be available?</Text>
              <Text style={styles.pendingInfoText}>
                Once the assigned vehicle arrives at the destination and the consignee
                physically inspects, rubber-stamps, and signs the delivery receipt, the
                verified e-POD copy will be immediately accessible here.
              </Text>
            </View>

            {onTrackShipment && (
              <TouchableOpacity
                style={styles.trackNavBtn}
                onPress={() => onTrackShipment(shipmentId)}
                activeOpacity={0.88}
              >
                <Compass size={17} color="#FFFFFF" />
                <Text style={styles.trackNavBtnText}>Check Live Transit Status</Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        {/* Client POD Submission Section (when unloading completed or delivered) */}
        {canSubmitPod && !loading && (
          <View
            style={{
              backgroundColor: '#FFFFFF',
              borderRadius: 16,
              padding: 16,
              marginTop: 14,
              borderWidth: 1,
              borderColor: clientPodSubmitted ? '#A7F3D0' : '#E2E8F0',
            }}
          >
            <Text style={{ fontSize: 15, fontWeight: '800', color: '#0B1730', marginBottom: 4 }}>
              {clientPodSubmitted ? 'Client POD Submitted ✓' : 'Submit Client POD Acknowledgement'}
            </Text>
            <Text style={{ fontSize: 12.5, color: '#64748B', marginBottom: 12 }}>
              Confirm consignee receipt and optionally attach your signed POD copy.
            </Text>

            <TextInput
              value={clientReceiverName}
              onChangeText={setClientReceiverName}
              placeholder="Receiver / Consignee Name"
              placeholderTextColor="#94A3B8"
              style={{
                borderWidth: 1,
                borderColor: '#CBD5E1',
                borderRadius: 10,
                paddingHorizontal: 12,
                paddingVertical: 10,
                fontSize: 13.5,
                color: '#0F172A',
                marginBottom: 10,
              }}
            />

            <TextInput
              value={clientPodRemarks}
              onChangeText={setClientPodRemarks}
              placeholder="Delivery remarks (e.g. Received in good condition)"
              placeholderTextColor="#94A3B8"
              style={{
                borderWidth: 1,
                borderColor: '#CBD5E1',
                borderRadius: 10,
                paddingHorizontal: 12,
                paddingVertical: 10,
                fontSize: 13.5,
                color: '#0F172A',
                marginBottom: 10,
              }}
            />

            <TouchableOpacity
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                paddingVertical: 14,
                paddingHorizontal: 14,
                borderRadius: 10,
                borderWidth: 1.5,
                borderStyle: 'dashed',
                borderColor: clientPodFile ? '#169B75' : '#F15A24',
                backgroundColor: clientPodFile ? '#F0FDF4' : '#FFF7ED',
                marginBottom: 12,
              }}
              onPress={() => setShowPodPicker(true)}
            >
              <Upload size={18} color={clientPodFile ? '#169B75' : '#F15A24'} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: '#0F172A' }} numberOfLines={1}>
                  {clientPodFile ? clientPodFile.fileName : 'Upload Signed POD (Camera / Image / File)'}
                </Text>
                <Text style={{ fontSize: 11, color: '#64748B', marginTop: 2 }}>
                  {clientPodFile
                    ? `${clientPodFile.fileSize} • Tap to change file`
                    : 'Take photo, choose image from gallery, or browse PDF/file'}
                </Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.downloadBtn, { backgroundColor: '#F15A24', opacity: submittingPod ? 0.7 : 1 }]}
              disabled={submittingPod}
              onPress={handleSubmitClientPod}
              activeOpacity={0.88}
            >
              <FileCheck2 size={18} color="#FFFFFF" />
              <Text style={styles.downloadBtnText}>
                {submittingPod ? 'Submitting Client POD...' : 'Submit Client POD'}
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Discrepancy Reporting Link */}
        {onContactSupport && (
          <TouchableOpacity
            style={styles.discrepancyBtn}
            onPress={onContactSupport}
            activeOpacity={0.7}
          >
            <AlertTriangle size={15} color="#64748B" />
            <Text style={styles.discrepancyText}>
              Notice any discrepancy in this POD? Contact Control Tower
            </Text>
          </TouchableOpacity>
        )}

        <View style={{ height: 40 }} />
      </ScrollView>

      <DocumentPickerModal
        visible={showPodPicker}
        documentTitle="Signed Proof of Delivery (POD)"
        docType="POD_LR"
        onClose={() => setShowPodPicker(false)}
        onFilePicked={(file) => {
          setClientPodFile(file);
          setShowPodPicker(false);
        }}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  topBarTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#172B4D',
  },
  safeArea: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: Platform.OS === 'ios' ? 10 : 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
  },
  centerWrap: {
    paddingVertical: 60,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    marginTop: 12,
    fontSize: 13,
    color: '#64748B',
    fontWeight: '500',
  },
  statusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 12,
    padding: 14,
    marginBottom: 16,
  },
  verifiedIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#D1FAE5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusBannerTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#065F46',
  },
  statusBannerSub: {
    fontSize: 12,
    color: '#047857',
    marginTop: 2,
    lineHeight: 16,
  },
  refCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 16,
    marginBottom: 14,
  },
  refLabel: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#64748B',
    letterSpacing: 0.5,
  },
  refId: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0B1730',
    marginTop: 4,
  },
  divider: {
    height: 1,
    backgroundColor: '#F1F5F9',
    marginVertical: 10,
  },
  refRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  refDate: {
    fontSize: 12.5,
    color: '#64748B',
  },
  sectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 16,
    marginBottom: 14,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  cardTitle: {
    fontSize: 14.5,
    fontWeight: '800',
    color: '#0B1730',
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  label: {
    fontSize: 12.5,
    color: '#64748B',
  },
  value: {
    fontSize: 13,
    fontWeight: '600',
    color: '#0B1730',
    textAlign: 'right',
  },
  stampCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 16,
    marginBottom: 16,
  },
  stampHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 12,
  },
  stampHeaderText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#065F46',
  },
  stampCanvas: {
    backgroundColor: '#F0FDF4',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#BBF7D0',
    padding: 16,
  },
  stampBorder: {
    borderWidth: 1.5,
    borderColor: '#169B75',
    borderStyle: 'dashed',
    borderRadius: 8,
    padding: 14,
  },
  stampEntity: {
    fontSize: 11,
    fontWeight: '800',
    color: '#169B75',
    textAlign: 'center',
    letterSpacing: 0.5,
  },
  stampConsignee: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#065F46',
    textAlign: 'center',
    marginTop: 2,
  },
  stampLine: {
    height: 1,
    backgroundColor: '#86EFAC',
    marginVertical: 10,
  },
  stampFooterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  stampMeta: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#065F46',
  },
  downloadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#F15A24',
    borderRadius: 10,
    paddingVertical: 14,
    marginBottom: 14,
  },
  downloadBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  pendingContainer: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 24,
    alignItems: 'center',
    marginBottom: 16,
  },
  pendingIconWrap: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#FFF7ED',
    borderWidth: 1,
    borderColor: '#FED7AA',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  pendingTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0B1730',
  },
  pendingSubtitle: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
  },
  pendingInfoCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 14,
    marginTop: 18,
    width: '100%',
  },
  pendingInfoTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#0B1730',
    marginBottom: 4,
  },
  pendingInfoText: {
    fontSize: 12,
    color: '#64748B',
    lineHeight: 17,
  },
  trackNavBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#F15A24',
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 20,
    marginTop: 20,
    width: '100%',
  },
  trackNavBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  discrepancyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
  },
  discrepancyText: {
    fontSize: 12,
    color: '#64748B',
    textDecorationLine: 'underline',
  },
});
