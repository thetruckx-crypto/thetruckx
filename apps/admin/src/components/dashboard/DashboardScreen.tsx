import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  FileText,
  Truck,
  IndianRupee,
  CheckCircle2,
  Inbox,
  Plus,
  ChevronDown,
  ChevronRight,
  ArrowRight,
  Clock,
  X,
  User,
  Zap,
  Link2,
  Users,
  Building2,
  Compass,
  BarChart3,
  Receipt,
} from 'lucide-react';
import { supabase, ensureAdminSession } from '../../utils/supabase';
import { useAuth } from '../../context/AuthContext';
import { DateRangePicker } from '../common/DateRangePicker';

interface DashboardScreenProps {
  onOpenSearch: () => void;
  onOpenNotifications: () => void;
  onQuickAction: (actionType: string) => void;
  onNavigateSection: (section: string) => void;
}

interface TripItem {
  id: string;
  tripNumber: string;
  route: string;
  vehicle: string;
  driver: string;
  status: string;
  statusColor: 'green' | 'blue' | 'orange' | 'red';
  progress: number;
  eta: string;
  updatedAt: string;
}

interface ActivityItem {
  id: string;
  icon: 'booking' | 'payment' | 'vehicle' | 'driver';
  iconColor: 'blue' | 'green' | 'gold' | 'navy';
  title: string;
  subtitle: string;
  timestamp: string;
  nav: string;
}

interface DeadlineItem {
  id: string;
  title: string;
  reference: string;
  dueDate: string;
  priority: 'high' | 'medium' | 'low';
  nav: string;
}

