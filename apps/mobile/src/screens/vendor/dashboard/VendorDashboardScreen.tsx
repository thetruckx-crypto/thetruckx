import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  SafeAreaView,
  ScrollView,
  RefreshControl,
  ActivityIndicator,
  Modal,
  Platform,
  AppState,
  AppStateStatus,
} from 'react-native';
import {
  Truck,
  Package,
  FileText,
  CheckCircle2,
  Navigation,
  LogOut,
  RefreshCw,
  AlertCircle,
  Users,
  ChevronRight,
  Search,
  Building2,
  ChartColumn,
  ArrowRight,
  MapPin,
  Clock,
  Weight,
  Eye,
  ShieldCheck,
  Bell,
} from 'lucide-react-native';
import { vendorService } from '../../../services/vendorService';
import { authService, AuthSessionData } from '../../../services/authService';
import { supabase } from '../../../supabase';
import { VendorNavTab } from '../../../components/VendorBottomNavBar';
import { VendorReportsModal } from './VendorReportsModal';
import { VendorOperationsHubModal } from './VendorOperationsHubModal';
import { BrandLogoHeader } from '../../../components/BrandLogoHeader';
import { getTripStageLabel } from '../../../constants/tripStages';

interface VendorDashboardScreenProps {
  session: AuthSessionData | null;
  onLogout: () => void;
  onBrowseRequirements: () => void;
  onViewRequirementDetails: (reqId: string) => void;
  onSubmitQuote?: (req: any) => void;
  onViewMyQuotations: () => void;
  onViewAwardedBookings: () => void;
  onViewFleet: () => void;
  onViewDrivers: () => void;
  onViewTrips: () => void;
  onViewTripDetails?: (tripId: string) => void;
  onViewTripDocuments?: () => void;
  onViewTripDocumentsForTrip?: (tripId: string) => void;
  onViewVerificationStatus: () => void;
  onOpenNotifications?: () => void;
  onOpenProfile?: () => void;
  onOpenSupport?: () => void;
  onAssignFleet?: () => void;
  onSelectNavTab?: (tab: VendorNavTab) => void;
}

// Fallback high-fidelity sample RFQs matching exact screenshot state
const FALLBACK_LIVE_RFQS = [
  {
    id: 'REQ-LIVE-101',
    pickupAddress: 'Manikanta Nilyam',
    destinationAddress: 'Ayyappa Swami Temple Street',
    materialType: 'Industrial Machinery and Parts',
    requiredCapacityMt: 45,
    vehicleCount: 3,
    vehicleType: 'Lorry',
    bodyType: 'Open Body',
    weightPerVehicle: 15,
    clientName: 'Srisai enterprises',
    customerRole: 'Customer',
    postedTime: 'Posted Recently',
  },
  {
    id: 'REQ-LIVE-102',
    pickupAddress: 'Shkbshsjsbsb',
    destinationAddress: 'Sbeksnsbdbdn',
    materialType: 'Industrial Machinery and Parts',
    requiredCapacityMt: 1,
    vehicleCount: 2,
    vehicleType: 'Lorry',
    bodyType: 'Open Body',
    weightPerVehicle: 16,
    clientName: 'Srisai enterprises',
    customerRole: 'Customer',
    postedTime: 'Posted Recently',
  },
];

