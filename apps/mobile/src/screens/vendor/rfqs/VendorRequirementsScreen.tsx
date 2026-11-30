import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  SafeAreaView,
  ScrollView,
  TextInput,
  RefreshControl,
  ActivityIndicator,
  Platform,
} from 'react-native';
import {
  ChevronLeft,
  Search,
  Package,
  Calendar,
  Truck,
  RefreshCw,
  Clock,
  X,
  MapPin,
  ChevronRight,
  Filter,
  Scale,
  AlertCircle,
  Eye,
  ArrowRight,
} from 'lucide-react-native';
import { vendorService } from '../../../services/vendorService';
import { formatDisplayId } from '../../../utils/idGenerator';
import { VendorBottomNavBar, VendorNavTab } from '../../../components/VendorBottomNavBar';
import { supabase } from '../../../supabase';

interface VendorRequirementsScreenProps {
  vendorId?: string;
  onBack: () => void;
  onSelectRequirement: (reqId: string) => void;
  onSubmitQuote?: (req: any) => void;
  onContinueRegistration?: () => void;
  onSelectNavTab?: (tab: VendorNavTab) => void;
}

export const VendorRequirementsScreen: React.FC<VendorRequirementsScreenProps> = ({
  vendorId,
  onBack,
  onSelectRequirement,
  onSubmitQuote,
  onContinueRegistration,
  onSelectNavTab,
}) => {
  const [requirements, setRequirements] = useState<any[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<'ALL' | 'FTL' | 'HEAVY' | 'URGENT'>('ALL');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Registration reminder banner state
  const [showRegBanner, setShowRegBanner] = useState(true);
  const [vendorStatus, setVendorStatus] = useState<string>('APPROVED');

  const loadRequirements = useCallback(async () => {
    setErrorMessage(null);
    try {
      if (vendorId) {
        const statusRes = await vendorService.getVendorVerificationStatus(vendorId);
        setVendorStatus(statusRes.status);
      }

      const data = await vendorService.getAvailableRequirements(vendorId);
      setRequirements(data);
    } catch (err: any) {
      console.warn('Requirements loading notice:', err);
      setErrorMessage(err?.message || 'Could not retrieve live requirements. Tap to retry.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [vendorId]);

  useEffect(() => {
    loadRequirements();

    const channel = supabase
      .channel(`vendor-available-loads-${vendorId || 'all'}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'vendor_requests' }, () => {
        loadRequirements();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'requirements' }, () => {
        loadRequirements();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel).catch(() => {});
    };
  }, [loadRequirements, vendorId]);

  const onRefresh = () => {
    setRefreshing(true);
    loadRequirements();
  };

  // Helper to format canonical Requirement ID (TRUCKX-REQ-DDMMYYYY-XXXXX)
  const getRfqDisplayNumber = (req: any, _index?: number) => {
    if (req.requirement_code && req.requirement_code.startsWith('TRUCKX-REQ-')) {
      return req.requirement_code;
    }
    if (req.requirementCode && req.requirementCode.startsWith('TRUCKX-REQ-')) {
      return req.requirementCode;
    }
    return formatDisplayId('REQ', req.requirement_code || req.requirementCode || req.id, req.created_at || req.createdAt);
  };

  // Helper to format bid deadline
  const formatBidDeadline = (loadingDatetime?: string) => {
    if (!loadingDatetime) return 'Open for Bids';
    const d = new Date(loadingDatetime);
    if (isNaN(d.getTime())) return 'Active Bidding';
    return d.toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  };

  // Helper to format pickup date
  const formatPickupDate = (loadingDatetime?: string) => {
    if (!loadingDatetime) return 'Immediate Loading';
    const d = new Date(loadingDatetime);
    if (isNaN(d.getTime())) return 'Standard Dispatch';
    return d.toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  };

  // Status badge styling
  const getStatusBadge = (req: any, index: number) => {
    if (req.hasQuoted) {
      return { text: 'Quoted', bg: '#EFF6FF', color: '#168BEE' };
    }
    if (index % 3 === 0) {
      return { text: 'Open', bg: '#ECFDF3', color: '#12B76A' };
    }
    if (index % 3 === 1) {
      return { text: 'Bidding', bg: '#EFF6FF', color: '#168BEE' };
    }
    return { text: 'New', bg: '#F1F5F9', color: '#475569' };
  };

  // Filter counts
  const counts = useMemo(() => {
    const total = requirements.length;
    const ftl = requirements.filter((r) => (Number(r.requiredCapacityMt) || 0) >= 15).length;
    const heavy = requirements.filter((r) => (Number(r.requiredCapacityMt) || 0) >= 25).length;
    const urgent = requirements.filter((r) => {
      if (!r.loadingDatetime) return false;
      const t = new Date(r.loadingDatetime).getTime();
      return !isNaN(t) && t - Date.now() < 48 * 3600 * 1000;
    }).length;

    return { total, ftl, heavy, urgent };
  }, [requirements]);

  // Filtered Requirements
  const filteredRequirements = useMemo(() => {
    return requirements.filter((r) => {
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch =
        !q ||
        r.pickupAddress?.toLowerCase().includes(q) ||
        r.destinationAddress?.toLowerCase().includes(q) ||
        r.materialType?.toLowerCase().includes(q) ||
        r.vehicleType?.toLowerCase().includes(q);

      if (!matchesSearch) return false;

      if (activeFilter === 'FTL') {
        return (Number(r.requiredCapacityMt) || 0) >= 15;
      }
      if (activeFilter === 'HEAVY') {
        return (Number(r.requiredCapacityMt) || 0) >= 25;
      }
      if (activeFilter === 'URGENT') {
        if (!r.loadingDatetime) return false;
        const t = new Date(r.loadingDatetime).getTime();
        return !isNaN(t) && t - Date.now() < 48 * 3600 * 1000;
      }

      return true;
    });
  }, [requirements, searchQuery, activeFilter]);

  const handleClearFilters = () => {
    setSearchQuery('');
    setActiveFilter('ALL');
  };

  const handleResumeRegistration = () => {
    if (onContinueRegistration) {
      onContinueRegistration();
    } else {
      onBack();
    }
  };

  const handleTabSelection = (tab: VendorNavTab) => {
    if (tab === 'LOADS') {
      onRefresh();
    } else {
      if (onSelectNavTab) onSelectNavTab(tab);
      else onBack();
    }
  };

  const isRegistrationPending = vendorStatus === 'INCOMPLETE' || vendorStatus === 'INACTIVE';

  return (
    <SafeAreaView style={styles.safeArea}>
      {/* ── 1. Compact Header (Screenshot 2 Match - No landscape banner) ── */}
      <View style={styles.headerBar}>
        <TouchableOpacity
          style={styles.headerIconButton}
          onPress={onBack}
          accessibilityLabel="Back to Dashboard"
          activeOpacity={0.8}
        >
          <ChevronLeft size={22} color="#172B4D" />
        </TouchableOpacity>

        <Text style={styles.headerTitleText}>
          Available <Text style={styles.headerTitleOrange}>Transport Loads</Text>
        </Text>

        <TouchableOpacity
          style={styles.headerIconButton}
          onPress={onRefresh}
          accessibilityLabel="Refresh requirements"
          activeOpacity={0.8}
        >
          <RefreshCw size={18} color="#F15A24" />
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContainer}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#F15A24" />
        }
      >
        {/* ── 2. Registration Reminder Banner (Screenshot 2 Match) ── */}
        {showRegBanner && isRegistrationPending && (
          <View style={styles.registrationBanner}>
            <TouchableOpacity
              style={styles.regBannerTouchArea}
              onPress={handleResumeRegistration}
              activeOpacity={0.85}
            >
              <Clock size={18} color="#D97706" style={{ marginTop: 2 }} />
              <View style={styles.regBannerTextWrap}>
                <Text style={styles.regBannerMainText}>
                  <Text style={{ fontWeight: '800' }}>Complete Your Registration:</Text> Resume remaining required registration steps and submit for TRUCKS verification.
                </Text>
              </View>
              <ChevronRight size={18} color="#B45309" />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.regBannerCloseBtn}
              onPress={() => setShowRegBanner(false)}
              accessibilityLabel="Dismiss banner"
              activeOpacity={0.7}
            >
              <X size={16} color="#92400E" />
            </TouchableOpacity>
          </View>
        )}

        {/* ── 3. Screen Subtitle (Screenshot 2 Match) ── */}
        <Text style={styles.screenSubtitle}>
          Live requirements from verified corporate clients awaiting competitive freight bids.
        </Text>

        {/* ── 4. Search Bar (Screenshot 2 Match) ── */}
        <View style={styles.searchBarContainer}>
          <Search size={18} color="#667085" style={styles.searchIcon} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search by city, hub or cargo material..."
            placeholderTextColor="#98A2B3"
            value={searchQuery}
            onChangeText={setSearchQuery}
            autoCorrect={false}
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={() => setSearchQuery('')} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <X size={16} color="#667085" />
            </TouchableOpacity>
          )}
        </View>

        {/* ── 5. Responsive Filter Chips (No Horizontal Scroll Conflicts) ── */}
        <View style={styles.filterChipsRow}>
          {/* All */}
          <TouchableOpacity
            style={[styles.filterChip, activeFilter === 'ALL' && styles.filterChipActive]}
            onPress={() => setActiveFilter('ALL')}
            activeOpacity={0.8}
          >
            <Text style={[styles.filterChipText, activeFilter === 'ALL' && styles.filterChipTextActive]}>
              All ({counts.total})
            </Text>
          </TouchableOpacity>

          {/* FTL */}
          <TouchableOpacity
            style={[styles.filterChip, activeFilter === 'FTL' && styles.filterChipActive]}
            onPress={() => setActiveFilter('FTL')}
            activeOpacity={0.8}
          >
            <Text style={[styles.filterChipText, activeFilter === 'FTL' && styles.filterChipTextActive]}>
              FTL ({counts.ftl})
            </Text>
          </TouchableOpacity>

          {/* Heavy Cargo */}
          <TouchableOpacity
            style={[styles.filterChip, activeFilter === 'HEAVY' && styles.filterChipActive]}
            onPress={() => setActiveFilter('HEAVY')}
            activeOpacity={0.8}
          >
            <Text style={[styles.filterChipText, activeFilter === 'HEAVY' && styles.filterChipTextActive]}>
              Heavy Cargo ({counts.heavy})
            </Text>
          </TouchableOpacity>

          {/* Urgent */}
          <TouchableOpacity
            style={[styles.filterChip, activeFilter === 'URGENT' && styles.filterChipActive]}
            onPress={() => setActiveFilter('URGENT')}
            activeOpacity={0.8}
          >
            <Text style={[styles.filterChipText, activeFilter === 'URGENT' && styles.filterChipTextActive]}>
              Urgent ({counts.urgent})
            </Text>
          </TouchableOpacity>
        </View>

        {/* Network Error Notification */}
        {errorMessage && (
          <View style={styles.errorBanner}>
            <AlertCircle size={18} color="#DC2626" />
            <Text style={styles.errorBannerText}>{errorMessage}</Text>
            <TouchableOpacity onPress={loadRequirements} style={styles.errorRetryBtn}>
              <Text style={styles.errorRetryText}>Retry</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* ── 6. Freight Load Results List ── */}
        {loading && !refreshing ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color="#F15A24" />
            <Text style={styles.loadingText}>Loading available corporate freight loads...</Text>
          </View>
        ) : filteredRequirements.length === 0 ? (
          /* Empty State (Screenshot 2 Match) */
          <View style={styles.emptyContainer}>
            {/* Vector Clipboard Illustration */}
            <View style={styles.clipboardIllustrationWrap}>
              <View style={styles.clipboardBoard}>
                <View style={styles.clipboardClip} />
                <View style={styles.clipboardLine1} />
                <View style={styles.clipboardLine2} />
                <View style={styles.clipboardLine3} />
                <View style={styles.magnifierCircle}>
                  <Search size={14} color="#FFFFFF" strokeWidth={3} />
                </View>
              </View>
            </View>

            <Text style={styles.emptyTitle}>No Matching Requirements Found</Text>
            <Text style={styles.emptySubtitle}>Try clearing filters or search parameters.</Text>

            <TouchableOpacity style={styles.clearFiltersBtn} onPress={handleClearFilters} activeOpacity={0.8}>
              <Filter size={15} color="#F15A24" />
              <Text style={styles.clearFiltersBtnText}>Clear Filters</Text>
            </TouchableOpacity>
          </View>
        ) : (
          /* Live Freight Load Cards (Screenshot 2 Match) */
          <View style={styles.cardsList}>
            {filteredRequirements.map((req, idx) => {
              const rfqNum = getRfqDisplayNumber(req, idx);
              const badge = getStatusBadge(req, idx);
              const deadline = formatBidDeadline(req.deadlineAt || req.loadingDatetime);
              const pickupDateStr = formatPickupDate(req.loadingDatetime);

              const buildFullAddr = (addr?: string, city?: string, state?: string, pin?: string) => {
                const base = (addr || '').trim();
                const lower = base.toLowerCase();
                const extras = [city, state, pin]
                  .map((p) => (p ? String(p).trim() : ''))
                  .filter((p) => p && !lower.includes(p.toLowerCase()));
                return [base, ...extras].filter(Boolean).join(', ');
              };

              const originFull =
                buildFullAddr(req.pickupAddress, req.pickupCity, req.pickupState, req.pickupPincode) ||
                req.origin ||
                'Pickup Address';
              const destFull =
                buildFullAddr(req.destinationAddress, req.destinationCity, req.destinationState, req.destinationPincode) ||
                req.destination ||
                'Delivery Address';
              const material = req.materialType || 'Industrial Cargo';
              const vehicleType = req.vehicleType || 'Commercial Carrier';
              const vehiclesCount = req.vehiclesCount || 1;
              const capacity = req.requiredCapacityMt ?? 0;

              return (
                <View key={req.id || idx} style={styles.loadCard}>
                  {/* 1. Top Header Row: RFQ Number + Status Pill on Left, Capacity Badge on Right */}
                  <View style={styles.cardHeaderRow}>
                    <View style={styles.rfqLeftCluster}>
                      <View style={styles.boxIconWrap}>
                        <Package size={16} color="#F15A24" />
                      </View>
                      <Text style={styles.rfqIdText} numberOfLines={1}>
                        {rfqNum}
                      </Text>
                    </View>

                    <View style={styles.headerRightCluster}>
                      <View style={[styles.statusPill, { backgroundColor: badge.bg }]}>
                        <Text style={[styles.statusPillText, { color: badge.color }]}>{badge.text}</Text>
                      </View>
                      <View style={styles.capacityPill}>
                        <Text style={styles.capacityPillText}>{capacity} MT</Text>
                      </View>
                    </View>
                  </View>

                  {/* 2. Cargo Title + Bid Deadline Bar */}
                  <View style={styles.titleDeadlineRow}>
                    <Text style={styles.materialTitle}>{material}</Text>
                    <View style={styles.deadlineCluster}>
                      <Clock size={12} color="#F15A24" />
                      <Text style={styles.bidTillLabel}>Bid till:</Text>
                      <Text style={styles.bidTillValue}>{deadline}</Text>
                    </View>
                  </View>

                  {/* 3. Structured Vertical Route Timeline (Complete Pickup & Dropping Point) */}
                  <View style={styles.routeTimelineBox}>
                    {/* Pickup */}
                    <View style={styles.timelineNodeRow}>
                      <View style={styles.timelineIndicatorCol}>
                        <View style={styles.pickupDotOuter}>
                          <View style={styles.pickupDotInner} />
                        </View>
                        <View style={styles.timelineConnectorLine} />
                      </View>
                      <View style={styles.timelineContentCol}>
                        <Text style={styles.timelinePickupLabel}>PICKUP POINT</Text>
                        <Text style={styles.cityNameText}>{originFull}</Text>
                      </View>
                    </View>

                    {/* Delivery */}
                    <View style={styles.timelineNodeRow}>
                      <View style={styles.timelineIndicatorCol}>
                        <MapPin size={15} color="#0284C7" strokeWidth={2.4} />
                      </View>
                      <View style={[styles.timelineContentCol, { paddingBottom: 0 }]}>
                        <Text style={styles.timelineDropLabel}>DROPPING POINT</Text>
                        <Text style={styles.cityNameText}>{destFull}</Text>
                      </View>
                    </View>
                  </View>

                  {/* 4. 3-Column Spec Chips Grid */}
                  <View style={styles.specChipsWrap}>
                    <View style={styles.specChipCard}>
                      <Truck size={15} color="#F15A24" />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.specChipValue} numberOfLines={1}>
                          {vehiclesCount} × {vehicleType}
                        </Text>
                        <Text style={styles.specChipLabel}>Vehicles</Text>
                      </View>
                    </View>

                    <View style={styles.specChipCard}>
                      <Scale size={15} color="#0284C7" />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.specChipValue} numberOfLines={1}>
                          {capacity} MT
                        </Text>
                        <Text style={styles.specChipLabel}>Total Load</Text>
                      </View>
                    </View>

                    <View style={styles.specChipCard}>
                      <Calendar size={15} color="#16A34A" />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.specChipValue} numberOfLines={1}>
                          {pickupDateStr}
                        </Text>
                        <Text style={styles.specChipLabel}>Loading</Text>
                      </View>
                    </View>
                  </View>

                  {/* 5. Dedicated Equal-Split 50/50 Action Buttons Row */}
                  <View style={styles.actionButtonsRow}>
                    <TouchableOpacity
                      style={styles.viewDetailsSecondaryBtn}
                      onPress={() => onSelectRequirement(req.id)}
                      activeOpacity={0.85}
                      accessibilityLabel="View Complete RFQ Details"
                    >
                      <Eye size={14} color="#0F172A" strokeWidth={2.2} />
                      <Text style={styles.viewDetailsSecondaryText}>View Details</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.submitQuotePrimaryBtn}
                      onPress={() => {
                        if (onSubmitQuote) {
                          onSubmitQuote(req);
                        } else {
                          onSelectRequirement(req.id);
                        }
                      }}
                      activeOpacity={0.85}
                      accessibilityLabel="Submit Quotation"
                    >
                      <Text style={styles.submitQuotePrimaryText}>Submit Quote</Text>
                      <ArrowRight size={14} color="#FFFFFF" strokeWidth={2.5} />
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F6F8FB',
  },
  scrollContainer: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 24,
  },
  /* Compact Header */
  headerBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'android' ? 12 : 6,
    paddingBottom: 10,
    backgroundColor: '#F6F8FB',
  },
  headerIconButton: {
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
  headerTitleText: {
    fontSize: 18,
    fontWeight: '800',
    color: '#172B4D',
  },
  headerTitleOrange: {
    color: '#F15A24',
  },
  /* Registration reminder banner */
  registrationBanner: {
    backgroundColor: '#FFFBEB',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#FED7AA',
    padding: 10,
    marginBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  regBannerTouchArea: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  regBannerTextWrap: {
    flex: 1,
    paddingRight: 6,
  },
  regBannerMainText: {
    fontSize: 12,
    color: '#92400E',
    lineHeight: 16,
  },
  regBannerCloseBtn: {
    padding: 4,
    marginLeft: 4,
  },
  screenSubtitle: {
    fontSize: 12,
    color: '#667085',
    textAlign: 'center',
    marginBottom: 12,
    lineHeight: 17,
  },
  /* Search field */
  searchBarContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#D8DEE7',
    paddingHorizontal: 12,
    height: 46,
    marginBottom: 12,
  },
  searchIcon: {
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: '#172B4D',
    height: '100%',
  },
  /* Filter chips */
  filterChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 14,
    paddingVertical: 2,
  },
  filterChipsScroll: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
    paddingVertical: 2,
  },
  filterChip: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D8DEE7',
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  filterChipActive: {
    backgroundColor: '#F15A24',
    borderColor: '#F15A24',
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#667085',
  },
  filterChipTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  /* Error banner */
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    borderRadius: 10,
    padding: 10,
    marginBottom: 12,
    gap: 8,
  },
  errorBannerText: {
    flex: 1,
    fontSize: 12,
    color: '#DC2626',
  },
  errorRetryBtn: {
    backgroundColor: '#DC2626',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
  },
  errorRetryText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  /* Load cards */
  cardsList: {
    gap: 12,
  },
  loadCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E6EAF0',
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 3,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  rfqLeftCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  headerRightCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  boxIconWrap: {
    width: 28,
    height: 28,
    borderRadius: 7,
    backgroundColor: '#FFF4EE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rfqIdText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#0F172A',
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    flexShrink: 1,
  },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  statusPillText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  capacityPill: {
    backgroundColor: '#FFF7ED',
    borderWidth: 1,
    borderColor: '#FED7AA',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  capacityPillText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#C2410C',
  },
  titleDeadlineRow: {
    marginBottom: 12,
  },
  materialTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 4,
    letterSpacing: -0.2,
  },
  deadlineCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  bidTillLabel: {
    fontSize: 11,
    color: '#64748B',
    fontWeight: '600',
  },
  bidTillValue: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#EA580C',
  },
  /* Vertical Route Timeline Box */
  routeTimelineBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 12,
    marginBottom: 12,
  },
  timelineNodeRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  timelineIndicatorCol: {
    width: 18,
    alignItems: 'center',
    paddingTop: 3,
  },
  pickupDotOuter: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: '#FFEDD5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickupDotInner: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#FF5A1F',
  },
  timelineConnectorLine: {
    width: 2,
    minHeight: 22,
    flex: 1,
    backgroundColor: '#CBD5E1',
    marginVertical: 3,
  },
  timelineContentCol: {
    flex: 1,
    paddingBottom: 12,
  },
  timelinePickupLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: '#EA580C',
    letterSpacing: 0.6,
    marginBottom: 2,
  },
  timelineDropLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: '#0284C7',
    letterSpacing: 0.6,
    marginBottom: 2,
  },
  cityNameText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#0F172A',
    lineHeight: 18,
  },
  /* 3-Column Spec Chips Grid */
  specChipsWrap: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 8,
    marginBottom: 14,
  },
  specChipCard: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#EEF2F6',
    paddingHorizontal: 8,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  specChipValue: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#0F172A',
  },
  specChipLabel: {
    fontSize: 10,
    color: '#64748B',
    fontWeight: '500',
    marginTop: 1,
  },
  /* Equal-Split Action Buttons Row */
  actionButtonsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  viewDetailsSecondaryBtn: {
    flex: 1,
    height: 42,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    borderRadius: 10,
  },
  viewDetailsSecondaryText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  submitQuotePrimaryBtn: {
    flex: 1,
    height: 42,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#F15A24',
    borderRadius: 10,
    shadowColor: '#F15A24',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 5,
    elevation: 3,
  },
  submitQuotePrimaryText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  /* Empty state */
  emptyContainer: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E6EAF0',
    marginVertical: 10,
  },
  clipboardIllustrationWrap: {
    width: 72,
    height: 72,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  clipboardBoard: {
    width: 52,
    height: 58,
    borderRadius: 8,
    backgroundColor: '#F8FAFC',
    borderWidth: 2,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    paddingTop: 12,
    position: 'relative',
  },
  clipboardClip: {
    position: 'absolute',
    top: -5,
    width: 22,
    height: 8,
    borderRadius: 3,
    backgroundColor: '#94A3B8',
  },
  clipboardLine1: {
    width: 28,
    height: 3,
    borderRadius: 2,
    backgroundColor: '#E2E8F0',
    marginBottom: 5,
  },
  clipboardLine2: {
    width: 22,
    height: 3,
    borderRadius: 2,
    backgroundColor: '#E2E8F0',
    marginBottom: 5,
  },
  clipboardLine3: {
    width: 16,
    height: 3,
    borderRadius: 2,
    backgroundColor: '#E2E8F0',
  },
  magnifierCircle: {
    position: 'absolute',
    bottom: -6,
    right: -8,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#F15A24',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#172B4D',
    marginBottom: 4,
    textAlign: 'center',
  },
  emptySubtitle: {
    fontSize: 12,
    color: '#667085',
    textAlign: 'center',
    marginBottom: 16,
  },
  clearFiltersBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#F15A24',
    borderRadius: 8,
    paddingVertical: 9,
    paddingHorizontal: 18,
  },
  clearFiltersBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#F15A24',
  },
  loadingContainer: {
    paddingVertical: 50,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    fontSize: 13,
    color: '#667085',
    marginTop: 10,
  },
});
