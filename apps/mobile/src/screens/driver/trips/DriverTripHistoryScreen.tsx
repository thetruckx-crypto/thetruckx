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
} from 'react-native';
import {
  ChevronLeft,
  History,
  Truck,
  CheckCircle2,
  Calendar,
  FileCheck2,
  ArrowRight,
} from 'lucide-react-native';
import { driverService } from '../../../services/driverService';
import { supabase } from '../../../supabase';
import { DriverTripItem } from '../../../types';
import { formatDisplayId } from '../../../utils/idGenerator';
import { getTripStageLabel } from '../../../constants/tripStages';

interface DriverTripHistoryScreenProps {
  driverId?: string;
  initialMobile?: string;
  onBack: () => void;
  onSelectTrip: (tripId: string) => void;
}

export const DriverTripHistoryScreen: React.FC<DriverTripHistoryScreenProps> = ({
  driverId,
  initialMobile,
  onBack,
  onSelectTrip,
}) => {
  const [trips, setTrips] = useState<DriverTripItem[]>([]);
  const [resolvedDriverId, setResolvedDriverId] = useState<string | undefined>(driverId);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [statusTab, setStatusTab] = useState<'ALL' | 'ACTIVE' | 'PENDING' | 'REJECTED' | 'COMPLETED'>('ALL');

  const loadHistory = useCallback(async () => {
    try {
      const profile = await driverService.getDriverProfile(driverId, initialMobile);
      const effectiveId = profile?.id || driverId || '';
      if (profile?.id) setResolvedDriverId(profile.id);
      const data = effectiveId ? await driverService.getDriverTripHistory(effectiveId, initialMobile) : [];
      setTrips(data);
    } catch {
      // Fallback
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [driverId, initialMobile]);

  useEffect(() => {
    loadHistory();
    const subId = resolvedDriverId || driverId;
    if (!subId) return;
    const channel = supabase
      .channel(`driver_booking_history_${subId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'trips', filter: `driver_id=eq.${subId}` },
        () => loadHistory()
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadHistory, resolvedDriverId, driverId]);

  const handleRefresh = () => {
    setRefreshing(true);
    loadHistory();
  };

  const classifyTrip = (status: string): 'ACTIVE' | 'PENDING' | 'REJECTED' | 'COMPLETED' => {
    const s = String(status || '').toUpperCase();
    if (s === 'COMPLETED' || s === 'DELIVERED') return 'COMPLETED';
    if (s === 'DRIVER_REJECTED' || s === 'REJECTED' || s === 'CANCELLED') return 'REJECTED';
    if (s === 'LORRY_ASSIGNED' || s === 'CREATED') return 'PENDING';
    return 'ACTIVE';
  };

  const filteredTrips = trips.filter((t) =>
    statusTab === 'ALL' ? true : classifyTrip(t.tripStatus) === statusTab
  );

  return (
    <SafeAreaView style={styles.safeArea}>
      {/* Top Bar */}
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backBtn} onPress={onBack} accessibilityLabel="Back">
          <ChevronLeft size={22} color="#172B4D" />
        </TouchableOpacity>
        <Text style={styles.topBarTitle}>Booking History</Text>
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
            Booking & <Text style={styles.goldText}>Trip History</Text>
          </Text>
          <Text style={styles.subText}>
            View all assigned, active, pending, rejected, and completed transport bookings.
          </Text>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 14 }}>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {(['ALL', 'ACTIVE', 'PENDING', 'REJECTED', 'COMPLETED'] as const).map((tab) => {
              const active = statusTab === tab;
              return (
                <TouchableOpacity
                  key={tab}
                  style={{
                    paddingHorizontal: 14,
                    paddingVertical: 7,
                    borderRadius: 20,
                    backgroundColor: active ? '#F05A22' : '#FFFFFF',
                    borderWidth: 1,
                    borderColor: active ? '#F05A22' : '#E2E8F0',
                  }}
                  onPress={() => setStatusTab(tab)}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: '700',
                      color: active ? '#FFFFFF' : '#64748B',
                    }}
                  >
                    {tab.charAt(0) + tab.slice(1).toLowerCase()}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </ScrollView>

        {loading ? (
          <View style={{ padding: 40, alignItems: 'center' }}>
            <ActivityIndicator size="large" color="#F05A22" />
          </View>
        ) : filteredTrips.length === 0 ? (
          <View style={styles.emptyCard}>
            <History size={36} color="#7C7E86" />
            <Text style={styles.emptyTitle}>No Bookings Found</Text>
            <Text style={styles.emptySub}>
              No bookings in the {statusTab.toLowerCase()} category yet.
            </Text>
          </View>
        ) : (
          <View style={styles.tripList}>
            {filteredTrips.map((item) => {
              const cat = classifyTrip(item.tripStatus);
              const badgeColor =
                cat === 'COMPLETED'
                  ? '#059669'
                  : cat === 'REJECTED'
                    ? '#DC2626'
                    : cat === 'PENDING'
                      ? '#D97706'
                      : '#F05A22';
              const badgeBg =
                cat === 'COMPLETED'
                  ? '#ECFDF5'
                  : cat === 'REJECTED'
                    ? '#FEF2F2'
                    : cat === 'PENDING'
                      ? '#FFFBEB'
                      : '#FFF7ED';

              return (
                <TouchableOpacity
                  key={item.id}
                  style={styles.tripCard}
                  onPress={() => onSelectTrip(item.id)}
                  activeOpacity={0.85}
                >
                  <View style={styles.cardHeader}>
                    <View style={[styles.podBadge, { backgroundColor: badgeBg }]}>
                      <CheckCircle2 size={12} color={badgeColor} />
                      <Text style={[styles.podBadgeText, { color: badgeColor }]}>
                        {getTripStageLabel(item.tripStatus)}
                      </Text>
                    </View>
                    <Text style={styles.tripRef}>
                      {item.bookingCode || formatDisplayId('BK', item.bookingId, item.startedAt)}
                    </Text>
                  </View>

                  {/* Route */}
                  <View style={styles.routeRow}>
                    <View style={styles.cityCol}>
                      <Text style={styles.nodeLabel}>PICKUP</Text>
                      <Text style={styles.cityName}>{item.origin}</Text>
                    </View>
                    <Truck size={16} color="#F05A22" />
                    <View style={[styles.cityCol, { alignItems: 'flex-end' }]}>
                      <Text style={styles.nodeLabel}>DESTINATION</Text>
                      <Text style={styles.cityName}>{item.destination}</Text>
                    </View>
                  </View>

                  {/* Meta Strip */}
                  <View style={styles.metaRow}>
                    <View style={styles.metaCol}>
                      <Text style={styles.metaLabel}>VEHICLE</Text>
                      <Text style={styles.metaVal}>{item.vehicleNumber}</Text>
                    </View>
                    <View style={styles.metaCol}>
                      <Text style={styles.metaLabel}>BOOKING DATE</Text>
                      <Text style={styles.metaVal}>
                        {item.loadingDatetime
                          ? new Date(item.loadingDatetime).toLocaleDateString('en-IN')
                          : '—'}
                      </Text>
                    </View>
                    <View style={styles.metaCol}>
                      <Text style={styles.metaLabel}>DELIVERY DATE</Text>
                      <Text style={styles.metaVal}>
                        {item.completedAt
                          ? new Date(item.completedAt).toLocaleDateString('en-IN')
                          : item.expectedDeliveryDatetime
                            ? new Date(item.expectedDeliveryDatetime).toLocaleDateString('en-IN')
                            : '—'}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.cardBottom}>
                    <Text style={styles.completedDate} numberOfLines={1}>
                      {item.vendorName ? `${item.vendorName} • ` : ''}
                      {item.tripCode || formatDisplayId('TR', item.id, item.startedAt)}
                    </Text>
                    <View style={styles.viewRow}>
                      <Text style={styles.viewText}>View Trip History</Text>
                      <ArrowRight size={13} color="#F05A22" />
                    </View>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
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
  headingWrap: {
    marginBottom: 16,
  },
  titleText: {
    fontSize: 22,
    fontWeight: '800',
    color: '#172B4D',
    marginBottom: 4,
  },
  goldText: {
    color: '#F05A22',
  },
  subText: {
    fontSize: 12,
    color: '#64748B',
    lineHeight: 17,
  },
  tripList: {
    gap: 12,
  },
  tripCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 14,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  podBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  podBadgeText: {
    color: '#10B981',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  tripRef: {
    color: '#64748B',
    fontSize: 11,
    fontWeight: '700',
  },
  routeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  cityCol: {
    flex: 1,
  },
  nodeLabel: {
    color: '#64748B',
    fontSize: 9,
    fontWeight: '700',
  },
  cityName: {
    color: '#172B4D',
    fontSize: 15,
    fontWeight: '800',
    marginTop: 2,
  },
  metaRow: {
    flexDirection: 'row',
    backgroundColor: '#F8FAFC',
    borderRadius: 8,
    padding: 8,
    marginBottom: 10,
    justifyContent: 'space-between',
  },
  metaCol: {
    flex: 1,
  },
  metaLabel: {
    color: '#64748B',
    fontSize: 9,
    fontWeight: '700',
  },
  metaVal: {
    color: '#172B4D',
    fontSize: 11,
    fontWeight: '700',
    marginTop: 2,
  },
  cardBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    paddingTop: 8,
  },
  completedDate: {
    color: '#64748B',
    fontSize: 11,
  },
  viewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  viewText: {
    color: '#F05A22',
    fontSize: 11.5,
    fontWeight: '700',
  },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 32,
    alignItems: 'center',
    marginTop: 20,
  },
  emptyTitle: {
    color: '#172B4D',
    fontSize: 15,
    fontWeight: '700',
    marginTop: 10,
  },
  emptySub: {
    color: '#64748B',
    fontSize: 12,
    textAlign: 'center',
    marginTop: 4,
  },
});