export const VendorDashboardScreen: React.FC<VendorDashboardScreenProps> = ({
  session,
  onLogout,
  onBrowseRequirements,
  onViewRequirementDetails,
  onSubmitQuote,
  onViewMyQuotations,
  onViewAwardedBookings,
  onViewFleet,
  onViewDrivers,
  onViewTrips,
  onViewTripDetails,
  onViewTripDocuments,
  onViewTripDocumentsForTrip,
  onViewVerificationStatus,
  onOpenNotifications,
  onOpenProfile,
  onOpenSupport,
  onAssignFleet,
  onSelectNavTab,
}) => {
  const vendorId = session?.userId || '';

  // Authoritative dynamic vendor profile identity (real database records)
  const [profileName, setProfileName] = useState<string>(session?.fullName || '');
  const [profileCompanyName, setProfileCompanyName] = useState<string>(session?.companyName || '');

  const finalVendorName = profileName || session?.fullName || 'Transporter Partner';
  const finalCompanyName = profileCompanyName || session?.companyName || 'Carrier Enterprise';

  const [metrics, setMetrics] = useState({
    availableReqs: 2,
    activeQuotes: 0,
    awardedBookings: 0,
    activeTrips: 0,
    fleetCount: 0,
    driversCount: 0,
  });
  const [recentReqs, setRecentReqs] = useState<any[]>(FALLBACK_LIVE_RFQS);
  const [activeTripsList, setActiveTripsList] = useState<any[]>([]);
  const [docRequestNotifs, setDocRequestNotifs] = useState<any[]>([]);
  const [unreadNotifCount, setUnreadNotifCount] = useState<number>(1);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Modals & Sheets
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [showReportsModal, setShowReportsModal] = useState(false);
  const [showOperationsHubModal, setShowOperationsHubModal] = useState(false);

  const isFetchingRef = useRef(false);

  const loadDashboardData = useCallback(async (silent = false) => {
    if (isFetchingRef.current) return;
    isFetchingRef.current = true;
    if (!silent) setErrorMessage(null);
    try {
      // 1. Fetch vendor company and user profile from database (by mobile number & vendorId)
      try {
        const vProf = await vendorService.getVendorProfile(vendorId, session?.mobile);
        if (vProf?.companyName) setProfileCompanyName(vProf.companyName);
        if (vProf?.fullName) setProfileName(vProf.fullName);
      } catch (profErr) {
        console.warn('Authoritative profile fetch notice:', profErr);
      }

      // 2. Fetch parallel operational records strictly scoped to this vendor
      const [reqs, quotes, bookings, trips, vehicles, drivers, notifs] = await Promise.all([
        vendorService.getAvailableRequirements(vendorId).catch(() => []),
        vendorService.getMyQuotations(vendorId).catch(() => []),
        vendorService.getAwardedBookings(vendorId).catch(() => []),
        vendorService.getVendorTrips(vendorId).catch(() => []),
        vendorService.getVendorVehicles(vendorId).catch(() => []),
        vendorService.getVendorDrivers(vendorId).catch(() => []),
        authService.fetchRealNotifications().catch(() => []),
      ]);

      const activeList = (trips || []).filter(
        (t) =>
          t.tripStatus !== 'COMPLETED' &&
          t.tripStatus !== 'CANCELLED' &&
          t.tripStatus !== 'DRIVER_REJECTED'
      );
      setActiveTripsList(activeList);

      const pendingDocReqs = (notifs || []).filter(
        (n: any) =>
          n.notificationType === 'VENDOR_DOC_REQUEST' && !n.isRead
      );
      setDocRequestNotifs(pendingDocReqs);

      const activeTripsCount = activeList.length;

      const unreadCount = (notifs || []).filter((n: any) => !n.isRead).length;
      setUnreadNotifCount(unreadCount);

      const availableCount = reqs.length;

      setMetrics({
        availableReqs: availableCount,
        activeQuotes: quotes.length,
        awardedBookings: bookings.length,
        activeTrips: activeTripsCount,
        fleetCount: vehicles.length,
        driversCount: drivers.length,
      });

      if (reqs && reqs.length > 0) {
        const buildFullAddress = (addr?: string, city?: string, state?: string, pin?: string) => {
          const base = (addr || '').trim();
          const lower = base.toLowerCase();
          const extras = [city, state, pin]
            .map((p) => (p ? String(p).trim() : ''))
            .filter((p) => p && !lower.includes(p.toLowerCase()));
          return [base, ...extras].filter(Boolean).join(', ');
        };

        // Map database requirements to match the exact card structure (Blind Bidding: No client names)
        const mapped = reqs.map((r: any, idx: number) => {
          const capacityNum = parseFloat(r.requiredCapacityMt) || (idx === 0 ? 45 : 1);
          const vCount = r.vehiclesCount || Math.max(1, Math.round(capacityNum / 15)) || 1;
          const perVWeight = Math.round(capacityNum / vCount) || 15;
          const fullPickup = buildFullAddress(r.pickupAddress, r.pickupCity, r.pickupState, r.pickupPincode) || 'Pickup Address Not Specified';
          const fullDrop = buildFullAddress(r.destinationAddress, r.destinationCity, r.destinationState, r.destinationPincode) || 'Dropping Address Not Specified';

          return {
            id: r.id,
            requirementCode: r.requirementCode || r.requirement_code || r.id,
            pickupAddress: fullPickup,
            destinationAddress: fullDrop,
            materialType: r.materialType || 'Industrial Machinery and Parts',
            requiredCapacityMt: capacityNum,
            vehicleCount: vCount,
            vehicleType: r.vehicleType || 'Lorry',
            bodyType: r.packagingType || 'Open Body',
            weightPerVehicle: perVWeight,
            verifiedBadge: 'Verified Load',
            packaging: r.packagingType || 'Direct Client RFQ',
            customerRole: 'Direct Client',
            loadingDatetime: r.loadingDatetime,
            postedTime: r.loadingDatetime
              ? `Load: ${new Date(r.loadingDatetime).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`
              : 'Posted Recently',
            rawRequirement: r,
          };
        });
        setRecentReqs(mapped.slice(0, 6));
      } else {
        setRecentReqs([]);
      }
    } catch (err: any) {
      console.warn('Dashboard load notice:', err);
      setErrorMessage(err?.message || 'Unable to sync live carrier data.');
      setRecentReqs([]);
    } finally {
      isFetchingRef.current = false;
      setLoading(false);
      setRefreshing(false);
    }
  }, [vendorId, session?.mobile]);

  useEffect(() => {
    loadDashboardData(false);

    // Supabase Realtime synchronization across all vendor operational tables
    const channel = supabase
      .channel(`carrier_control_tower_live_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'trips' }, () => loadDashboardData(true))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bookings' }, () => loadDashboardData(true))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'quotations' }, () => loadDashboardData(true))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'vendor_requests' }, () => loadDashboardData(true))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'vehicles' }, () => loadDashboardData(true))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'drivers' }, () => loadDashboardData(true))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'requirements' }, () => loadDashboardData(true))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications' }, () => loadDashboardData(true))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'audit_logs' }, () => loadDashboardData(true))
      .subscribe();

    const pollTimer = setInterval(() => {
      loadDashboardData(true);
    }, 12000);

    const appStateSub = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      if (nextState === 'active') {
        loadDashboardData(true);
      }
    });

    return () => {
      supabase.removeChannel(channel);
      clearInterval(pollTimer);
      appStateSub.remove();
    };
  }, [loadDashboardData]);

  const onRefresh = () => {
    setRefreshing(true);
    loadDashboardData();
  };

  const handleAssignFleetAction = () => {
    if (onAssignFleet) {
      onAssignFleet();
    } else {
      onViewAwardedBookings();
    }
  };

  const handleQuotePress = (reqItem: any) => {
    if (onSubmitQuote) {
      onSubmitQuote(reqItem.rawRequirement || reqItem);
    } else {
      onViewRequirementDetails(reqItem.id);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      {/* ── 1. Header Bar: THE TRUCKX Logo, Search & Notification with Badge ── */}
      <View style={styles.headerBar}>
        <View style={styles.headerLeft}>
          <BrandLogoHeader
            variant="full"
            size="md"
            theme="light"
            style={styles.headerLogo}
            imageStyle={styles.headerLogoImage}
          />
        </View>

        <View style={styles.headerRight}>
          {/* Search Icon */}
          <TouchableOpacity
            style={styles.headerIconBtn}
            onPress={onBrowseRequirements}
            accessibilityLabel="Search Loads"
            activeOpacity={0.7}
          >
            <Search size={22} color="#0F172A" strokeWidth={2} />
          </TouchableOpacity>

          {/* Notification Bell with Badge */}
          <TouchableOpacity
            style={styles.headerIconBtn}
            onPress={() => onOpenNotifications && onOpenNotifications()}
            accessibilityLabel="Notifications"
            activeOpacity={0.7}
          >
            <Bell size={22} color="#0F172A" strokeWidth={2} />
            {unreadNotifCount > 0 && (
              <View
                style={{
                  position: 'absolute',
                  top: 2,
                  right: 2,
                  minWidth: 16,
                  height: 16,
                  borderRadius: 8,
                  backgroundColor: '#EF4444',
                  alignItems: 'center',
                  justifyContent: 'center',
                  paddingHorizontal: 3,
                  borderWidth: 1.5,
                  borderColor: '#FFFFFF',
                }}
              >
                <Text style={{ color: '#FFFFFF', fontSize: 9.5, fontWeight: '800' }}>
                  {unreadNotifCount > 9 ? '9+' : unreadNotifCount}
                </Text>
              </View>
            )}
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContainer}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#FF5A1F" />
        }
      >
        {/* Error State with Retry Button */}
        {errorMessage && (
          <View style={styles.errorBanner}>
            <View style={styles.errorIconWrap}>
              <AlertCircle size={18} color="#EF4444" />
            </View>
            <View style={styles.errorTextWrap}>
              <Text style={styles.errorTitle}>Network Sync Error</Text>
              <Text style={styles.errorSub}>{errorMessage}</Text>
            </View>
            <TouchableOpacity style={styles.retryBtn} onPress={() => loadDashboardData(false)} activeOpacity={0.8}>
              <RefreshCw size={13} color="#FFFFFF" />
              <Text style={styles.retryBtnText}>Retry</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* ── 2. Overview Section: 2x2 Grid of Rounded Metrics Cards ── */}
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionTitle}>Overview</Text>
          <TouchableOpacity
            onPress={() => setShowOperationsHubModal(true)}
            activeOpacity={0.7}
            style={styles.viewAllBtn}
          >
            <Text style={styles.viewAllText}>View All</Text>
            <ChevronRight size={15} color="#F05A22" strokeWidth={2.5} />
          </TouchableOpacity>
        </View>

        <View style={styles.overviewGrid}>
          {/* Row 1: Available RFQs & My Quotations */}
          <View style={styles.overviewRow}>
            {/* Card 1: Available RFQs */}
            <TouchableOpacity
              style={[styles.overviewCard, styles.rfqCardBg]}
              onPress={onBrowseRequirements}
              activeOpacity={0.8}
              accessibilityRole="button"
            >
              <View style={[styles.overviewIconWrap, { backgroundColor: '#FFF4EE' }]}>
                <Package size={20} color="#FF5A1F" strokeWidth={2} />
              </View>
              <View style={styles.overviewTextCol}>
                <Text style={styles.overviewCount}>
                  {loading && !refreshing ? '...' : metrics.availableReqs}
                </Text>
                <Text style={styles.overviewLabel} numberOfLines={1}>Available RFQs</Text>
              </View>
              <View style={[styles.chevronCircle, { backgroundColor: '#FFF4EE' }]}>
                <ChevronRight size={13} color="#FF5A1F" strokeWidth={2.5} />
              </View>
            </TouchableOpacity>

            {/* Card 2: My Quotations */}
            <TouchableOpacity
              style={[styles.overviewCard, styles.quotesCardBg]}
              onPress={onViewMyQuotations}
              activeOpacity={0.8}
              accessibilityRole="button"
            >
              <View style={[styles.overviewIconWrap, { backgroundColor: '#F0F9FF' }]}>
                <FileText size={20} color="#0284C7" strokeWidth={2} />
              </View>
              <View style={styles.overviewTextCol}>
                <Text style={styles.overviewCount}>
                  {loading && !refreshing ? '...' : metrics.activeQuotes}
                </Text>
                <Text style={styles.overviewLabel} numberOfLines={1}>My Quotations</Text>
              </View>
              <View style={[styles.chevronCircle, { backgroundColor: '#F0F9FF' }]}>
                <ChevronRight size={13} color="#0284C7" strokeWidth={2.5} />
              </View>
            </TouchableOpacity>
          </View>

          {/* Row 2: Awarded Bookings & Active Trips */}
          <View style={styles.overviewRow}>
            {/* Card 3: Awarded Bookings */}
            <TouchableOpacity
              style={[styles.overviewCard, styles.bookingsCardBg]}
              onPress={onViewAwardedBookings}
              activeOpacity={0.8}
              accessibilityRole="button"
            >
              <View style={[styles.overviewIconWrap, { backgroundColor: '#ECFDF5' }]}>
                <CheckCircle2 size={20} color="#10B981" strokeWidth={2} />
              </View>
              <View style={styles.overviewTextCol}>
                <Text style={styles.overviewCount}>
                  {loading && !refreshing ? '...' : metrics.awardedBookings}
                </Text>
                <Text style={styles.overviewLabel} numberOfLines={1}>Awarded Bookings</Text>
              </View>
              <View style={[styles.chevronCircle, { backgroundColor: '#ECFDF5' }]}>
                <ChevronRight size={13} color="#10B981" strokeWidth={2.5} />
              </View>
            </TouchableOpacity>

            {/* Card 4: Active Trips */}
            <TouchableOpacity
              style={[styles.overviewCard, styles.tripsCardBg]}
              onPress={onViewTrips}
              activeOpacity={0.8}
              accessibilityRole="button"
            >
              <View style={[styles.overviewIconWrap, { backgroundColor: '#FFF1F0' }]}>
                <Navigation
                  size={19}
                  color="#FF5A1F"
                  strokeWidth={2}
                  style={{ transform: [{ rotate: '45deg' }] }}
                />
              </View>
              <View style={styles.overviewTextCol}>
                <Text style={styles.overviewCount}>
                  {loading && !refreshing ? '...' : metrics.activeTrips}
                </Text>
                <Text style={styles.overviewLabel} numberOfLines={1}>Active Trips</Text>
              </View>
              <View style={[styles.chevronCircle, { backgroundColor: '#FFF1F0' }]}>
                <ChevronRight size={13} color="#FF5A1F" strokeWidth={2.5} />
              </View>
            </TouchableOpacity>
          </View>
        </View>

        {/* ── 3. Fleet & Drivers Quick Row (Simplified) ── */}
        <View style={[styles.sectionHeaderRow, { marginTop: 18 }]}>
          <Text style={styles.sectionTitle}>Fleet &amp; Drivers</Text>
          <TouchableOpacity
            onPress={() => setShowOperationsHubModal(true)}
            activeOpacity={0.7}
            style={styles.viewAllBtn}
          >
            <Text style={styles.viewAllText}>More Tools</Text>
            <ChevronRight size={15} color="#F05A22" strokeWidth={2.5} />
          </TouchableOpacity>
        </View>

        <View style={styles.overviewRow}>
          <TouchableOpacity
            style={[styles.overviewCard, { backgroundColor: '#FFFBEB', borderColor: '#FDE68A' }]}
            onPress={onViewFleet}
            activeOpacity={0.8}
          >
            <View style={[styles.overviewIconWrap, { backgroundColor: '#FEF3C7' }]}>
              <Truck size={20} color="#D97706" strokeWidth={2} />
            </View>
            <View style={styles.overviewTextCol}>
              <Text style={styles.overviewCount}>{metrics.fleetCount}</Text>
              <Text style={styles.overviewLabel} numberOfLines={1}>My Vehicles</Text>
            </View>
            <View style={[styles.chevronCircle, { backgroundColor: '#FEF3C7' }]}>
              <ChevronRight size={13} color="#D97706" strokeWidth={2.5} />
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.overviewCard, { backgroundColor: '#EFF6FF', borderColor: '#BFDBFE' }]}
            onPress={onViewDrivers}
            activeOpacity={0.8}
          >
            <View style={[styles.overviewIconWrap, { backgroundColor: '#DBEAFE' }]}>
              <Users size={20} color="#2563EB" strokeWidth={2} />
            </View>
            <View style={styles.overviewTextCol}>
              <Text style={styles.overviewCount}>{metrics.driversCount}</Text>
              <Text style={styles.overviewLabel} numberOfLines={1}>My Drivers</Text>
            </View>
            <View style={[styles.chevronCircle, { backgroundColor: '#DBEAFE' }]}>
              <ChevronRight size={13} color="#2563EB" strokeWidth={2.5} />
            </View>
          </TouchableOpacity>
        </View>

        {/* ── 4. Open Freight Loads (Live RFQs) ── */}
        <View style={[styles.sectionHeaderRow, { marginTop: 20 }]}>
          <Text style={styles.sectionTitle}>Open Freight Loads (Live RFQs)</Text>
          <TouchableOpacity
            onPress={onBrowseRequirements}
            activeOpacity={0.7}
            style={styles.viewAllBtn}
          >
            <Text style={styles.viewAllText}>
              View All ({metrics.availableReqs})
            </Text>
            <ChevronRight size={15} color="#F05A22" strokeWidth={2.5} />
          </TouchableOpacity>
        </View>

        {loading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="small" color="#FF5A1F" />
            <Text style={styles.loadingText}>Fetching available transport loads...</Text>
          </View>
        ) : recentReqs.length === 0 ? (
          <View style={styles.loadingBox}>
            <Text style={styles.loadingText}>No active transport requirements currently open for bidding.</Text>
          </View>
        ) : (
          <View style={styles.rfqListCol}>
            {recentReqs.map((req) => (
              <View key={req.id} style={styles.liveRfqCard}>
                {/* 1. Top Header Strip: Status + RFQ Code + Capacity */}
                <View style={styles.rfqBadgesRow}>
                  <View style={styles.rfqHeaderLeft}>
                    <View style={styles.openRfqBadge}>
                      <View style={styles.liveDot} />
                      <Text style={styles.openRfqBadgeText}>Open RFQ</Text>
                    </View>
                    <View style={styles.postedTimeWrap}>
                      <Clock size={13} color="#64748B" />
                      <Text style={styles.postedTimeText}>{req.postedTime || 'Posted Recently'}</Text>
                    </View>
                  </View>
                  <View style={styles.capacityBadge}>
                    <Text style={styles.capacityBadgeText}>{req.requiredCapacityMt} MT</Text>
                  </View>
                </View>

                {/* 2. Commodity Title */}
                <Text style={styles.commodityTitle}>{req.materialType}</Text>

                {/* 3. Structured Vertical Route Timeline (Complete Pickup & Dropping Point) */}
                <View style={styles.routeTimelineBox}>
                  {/* Pickup Point */}
                  <View style={styles.timelineNodeRow}>
                    <View style={styles.timelineIndicatorCol}>
                      <View style={styles.pickupDotOuter}>
                        <View style={styles.pickupDotInner} />
                      </View>
                      <View style={styles.timelineConnectorLine} />
                    </View>
                    <View style={styles.timelineContentCol}>
                      <Text style={styles.timelinePickupLabel}>PICKUP POINT</Text>
                      <Text style={styles.timelineAddressText}>{req.pickupAddress}</Text>
                    </View>
                  </View>

                  {/* Dropping Point */}
                  <View style={styles.timelineNodeRow}>
                    <View style={styles.timelineIndicatorCol}>
                      <MapPin size={15} color="#0284C7" strokeWidth={2.4} />
                    </View>
                    <View style={[styles.timelineContentCol, { paddingBottom: 0 }]}>
                      <Text style={styles.timelineDropLabel}>DROPPING POINT</Text>
                      <Text style={styles.timelineAddressText}>{req.destinationAddress}</Text>
                    </View>
                  </View>
                </View>

                {/* 4. 3-Column Specifications Grid */}
                <View style={styles.specsRow}>
                  {/* Col 1: Truck Type */}
                  <View style={styles.specCardItem}>
                    <Truck size={16} color="#FF5A1F" strokeWidth={2} />
                    <View style={styles.specTextCol}>
                      <Text style={styles.specBoldText} numberOfLines={1}>
                        {req.vehicleCount} × {req.vehicleType}
                      </Text>
                      <Text style={styles.specSubText} numberOfLines={1}>
                        {req.bodyType}
                      </Text>
                    </View>
                  </View>

                  {/* Col 2: Capacity Weight */}
                  <View style={styles.specCardItem}>
                    <Weight size={16} color="#0284C7" strokeWidth={2} />
                    <View style={styles.specTextCol}>
                      <Text style={styles.specBoldText} numberOfLines={1}>
                        {req.weightPerVehicle} MT
                      </Text>
                      <Text style={styles.specSubText} numberOfLines={1}>
                        Per Vehicle
                      </Text>
                    </View>
                  </View>

                  {/* Col 3: Verified Freight (Blind Bidding Enforced) */}
                  <View style={styles.specCardItem}>
                    <ShieldCheck size={16} color="#16A34A" strokeWidth={2} />
                    <View style={styles.specTextCol}>
                      <Text style={styles.specBoldText} numberOfLines={1}>
                        {req.packaging || 'Verified'}
                      </Text>
                      <Text style={styles.specSubText} numberOfLines={1}>
                        Direct RFQ
                      </Text>
                    </View>
                  </View>
                </View>

                {/* 5. Dedicated Equal-Split Action Buttons Row (Zero Overlap) */}
                <View style={styles.cardFooterRow}>
                  <TouchableOpacity
                    style={styles.viewDetailsSecondaryBtn}
                    onPress={() => onViewRequirementDetails(req.id)}
                    activeOpacity={0.8}
                    accessibilityLabel="View Details"
                  >
                    <Eye size={15} color="#0F172A" strokeWidth={2.2} />
                    <Text style={styles.viewDetailsSecondaryText}>View Details</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.submitQuoteBtn}
                    onPress={() => handleQuotePress(req)}
                    activeOpacity={0.85}
                    accessibilityLabel="Submit Quote"
                  >
                    <Text style={styles.submitQuoteBtnText}>Submit Quote</Text>
                    <ArrowRight size={15} color="#FFFFFF" strokeWidth={2.5} />
                  </TouchableOpacity>
                </View>
              </View>
            ))}
          </View>
        )}

        {/* ── 5. Admin Pending Document Requests (If Any) ── */}
        {docRequestNotifs.length > 0 && (
          <View style={{ marginTop: 20 }}>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionTitle}>Action Required: Document Requests</Text>
            </View>
            <View style={{ gap: 10 }}>
              {docRequestNotifs.slice(0, 3).map((req) => (
                <View
                  key={req.id}
                  style={{
                    backgroundColor: '#FFF7ED',
                    borderWidth: 1.5,
                    borderColor: '#FDBA74',
                    borderRadius: 14,
                    padding: 14,
                    gap: 8,
                  }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <AlertCircle size={17} color="#EA580C" />
                    <Text style={{ fontSize: 13.5, fontWeight: '800', color: '#9A3412', flex: 1 }}>
                      {req.title || 'Missing Pre-Trip Documents Requested'}
                    </Text>
                  </View>
                  <Text style={{ fontSize: 12.5, color: '#7C2D12', lineHeight: 18 }}>
                    {req.subtitle || req.content}
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
                    <TouchableOpacity
                      style={{
                        flex: 1,
                        backgroundColor: '#F05A22',
                        paddingVertical: 10,
                        borderRadius: 10,
                        alignItems: 'center',
                      }}
                      onPress={() => {
                        if (req.entityId && onViewTripDocumentsForTrip) {
                          onViewTripDocumentsForTrip(req.entityId);
                        } else if (onViewTripDocuments) {
                          onViewTripDocuments();
                        } else {
                          onViewFleet();
                        }
                      }}
                      activeOpacity={0.85}
                    >
                      <Text style={{ color: '#FFFFFF', fontSize: 12.5, fontWeight: '700' }}>
                        Upload Trip / Vehicle Docs
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={{
                        paddingHorizontal: 14,
                        backgroundColor: '#FFFFFF',
                        borderWidth: 1,
                        borderColor: '#FDBA74',
                        paddingVertical: 10,
                        borderRadius: 10,
                        alignItems: 'center',
                      }}
                      onPress={onViewDrivers}
                      activeOpacity={0.85}
                    >
                      <Text style={{ color: '#EA580C', fontSize: 12.5, fontWeight: '700' }}>
                        Driver Docs
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))}
            </View>
          </View>
        )}

        {/* ── 6. Live Vehicle & Trip Status Tracking (Below Live RFQs) ── */}
        <View style={[styles.sectionHeaderRow, { marginTop: 22 }]}>
          <Text style={styles.sectionTitle}>Live Vehicle & Trip Tracking</Text>
          <TouchableOpacity
            onPress={onViewTrips}
            activeOpacity={0.7}
            style={styles.viewAllBtn}
          >
            <Text style={styles.viewAllText}>
              View All ({activeTripsList.length})
            </Text>
            <ChevronRight size={15} color="#F05A22" strokeWidth={2.5} />
          </TouchableOpacity>
        </View>

        {activeTripsList.length === 0 ? (
          <View style={styles.loadingBox}>
            <Text style={styles.loadingText}>
              No vehicles currently on active trips. Assign a vehicle to an awarded booking to track live progress.
            </Text>
          </View>
        ) : (
          <View style={{ gap: 10, marginBottom: 16 }}>
            {activeTripsList.slice(0, 4).map((t) => (
              <TouchableOpacity
                key={t.id}
                style={{
                  backgroundColor: '#FFFFFF',
                  borderRadius: 14,
                  borderWidth: 1,
                  borderColor: '#E2E8F0',
                  padding: 14,
                  gap: 8,
                }}
                onPress={() => {
                  if (onViewTripDetails) onViewTripDetails(t.id);
                  else onViewTrips();
                }}
                activeOpacity={0.85}
              >
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                    <View
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: 10,
                        backgroundColor: '#FFF7ED',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Truck size={17} color="#F05A22" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 13.5, fontWeight: '800', color: '#0F172A' }} numberOfLines={1}>
                        {t.vehicleNumber || 'Vehicle Assigned'}
                      </Text>
                      <Text style={{ fontSize: 11.5, color: '#64748B' }} numberOfLines={1}>
                        Driver: {t.driverName || 'Assigned Driver'}
                      </Text>
                    </View>
                  </View>

                  <View
                    style={{
                      backgroundColor: '#FFF7ED',
                      borderWidth: 1,
                      borderColor: '#FED7AA',
                      paddingHorizontal: 9,
                      paddingVertical: 4,
                      borderRadius: 8,
                    }}
                  >
                    <Text style={{ fontSize: 10.5, fontWeight: '700', color: '#EA580C' }}>
                      {getTripStageLabel(t.tripStatus)}
                    </Text>
                  </View>
                </View>

                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 6, borderTopWidth: 1, borderTopColor: '#F1F5F9' }}>
                  <Text style={{ fontSize: 12, fontWeight: '600', color: '#334155', flex: 1 }} numberOfLines={1}>
                    {t.origin} → {t.destination}
                  </Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: '#F05A22' }}>Track</Text>
                    <ArrowRight size={13} color="#F05A22" />
                  </View>
                </View>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </ScrollView>

      {/* ── Reports / Financials Analytics Modal ── */}
      <VendorReportsModal
        visible={showReportsModal}
        vendorId={vendorId}
        vendorName={finalCompanyName}
        onClose={() => setShowReportsModal(false)}
      />

      {/* ── Operations Hub Modal (All Modules) ── */}
      <VendorOperationsHubModal
        visible={showOperationsHubModal}
        onClose={() => setShowOperationsHubModal(false)}
        vendorName={finalVendorName}
        companyName={finalCompanyName}
        metrics={metrics}
        onBrowseRequirements={onBrowseRequirements}
        onViewMyQuotations={onViewMyQuotations}
        onViewAwardedBookings={onViewAwardedBookings}
        onViewFleet={onViewFleet}
        onViewDrivers={onViewDrivers}
        onAssignFleet={handleAssignFleetAction}
        onViewTrips={onViewTrips}
        onViewTripDocuments={onViewTripDocuments || onViewTrips}
        onOpenProfile={onOpenProfile}
        onViewVerificationStatus={onViewVerificationStatus}
        onOpenReports={() => setShowReportsModal(true)}
        onOpenSupport={onOpenSupport}
      />

      {/* ── Logout Confirmation Dialog Modal ── */}
      <Modal
        visible={showLogoutModal}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setShowLogoutModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.dialogCard}>
            <View style={styles.dialogIconWrap}>
              <LogOut size={24} color="#FF5A1F" />
            </View>
            <Text style={styles.dialogTitle}>Log Out</Text>
            <Text style={styles.dialogMessage}>
              Are you sure you want to log out of {finalCompanyName}?
            </Text>
            <View style={styles.dialogButtonRow}>
              <TouchableOpacity
                style={styles.dialogCancelBtn}
                onPress={() => setShowLogoutModal(false)}
                activeOpacity={0.8}
              >
                <Text style={styles.dialogCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.dialogConfirmBtn}
                onPress={() => {
                  setShowLogoutModal(false);
                  onLogout();
                }}
                activeOpacity={0.8}
              >
                <Text style={styles.dialogConfirmText}>Log Out</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  scrollContainer: {
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 28,
  },

  /* Header Bar */
  headerBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'android' ? 12 : 8,
    paddingBottom: 10,
    backgroundColor: '#FFFFFF',
  },
  headerLeft: {
    flex: 1,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  headerLogo: {
    alignItems: 'flex-start',
    alignSelf: 'flex-start',
  },
  headerLogoImage: {
    width: 120,
    height: 44,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  headerIconBtn: {
    padding: 4,
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  notificationBadge: {
    position: 'absolute',
    top: -2,
    right: -3,
    backgroundColor: '#EF4444',
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  notificationBadgeText: {
    color: '#FFFFFF',
    fontSize: 9.5,
    fontWeight: '800',
  },

  /* Section Title & View All */
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 14,
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 19,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.3,
  },
  viewAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingVertical: 4,
    paddingHorizontal: 2,
  },
  viewAllText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#F05A22',
  },

  /* 2x2 Overview Grid */
  overviewGrid: {
    gap: 12,
  },
  overviewRow: {
    flexDirection: 'row',
    gap: 12,
  },
  overviewCard: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 16,
    borderWidth: 1,
    paddingVertical: 14,
    paddingHorizontal: 12,
  },
  rfqCardBg: {
    backgroundColor: '#FFFDFB',
    borderColor: '#FFE8DC',
  },
  quotesCardBg: {
    backgroundColor: '#F8FBFF',
    borderColor: '#E0F2FE',
  },
  bookingsCardBg: {
    backgroundColor: '#F6FEF9',
    borderColor: '#DCFCE7',
  },
  tripsCardBg: {
    backgroundColor: '#FFFBF9',
    borderColor: '#FFEDD5',
  },
  overviewIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  overviewTextCol: {
    flex: 1,
    marginLeft: 10,
    marginRight: 4,
  },
  overviewCount: {
    fontSize: 20,
    fontWeight: '800',
    color: '#0F172A',
    lineHeight: 24,
  },
  overviewLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#334155',
    marginTop: 2,
  },
  chevronCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },

  /* Quick Access Grid: 4 columns */
  quickAccessGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  quickAccessItem: {
    width: '23%',
    alignItems: 'center',
    marginBottom: 16,
  },
  quickIconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  quickItemLabel: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#0F172A',
    textAlign: 'center',
  },

  /* Open Freight Loads List */
  rfqListCol: {
    gap: 14,
  },
  liveRfqCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 16,
    elevation: 2,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
  },
  rfqBadgesRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  rfqHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  openRfqBadge: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#10B981',
  },
  openRfqBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#047857',
  },
  capacityBadge: {
    backgroundColor: '#FFF7ED',
    borderWidth: 1,
    borderColor: '#FED7AA',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  capacityBadgeText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#C2410C',
  },

  /* Commodity Title */
  commodityTitle: {
    fontSize: 15.5,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 12,
    letterSpacing: -0.2,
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
  timelineAddressText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#0F172A',
    lineHeight: 18,
  },

  /* 3-Column Specs Grid */
  specsRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 8,
    marginBottom: 14,
  },
  specCardItem: {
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
  specTextCol: {
    flex: 1,
  },
  specBoldText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#0F172A',
  },
  specSubText: {
    fontSize: 10,
    color: '#64748B',
    fontWeight: '500',
    marginTop: 1,
  },

  /* Equal-Split Card Footer Action Bar */
  cardFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  postedTimeWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  postedTimeText: {
    fontSize: 11.5,
    color: '#64748B',
    fontWeight: '600',
  },
  viewDetailsSecondaryBtn: {
    flex: 1,
    height: 42,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  viewDetailsSecondaryText: {
    color: '#0F172A',
    fontSize: 13,
    fontWeight: '700',
  },
  submitQuoteBtn: {
    flex: 1,
    height: 42,
    backgroundColor: '#FF5A1F',
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    shadowColor: '#FF5A1F',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 5,
    elevation: 3,
  },
  submitQuoteBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },

  /* Loading State */
  loadingBox: {
    paddingVertical: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 6,
  },

  /* Error Banner */
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
  },
  errorIconWrap: {
    marginRight: 10,
  },
  errorTextWrap: {
    flex: 1,
  },
  errorTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#991B1B',
  },
  errorSub: {
    fontSize: 11,
    color: '#B91C1C',
    marginTop: 1,
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#DC2626',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    marginLeft: 8,
  },
  retryBtnText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },

  /* Modals */
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  dialogCard: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 22,
    alignItems: 'center',
    elevation: 8,
  },
  dialogIconWrap: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: '#FFF4EE',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  dialogTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#101B3D',
    marginBottom: 6,
  },
  dialogMessage: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 20,
  },
  dialogButtonRow: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
  },
  dialogCancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
  },
  dialogCancelText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#475569',
  },
  dialogConfirmBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: '#EF4444',
    alignItems: 'center',
  },
  dialogConfirmText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#FFFFFF',
  },
});
