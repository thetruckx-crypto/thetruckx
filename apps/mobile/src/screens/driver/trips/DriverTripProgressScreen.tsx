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
} from 'react-native';
import {
  ChevronLeft,
  Truck,
  MapPin,
  CheckCircle2,
  Navigation,
  Clock,
  ArrowRight,
  ShieldCheck,
  Radio,
  Phone,
  AlertTriangle,
  Camera,
  Upload,
} from 'lucide-react-native';
import * as ImagePicker from 'expo-image-picker';
import { driverService } from '../../../services/driverService';
import { authService } from '../../../services/authService';
import { supabase } from '../../../supabase';
import { DriverTripItem } from '../../../types';
import { formatDisplayId } from '../../../utils/idGenerator';
import {
  TRIP_WORKFLOW_STAGES,
  getTripStageIndex,
  getNextTripStage,
  parseWaypointActor,
} from '../../../constants/tripStages';

interface DriverTripProgressScreenProps {
  tripId: string;
  onBack: () => void;
  onNavigateDeliveryConfirm: (tripId: string) => void;
  onNavigatePodUpload: (tripId: string) => void;
}

export const DriverTripProgressScreen: React.FC<DriverTripProgressScreenProps> = ({
  tripId,
  onBack,
  onNavigateDeliveryConfirm,
  onNavigatePodUpload,
}) => {
  const [trip, setTrip] = useState<DriverTripItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [advancing, setAdvancing] = useState(false);
  const [hasUnloadingWb, setHasUnloadingWb] = useState(false);
  const [uploadingWb, setUploadingWb] = useState(false);

  const loadTrip = useCallback(async () => {
    try {
      const data = await driverService.getTripDetails(tripId);
      setTrip(data);
      if (data) {
        const wbOk = await driverService.hasUnloadingWeighbill(data.id, data.documents);
        setHasUnloadingWb(wbOk);
      }
    } catch {
      // Fallback
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [tripId]);

  useEffect(() => {
    loadTrip();

    const channel = supabase
      .channel(`driver_trip_progress_${tripId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'trips', filter: `id=eq.${tripId}` },
        () => loadTrip()
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'trip_waypoint_events', filter: `trip_id=eq.${tripId}` },
        () => loadTrip()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadTrip, tripId]);

  const handleRefresh = () => {
    setRefreshing(true);
    loadTrip();
  };

  const getMilestones = (currentStatus: string) => {
    const currentIndex = getTripStageIndex(currentStatus);
    const events = trip?.waypointEvents || [];

    return TRIP_WORKFLOW_STAGES.map((stage, index) => {
      const isCompleted = index < currentIndex || (currentStatus === 'COMPLETED' && index === currentIndex);
      const isActive = index === currentIndex && currentStatus !== 'COMPLETED';
      const matchingEvent = events.find((ev) => ev.eventType === stage.id);
      const actor = parseWaypointActor(matchingEvent?.notes);
      return {
        ...stage,
        desc: stage.description,
        isCompleted,
        isActive,
        recordedAt: matchingEvent?.triggeredAt,
        updatedByRole: actor.role,
        updatedByName: actor.name,
      };
    });
  };

  const nextStage = trip ? getNextTripStage(trip.tripStatus) : null;

  const handleUploadUnloadingWeighbill = async (source: 'camera' | 'gallery') => {
    if (!trip || uploadingWb) return;
    try {
      const result =
        source === 'camera'
          ? await ImagePicker.launchCameraAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 0.75 })
          : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 0.75 });
      if (result.canceled || !result.assets?.length) return;
      setUploadingWb(true);
      const asset = result.assets[0];
      const res = await driverService.uploadUnloadingWeighbill({
        tripId: trip.id,
        bookingId: trip.bookingId,
        uri: asset.uri,
        fileName: asset.fileName || `unloading_weighbill_${Date.now().toString().slice(-6)}.jpg`,
      });
      if (!res.success) {
        Alert.alert('Upload Failed', res.message);
        return;
      }
      setHasUnloadingWb(true);
      Alert.alert('Weighbill Uploaded', 'Unloading Weighbill saved. You can now proceed to POD & Delivery Completion.');
      await loadTrip();
    } catch (e: any) {
      Alert.alert('Upload Failed', e?.message || 'Unable to upload unloading weighbill.');
    } finally {
      setUploadingWb(false);
    }
  };

  const executeStageAdvance = async (stageId: string) => {
    if (!trip || advancing) return;

    if ((stageId === 'DELIVERED' || stageId === 'COMPLETED') && !hasUnloadingWb) {
      Alert.alert(
        'Unloading Weighbill Required',
        'Please upload the Unloading Weighbill first before moving to POD / Delivery Completion.'
      );
      return;
    }

    if (stageId === 'DELIVERED') {
      onNavigatePodUpload(trip.id);
      return;
    }

    setAdvancing(true);
    try {
      const session = await authService.getCurrentSession();
      const res = await driverService.updateTripMilestone(trip.id, trip.bookingId, stageId, undefined, {
        userId: session?.userId,
        userName: session?.fullName,
      });
      if (!res.success) {
        if (stageId === 'COMPLETED') {
          onNavigatePodUpload(trip.id);
          return;
        }
        Alert.alert('Update Failed', res.message || 'Unable to update trip stage. Check network and retry.');
        return;
      }
      await loadTrip();
    } finally {
      setAdvancing(false);
    }
  };

  const handleAdvanceStatus = () => {
    if (!trip || !nextStage || advancing) return;

    if (nextStage.requiresConfirmation) {
      Alert.alert(
        `Confirm: ${nextStage.title}`,
        `Are you sure you want to update trip status to "${nextStage.title}"?`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Confirm', onPress: () => executeStageAdvance(nextStage.id) },
        ]
      );
      return;
    }

    executeStageAdvance(nextStage.id);
  };

  const milestones = trip ? getMilestones(trip.tripStatus) : [];

  return (
    <SafeAreaView style={styles.safeArea}>
      {/* Top Bar */}
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backBtn} onPress={onBack} accessibilityLabel="Back">
          <ChevronLeft size={22} color="#172B4D" />
        </TouchableOpacity>
        <Text style={styles.topBarTitle}>Trip Progress</Text>
        <View style={{ width: 38 }} />
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor="#F05A22" />
        }
      >
        {loading ? (
          <View style={{ padding: 40, alignItems: 'center' }}>
            <ActivityIndicator size="large" color="#F05A22" />
          </View>
        ) : !trip ? (
          <View style={{ padding: 40, alignItems: 'center' }}>
            <Text style={{ color: '#FFFFFF' }}>Trip not found.</Text>
          </View>
        ) : (
          <>
            {/* Live Transit Banner */}
            <View style={styles.liveBanner}>
              <View style={styles.bannerTop}>
                <View style={styles.radioPill}>
                  <Radio size={14} color="#10B981" />
                  <Text style={styles.radioText}>GPS TRACKING ACTIVE</Text>
                </View>
                <Text style={styles.tripId}>
                  {trip.tripCode || formatDisplayId('TR', trip.id, trip.startedAt)}
                </Text>
              </View>

              <View style={styles.routeRow}>
                <View style={styles.cityCol}>
                  <Text style={styles.cityLabel}>ORIGIN</Text>
                  <Text style={styles.cityName}>{trip.origin}</Text>
                </View>
                <Truck size={22} color="#F05A22" />
                <View style={[styles.cityCol, { alignItems: 'flex-end' }]}>
                  <Text style={styles.cityLabel}>DESTINATION</Text>
                  <Text style={styles.cityName}>{trip.destination}</Text>
                </View>
              </View>

              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TouchableOpacity
                  style={[styles.gpsNavBtn, { flex: 1, backgroundColor: '#0F172A' }]}
                  onPress={() => driverService.openNavigation(trip.pickupAddress, trip.origin, { label: 'pickup' })}
                  activeOpacity={0.85}
                >
                  <Navigation size={14} color="#FFFFFF" />
                  <Text style={styles.gpsNavText}>Navigate to Pickup</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.gpsNavBtn, { flex: 1 }]}
                  onPress={() =>
                    driverService.openNavigation(trip.destinationAddress, trip.destination, { label: 'destination' })
                  }
                  activeOpacity={0.85}
                >
                  <Navigation size={14} color="#FFFFFF" />
                  <Text style={styles.gpsNavText}>Navigate to Destination</Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Consignment Milestones Stepper */}
            <View style={styles.stepperCard}>
              <Text style={styles.stepperCardTitle}>13-Stage Trip Progression</Text>

              <View style={styles.milestoneList}>
                {milestones.map((m, idx) => {
                  const isLast = idx === milestones.length - 1;

                  return (
                    <View key={m.id} style={styles.milestoneRow}>
                      <View style={styles.indicatorCol}>
                        <View
                          style={[
                            styles.dot,
                            m.isCompleted && styles.dotCompleted,
                            m.isActive && styles.dotActive,
                          ]}
                        >
                          {m.isCompleted ? (
                            <CheckCircle2 size={13} color="#FFFFFF" />
                          ) : m.isActive ? (
                            <View style={styles.activeInnerDot} />
                          ) : (
                            <Text style={styles.inactiveNum}>{idx + 1}</Text>
                          )}
                        </View>
                        {!isLast && (
                          <View
                            style={[
                              styles.connectorLine,
                              m.isCompleted && styles.connectorLineCompleted,
                            ]}
                          />
                        )}
                      </View>

                      <View style={styles.milestoneContent}>
                        <Text
                          style={[
                            styles.milestoneTitle,
                            m.isActive && styles.milestoneTitleActive,
                            m.isCompleted && styles.milestoneTitleCompleted,
                          ]}
                        >
                          {m.step}. {m.title}
                        </Text>
                        <Text style={styles.milestoneDesc}>{m.desc}</Text>
                        {m.recordedAt ? (
                          <Text style={{ fontSize: 11, color: '#64748B', marginTop: 2 }}>
                            {new Date(m.recordedAt).toLocaleString()}
                            {m.updatedByRole ? ` • Updated by ${m.updatedByRole}${m.updatedByName ? ` (${m.updatedByName})` : ''}` : ''}
                          </Text>
                        ) : null}
                      </View>
                    </View>
                  );
                })}
              </View>
            </View>

            {/* Unloading Weighbill Required Card after Unloading */}
            {trip.tripStatus === 'UNLOADING_COMPLETED' && (
              <View
                style={{
                  backgroundColor: hasUnloadingWb ? '#ECFDF5' : '#FFF7ED',
                  borderWidth: 1,
                  borderColor: hasUnloadingWb ? '#A7F3D0' : '#FED7AA',
                  borderRadius: 14,
                  padding: 14,
                  marginBottom: 12,
                }}
              >
                <Text style={{ fontSize: 14, fontWeight: '800', color: hasUnloadingWb ? '#065F46' : '#9A3412', marginBottom: 4 }}>
                  {hasUnloadingWb ? 'Unloading Weighbill Uploaded ✓' : 'Action Required: Upload Unloading Weighbill'}
                </Text>
                <Text style={{ fontSize: 12.5, color: hasUnloadingWb ? '#047857' : '#C2410C', marginBottom: hasUnloadingWb ? 0 : 12 }}>
                  {hasUnloadingWb
                    ? 'You can now proceed to upload signed POD and mark Delivery Completed.'
                    : 'Upload the destination unloading weighbill before proceeding to POD and Delivery Completed.'}
                </Text>
                {!hasUnloadingWb && (
                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    <TouchableOpacity
                      style={{
                        flex: 1,
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 6,
                        backgroundColor: '#F05A22',
                        paddingVertical: 10,
                        borderRadius: 10,
                      }}
                      disabled={uploadingWb}
                      onPress={() => handleUploadUnloadingWeighbill('camera')}
                    >
                      <Camera size={16} color="#FFFFFF" />
                      <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 13 }}>
                        {uploadingWb ? 'Uploading...' : 'Camera'}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={{
                        flex: 1,
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 6,
                        backgroundColor: '#FFFFFF',
                        borderWidth: 1,
                        borderColor: '#FDBA74',
                        paddingVertical: 10,
                        borderRadius: 10,
                      }}
                      disabled={uploadingWb}
                      onPress={() => handleUploadUnloadingWeighbill('gallery')}
                    >
                      <Upload size={16} color="#C2410C" />
                      <Text style={{ color: '#C2410C', fontWeight: '700', fontSize: 13 }}>Gallery</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            )}

            {/* Fast Action CTA */}
            {nextStage && (
              <TouchableOpacity
                style={[styles.goldPillBtn, advancing && styles.goldPillBtnDisabled]}
                onPress={handleAdvanceStatus}
                disabled={advancing}
                activeOpacity={0.85}
              >
                {advancing ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <>
                    <Text style={styles.goldPillText}>
                      Stage {nextStage.step}: {nextStage.actionLabel}
                    </Text>
                    <ArrowRight size={18} color="#FFFFFF" strokeWidth={2.5} />
                  </>
                )}
              </TouchableOpacity>
            )}

            {(trip.tripStatus === 'UNLOADING_COMPLETED' || trip.tripStatus === 'AT_UNLOADING' || trip.tripStatus === 'DELIVERED') && (
              <TouchableOpacity
                style={[styles.goldPillBtn, { backgroundColor: '#0F172A', marginTop: 8, opacity: trip.tripStatus === 'UNLOADING_COMPLETED' && !hasUnloadingWb ? 0.6 : 1 }]}
                onPress={() => {
                  if (trip.tripStatus === 'UNLOADING_COMPLETED' && !hasUnloadingWb) {
                    Alert.alert('Unloading Weighbill Required', 'Please upload the Unloading Weighbill first before proceeding to POD.');
                    return;
                  }
                  onNavigatePodUpload(trip.id);
                }}
                activeOpacity={0.85}
              >
                <Text style={styles.goldPillText}>Proceed to POD Upload</Text>
                <ArrowRight size={18} color="#FFFFFF" strokeWidth={2.5} />
              </TouchableOpacity>
            )}

            {/* Emergency SOS Highway Hotline */}
            <View style={styles.sosCard}>
              <View style={styles.sosLeft}>
                <AlertTriangle size={20} color="#EF4444" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.sosTitle}>Highway Breakdown or Incident?</Text>
                  <Text style={styles.sosSub}>24/7 National Operations Command Center</Text>
                </View>
              </View>
              <TouchableOpacity
                style={styles.callSosBtn}
                onPress={() => driverService.callPhone('18002584567')}
              >
                <Phone size={14} color="#FFFFFF" />
                <Text style={styles.callSosText}>SOS Call</Text>
              </TouchableOpacity>
            </View>
          </>
        )}
      </ScrollView>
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
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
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
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 40,
  },
  liveBanner: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#FDBA74',
    padding: 16,
    marginBottom: 14,
  },
  bannerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  radioPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  radioText: {
    color: '#10B981',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  tripId: {
    color: '#64748B',
    fontSize: 11,
    fontWeight: '700',
  },
  routeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  cityCol: {
    flex: 1,
  },
  cityLabel: {
    color: '#64748B',
    fontSize: 9.5,
    fontWeight: '700',
  },
  cityName: {
    color: '#172B4D',
    fontSize: 16,
    fontWeight: '800',
    marginTop: 2,
  },
  gpsNavBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#F05A22',
    borderRadius: 12,
    height: 44,
  },
  gpsNavText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  stepperCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 16,
    marginBottom: 14,
  },
  stepperCardTitle: {
    color: '#F05A22',
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 14,
  },
  milestoneList: {
    gap: 0,
  },
  milestoneRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    minHeight: 52,
  },
  indicatorCol: {
    alignItems: 'center',
    width: 24,
  },
  dot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#F1F5F9',
    borderWidth: 1.5,
    borderColor: '#7C7E86',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotCompleted: {
    backgroundColor: '#10B981',
    borderColor: '#10B981',
  },
  dotActive: {
    backgroundColor: '#FFEDD5',
    borderColor: '#F05A22',
  },
  activeInnerDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#F05A22',
  },
  inactiveNum: {
    color: '#64748B',
    fontSize: 9.5,
    fontWeight: '700',
  },
  connectorLine: {
    width: 2,
    flex: 1,
    minHeight: 28,
    backgroundColor: '#F1F5F9',
    marginVertical: 2,
  },
  connectorLineCompleted: {
    backgroundColor: '#10B981',
  },
  milestoneContent: {
    flex: 1,
    paddingTop: 1,
    paddingBottom: 12,
  },
  milestoneTitle: {
    color: '#64748B',
    fontSize: 13,
    fontWeight: '600',
  },
  milestoneTitleActive: {
    color: '#F05A22',
    fontWeight: '800',
  },
  milestoneTitleCompleted: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  milestoneDesc: {
    color: '#64748B',
    fontSize: 11,
    marginTop: 2,
  },
  goldPillBtn: {
    backgroundColor: '#F05A22',
    height: 50,
    borderRadius: 25,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    shadowColor: '#F05A22',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 5,
    marginBottom: 12,
  },
  goldPillBtnDisabled: {
    opacity: 0.6,
  },
  goldPillText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  sosCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(239, 68, 68, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.25)',
    borderRadius: 14,
    padding: 12,
  },
  sosLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  sosTitle: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  sosSub: {
    color: '#64748B',
    fontSize: 10.5,
    marginTop: 2,
  },
  callSosBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#EF4444',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
  },
  callSosText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '800',
  },
});
