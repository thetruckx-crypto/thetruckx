import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  SafeAreaView,
  ScrollView,
  RefreshControl,
  ActivityIndicator,
  Alert,
} from 'react-native';
import {
  ChevronLeft,
  Search,
  Truck,
  MapPin,
  Navigation,
  ArrowRight,
  Filter,
  Layers,
  Calendar,
} from 'lucide-react-native';
import { driverService } from '../../../services/driverService';
import { authService } from '../../../services/authService';
import { supabase } from '../../../supabase';
import { DriverTripItem } from '../../../types';
import { formatDisplayId } from '../../../utils/idGenerator';
import { getTripStageLabel } from '../../../constants/tripStages';

interface DriverAssignedTripsScreenProps {
  driverId?: string;
  initialMobile?: string;
  onBack: () => void;
  onSelectTrip: (tripId: string) => void;
}

export const DriverAssignedTripsScreen: React.FC<DriverAssignedTripsScreenProps> = ({
  driverId,
  initialMobile,
  onBack,
  onSelectTrip,
}) => {
  const [trips, setTrips] = useState<DriverTripItem[]>([]);
  const [resolvedDriverId, setResolvedDriverId] = useState<string | undefined>(driverId);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<'ALL' | 'ACTIVE' | 'ASSIGNED' | 'COMPLETED'>('ALL');
  const [respondingId, setRespondingId] = useState<string | null>(null);

  const loadTrips = useCallback(async () => {
    try {
      const profile = await driverService.getDriverProfile(driverId, initialMobile);
      const effectiveId = profile?.id || driverId || '';
      if (profile?.id) setResolvedDriverId(profile.id);
      const data = await driverService.getDriverTrips(effectiveId, initialMobile);
      setTrips(data);
    } catch {
      // Fallback
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [driverId, initialMobile]);

  useEffect(() => {
    loadTrips();
    const subId = resolvedDriverId || driverId;
    if (!subId) return;
    const channel = supabase
      .channel(`driver_assigned_trips_${subId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'trips', filter: `driver_id=eq.${subId}` },
        () => loadTrips()
      )
      .subscribe();
    const broadcastChannel = supabase
      .channel('trips-live-updates')
      .on('broadcast', { event: 'TRIP_UPDATED' }, () => loadTrips())
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
      supabase.removeChannel(broadcastChannel);
    };
  }, [loadTrips, resolvedDriverId, driverId]);

  const handleRefresh = () => {
    setRefreshing(true);
    loadTrips();
  };

  const handleRespondRequest = (trip: DriverTripItem, decision: 'DRIVER_ACCEPTED' | 'DRIVER_REJECTED') => {
    const isAccept = decision === 'DRIVER_ACCEPTED';
    Alert.alert(
      isAccept ? 'Accept Booking Request' : 'Reject Booking Request',
      isAccept
        ? `Accept transport booking from ${trip.origin} to ${trip.destination}?`
        : `Reject transport booking from ${trip.origin} to ${trip.destination}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: isAccept ? 'Accept' : 'Reject',
          style: isAccept ? 'default' : 'destructive',
          onPress: async () => {
            setRespondingId(trip.id);
            try {
              const session = await authService.getCurrentSession();
              const res = await driverService.updateTripMilestone(
                trip.id,
                trip.bookingId,
                decision,
                isAccept ? 'Accepted by driver' : 'Rejected by driver',
                { userId: session?.userId, userName: session?.fullName }
              );
              if (!res.success) {
                Alert.alert('Action Failed', res.message);
                return;
              }
              await loadTrips();
            } finally {
              setRespondingId(null);
            }
          },
        },
      ]
    );
  };

  const filteredTrips = trips.filter((t) => {
    const activeStatuses = [
      'DRIVER_ACCEPTED',
      'VEHICLE_READY',
      'DISPATCHED',
      'STARTED_TOWARDS_PICKUP',
      'REACHED_PICKUP',
      'AT_LOADING',
      'LOADING_STARTED',
      'LOADING_COMPLETED',
      'TRIP_STARTED',
      'IN_TRANSIT',
      'REACHED_DESTINATION',
      'AT_UNLOADING',
      'UNLOADING_STARTED',
      'UNLOADING_COMPLETED',
    ];
    // Tab filter
    if (activeTab === 'ACTIVE' && !activeStatuses.includes(t.tripStatus)) {
      return false;
    }
    if (activeTab === 'ASSIGNED' && t.tripStatus !== 'LORRY_ASSIGNED') {
      return false;
    }
    if (activeTab === 'COMPLETED' && t.tripStatus !== 'COMPLETED' && t.tripStatus !== 'DELIVERED') {
      return false;
    }

    // Search filter
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchOrigin = t.origin.toLowerCase().includes(q);
      const matchDest = t.destination.toLowerCase().includes(q);
      const matchMat = t.material.toLowerCase().includes(q);
      const matchVehicle = t.vehicleNumber.toLowerCase().includes(q);
      const matchId = t.id.toLowerCase().includes(q);
      const matchTripCode = (t.tripCode || '').toLowerCase().includes(q);
      const matchBookingCode = (t.bookingCode || '').toLowerCase().includes(q);
      return matchOrigin || matchDest || matchMat || matchVehicle || matchId || matchTripCode || matchBookingCode;
    }
    return true;
  });

  const getStatusBadge = (status: string) => {
    const label = getTripStageLabel(status);
    if (status === 'COMPLETED' || status === 'DELIVERED') {
      return { label, color: '#059669', bg: '#ECFDF5' };
    }
    if (status === 'DRIVER_REJECTED' || status === 'REJECTED' || status === 'CANCELLED') {
      return { label, color: '#DC2626', bg: '#FEF2F2' };
    }
    if (status === 'IN_TRANSIT' || status === 'TRIP_STARTED') {
      return { label, color: '#10B981', bg: 'rgba(16, 185, 129, 0.12)' };
    }
    return { label, color: '#F05A22', bg: '#FFF7ED' };
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      {/* Top Header */}
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backBtn} onPress={onBack} accessibilityLabel="Back">
          <ChevronLeft size={22} color="#172B4D" />
        </TouchableOpacity>
        <Text style={styles.topBarTitle}>Assigned Trips</Text>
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
            Assigned <Text style={styles.goldText}>Freight Trips</Text>
          </Text>
          <Text style={styles.subText}>
            Commercial loads authorized for your vehicle. Tap a trip to update milestones or start GPS navigation.
          </Text>
        </View>

        {/* Search Input */}
        <View style={styles.searchBar}>
          <Search size={16} color="#7C7E86" />
          <TextInput
            style={styles.searchInput}
            placeholder="Search city, consignment, vehicle..."
            placeholderTextColor="#5C5E66"
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
        </View>

        {/* Status Filter Tabs */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabScroll}>
          <View style={styles.tabsRow}>
            {(['ALL', 'ACTIVE', 'ASSIGNED', 'COMPLETED'] as const).map((tab) => (
              <TouchableOpacity
                key={tab}
                style={[styles.tabPill, activeTab === tab && styles.tabPillActive]}
                onPress={() => setActiveTab(tab)}
              >
                <Text style={[styles.tabPillText, activeTab === tab && styles.tabPillTextActive]}>
                  {tab === 'ALL' ? 'All Trips' : tab}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </ScrollView>

        {/* Trip List */}
        {loading ? (
          <View style={{ padding: 40, alignItems: 'center' }}>
            <ActivityIndicator size="large" color="#F05A22" />
          </View>
        ) : filteredTrips.length === 0 ? (
          <View style={styles.emptyCard}>
            <Truck size={36} color="#7C7E86" />
            <Text style={styles.emptyTitle}>No Trips Found</Text>
            <Text style={styles.emptySub}>
              {searchQuery ? 'No trips match your search filter.' : 'No trips currently assigned in this category.'}
            </Text>
          </View>
        ) : (
          <View style={styles.tripList}>
            {filteredTrips.map((item) => {
              const badge = getStatusBadge(item.tripStatus);

              return (
                <TouchableOpacity
                  key={item.id}
                  style={styles.tripCard}
                  onPress={() => onSelectTrip(item.id)}
                  activeOpacity={0.85}
                >
                  <View style={styles.cardHeader}>
                    <View style={[styles.statusBadge, { backgroundColor: badge.bg }]}>
                      <Text style={[styles.statusBadgeText, { color: badge.color }]}>
                        {badge.label}
                      </Text>
                    </View>
                    <Text style={styles.tripRef}>
                      {item.tripCode || formatDisplayId('TR', item.id, item.startedAt)}
                    </Text>
                  </View>

                  {/* Route */}
                  <View style={styles.routeRow}>
                    <View style={styles.cityCol}>
                      <Text style={styles.nodeLabel}>FROM</Text>
                      <Text style={styles.cityName}>{item.origin}</Text>
                    </View>
                    <View style={styles.routeDivider}>
                      <View style={styles.dash} />
                      <Truck size={14} color="#F05A22" />
                      <View style={styles.dash} />
                    </View>
                    <View style={styles.cityCol}>
                      <Text style={styles.nodeLabel}>TO</Text>
                      <Text style={styles.cityName}>{item.destination}</Text>
                    </View>
                  </View>

                  <Text style={styles.addressLine} numberOfLines={1}>
                    Pickup: {item.pickupAddress}
                  </Text>
                  <Text style={[styles.addressLine, { color: '#F05A22', fontWeight: '600', marginTop: 2 }]} numberOfLines={1}>
                    Vendor: {item.vendorName || 'Assigned Transporter'}
                  </Text>

                  {/* Meta Strip */}
                  <View style={styles.metaRow}>
                    <View style={styles.metaCol}>
                      <Text style={styles.metaLabel}>CARGO</Text>
                      <Text style={styles.metaVal}>{item.material}</Text>
                    </View>
                    <View style={styles.metaCol}>
                      <Text style={styles.metaLabel}>VEHICLE</Text>
                      <Text style={styles.metaVal}>{item.vehicleNumber}</Text>
                    </View>
                    <View style={styles.metaCol}>
                      <Text style={styles.metaLabel}>BOOKING</Text>
                      <Text style={[styles.metaVal, { color: '#F05A22' }]} numberOfLines={1}>
                        {item.bookingCode || formatDisplayId('BK', item.bookingId, item.startedAt)}
                      </Text>
                    </View>
                  </View>

                  {item.tripStatus === 'LORRY_ASSIGNED' && (
                    <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
                      <TouchableOpacity
                        style={{
                          flex: 1,
                          paddingVertical: 9,
                          borderRadius: 8,
                          borderWidth: 1,
                          borderColor: '#FECACA',
                          backgroundColor: '#FEF2F2',
                          alignItems: 'center',
                        }}
                        onPress={() => handleRespondRequest(item, 'DRIVER_REJECTED')}
                        disabled={respondingId === item.id}
                      >
                        <Text style={{ color: '#DC2626', fontSize: 12.5, fontWeight: '700' }}>
                          Reject
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={{
                          flex: 1,
                          paddingVertical: 9,
                          borderRadius: 8,
                          backgroundColor: '#F05A22',
                          alignItems: 'center',
                        }}
                        onPress={() => handleRespondRequest(item, 'DRIVER_ACCEPTED')}
                        disabled={respondingId === item.id}
                      >
                        <Text style={{ color: '#FFFFFF', fontSize: 12.5, fontWeight: '700' }}>
                          {respondingId === item.id ? 'Updating...' : 'Accept Request'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  )}

                  {/* Card Bottom Actions */}
                  <View style={styles.cardActionsRow}>
                    <TouchableOpacity
                      style={styles.navBtn}
                      onPress={(e) => {
                        e.stopPropagation();
                        driverService.openNavigation(item.pickupAddress, item.origin);
                      }}
                    >
                      <Navigation size={13} color="#F05A22" />
                      <Text style={styles.navBtnText}>Navigate</Text>
                    </TouchableOpacity>

                    <View style={styles.viewDetailsRow}>
                      <Text style={styles.viewDetailsText}>Trip Details</Text>
                      <ArrowRight size={14} color="#F05A22" />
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
    marginBottom: 14,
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
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 44,
    marginBottom: 12,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    color: '#172B4D',
    fontSize: 13,
  },
  tabScroll: {
    marginBottom: 14,
  },
  tabsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  tabPill: {
    backgroundColor: '#14161E',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
  },
  tabPillActive: {
    backgroundColor: '#F05A22',
    borderColor: '#F05A22',
  },
  tabPillText: {
    color: '#64748B',
    fontSize: 11.5,
    fontWeight: '700',
  },
  tabPillTextActive: {
    color: '#FFFFFF',
  },
  tripList: {
    gap: 12,
  },
  tripCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 15,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  statusBadgeText: {
    fontSize: 10.5,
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
    marginBottom: 8,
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
  routeDivider: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 6,
  },
  dash: {
    width: 12,
    height: 1,
    backgroundColor: '#CBD5E1',
  },
  addressLine: {
    color: '#64748B',
    fontSize: 11,
    marginBottom: 10,
  },
  metaRow: {
    flexDirection: 'row',
    backgroundColor: '#F8FAFC',
    borderRadius: 8,
    padding: 8,
    marginBottom: 12,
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
  cardActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    paddingTop: 10,
  },
  navBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#1E212A',
    borderWidth: 1,
    borderColor: '#FDBA74',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  navBtnText: {
    color: '#F05A22',
    fontSize: 11.5,
    fontWeight: '700',
  },
  viewDetailsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  viewDetailsText: {
    color: '#F05A22',
    fontSize: 12,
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
