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
  Platform,
} from 'react-native';
import {
  ChevronLeft,
  Navigation,
  Truck,
  Users,
  Clock,
  CheckCircle2,
  ArrowRight,
  Package,
} from 'lucide-react-native';
import { vendorService } from '../../../services/vendorService';
import { supabase } from '../../../supabase';
import { VendorBottomNavBar, VendorNavTab } from '../../../components/VendorBottomNavBar';

interface VendorTripManagementScreenProps {
  vendorId: string;
  onBack: () => void;
  onSelectTrip: (tripId: string) => void;
  onSelectNavTab?: (tab: VendorNavTab) => void;
}

export const VendorTripManagementScreen: React.FC<VendorTripManagementScreenProps> = ({
  vendorId,
  onBack,
  onSelectTrip,
  onSelectNavTab,
}) => {
  const [trips, setTrips] = useState<any[]>([]);
  const [activeFilter, setActiveFilter] = useState<'ALL' | 'ACTIVE' | 'COMPLETED'>('ALL');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadTrips = useCallback(async () => {
    try {
      const data = await vendorService.getVendorTrips(vendorId);
      setTrips(data);
    } catch {
      // Keep state
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [vendorId]);

  useEffect(() => {
    loadTrips();

    const channel = supabase
      .channel(`vendor_trips_live_sync_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'trips' }, () => loadTrips())
      .subscribe();

    const pollTimer = setInterval(() => {
      loadTrips();
    }, 12000);

    return () => {
      supabase.removeChannel(channel);
      clearInterval(pollTimer);
    };
  }, [loadTrips]);

  const onRefresh = () => {
    setRefreshing(true);
    loadTrips();
  };

  const isCompletedStatus = (status?: string) =>
    status === 'COMPLETED' || status === 'DELIVERED';
  const isTerminalInactive = (status?: string) =>
    status === 'COMPLETED' ||
    status === 'DELIVERED' ||
    status === 'CANCELLED' ||
    status === 'DRIVER_REJECTED' ||
    status === 'REJECTED';

  const activeCount = trips.filter((t) => !isTerminalInactive(t.tripStatus)).length;
  const completedCount = trips.filter((t) => isCompletedStatus(t.tripStatus)).length;

  const filteredTrips = trips.filter((t) => {
    if (activeFilter === 'ACTIVE') {
      return !isTerminalInactive(t.tripStatus);
    }
    if (activeFilter === 'COMPLETED') {
      return isCompletedStatus(t.tripStatus);
    }
    return true;
  });

  return (
    <SafeAreaView style={styles.safeArea}>
      {/* Compact Top Header Bar */}
      <View style={styles.compactHeaderBar}>
        <TouchableOpacity style={styles.headerBackCircle} onPress={onBack} accessibilityLabel="Back">
          <ChevronLeft size={22} color="#172B4D" />
        </TouchableOpacity>
        <Text style={styles.compactHeaderTitle}>
          Trip <Text style={{ color: '#FF5A1F' }}>Management</Text>
        </Text>
        <View style={{ width: 38 }} />
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContainer}
        bounces={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#F05A22" />
        }
      >

        {/* Content */}
        <View style={styles.contentWrap}>
          <View style={styles.headingWrap}>
            <Text style={styles.titleText}>
              Trip <Text style={styles.goldText}>Management</Text>
            </Text>
            <Text style={styles.subText}>
              Monitor real-time status, driver progression, and delivery confirmations across national routes.
            </Text>
          </View>

          {/* Filter Pills */}
          <View style={styles.filterRow}>
            <TouchableOpacity
              style={[styles.filterPill, activeFilter === 'ALL' && styles.filterPillActive]}
              onPress={() => setActiveFilter('ALL')}
            >
              <Text style={[styles.filterText, activeFilter === 'ALL' && styles.filterTextActive]}>
                All Trips ({trips.length})
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.filterPill, activeFilter === 'ACTIVE' && styles.filterPillActive]}
              onPress={() => setActiveFilter('ACTIVE')}
            >
              <Text style={[styles.filterText, activeFilter === 'ACTIVE' && styles.filterTextActive]}>
                Active In-Transit ({activeCount})
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.filterPill, activeFilter === 'COMPLETED' && styles.filterPillActive]}
              onPress={() => setActiveFilter('COMPLETED')}
            >
              <Text style={[styles.filterText, activeFilter === 'COMPLETED' && styles.filterTextActive]}>
                Completed ({completedCount})
              </Text>
            </TouchableOpacity>
          </View>

          {loading ? (
            <ActivityIndicator size="large" color="#F05A22" style={{ marginVertical: 30 }} />
          ) : filteredTrips.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>No Trips Found</Text>
              <Text style={styles.emptySub}>
                When bookings are awarded and vehicles are assigned, trips appear here.
              </Text>
            </View>
          ) : (
            <View style={styles.tripsCol}>
              {filteredTrips.map((t) => {
                const isCompleted = t.tripStatus === 'COMPLETED' || t.tripStatus === 'DELIVERED';

                return (
                  <TouchableOpacity
                    key={t.id}
                    style={styles.tripCard}
                    onPress={() => onSelectTrip(t.id)}
                    activeOpacity={0.85}
                  >
                    <View style={styles.cardHeader}>
                      <View style={styles.tripIdWrap}>
                        <Text style={styles.tripIdText}>{t.id.substring(0, 18)}</Text>
                      </View>

                      <View
                        style={[
                          styles.statusBadge,
                          isCompleted ? styles.badgeCompleted : styles.badgeActive,
                        ]}
                      >
                        {isCompleted ? (
                          <CheckCircle2 size={11} color="#10B981" />
                        ) : (
                          <Clock size={11} color="#F05A22" />
                        )}
                        <Text
                          style={[
                            styles.statusText,
                            isCompleted ? styles.textCompleted : styles.textActive,
                          ]}
                        >
                          {t.tripStatus}
                        </Text>
                      </View>
                    </View>

                    <Text style={styles.routeText}>
                      {t.origin} → {t.destination}
                    </Text>

                    <View style={styles.infoRow}>
                      <View style={styles.infoItem}>
                        <Truck size={12} color="#F05A22" />
                        <Text style={styles.infoText}>{t.vehicleNumber}</Text>
                      </View>

                      <View style={styles.infoItem}>
                        <Users size={12} color="#F05A22" />
                        <Text style={styles.infoText}>{t.driverName}</Text>
                      </View>
                    </View>

                    <View style={styles.cardFooter}>
                      <View>
                        <Text style={styles.valLabel}>CARRIER FREIGHT</Text>
                        <Text style={styles.valText}>₹{t.rate?.toLocaleString('en-IN')}</Text>
                      </View>

                      <View style={styles.ctaWrap}>
                        <Text style={styles.ctaText}>Manage Lifecycle & POD</Text>
                        <ArrowRight size={13} color="#F05A22" />
                      </View>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
        </View>
      </ScrollView>

      <VendorBottomNavBar
        activeTab="TRIPS"
        onSelectTab={(tab) => {
          if (tab === 'TRIPS') {
            onRefresh();
          } else if (onSelectNavTab) {
            onSelectNavTab(tab);
          } else {
            onBack();
          }
        }}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  compactHeaderBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'android' ? 12 : 6,
    paddingBottom: 10,
    backgroundColor: '#F8FAFC',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  headerBackCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E6EAF0',
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
  },
  compactHeaderTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#172B4D',
  },
  scrollContainer: {
    flexGrow: 1,
    paddingBottom: 90,
  },
  contentWrap: {
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  headingWrap: {
    alignItems: 'center',
    marginBottom: 14,
  },
  titleText: {
    fontSize: 22,
    fontWeight: '800',
    color: '#172B4D',
    marginBottom: 4,
    textAlign: 'center',
  },
  goldText: {
    color: '#F05A22',
  },
  subText: {
    fontSize: 12,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 17,
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  filterPill: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    paddingVertical: 8,
    alignItems: 'center',
  },
  filterPillActive: {
    backgroundColor: '#F05A22',
    borderColor: '#F05A22',
  },
  filterText: {
    color: '#64748B',
    fontSize: 11,
    fontWeight: '700',
  },
  filterTextActive: {
    color: '#FFFFFF',
  },
  tripsCol: {
    gap: 12,
  },
  tripCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 14,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  tripIdWrap: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4,
  },
  tripIdText: {
    color: '#F05A22',
    fontSize: 11,
    fontWeight: '700',
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  badgeActive: {
    backgroundColor: '#FFF7ED',
  },
  badgeCompleted: {
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
  },
  statusText: {
    fontSize: 10,
    fontWeight: '800',
  },
  textActive: {
    color: '#F05A22',
  },
  textCompleted: {
    color: '#10B981',
  },
  routeText: {
    color: '#172B4D',
    fontSize: 14,
    fontWeight: '800',
    marginBottom: 6,
  },
  infoRow: {
    flexDirection: 'row',
    gap: 16,
    marginBottom: 10,
  },
  infoItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  infoText: {
    color: '#64748B',
    fontSize: 11,
    fontWeight: '600',
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  valLabel: {
    color: '#64748B',
    fontSize: 9,
    fontWeight: '700',
  },
  valText: {
    color: '#F05A22',
    fontSize: 14,
    fontWeight: '800',
  },
  ctaWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  ctaText: {
    color: '#F05A22',
    fontSize: 11,
    fontWeight: '700',
  },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 30,
    alignItems: 'center',
  },
  emptyTitle: {
    color: '#172B4D',
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 4,
  },
  emptySub: {
    color: '#64748B',
    fontSize: 12,
    textAlign: 'center',
  },
});