export const DashboardScreen: React.FC<DashboardScreenProps> = ({
  onOpenSearch: _onOpenSearch,
  onOpenNotifications: _onOpenNotifications,
  onQuickAction: _onQuickAction,
  onNavigateSection,
}) => {
  const { adminProfile } = useAuth();
  const adminName = adminProfile?.name || 'Administrator';

  const [startDate, setStartDate] = useState<Date>(() => new Date(2020, 0, 1));
  const [endDate, setEndDate] = useState<Date>(() => {
    const today = new Date();
    today.setHours(23, 59, 59, 999);
    return today;
  });
  const [dateFilterLabel, setDateFilterLabel] = useState<string>('All Time');

  const [showCreateDropdown, setShowCreateDropdown] = useState(false);
  const [loading, setLoading] = useState(true);
  const [toastMessage, setToastMessage] = useState('');
  const createDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showCreateDropdown) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (createDropdownRef.current && !createDropdownRef.current.contains(e.target as Node)) {
        setShowCreateDropdown(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowCreateDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showCreateDropdown]);

  // Real Database KPIs matching specifications
  const [kpis, setKpis] = useState({
    totalClients: 0,
    totalVendors: 0,
    totalDrivers: 0,
    totalBookings: 0,
    pendingApprovals: 0,
    activeTrips: 0,
    completedBookings: 0,
    clientPayments: '₹0',
    totalRequirements: 0,
  });

  // Real Data Lists
  const [activeTrips, setActiveTrips] = useState<TripItem[]>([]);
  const [recentActivities, setRecentActivities] = useState<ActivityItem[]>([]);
  const [allActivities, setAllActivities] = useState<ActivityItem[]>([]);
  const [upcomingDeadlines, setUpcomingDeadlines] = useState<DeadlineItem[]>([]);
  const [allDeadlines, setAllDeadlines] = useState<DeadlineItem[]>([]);

  const [fullListView, setFullListView] = useState<'activities' | 'deadlines' | null>(null);
  const [fullListSearch, setFullListSearch] = useState('');

  const getClearedIds = (storageKey: string): Set<string> => {
    try {
      const raw = localStorage.getItem(storageKey);
      return raw ? new Set(JSON.parse(raw)) : new Set();
    } catch {
      return new Set();
    }
  };

  const markItemCleared = (storageKey: string, id: string) => {
    const next = getClearedIds(storageKey);
    next.add(id);
    try {
      localStorage.setItem(storageKey, JSON.stringify(Array.from(next).slice(-300)));
    } catch { }
    return next;
  };

  const handleOpenActivity = (activity: ActivityItem) => {
    markItemCleared('truckx_cleared_activities_v1', activity.id);
    setAllActivities(prev => prev.filter(a => a.id !== activity.id));
    setRecentActivities(prev => prev.filter(a => a.id !== activity.id));
    setFullListView(null);
    onNavigateSection(activity.nav);
  };

  const handleClearAllActivities = () => {
    const next = getClearedIds('truckx_cleared_activities_v1');
    allActivities.forEach(a => next.add(a.id));
    try {
      localStorage.setItem('truckx_cleared_activities_v1', JSON.stringify(Array.from(next).slice(-300)));
    } catch { }
    setAllActivities([]);
    setRecentActivities([]);
    showToast('All completed activities cleared.');
  };

  const handleOpenDeadline = (deadline: DeadlineItem) => {
    setFullListView(null);
    onNavigateSection(deadline.nav);
  };

  const handleClearDeadline = (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    markItemCleared('truckx_cleared_deadlines_v1', id);
    setAllDeadlines(prev => prev.filter(d => d.id !== id));
    setUpcomingDeadlines(prev => prev.filter(d => d.id !== id));
  };



  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(''), 3500);
  };

  const loadDashboardData = useCallback(async () => {
    setLoading(true);
    try {
      await ensureAdminSession();

      const isAllTime = startDate.getFullYear() <= 2020;
      const startIso = startDate.toISOString();
      const endIso = endDate.toISOString();

      // Fetch real database records with lightweight column projections
      let reqsQuery = supabase.from('requirements').select('id, status, loading_datetime, created_at, client_companies(company_name)');
      let booksQuery = supabase.from('bookings').select('id, booking_status, payment_status, confirmed_at, grand_total, amount_received, client_companies(company_name)');
      let tripsQuery = supabase.from('trips').select('id, trip_status, trip_code, vendor_rate, started_at, created_at, vehicles(registration_number, vehicle_type), drivers(full_name), bookings(id, requirements(pickup_address, destination_address))');
      let clientsQuery = supabase.from('client_companies').select('id, company_name, status, created_at');
      let vendorsQuery = supabase.from('vendor_companies').select('id, vendor_name, status, created_at');
      let driversQuery = supabase.from('drivers').select('id, status, full_name, licence_expiry_date, verification_status, created_at');
      let docsQuery = supabase.from('documents').select('id, verification_status, category, document_type, validity_expiry_date, created_at');
      let auditLogsQuery = supabase.from('auth_audit_log').select('id, event_type, details, event_details, created_at, role, user_type').order('created_at', { ascending: false }).limit(50);

      if (!isAllTime) {
        reqsQuery = reqsQuery.gte('created_at', startIso).lte('created_at', endIso);
        booksQuery = booksQuery.gte('confirmed_at', startIso).lte('confirmed_at', endIso);
        tripsQuery = tripsQuery.gte('created_at', startIso).lte('created_at', endIso);
        clientsQuery = clientsQuery.gte('created_at', startIso).lte('created_at', endIso);
        vendorsQuery = vendorsQuery.gte('created_at', startIso).lte('created_at', endIso);
        driversQuery = driversQuery.gte('created_at', startIso).lte('created_at', endIso);
        docsQuery = docsQuery.gte('created_at', startIso).lte('created_at', endIso);
        auditLogsQuery = auditLogsQuery.gte('created_at', startIso).lte('created_at', endIso);
      }

      const [reqsRes, booksRes, tripsRes, clientsRes, vendorsRes, driversRes, docsRes, auditLogsRes] = await Promise.all([
        reqsQuery,
        booksQuery,
        tripsQuery,
        clientsQuery,
        vendorsQuery,
        driversQuery,
        docsQuery,
        auditLogsQuery,
      ]);

      const requirements = reqsRes.data || [];
      const bookings = booksRes.data || [];
      const trips = tripsRes.data || [];
      const clients = clientsRes.data || [];
      const vendors = vendorsRes.data || [];
      const drivers = driversRes.data || [];
      const docs = docsRes.data || [];
      const auditLogs = auditLogsRes.data || [];

      // Calculate actual KPIs directly from records
      const totalClientsCount = clients.length;
      const totalVendorsCount = vendors.length;
      const totalDriversCount = drivers.length;
      const totalBookingsCount = bookings.length;
      const activeTripsCount = trips.filter(t => ['IN_TRANSIT', 'AT_LOADING', 'AT_UNLOADING', 'LORRY_ASSIGNED'].includes(t.trip_status)).length;
      const completedCount = Math.max(
        bookings.filter(b => b.booking_status === 'COMPLETED').length,
        trips.filter(t => t.trip_status === 'COMPLETED').length
      );

      // Client Gross Revenue
      const totalRevenue = bookings.reduce((sum, b) => sum + (Number(b.grand_total || b.amount_received) || 0), 0);
      const formattedRevenue = totalRevenue >= 10000000
        ? `₹${(totalRevenue / 10000000).toFixed(2)}Cr`
        : totalRevenue >= 100000
          ? `₹${(totalRevenue / 100000).toFixed(1)}L`
          : `₹${totalRevenue.toLocaleString('en-IN')}`;

      const pendingClients = clients.filter(c => ['PENDING', 'PENDING_APPROVAL', 'SUBMITTED'].includes(c.status)).length;
      const pendingVendors = vendors.filter(v => ['PENDING', 'PENDING_APPROVAL', 'SUBMITTED'].includes(v.status)).length;
      const pendingDrivers = drivers.filter(d => ['PENDING', 'PENDING_APPROVAL', 'SUBMITTED'].includes(d.status) || d.verification_status === 'PENDING').length;
      const pendingDocs = docs.filter(d => ['PENDING', 'SUBMITTED'].includes(d.verification_status)).length;
      const pendingReqs = requirements.filter(r => ['UNDER_REVIEW', 'NEW_REQUIREMENT', 'PENDING'].includes(r.status)).length;
      const pendingBoks = bookings.filter(b => ['PAYMENT_PENDING', 'PARTIALLY_PAID'].includes(b.payment_status) || b.booking_status === 'PENDING_CONFIRMATION').length;

      const totalPendingApprovals = pendingClients + pendingVendors + pendingDrivers + pendingDocs + pendingReqs + pendingBoks;

      setKpis({
        totalClients: totalClientsCount,
        totalVendors: totalVendorsCount,
        totalDrivers: totalDriversCount,
        totalBookings: totalBookingsCount,
        pendingApprovals: totalPendingApprovals,
        activeTrips: activeTripsCount,
        completedBookings: completedCount,
        clientPayments: formattedRevenue,
        totalRequirements: requirements.length,
      });

      // Build real active trips
      const tripsList: TripItem[] = trips
        .filter(t => ['IN_TRANSIT', 'AT_LOADING', 'AT_UNLOADING', 'LORRY_ASSIGNED'].includes(t.trip_status))
        .slice(0, 5)
        .map((t: any) => {
          const booking = t.bookings;
          const requirement = booking?.requirements;
          const origin = requirement?.pickup_address?.split(',')[0] || 'Origin';
          const dest = requirement?.destination_address?.split(',')[0] || 'Destination';

          const statusMap: Record<string, { label: string; color: 'green' | 'blue' | 'orange' | 'red' }> = {
            IN_TRANSIT: { label: 'In Transit', color: 'green' },
            AT_LOADING: { label: 'Loading', color: 'orange' },
            AT_UNLOADING: { label: 'Unloading', color: 'blue' },
            LORRY_ASSIGNED: { label: 'Lorry Assigned', color: 'orange' },
          };

          const statusInfo = statusMap[t.trip_status] || { label: t.trip_status, color: 'blue' };
          const progress = t.trip_status === 'IN_TRANSIT' ? 68 : t.trip_status === 'AT_LOADING' ? 32 : t.trip_status === 'LORRY_ASSIGNED' ? 15 : 85;
          const startedTime = t.started_at ? new Date(t.started_at) : new Date(t.created_at || Date.now());
          const minutesAgo = Math.floor((Date.now() - startedTime.getTime()) / 60000);

          return {
            id: t.id,
            tripNumber: (t.trip_code || t.id.substring(0, 12)).toUpperCase(),
            route: `${origin} → ${dest}`,
            vehicle: t.vehicles?.registration_number || 'N/A',
            driver: t.drivers?.full_name || 'N/A',
            status: statusInfo.label,
            statusColor: statusInfo.color,
            progress,
            eta: 'Tracking Active',
            updatedAt: minutesAgo < 60 ? `${Math.max(1, minutesAgo)} min ago` : `${Math.floor(minutesAgo / 60)}h ago`,
          };
        });

      setActiveTrips(tripsList);

      // Build real activities combining audit logs and recent bookings/trips
      const activities: ActivityItem[] = [];

      auditLogs.forEach(log => {
        let icon: ActivityItem['icon'] = 'booking';
        let iconColor: ActivityItem['iconColor'] = 'blue';
        let title = log.event_type || 'System Event';
        let subtitle = 'Action recorded in audit log';
        let nav = 'dashboard';

        if (log.event_type?.includes('VENDOR')) {
          icon = 'vehicle';
          iconColor = 'gold';
          title = `Vendor Onboarding: ${log.details?.transporter || 'Transporter'}`;
          subtitle = log.details?.appNo || 'Application Submitted';
          nav = 'vendors';
        } else if (log.event_type?.includes('CLIENT_REGISTRATION')) {
          icon = 'booking';
          iconColor = log.event_details?.decision === 'APPROVED' ? 'green' : 'blue';
          title = `Client Registration ${log.event_details?.decision || 'Decision'}`;
          subtitle = `Reviewer: ${log.event_details?.reviewer_name || 'Admin'}`;
          nav = 'clients';
        } else if (log.event_type?.includes('DOCUMENT')) {
          icon = 'booking';
          iconColor = 'navy';
          title = `Document Verified (${log.details?.documentType || 'KYC'})`;
          subtitle = log.details?.fileName || 'Compliance verified';
          const docType = String(log.details?.documentType || '').toUpperCase();
          nav = ['EWAY_BILL', 'DIGITAL_LR', 'TRIP'].includes(docType) ? 'documents' : 'vendors/document-approvals';
        } else if (log.event_type?.includes('QUOTE') || log.event_type?.includes('BOOKING')) {
          icon = 'payment';
          iconColor = 'green';
          title = `Quote Accepted (${log.details?.booking_id || 'Booking'})`;
          subtitle = `Requirement: ${log.details?.requirement_id || 'Freight RFQ'}`;
          nav = 'bookings';
        } else if (log.event_type?.includes('TRIP_FLEET_ASSIGNED')) {
          icon = 'vehicle';
          iconColor = 'blue';
          title = `Vehicle Assigned: ${log.details?.vehicle_number || 'Truck'}`;
          subtitle = `Driver: ${log.details?.driver_name || 'Assigned'}`;
          nav = 'tracking';
        } else if (log.event_type?.includes('TRIP')) {
          icon = 'vehicle';
          iconColor = 'green';
          title = `Trip Event: ${log.details?.trip_code || 'Trip'}`;
          subtitle = log.details?.vehicle_number ? `Vehicle: ${log.details.vehicle_number}` : 'Fleet dispatched';
          nav = 'tracking';
        }

        const logTime = new Date(log.created_at);
        activities.push({
          id: `audit-${log.id}`,
          icon,
          iconColor,
          title,
          subtitle,
          timestamp: logTime.toLocaleString('en-IN', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          }),
          nav,
        });
      });

      // Also add any recent confirmed bookings if not already present
      bookings.slice(0, 3).forEach(b => {
        const time = b.confirmed_at ? new Date(b.confirmed_at) : new Date();
        const clientName = (b as any).client_companies?.company_name || 'Client';
        activities.push({
          id: `bok-${b.id}`,
          icon: 'payment',
          iconColor: 'green',
          title: `Booking #${b.id.substring(0, 16)} (${b.booking_status})`,
          subtitle: `Client: ${clientName} • ₹${Number(b.grand_total || 0).toLocaleString('en-IN')}`,
          timestamp: time.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }),
          nav: 'bookings',
        });
      });

      const clearedActIds = getClearedIds('truckx_cleared_activities_v1');
      const activeActivities = activities.filter(a => !clearedActIds.has(a.id));
      setAllActivities(activeActivities);
      setRecentActivities(activeActivities.slice(0, 6));

      // Build real deadlines and pending actions (auto-clears when DB status is approved/completed)
      const deadlines: DeadlineItem[] = [];

      requirements.forEach(r => {
        const rStatus = String(r.status || '').toUpperCase();
        if (['UNDER_REVIEW', 'NEW_REQUIREMENT', 'PENDING'].includes(rStatus)) {
          deadlines.push({
            id: `req-${r.id}`,
            title: 'Requirement Review Pending',
            reference: `Req #${r.id.substring(0, 16)}`,
            dueDate: 'Immediate',
            priority: 'high',
            nav: 'requirements',
          });
        } else if (r.loading_datetime && !['COMPLETED', 'CANCELLED', 'DELIVERED', 'CLOSED'].includes(rStatus)) {
          const loadDate = new Date(r.loading_datetime);
          const hoursUntil = (loadDate.getTime() - Date.now()) / (1000 * 3600);
          if (hoursUntil > 0 && hoursUntil < 72) {
            deadlines.push({
              id: `req-${r.id}`,
              title: 'Loading Scheduled',
              reference: `Req #${r.id.substring(0, 16)}`,
              dueDate: loadDate.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
              priority: hoursUntil < 24 ? 'high' : 'medium',
              nav: 'requirements',
            });
          }
        }
      });

      docs.forEach((doc: any) => {
        const docCategory = String(doc.category || '').toUpperCase();
        const docType = String(doc.document_type || '').toUpperCase();
        const docNav = docCategory === 'TRIP' || ['EWAY_BILL', 'DIGITAL_LR', 'LR'].includes(docType)
          ? 'documents'
          : docCategory === 'DRIVER' || docType.includes('DL') || docType.includes('LICENCE')
            ? 'drivers'
            : docCategory === 'CLIENT'
              ? 'clients'
              : 'vendors/document-approvals';

        if (['PENDING', 'SUBMITTED'].includes(doc.verification_status)) {
          deadlines.push({
            id: `doc-${doc.id}`,
            title: `Doc KYC Verification (${doc.document_type || doc.category || 'Document'})`,
            reference: `Doc #${doc.id.substring(0, 12)}`,
            dueDate: 'Action Required',
            priority: 'high',
            nav: docNav,
          });
        } else if (doc.validity_expiry_date) {
          const expDate = new Date(doc.validity_expiry_date);
          const daysLeft = Math.ceil((expDate.getTime() - Date.now()) / (1000 * 3600 * 24));
          if (daysLeft > 0 && daysLeft < 30) {
            deadlines.push({
              id: `doc-exp-${doc.id}`,
              title: `${doc.document_type || 'Compliance'} Expiry`,
              reference: `Doc #${doc.id.substring(0, 12)}`,
              dueDate: `${daysLeft} days`,
              priority: daysLeft < 7 ? 'high' : 'medium',
              nav: docNav,
            });
          }
        }
      });

      drivers.forEach((d: any) => {
        if (['PENDING', 'PENDING_APPROVAL', 'SUBMITTED'].includes(d.status) || d.verification_status === 'PENDING') {
          deadlines.push({
            id: `drv-p-${d.id}`,
            title: 'Driver Licence Approval',
            reference: d.full_name || 'Driver',
            dueDate: 'Action Required',
            priority: 'high',
            nav: 'drivers',
          });
        } else {
          const expiry = d.licence_expiry_date || d.license_expiry_date;
          if (expiry) {
            const expDate = new Date(expiry);
            const daysLeft = Math.ceil((expDate.getTime() - Date.now()) / (1000 * 3600 * 24));
            if (daysLeft > 0 && daysLeft < 30) {
              deadlines.push({
                id: `drv-${d.id}`,
                title: 'Driver License Expiry',
                reference: d.full_name || 'Driver',
                dueDate: `${daysLeft} days`,
                priority: daysLeft < 7 ? 'high' : 'medium',
                nav: 'drivers',
              });
            }
          }
        }
      });

      clients.forEach(c => {
        if (['PENDING', 'PENDING_APPROVAL', 'SUBMITTED'].includes(c.status)) {
          deadlines.push({
            id: `cl-p-${c.id}`,
            title: 'Client Account Approval',
            reference: c.company_name || 'New Client',
            dueDate: 'Action Required',
            priority: 'high',
            nav: 'clients',
          });
        }
      });

      vendors.forEach(v => {
        if (['PENDING', 'PENDING_APPROVAL', 'SUBMITTED'].includes(v.status)) {
          deadlines.push({
            id: `ve-p-${v.id}`,
            title: 'Vendor Partner Approval',
            reference: v.vendor_name || 'New Vendor',
            dueDate: 'Action Required',
            priority: 'high',
            nav: 'vendors',
          });
        }
      });

      const clearedDeadlineIds = getClearedIds('truckx_cleared_deadlines_v1');
      const activeDeadlines = deadlines.filter(d => !clearedDeadlineIds.has(d.id));
      setAllDeadlines(activeDeadlines);
      setUpcomingDeadlines(activeDeadlines.slice(0, 8));

    } catch (err) {
      console.warn('Dashboard data fetch notification:', err);
      setActiveTrips([]);
      setRecentActivities([]);
      setUpcomingDeadlines([]);
    } finally {
      setLoading(false);
    }
  }, [startDate, endDate]);

  useEffect(() => {
    loadDashboardData();

    const channel = supabase
      .channel('admin_dashboard_realtime_sync')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'client_companies' }, () => {
        loadDashboardData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'vendor_companies' }, () => {
        loadDashboardData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'drivers' }, () => {
        loadDashboardData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'requirements' }, () => {
        loadDashboardData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bookings' }, () => {
        loadDashboardData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'trips' }, () => {
        loadDashboardData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'documents' }, () => {
        loadDashboardData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'auth_audit_log' }, () => {
        loadDashboardData();
      })
      .subscribe((status) => {
        console.log('[Dashboard Realtime] Channel status:', status);
      });

    const pollInterval = setInterval(() => {
      loadDashboardData();
    }, 10000);

    return () => {
      supabase.removeChannel(channel);
      clearInterval(pollInterval);
    };
  }, [loadDashboardData]);

  const handleDateChange = (newStart: Date, newEnd: Date, label?: string) => {
    newEnd.setHours(23, 59, 59, 999);
    setStartDate(newStart);
    setEndDate(newEnd);
    if (label) {
      setDateFilterLabel(label);
    }
  };



  return (
    <div className="dashboard-page-wrapper">
      {toastMessage && (
        <div className="operational-toast">
          <span>{toastMessage}</span>
        </div>
      )}

      {/* ── Dashboard Executive Command Hero Banner ── */}
      <section className="dashboard-hero-card">
        <div className="dashboard-hero-bg">
          <div className="dashboard-hero-ambient-glow" />
        </div>

        <div className="dashboard-hero-content">
          <div className="hero-status-pill">
            <span className="live-pulsing-dot" />
            <span>OPERATIONS COMMAND CENTER</span>
          </div>
          <h1 className="dashboard-hero-title">Live Freight & Operations Dashboard</h1>
          <p className="dashboard-hero-desc">
            Welcome back, <strong style={{ color: '#0F172A' }}>{adminName}</strong> 👋 • Multi-corridor active dispatch, live GPS tracking & verified compliance governance.
          </p>
        </div>

        <div className="dashboard-hero-actions">
          <DateRangePicker
            startDate={startDate}
            endDate={endDate}
            onChange={handleDateChange}
            activeLabel={dateFilterLabel}
          />

          <div className="create-new-dropdown-container" ref={createDropdownRef}>
            <button
              className="btn-create-new-orange"
              onClick={() => setShowCreateDropdown(!showCreateDropdown)}
            >
              <Plus size={16} strokeWidth={2.5} />
              <span>Create New</span>
              <ChevronDown size={14} className={`dropdown-arrow ${showCreateDropdown ? 'open' : ''}`} />
            </button>

            {showCreateDropdown && (
              <div className="create-dropdown-menu">
                <button className="dropdown-item" onClick={() => { setShowCreateDropdown(false); onNavigateSection('requirements/new'); }}>
                  <div className="dropdown-item-icon-box">
                    <FileText size={16} color="#F4510B" />
                  </div>
                  <div>
                    <div className="item-title">New Transport Requirement</div>
                    <div className="item-desc">Create RFQ for bidding</div>
                  </div>
                </button>
                <button className="dropdown-item" onClick={() => { setShowCreateDropdown(false); onNavigateSection('bookings/new'); }}>
                  <div className="dropdown-item-icon-box">
                    <Truck size={16} color="#F4510B" />
                  </div>
                  <div>
                    <div className="item-title">Confirm Booking</div>
                    <div className="item-desc">Allocate truck and driver</div>
                  </div>
                </button>
                <button className="dropdown-item" onClick={() => { setShowCreateDropdown(false); onNavigateSection('clients/new'); }}>
                  <div className="dropdown-item-icon-box">
                    <Users size={16} color="#F4510B" />
                  </div>
                  <div>
                    <div className="item-title">Add Client Account</div>
                    <div className="item-desc">Register new consignor</div>
                  </div>
                </button>
                <button className="dropdown-item" onClick={() => { setShowCreateDropdown(false); onNavigateSection('vendors/new'); }}>
                  <div className="dropdown-item-icon-box">
                    <Building2 size={16} color="#F4510B" />
                  </div>
                  <div>
                    <div className="item-title">Add Vendor Account</div>
                    <div className="item-desc">Register fleet provider</div>
                  </div>
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* ── KPI Metric Cards Grid ── */}
      <section className="kpi-cards-grid">
        {/* 1: Total Clients */}
        <div className="kpi-metric-card" onClick={() => onNavigateSection('clients')}>
          <div className="kpi-card-top">
            <div className="kpi-icon-square">
              <Users size={20} color="#F4510B" />
            </div>
            <div className="kpi-arrow-circle">
              <ChevronRight size={14} color="#F4510B" />
            </div>
          </div>
          <div className="kpi-card-bottom">
            <div className="kpi-card-label">Total Clients</div>
            <div className="kpi-card-value">
              {loading ? <div className="kpi-skeleton-pill" /> : kpis.totalClients}
            </div>
            <div className="kpi-card-subtext">Active consignors</div>
          </div>
        </div>

        {/* 2: Total Vendors */}
        <div className="kpi-metric-card" onClick={() => onNavigateSection('vendors')}>
          <div className="kpi-card-top">
            <div className="kpi-icon-square">
              <Building2 size={20} color="#F4510B" />
            </div>
            <div className="kpi-arrow-circle">
              <ChevronRight size={14} color="#F4510B" />
            </div>
          </div>
          <div className="kpi-card-bottom">
            <div className="kpi-card-label">Total Vendors</div>
            <div className="kpi-card-value">
              {loading ? <div className="kpi-skeleton-pill" /> : kpis.totalVendors}
            </div>
            <div className="kpi-card-subtext">Fleet partners</div>
          </div>
        </div>

        {/* 3: Total Drivers */}
        <div className="kpi-metric-card" onClick={() => onNavigateSection('drivers')}>
          <div className="kpi-card-top">
            <div className="kpi-icon-square">
              <User size={20} color="#F4510B" />
            </div>
            <div className="kpi-arrow-circle">
              <ChevronRight size={14} color="#F4510B" />
            </div>
          </div>
          <div className="kpi-card-bottom">
            <div className="kpi-card-label">Total Drivers</div>
            <div className="kpi-card-value">
              {loading ? <div className="kpi-skeleton-pill" /> : kpis.totalDrivers}
            </div>
            <div className="kpi-card-subtext">Commercial pilots</div>
          </div>
        </div>

        {/* 4: Total Bookings */}
        <div className="kpi-metric-card" onClick={() => onNavigateSection('bookings')}>
          <div className="kpi-card-top">
            <div className="kpi-icon-square">
              <Truck size={20} color="#F4510B" />
            </div>
            <div className="kpi-arrow-circle">
              <ChevronRight size={14} color="#F4510B" />
            </div>
          </div>
          <div className="kpi-card-bottom">
            <div className="kpi-card-label">Total Bookings</div>
            <div className="kpi-card-value">
              {loading ? <div className="kpi-skeleton-pill" /> : kpis.totalBookings}
            </div>
            <div className="kpi-card-subtext">Confirmed orders</div>
          </div>
        </div>

        {/* 5: Pending Approvals */}
        <div className="kpi-metric-card" onClick={() => onNavigateSection('requirements')}>
          <div className="kpi-card-top">
            <div className="kpi-icon-square">
              <Inbox size={20} color="#F4510B" />
            </div>
            <div className="kpi-arrow-circle">
              <ChevronRight size={14} color="#F4510B" />
            </div>
          </div>
          <div className="kpi-card-bottom">
            <div className="kpi-card-label">Pending Approvals</div>
            <div className="kpi-card-value">
              {loading ? <div className="kpi-skeleton-pill" /> : kpis.pendingApprovals}
            </div>
            <div className="kpi-card-subtext">Action required</div>
          </div>
        </div>

        {/* 6: Active Trips */}
        <div className="kpi-metric-card" onClick={() => onNavigateSection('tracking')}>
          <div className="kpi-card-top">
            <div className="kpi-icon-square">
              <Compass size={20} color="#F4510B" />
            </div>
            <div className="kpi-arrow-circle">
              <ChevronRight size={14} color="#F4510B" />
            </div>
          </div>
          <div className="kpi-card-bottom">
            <div className="kpi-card-label">Active In-Transit</div>
            <div className="kpi-card-value">
              {loading ? <div className="kpi-skeleton-pill" /> : kpis.activeTrips}
            </div>
            <div className="kpi-card-subtext">GPS tracking</div>
          </div>
        </div>

        {/* 7: Completed Bookings */}
        <div className="kpi-metric-card" onClick={() => onNavigateSection('bookings')}>
          <div className="kpi-card-top">
            <div className="kpi-icon-square">
              <CheckCircle2 size={20} color="#F4510B" />
            </div>
            <div className="kpi-arrow-circle">
              <ChevronRight size={14} color="#F4510B" />
            </div>
          </div>
          <div className="kpi-card-bottom">
            <div className="kpi-card-label">Completed Deliveries</div>
            <div className="kpi-card-value">
              {loading ? <div className="kpi-skeleton-pill" /> : kpis.completedBookings}
            </div>
            <div className="kpi-card-subtext">POD verified</div>
          </div>
        </div>

        {/* 8: Revenue & Payments */}
        <div className="kpi-metric-card" onClick={() => onNavigateSection('client-payments')}>
          <div className="kpi-card-top">
            <div className="kpi-icon-square">
              <IndianRupee size={20} color="#F4510B" />
            </div>
            <div className="kpi-arrow-circle">
              <ChevronRight size={14} color="#F4510B" />
            </div>
          </div>
          <div className="kpi-card-bottom">
            <div className="kpi-card-label">Revenue / Payments</div>
            <div className="kpi-card-value">
              {loading ? <div className="kpi-skeleton-pill" /> : kpis.clientPayments}
            </div>
            <div className="kpi-card-subtext">Pan-India ledger</div>
          </div>
        </div>
      </section>

      {/* ── 3 Main Aligned Panels ── */}
      <section className="dashboard-grid-row-middle">
        {/* Panel 1: Active Trips */}
        <div className="dashboard-panel-card">
          <div className="panel-header-bar">
            <div className="panel-header-left">
              <Truck size={18} className="panel-header-icon orange" />
              <h3 className="panel-title">Active Trips</h3>
            </div>
            <button className="panel-view-all-link" onClick={() => onNavigateSection('tracking')}>
              <span>View All</span>
              <ArrowRight size={13} />
            </button>
          </div>

          <div className="panel-content-body">
            {loading ? (
              <div className="loading-skeleton">
                <div className="skeleton-line" />
                <div className="skeleton-line" />
                <div className="skeleton-line" />
              </div>
            ) : activeTrips.length === 0 ? (
              <div className="panel-empty-state">
                <div className="empty-state-art">
                  <div className="empty-art-circle orange-soft">
                    <Truck size={34} className="empty-truck-icon" />
                  </div>
                </div>
                <h4 className="empty-state-title">No active trips to display</h4>
                <p className="empty-state-subtitle">
                  Trips assigned and in transit will appear here with real-time status, route progress and ETA.
                </p>
                <button className="empty-state-action-btn" onClick={() => onNavigateSection('tracking')}>
                  View All Trips →
                </button>
              </div>
            ) : (
              <div className="trips-line-list">
                {activeTrips.map((trip) => (
                  <div key={trip.id} className="trip-line-item" onClick={() => onNavigateSection('tracking')}>
                    <div className="trip-header-row">
                      <span className="trip-number">TRIP #{trip.tripNumber}</span>
                      <span className={`trip-status status-${trip.statusColor}`}>
                        <span className="status-dot"></span>
                        {trip.status}
                      </span>
                    </div>
                    <div className="trip-route">{trip.route}</div>
                    <div className="trip-details-row">
                      <span className="trip-detail"><Truck size={14} /> {trip.vehicle}</span>
                      <span className="trip-detail"><User size={14} /> {trip.driver}</span>
                    </div>
                    <div className="trip-progress-row">
                      <div className="progress-bar-bg">
                        <div className="progress-bar-fill" style={{ width: `${trip.progress}%` }}></div>
                      </div>
                      <span className="progress-text">{trip.progress}%</span>
                    </div>
                    <div className="trip-meta-row">
                      <span className="trip-eta">ETA {trip.eta}</span>
                      <span className="trip-updated">Updated {trip.updatedAt}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Panel 2: Recent Activities */}
        <div className="dashboard-panel-card">
          <div className="panel-header-bar">
            <div className="panel-header-left">
              <FileText size={18} className="panel-header-icon navy" />
              <h3 className="panel-title">Recent Activities</h3>
            </div>
            <button
              className="panel-view-all-link"
              onClick={() => { setFullListSearch(''); setFullListView('activities'); }}
            >
              <span>View All ({allActivities.length})</span>
              <ArrowRight size={13} />
            </button>
          </div>

          <div className="panel-content-body">
            {loading ? (
              <div className="loading-skeleton">
                <div className="skeleton-line" />
                <div className="skeleton-line" />
                <div className="skeleton-line" />
              </div>
            ) : recentActivities.length === 0 ? (
              <div className="panel-empty-state">
                <div className="empty-state-art">
                  <div className="empty-art-circle orange-soft">
                    <FileText size={34} className="empty-doc-icon" />
                  </div>
                </div>
                <h4 className="empty-state-title">All caught up</h4>
                <p className="empty-state-subtitle">
                  No pending activities. New bookings, registrations, and approvals will appear here.
                </p>
              </div>
            ) : (
              <div className="activities-line-list">
                {recentActivities.map((activity) => (
                  <div
                    key={activity.id}
                    className="activity-line-item"
                    style={{ cursor: 'pointer' }}
                    onClick={() => handleOpenActivity(activity)}
                    title="Open page & clear activity"
                  >
                    <div className={`activity-icon icon-${activity.iconColor}`}>
                      {activity.icon === 'booking' && <FileText size={16} />}
                      {activity.icon === 'payment' && <IndianRupee size={16} />}
                      {activity.icon === 'vehicle' && <Truck size={16} />}
                      {activity.icon === 'driver' && <User size={16} />}
                    </div>
                    <div className="activity-content">
                      <div className="activity-title">{activity.title}</div>
                      <div className="activity-subtitle">{activity.subtitle}</div>
                      <div className="activity-time">{activity.timestamp}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Panel 3: Upcoming Deadlines */}
        <div className="dashboard-panel-card">
          <div className="panel-header-bar">
            <div className="panel-header-left">
              <Clock size={18} className="panel-header-icon orange" />
              <h3 className="panel-title">Upcoming Deadlines</h3>
            </div>
            <button
              className="panel-view-all-link"
              onClick={() => { setFullListSearch(''); setFullListView('deadlines'); }}
            >
              <span>View All ({allDeadlines.length})</span>
              <ArrowRight size={13} />
            </button>
          </div>

          <div className="panel-content-body">
            {loading ? (
              <div className="loading-skeleton">
                <div className="skeleton-line" />
                <div className="skeleton-line" />
                <div className="skeleton-line" />
              </div>
            ) : upcomingDeadlines.length === 0 ? (
              <div className="panel-empty-state">
                <div className="empty-state-art">
                  <div className="empty-art-circle orange-soft">
                    <Clock size={34} className="empty-clock-icon" />
                  </div>
                </div>
                <h4 className="empty-state-title">No upcoming deadlines</h4>
                <p className="empty-state-subtitle">
                  Document renewals, compliance deadlines and pending approvals are all cleared.
                </p>
              </div>
            ) : (
              <div className="deadlines-line-list">
                {upcomingDeadlines.map((deadline) => (
                  <div
                    key={deadline.id}
                    className="deadline-line-item"
                    style={{ cursor: 'pointer' }}
                    onClick={() => handleOpenDeadline(deadline)}
                    title="Open action page"
                  >
                    <div className={`deadline-icon priority-${deadline.priority}`}>
                      <Clock size={16} />
                    </div>
                    <div className="deadline-content">
                      <div className="deadline-title">{deadline.title}</div>
                      <div className="deadline-reference">{deadline.reference}</div>
                    </div>
                    <div className="deadline-due-info">
                      <span className={`deadline-due priority-${deadline.priority}`}>Due {deadline.dueDate}</span>
                      <span className={`deadline-priority priority-${deadline.priority}`}>
                        {deadline.priority === 'high' ? '● Urgent' : deadline.priority === 'medium' ? '● Upcoming' : '● Pending'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* ── Bottom Row: Quick Actions & Useful Links ── */}
      <section className="dashboard-bottom-row">
        {/* Quick Actions Panel */}
        <div className="dashboard-panel-card quick-actions-panel">
          <div className="panel-header-bar clean">
            <div className="panel-header-left">
              <Zap size={18} color="#F4510B" />
              <h3 className="panel-title">Quick Actions</h3>
            </div>
          </div>
          <div className="quick-actions-grid">
            <button className="action-tile-btn" onClick={() => onNavigateSection('requirements/new')}>
              <div className="action-tile-icon">
                <FileText size={20} color="#F4510B" />
              </div>
              <span className="action-tile-label">Create Requirement</span>
              <span className="action-tile-sub">Post Freight RFQ</span>
            </button>

            <button className="action-tile-btn" onClick={() => onNavigateSection('bookings/new')}>
              <div className="action-tile-icon">
                <Truck size={20} color="#F4510B" />
              </div>
              <span className="action-tile-label">Add Booking</span>
              <span className="action-tile-sub">Confirm Consignment</span>
            </button>

            <button className="action-tile-btn" onClick={() => onNavigateSection('fleet')}>
              <div className="action-tile-icon">
                <Truck size={20} color="#F4510B" />
              </div>
              <span className="action-tile-label">Manage Fleet</span>
              <span className="action-tile-sub">Vehicles & Tie-ups</span>
            </button>

            <button className="action-tile-btn" onClick={() => onNavigateSection('drivers?action=create')}>
              <div className="action-tile-icon">
                <User size={20} color="#F4510B" />
              </div>
              <span className="action-tile-label">Add Driver</span>
              <span className="action-tile-sub">Verify & Register DL</span>
            </button>

            <button className="action-tile-btn" onClick={() => onNavigateSection('pricing?action=create')}>
              <div className="action-tile-icon">
                <Receipt size={20} color="#F4510B" />
              </div>
              <span className="action-tile-label">Create Quote</span>
              <span className="action-tile-sub">Pricing Wizard</span>
            </button>

            <button className="action-tile-btn" onClick={() => onNavigateSection('reports')}>
              <div className="action-tile-icon">
                <BarChart3 size={20} color="#F4510B" />
              </div>
              <span className="action-tile-label">Generate Report</span>
              <span className="action-tile-sub">Export Analytics</span>
            </button>
          </div>
        </div>

        {/* Useful Links Panel */}
        <div className="dashboard-panel-card useful-links-panel">
          <div className="panel-header-bar clean">
            <div className="panel-header-left">
              <Link2 size={18} color="#F4510B" />
              <h3 className="panel-title">Useful Links</h3>
            </div>
          </div>
          <div className="useful-links-grid">
            <button className="useful-link-tile" onClick={() => onNavigateSection('clients')}>
              <div className="useful-link-icon">
                <Users size={20} color="#F4510B" />
              </div>
              <span className="useful-link-label">Client Management</span>
              <span className="useful-link-sub">Clients & KYC</span>
            </button>

            <button className="useful-link-tile" onClick={() => onNavigateSection('vendors')}>
              <div className="useful-link-icon">
                <Building2 size={20} color="#F4510B" />
              </div>
              <span className="useful-link-label">Vendor Management</span>
              <span className="useful-link-sub">Fleet Partners</span>
            </button>

            <button className="useful-link-tile" onClick={() => onNavigateSection('tracking')}>
              <div className="useful-link-icon">
                <Compass size={20} color="#F4510B" />
              </div>
              <span className="useful-link-label">Trip Tracking</span>
              <span className="useful-link-sub">Live Shipments</span>
            </button>

            <button className="useful-link-tile" onClick={() => onNavigateSection('reports')}>
              <div className="useful-link-icon">
                <BarChart3 size={20} color="#F4510B" />
              </div>
              <span className="useful-link-label">Reports & BI</span>
              <span className="useful-link-sub">Audits & Activity</span>
            </button>
          </div>
        </div>
      </section>

      {/* ── Complete View All Modal for Recent Activities & Upcoming Deadlines ── */}
      {fullListView && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.55)',
            zIndex: 9999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '24px',
          }}
          onClick={() => setFullListView(null)}
        >
          <div
            style={{
              background: '#FFFFFF',
              borderRadius: '16px',
              width: '100%',
              maxWidth: '820px',
              maxHeight: '85vh',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              boxShadow: '0 20px 50px rgba(15, 23, 42, 0.25)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                padding: '18px 24px',
                borderBottom: '1px solid #E2E8F0',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
              }}
            >
              <div>
                <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 800, color: '#0F172A' }}>
                  {fullListView === 'activities' ? 'All Recent Activities' : 'All Upcoming Deadlines'}
                </h2>
                <p style={{ margin: '2px 0 0', fontSize: '12.5px', color: '#64748B' }}>
                  {fullListView === 'activities'
                    ? 'Click any activity to open its page and clear it from the list.'
                    : 'Click any deadline to open its action page. Completed items clear automatically.'}
                </p>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                {fullListView === 'activities' && allActivities.length > 0 && (
                  <button
                    onClick={handleClearAllActivities}
                    style={{
                      padding: '6px 12px',
                      borderRadius: '8px',
                      border: '1px solid #E2E8F0',
                      background: '#F8FAFC',
                      color: '#475569',
                      fontSize: '12px',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Clear All
                  </button>
                )}
                <button
                  onClick={() => setFullListView(null)}
                  style={{
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    color: '#64748B',
                    padding: '4px',
                  }}
                  aria-label="Close modal"
                >
                  <X size={20} />
                </button>
              </div>
            </div>

            <div style={{ padding: '12px 24px', borderBottom: '1px solid #F1F5F9', background: '#F8FAFC' }}>
              <input
                type="text"
                placeholder={fullListView === 'activities' ? 'Search activities...' : 'Search deadlines...'}
                value={fullListSearch}
                onChange={(e) => setFullListSearch(e.target.value)}
                style={{
                  width: '100%',
                  padding: '9px 12px',
                  borderRadius: '8px',
                  border: '1px solid #CBD5E1',
                  fontSize: '13px',
                  background: '#FFFFFF',
                }}
              />
            </div>

            <div style={{ padding: '16px 24px', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {fullListView === 'activities' ? (
                (() => {
                  const q = fullListSearch.trim().toLowerCase();
                  const list = q
                    ? allActivities.filter(
                        (a) => a.title.toLowerCase().includes(q) || a.subtitle.toLowerCase().includes(q)
                      )
                    : allActivities;
                  if (list.length === 0) {
                    return (
                      <div style={{ textAlign: 'center', padding: '40px 16px', color: '#64748B', fontSize: '13.5px' }}>
                        All activities cleared or no matching activities found.
                      </div>
                    );
                  }
                  return list.map((activity) => (
                    <div
                      key={activity.id}
                      className="activity-line-item"
                      style={{ cursor: 'pointer', border: '1px solid #E2E8F0', borderRadius: '10px', padding: '12px 14px' }}
                      onClick={() => handleOpenActivity(activity)}
                    >
                      <div className={`activity-icon icon-${activity.iconColor}`}>
                        {activity.icon === 'booking' && <FileText size={16} />}
                        {activity.icon === 'payment' && <IndianRupee size={16} />}
                        {activity.icon === 'vehicle' && <Truck size={16} />}
                        {activity.icon === 'driver' && <User size={16} />}
                      </div>
                      <div className="activity-content">
                        <div className="activity-title">{activity.title}</div>
                        <div className="activity-subtitle">{activity.subtitle}</div>
                        <div className="activity-time">{activity.timestamp}</div>
                      </div>
                      <ArrowRight size={15} color="#F4510B" />
                    </div>
                  ));
                })()
              ) : (
                (() => {
                  const q = fullListSearch.trim().toLowerCase();
                  const list = q
                    ? allDeadlines.filter(
                        (d) => d.title.toLowerCase().includes(q) || d.reference.toLowerCase().includes(q)
                      )
                    : allDeadlines;
                  if (list.length === 0) {
                    return (
                      <div style={{ textAlign: 'center', padding: '40px 16px', color: '#64748B', fontSize: '13.5px' }}>
                        No pending deadlines found.
                      </div>
                    );
                  }
                  return list.map((deadline) => (
                    <div
                      key={deadline.id}
                      className="deadline-line-item"
                      style={{ cursor: 'pointer', border: '1px solid #E2E8F0', borderRadius: '10px', padding: '12px 14px' }}
                      onClick={() => handleOpenDeadline(deadline)}
                    >
                      <div className={`deadline-icon priority-${deadline.priority}`}>
                        <Clock size={16} />
                      </div>
                      <div className="deadline-content">
                        <div className="deadline-title">{deadline.title}</div>
                        <div className="deadline-reference">{deadline.reference}</div>
                      </div>
                      <div className="deadline-due-info">
                        <span className={`deadline-due priority-${deadline.priority}`}>Due {deadline.dueDate}</span>
                        <span className={`deadline-priority priority-${deadline.priority}`}>
                          {deadline.priority === 'high' ? '● Urgent' : deadline.priority === 'medium' ? '● Upcoming' : '● Pending'}
                        </span>
                      </div>
                      <button
                        onClick={(e) => handleClearDeadline(deadline.id, e)}
                        title="Dismiss deadline"
                        style={{
                          marginLeft: '8px',
                          background: '#F1F5F9',
                          border: 'none',
                          borderRadius: '6px',
                          padding: '4px 8px',
                          fontSize: '11px',
                          fontWeight: 600,
                          color: '#475569',
                          cursor: 'pointer',
                        }}
                      >
                        Clear
                      </button>
                    </div>
                  ));
                })()
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
