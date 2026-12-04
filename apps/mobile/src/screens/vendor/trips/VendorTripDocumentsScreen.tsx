import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  SafeAreaView,
  ScrollView,
  ActivityIndicator,
  Alert,
  Modal,
  TextInput,
} from 'react-native';
import {
  ChevronLeft,
  FileText,
  UploadCloud,
  CheckCircle2,
  Clock,
  Eye,
  ArrowRight,
  ShieldCheck,
  AlertCircle,
  Scale,
  X,
  FileUp,
  Trash2,
  Send,
} from 'lucide-react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { BrandLogoHeader } from '../../../components/BrandLogoHeader';
import { DocumentPickerModal, PickedDocumentResult } from '../../../components/DocumentPickerModal';
import { vendorService } from '../../../services/vendorService';
import { authService } from '../../../services/authService';
import { fetchBackendApi } from '../../../utils/apiConfig';
import { documentWorkflowService } from '../../../services/documentWorkflowService';
import { supabase } from '../../../supabase';
import { uploadDocumentToStorage } from '../../../utils/mobileStorageHelper';

interface VendorTripDocumentsScreenProps {
  tripId: string;
  onBack: () => void;
}

export const VendorTripDocumentsScreen: React.FC<VendorTripDocumentsScreenProps> = ({
  tripId,
  onBack,
}) => {
  const [documents, setDocuments] = useState<any[]>([]);
  const [trip, setTrip] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);

  // Upload weighbill on behalf modal
  const [showWeighbillModal, setShowWeighbillModal] = useState(false);
  const [grossWeight, setGrossWeight] = useState('');
  const [tareWeight, setTareWeight] = useState('');

  // Camera / Image / File picker modal with compression
  const [activePickerSlot, setActivePickerSlot] = useState<{
    type: string;
    title: string;
    refScope: 'VEHICLE' | 'DRIVER' | 'TRIP';
  } | null>(null);
  const [requestedDocLabels, setRequestedDocLabels] = useState<string[]>([]);
  const [showAllSlots, setShowAllSlots] = useState(false);
  const [draftDocs, setDraftDocs] = useState<
    Record<string, { type: string; title: string; refScope: 'VEHICLE' | 'DRIVER' | 'TRIP'; file: PickedDocumentResult }>
  >({});

  const docSlots: Array<{
    type: string;
    matchTypes: string[];
    title: string;
    description: string;
    required: boolean;
    isOnBehalf: boolean;
    refScope: 'VEHICLE' | 'DRIVER' | 'TRIP';
    stage: 'PRE_TRIP' | 'LOADING' | 'DELIVERY';
  }> = [
    {
      type: 'RC',
      matchTypes: ['RC', 'VEHICLE_RC', 'RC_FRONT', 'RC_BACK', 'REGISTRATION_CERTIFICATE'],
      title: 'Vehicle Registration (RC)',
      description: 'Valid Registration Certificate of the assigned vehicle',
      required: true,
      isOnBehalf: false,
      refScope: 'VEHICLE',
      stage: 'PRE_TRIP',
    },
    {
      type: 'INSURANCE',
      matchTypes: ['INSURANCE', 'VEHICLE_INSURANCE', 'COMMERCIAL_INSURANCE'],
      title: 'Commercial Vehicle Insurance',
      description: 'Active comprehensive / third-party commercial motor insurance',
      required: true,
      isOnBehalf: false,
      refScope: 'VEHICLE',
      stage: 'PRE_TRIP',
    },
    {
      type: 'FITNESS',
      matchTypes: ['FITNESS', 'PERMIT', 'NATIONAL_PERMIT', 'FITNESS_CERTIFICATE', 'PUC'],
      title: 'Vehicle Fitness & Permit',
      description: 'Valid Fitness Certificate, National/State Permit & PUC',
      required: true,
      isOnBehalf: false,
      refScope: 'VEHICLE',
      stage: 'PRE_TRIP',
    },
    {
      type: 'LICENCE',
      matchTypes: ['DL', 'DRIVING_LICENCE', 'DRIVER_DL', 'LICENSE', 'LICENCE'],
      title: 'Driver Commercial DL',
      description: 'Valid Heavy Motor Vehicle (HMV) Driving Licence of assigned driver',
      required: true,
      isOnBehalf: false,
      refScope: 'DRIVER',
      stage: 'PRE_TRIP',
    },
    {
      type: 'WAYBILL',
      matchTypes: ['EWAY_BILL', 'E_WAY_BILL', 'EWAYBILL', 'TRANSIT_PERMIT', 'WAYBILL'],
      title: 'E-Waybill / Transit Permit',
      description: 'Official GST E-Waybill or state transit permit (required at loading)',
      required: false,
      isOnBehalf: false,
      refScope: 'TRIP',
      stage: 'LOADING',
    },
    {
      type: 'CLIENT_INVOICE',
      matchTypes: ['DIGITAL_LR', 'LR', 'LORRY_RECEIPT', 'CARGO_INVOICE', 'INVOICE', 'CLIENT_INVOICE'],
      title: 'Digital LR / Cargo Invoice',
      description: 'Lorry Receipt (LR) / Consignment Note or Cargo Invoice (required at loading)',
      required: false,
      isOnBehalf: false,
      refScope: 'TRIP',
      stage: 'LOADING',
    },
    {
      type: 'WEIGHBRIDGE_SLIP',
      matchTypes: ['LOADING_WEIGHBILL', 'WEIGHBRIDGE_SLIP'],
      title: 'Loading Weighbridge Bill (On Behalf of Driver)',
      description: 'Upload weighbridge gross & tare slip at loading yard',
      required: false,
      isOnBehalf: true,
      refScope: 'TRIP',
      stage: 'LOADING',
    },
    {
      type: 'UNLOADING_WEIGHBILL',
      matchTypes: ['UNLOADING_WEIGHBILL', 'WEIGHBRIDGE_SLIP'],
      title: 'Unloading Weighbridge Bill',
      description: 'Destination weighbridge gross & tare slip after unloading',
      required: false,
      isOnBehalf: true,
      refScope: 'TRIP',
      stage: 'DELIVERY',
    },
    {
      type: 'POD_LR',
      matchTypes: ['POD_LR', 'POD'],
      title: 'Signed Proof of Delivery (POD / Consignee Copy)',
      description: 'Counter-signed LR with rubber stamp and receiver seal (at destination)',
      required: false,
      isOnBehalf: false,
      refScope: 'TRIP',
      stage: 'DELIVERY',
    },
    {
      type: 'DELIVERY_RECEIPT',
      matchTypes: ['DELIVERY_RECEIPT'],
      title: 'Unloading Acknowledgment Receipt',
      description: 'Consignee warehouse receiving voucher / gate pass (at unloading)',
      required: false,
      isOnBehalf: false,
      refScope: 'TRIP',
      stage: 'DELIVERY',
    },
  ];

  const loadData = useCallback(async () => {
    try {
      const tripDetails = await vendorService.getTripDetails(tripId);
      setTrip(tripDetails);

      const refIds = Array.from(
        new Set(
          [
            tripId,
            tripDetails?.vehicle?.id,
            tripDetails?.driver?.id,
            tripDetails?.bookingId,
          ]
            .filter(Boolean)
            .map(String)
        )
      );

      if (refIds.length > 0) {
        const { data: allDocs } = await supabase
          .from('documents')
          .select('*')
          .in('reference_id', refIds)
          .order('created_at', { ascending: false });

        setDocuments(
          (allDocs || []).map((d: any) => ({
            id: d.id,
            referenceId: d.reference_id,
            documentType: d.document_type,
            fileUrl: d.file_url,
            fileName: d.file_name,
            status: d.verification_status,
            rejectionReason: d.rejection_reason,
            createdAt: d.created_at,
            uploadedBy: d.uploaded_by,
            uploadResponsibility: d.upload_responsibility,
            metadata: documentWorkflowService.parseNotes(d.rejection_notes),
          }))
        );
      } else {
        const fallbackDocs = await vendorService.getTripDocuments(tripId);
        setDocuments(fallbackDocs);
      }

      // Check local FCM inbox for Admin-requested document labels for this trip
      try {
        const rawInbox = await AsyncStorage.getItem('@necl_fcm_inbox_VENDOR');
        if (rawInbox) {
          const items: any[] = JSON.parse(rawInbox);
          const matching = (items || []).filter(
            (it) =>
              it.notificationType === 'VENDOR_DOC_REQUEST' &&
              (!tripId || String(it.entityId || it.refId || '') === String(tripId))
          );
          const labels: string[] = [];
          matching.forEach((m) => {
            const text = `${m.subtitle || ''} ${m.content || ''}`.toLowerCase();
            docSlots.forEach((s) => {
              if (text.includes(s.title.toLowerCase()) || text.includes(s.type.toLowerCase())) {
                labels.push(s.type);
              }
            });
          });
          setRequestedDocLabels(Array.from(new Set(labels)));
        }
        // Restore any unsaved draft documents for this trip
      try {
        const draftRaw = await AsyncStorage.getItem(`@necl_trip_doc_draft_${tripId}`);
        if (draftRaw) {
          setDraftDocs(JSON.parse(draftRaw) || {});
        }
      } catch {}
    } catch {}
      // Restore any unsaved draft documents for this trip
      try {
        const draftRaw = await AsyncStorage.getItem(`@necl_trip_doc_draft_${tripId}`);
        if (draftRaw) {
          setDraftDocs(JSON.parse(draftRaw) || {});
        }
      } catch {}
    } catch {
      // Keep state
    } finally {
      setLoading(false);
    }
  }, [tripId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleUploadWeighbillOnBehalf = async () => {
    const grossNum = parseFloat(grossWeight);
    const tareNum = parseFloat(tareWeight);
    if (!grossNum || !tareNum || grossNum <= tareNum) {
      Alert.alert('Invalid Weights', 'Please enter valid Gross and Tare weights in MT.');
      return;
    }

    setUploading(true);
    try {
      const session = await authService.getCurrentSession();
      const vendorId = session?.userId || trip?.vendorId || 'VENDOR';
      const vendorName = session?.companyName || session?.fullName || 'Transport Partner';

      const netNum = grossNum - tareNum;
      const fileName = `vendor_weighslip_${tripId.slice(-6)}.pdf`;
      const fileUrl = `https://trucks-storage.s3.ap-south-1.amazonaws.com/vendor_uploads/${fileName}`;

      const res = await vendorService.uploadWeighbillOnBehalfOfDriver({
        bookingId: trip?.bookingId || tripId,
        tripId,
        vendorId,
        vendorName,
        driverId: trip?.driver?.id || 'DRIVER_USER',
        driverName: trip?.driver?.fullName || 'Assigned Driver',
        fileName,
        fileUrl,
        grossWeightMt: grossNum,
        tareWeightMt: tareNum,
        recordedWeightMt: netNum,
      });

      setUploading(false);
      setShowWeighbillModal(false);

      if (res.success) {
        Alert.alert(
          'Document Uploaded',
          'Weighbill uploaded and labeled: "Uploaded by Vendor on Behalf of Driver". Driver independent confirmation remains pending.'
        );
        await loadData();
      } else {
        Alert.alert('Upload Error', res.message);
      }
    } catch (e: any) {
      setUploading(false);
      Alert.alert('Upload Failed', e.message || 'Could not upload weighbill.');
    }
  };

  const saveDraftMap = async (
    nextMap: Record<string, { type: string; title: string; refScope: 'VEHICLE' | 'DRIVER' | 'TRIP'; file: PickedDocumentResult }>
  ) => {
    setDraftDocs(nextMap);
    try {
      await AsyncStorage.setItem(`@necl_trip_doc_draft_${tripId}`, JSON.stringify(nextMap));
    } catch {}
  };

  const handlePickedDocument = async (file: PickedDocumentResult) => {
    if (!activePickerSlot) return;
    const { type, title, refScope } = activePickerSlot;
    setActivePickerSlot(null);
    const nextDraft = {
      ...draftDocs,
      [type]: { type, title, refScope, file },
    };
    await saveDraftMap(nextDraft);
  };

  const handleRemoveDraftDoc = async (type: string) => {
    const nextDraft = { ...draftDocs };
    delete nextDraft[type];
    await saveDraftMap(nextDraft);
  };

  const handleRemoveUploadedDoc = async (docId: string, title: string) => {
    try {
      setUploading(true);
      await supabase.from('documents').delete().eq('id', docId);
      Alert.alert('Removed', `${title} was removed. You can now upload the correct document.`);
      await loadData();
    } catch (e: any) {
      Alert.alert('Remove Failed', e?.message || 'Could not remove uploaded document.');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmitAllDrafts = async () => {
    const entries = Object.values(draftDocs);
    if (entries.length === 0) return;

    setUploading(true);
    try {
      const session = await authService.getCurrentSession().catch(() => null);
      const uploadedTitles: string[] = [];

      for (const entry of entries) {
        const { type, title, refScope, file } = entry;
        const targetRefId =
          refScope === 'VEHICLE' && trip?.vehicle?.id
            ? String(trip.vehicle.id)
            : refScope === 'DRIVER' && trip?.driver?.id
              ? String(trip.driver.id)
              : String(tripId);

        const category =
          refScope === 'VEHICLE'
            ? 'VEHICLE'
            : refScope === 'DRIVER'
              ? 'DRIVER'
              : 'TRIP';

        const cleanExt = (file.fileName.split('.').pop() || 'jpg').toLowerCase();
        const storagePath = `vendors/${targetRefId}/${type.toLowerCase()}-${Date.now()}.${cleanExt}`;

        const uploadRes = await uploadDocumentToStorage({
          uri: file.uri,
          blob: file.blob,
          fileName: file.fileName,
          fileSize: file.fileSize,
          mimeType: file.mimeType,
          storagePath,
        });

        const finalUrl = uploadRes.fileUrl || uploadRes.storagePath || file.uri;

        const dbDocType = type === 'UNLOADING_WEIGHBILL' ? 'WEIGHBRIDGE_SLIP' : type;
        const dbFileName = type === 'UNLOADING_WEIGHBILL' ? `unloading_weighbill_${file.fileName}` : file.fileName;

        const { error: insertErr } = await supabase.from('documents').insert([
          {
            reference_id: targetRefId,
            category,
            document_type: dbDocType,
            file_name: dbFileName,
            file_url: finalUrl,
            file_size: file.fileSize,
            verification_status: 'PENDING',
            uploaded_by: session?.fullName || session?.companyName || 'VENDOR',
          },
        ]);
        if (insertErr) {
          console.warn('Direct documents insert notice:', insertErr.message);
          const fallbackRes = await vendorService.uploadTripDocument({
            tripId: targetRefId,
            documentType: type as any,
            fileUrl: finalUrl,
            uploadedBy: session?.fullName || 'VENDOR',
          });
          if (!fallbackRes.success) {
            throw new Error(insertErr.message || 'Could not save document record.');
          }
        }
        uploadedTitles.push(title);
      }

      await saveDraftMap({});

      // Automatically notify Driver, Vendor & Admin audit log
      const summary = uploadedTitles.join(', ');
      if (trip?.driver?.id) {
        fetchBackendApi('/notifications/send-push', {
          method: 'POST',
          body: JSON.stringify({
            userId: trip.driver.id,
            role: 'DRIVER',
            title: 'Trip Documents Submitted',
            body: `Transporter uploaded ${summary} for Trip #${tripId.slice(0, 8)}.`,
            notificationType: 'TRIP_DOCS_UPLOADED',
            category: 'compliance',
            entityType: 'TRIP',
            entityId: tripId,
            deepLink: 'DRIVER_TRIP_DETAILS',
          }),
        }).catch(() => {});
      }
      if (trip?.vendorId || session?.userId) {
        fetchBackendApi('/notifications/send-push', {
          method: 'POST',
          body: JSON.stringify({
            userId: trip?.vendorId || session?.userId,
            role: 'VENDOR',
            title: 'Documents Sent for Admin Approval',
            body: `Submitted ${summary} for Trip #${tripId.slice(0, 8)}.`,
            notificationType: 'TRIP_DOCS_UPLOADED',
            category: 'compliance',
            entityType: 'TRIP',
            entityId: tripId,
            deepLink: 'VENDOR_TRIP_DOCUMENTS',
          }),
        }).catch(() => {});
      }
      try {
        await supabase.from('audit_logs').insert([
          {
            user_id: session?.userId || 'VENDOR',
            user_role: 'VENDOR',
            action: 'VENDOR_SUBMITTED_TRIP_DOCS',
            entity_type: 'TRIP',
            entity_id: tripId,
            payload_after: { submitted_docs: uploadedTitles },
          },
        ]);
      } catch {}

      Alert.alert(
        'Submitted for Approval',
        `${uploadedTitles.length} document(s) saved to database and sent to Admin for verification. Driver & Vendor notified.`
      );
      await loadData();
    } catch (e: any) {
      Alert.alert('Submit Error', e?.message || 'Could not submit draft documents.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.scrollContainer} bounces={false}>
        {/* Clean Light Top Bar */}
        <View style={styles.topBar}>
          <TouchableOpacity style={styles.backBtn} onPress={onBack} accessibilityLabel="Back">
            <ChevronLeft size={22} color="#0F172A" />
          </TouchableOpacity>
          <View style={styles.topBarCenter}>
            <BrandLogoHeader size="sm" theme="light" showSubtitle={false} />
          </View>
          <View style={{ width: 38 }} />
        </View>

        {/* Content */}
        <View style={styles.contentWrap}>
          <View style={styles.headingWrap}>
            <Text style={styles.titleText}>
              Trip &amp; Driver <Text style={styles.goldText}>Documents</Text>
            </Text>
            <Text style={styles.subText}>
              Upload pre-trip clearance, vehicle/driver KYC, and delivery POD documents using Camera, Gallery, or Files with automatic clarity-preserving compression.
            </Text>
          </View>

          {uploading && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#FFF7ED', padding: 12, borderRadius: 10, marginBottom: 12, borderWidth: 1, borderColor: '#FED7AA' }}>
              <ActivityIndicator size="small" color="#F05A22" />
              <Text style={{ fontSize: 12.5, fontWeight: '700', color: '#9A3412' }}>Compressing &amp; uploading document...</Text>
            </View>
          )}

          {/* Compliance Notice */}
          <View style={styles.noticeBox}>
            <ShieldCheck size={16} color="#F05A22" />
            <Text style={styles.noticeText}>
              Uploaded photos are automatically compressed to save mobile data while preserving sharp, readable text for Admin verification.
            </Text>
          </View>

          {/* Filter Header: Show Only Requested vs All */}
          {requestedDocLabels.length > 0 && (
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
              <Text style={{ fontSize: 12.5, fontWeight: '700', color: '#0F172A' }}>
                {showAllSlots ? `All Trip & Driver Documents (${docSlots.length})` : `Requested Documents (${requestedDocLabels.length})`}
              </Text>
              <TouchableOpacity onPress={() => setShowAllSlots((p) => !p)} activeOpacity={0.7}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: '#F05A22' }}>
                  {showAllSlots ? 'Show Only Requested' : 'Show All Documents'}
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {/* Document Slots */}
          <View style={styles.slotsCol}>
            {[...docSlots]
              .filter((slot) => {
                if (showAllSlots) return true;
                if (draftDocs[slot.type]) return true;
                if (requestedDocLabels.length > 0) {
                  return requestedDocLabels.includes(slot.type);
                }
                const tripStatus = String(trip?.tripStatus || '').toUpperCase();
                const isLoadingStage = [
                  'AT_LOADING',
                  'LOADING_STARTED',
                  'LOADING_COMPLETED',
                  'TRIP_STARTED',
                  'IN_TRANSIT',
                  'REACHED_DESTINATION',
                  'AT_UNLOADING',
                  'UNLOADING_STARTED',
                  'UNLOADING_COMPLETED',
                  'COMPLETED',
                ].includes(tripStatus);
                const isDeliveryStage = [
                  'REACHED_DESTINATION',
                  'AT_UNLOADING',
                  'UNLOADING_STARTED',
                  'UNLOADING_COMPLETED',
                  'COMPLETED',
                ].includes(tripStatus);

                if (slot.stage === 'LOADING' && !isLoadingStage) return false;
                if (slot.stage === 'DELIVERY' && !isDeliveryStage) return false;
                return true;
              })
              .sort((a, b) => {
                const aReq = requestedDocLabels.includes(a.type) ? 0 : 1;
                const bReq = requestedDocLabels.includes(b.type) ? 0 : 1;
                return aReq - bReq;
              })
              .map((slot) => {
              const uploadedDoc = documents.find((d) => {
                const dt = String(d.documentType || '').toUpperCase();
                return slot.matchTypes.some((m) => dt === m || dt.includes(m));
              });
              const draftEntry = draftDocs[slot.type];
              const isAdminRequested = requestedDocLabels.includes(slot.type);

              const isVendorOnBehalf =
                uploadedDoc?.uploadResponsibility === 'VENDOR_ON_BEHALF_OF_DRIVER' ||
                uploadedDoc?.metadata?.uploaderRole === 'VENDOR_ON_BEHALF_OF_DRIVER';
              const isDriverConfirmed =
                uploadedDoc &&
                (uploadedDoc.metadata?.driverConfirmed ||
                  uploadedDoc.uploadResponsibility === 'DRIVER');

              return (
                <View
                  key={slot.type}
                  style={[
                    styles.slotCard,
                    (isAdminRequested || draftEntry) && { borderColor: '#F05A22', borderWidth: 1.5, backgroundColor: '#FFFDFB' },
                  ]}
                >
                  {isAdminRequested && (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 8, backgroundColor: '#FFF7ED', alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, borderWidth: 1, borderColor: '#FED7AA' }}>
                      <AlertCircle size={12} color="#EA580C" />
                      <Text style={{ fontSize: 10.5, fontWeight: '800', color: '#EA580C' }}>Requested by Admin</Text>
                    </View>
                  )}
                  <View style={styles.slotHeader}>
                    <View style={styles.slotIconBox}>
                      {slot.type === 'WEIGHBRIDGE_SLIP' ? (
                        <Scale size={18} color="#F05A22" />
                      ) : (
                        <FileText size={18} color="#F05A22" />
                      )}
                    </View>

                    <View style={{ flex: 1 }}>
                      <Text style={styles.slotTitle}>{slot.title}</Text>
                      <Text style={styles.slotSub}>{slot.description}</Text>
                    </View>

                    {draftEntry ? (
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#EFF6FF', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 4 }}>
                        <Clock size={12} color="#2563EB" />
                        <Text style={{ fontSize: 10, fontWeight: '800', color: '#1D4ED8' }}>Draft Saved</Text>
                      </View>
                    ) : uploadedDoc ? (
                      <View style={styles.badgeSuccess}>
                        <CheckCircle2 size={13} color="#15803D" />
                        <Text style={styles.badgeSuccessText}>
                          {String(uploadedDoc.status || '').toUpperCase() === 'APPROVED' || String(uploadedDoc.status || '').toUpperCase() === 'VERIFIED'
                            ? 'Verified'
                            : slot.type === 'WEIGHBRIDGE_SLIP' && !isDriverConfirmed
                              ? 'Uploaded (Driver Pending)'
                              : 'Pending Review'}
                        </Text>
                      </View>
                    ) : (
                      <View style={styles.badgePending}>
                        <Clock size={13} color="#B45309" />
                        <Text style={styles.badgePendingText}>
                          {slot.required ? 'Pending' : 'Optional'}
                        </Text>
                      </View>
                    )}
                  </View>

                  {/* Draft File Preview + Remove */}
                  {draftEntry && (
                    <View style={{ marginTop: 10, backgroundColor: '#F8FAFC', borderRadius: 8, padding: 10, borderWidth: 1, borderColor: '#E2E8F0', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontSize: 12, fontWeight: '700', color: '#0F172A' }} numberOfLines={1}>
                          {draftEntry.file.fileName}
                        </Text>
                        <Text style={{ fontSize: 11, color: '#64748B', marginTop: 2 }}>
                          {draftEntry.file.fileSize}{draftEntry.file.isCompressed && draftEntry.file.compressionRatio ? ` • ${draftEntry.file.compressionRatio}` : ''}
                        </Text>
                      </View>
                      <TouchableOpacity
                        onPress={() => handleRemoveDraftDoc(slot.type)}
                        style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6, backgroundColor: '#FEF2F2', borderWidth: 1, borderColor: '#FECACA' }}
                      >
                        <Trash2 size={13} color="#DC2626" />
                        <Text style={{ fontSize: 11.5, fontWeight: '700', color: '#DC2626' }}>Remove</Text>
                      </TouchableOpacity>
                    </View>
                  )}

                  {/* Label for vendor on behalf */}
                  {uploadedDoc && isVendorOnBehalf && (
                    <View style={styles.behalfTag}>
                      <Text style={styles.behalfTagText}>
                        Uploaded by Vendor on Behalf of Driver
                      </Text>
                      {!isDriverConfirmed && (
                        <Text style={styles.behalfTagNotice}>
                          ⏳ Driver independent weight confirmation is still pending.
                        </Text>
                      )}
                    </View>
                  )}

                  {/* Action Buttons */}
                  <View style={[styles.slotActionRow, { flexDirection: 'row', gap: 8 }]}>
                    <TouchableOpacity
                      style={[styles.uploadBtn, { flex: 1 }]}
                      onPress={() =>
                        setActivePickerSlot({
                          type: slot.type,
                          title: slot.title,
                          refScope: slot.refScope,
                        })
                      }
                      activeOpacity={0.85}
                    >
                      <UploadCloud size={15} color="#FFFFFF" />
                      <Text style={styles.uploadBtnText}>
                        {draftEntry ? 'Change File' : uploadedDoc ? 'Replace (Camera / Image / File)' : 'Upload (Camera / Image / File)'}
                      </Text>
                    </TouchableOpacity>

                    {uploadedDoc && !draftEntry && String(uploadedDoc.status || '').toUpperCase() !== 'APPROVED' && String(uploadedDoc.status || '').toUpperCase() !== 'VERIFIED' && (
                      <TouchableOpacity
                        onPress={() => handleRemoveUploadedDoc(uploadedDoc.id, slot.title)}
                        style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 12, borderRadius: 8, backgroundColor: '#FEF2F2', borderWidth: 1, borderColor: '#FECACA' }}
                        activeOpacity={0.85}
                      >
                        <Trash2 size={14} color="#DC2626" />
                        <Text style={{ fontSize: 12, fontWeight: '700', color: '#DC2626' }}>Remove</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
              );
            })}
          </View>

          {/* Submit Drafts Button */}
          {Object.keys(draftDocs).length > 0 && (
            <TouchableOpacity
              style={{
                marginTop: 18,
                backgroundColor: '#16A34A',
                paddingVertical: 14,
                borderRadius: 12,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                opacity: uploading ? 0.65 : 1,
              }}
              disabled={uploading}
              onPress={handleSubmitAllDrafts}
              activeOpacity={0.85}
            >
              <Send size={16} color="#FFFFFF" />
              <Text style={{ color: '#FFFFFF', fontSize: 14, fontWeight: '800' }}>
                Submit {Object.keys(draftDocs).length} Document(s) for Admin Approval
              </Text>
            </TouchableOpacity>
          )}
        </View>
      </ScrollView>

      {/* ── Weighbill On Behalf Modal ── */}
      <Modal
        visible={showWeighbillModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowWeighbillModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeaderRow}>
              <Text style={styles.modalTitle}>Upload Weighbill on Driver Behalf</Text>
              <TouchableOpacity onPress={() => setShowWeighbillModal(false)} style={styles.closeBtn}>
                <X size={20} color="#64748B" />
              </TouchableOpacity>
            </View>

            <View style={styles.labelNoticeBox}>
              <Text style={styles.labelNoticeBadge}>Notice:</Text>
              <Text style={styles.labelNoticeHighlight}>"Uploaded by Vendor on Behalf of Driver"</Text>
              <Text style={styles.labelNoticeDesc}>
                This upload will identify your vendor organization as the submitting entity. Driver confirmation will remain pending until confirmed by the assigned driver in their mobile app.
              </Text>
            </View>

            <View style={styles.inputRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.inputLabel}>Gross Weight (MT) *</Text>
                <TextInput
                  style={styles.textInput}
                  keyboardType="decimal-pad"
                  value={grossWeight}
                  onChangeText={setGrossWeight}
                  placeholder="32.50"
                  placeholderTextColor="#94A3B8"
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.inputLabel}>Tare Weight (MT) *</Text>
                <TextInput
                  style={styles.textInput}
                  keyboardType="decimal-pad"
                  value={tareWeight}
                  onChangeText={setTareWeight}
                  placeholder="12.50"
                  placeholderTextColor="#94A3B8"
                />
              </View>
            </View>

            <View style={styles.netPreviewRow}>
              <Text style={styles.netPreviewLabel}>Net Cargo Weight:</Text>
              <Text style={styles.netPreviewVal}>
                {(Math.max(0, (parseFloat(grossWeight) || 0) - (parseFloat(tareWeight) || 0))).toFixed(2)} MT
              </Text>
            </View>

            <View style={styles.modalFooter}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setShowWeighbillModal(false)}
              >
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.confirmBtn, uploading && styles.btnDisabled]}
                onPress={handleUploadWeighbillOnBehalf}
                disabled={uploading}
              >
                {uploading ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.confirmBtnText}>Submit on Driver Behalf</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Camera / Gallery Image / File Picker Modal with High-Clarity Compression */}
      {activePickerSlot && (
        <DocumentPickerModal
          visible={Boolean(activePickerSlot)}
          documentTitle={activePickerSlot.title}
          docType={activePickerSlot.type}
          onClose={() => setActivePickerSlot(null)}
          onFilePicked={handlePickedDocument}
        />
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  scrollContainer: {
    paddingBottom: 60,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 14,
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
  topBarCenter: {
    alignItems: 'center',
  },
  contentWrap: {
    paddingHorizontal: 16,
    paddingTop: 16,
    zIndex: 2,
  },
  headingWrap: {
    marginBottom: 14,
  },
  titleText: {
    fontSize: 22,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 4,
  },
  goldText: {
    color: '#F05A22',
  },
  subText: {
    fontSize: 12.5,
    color: '#64748B',
    lineHeight: 18,
  },
  noticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFF7ED',
    padding: 12,
    borderRadius: 10,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#FED7AA',
  },
  noticeText: {
    flex: 1,
    fontSize: 11.5,
    color: '#9A3412',
    lineHeight: 16,
  },
  slotsCol: {
    gap: 12,
  },
  slotCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  slotHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  slotIconBox: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: '#FFF7ED',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  slotTitle: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#0F172A',
  },
  slotSub: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  badgeSuccess: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4,
  },
  badgeSuccessText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#15803D',
  },
  badgePending: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4,
  },
  badgePendingText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#B45309',
  },
  behalfTag: {
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 6,
    padding: 8,
    marginTop: 10,
  },
  behalfTagText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#92400E',
  },
  behalfTagNotice: {
    fontSize: 10.5,
    color: '#78350F',
    marginTop: 2,
  },
  slotActionRow: {
    marginTop: 12,
  },
  uploadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#F05A22',
    paddingVertical: 9,
    borderRadius: 8,
  },
  uploadBtnText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 20,
  },
  modalHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  modalTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
  },
  closeBtn: {
    padding: 4,
  },
  labelNoticeBox: {
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 8,
    padding: 12,
    marginBottom: 14,
  },
  labelNoticeBadge: {
    fontSize: 10,
    fontWeight: '800',
    color: '#92400E',
    textTransform: 'uppercase',
  },
  labelNoticeHighlight: {
    fontSize: 13,
    fontWeight: '800',
    color: '#B45309',
    marginTop: 2,
  },
  labelNoticeDesc: {
    fontSize: 11,
    color: '#78350F',
    marginTop: 4,
    lineHeight: 15,
  },
  inputRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 10,
  },
  inputLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#334155',
    marginBottom: 4,
  },
  textInput: {
    height: 42,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    paddingHorizontal: 10,
    fontSize: 13,
    color: '#0F172A',
  },
  netPreviewRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 14,
  },
  netPreviewLabel: {
    fontSize: 12,
    color: '#64748B',
  },
  netPreviewVal: {
    fontSize: 14,
    fontWeight: '800',
    color: '#F05A22',
  },
  modalFooter: {
    flexDirection: 'row',
    gap: 10,
  },
  cancelBtn: {
    flex: 1,
    height: 40,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#64748B',
  },
  confirmBtn: {
    flex: 1.5,
    height: 40,
    borderRadius: 8,
    backgroundColor: '#F05A22',
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  btnDisabled: {
    opacity: 0.6,
  },
});
