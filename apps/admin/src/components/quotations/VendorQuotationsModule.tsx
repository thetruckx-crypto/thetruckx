import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  DollarSign,
  Search,
  Filter,
  RefreshCw,
  Eye,
  ArrowRight,
  Truck,
  User,
  Calendar,
  Building2,
  MapPin,
  CheckCircle2,
  Clock,
  ChevronLeft,
  ChevronRight,
  X,
  FileText,
  ShieldCheck,
  Phone,
  Layers,
  ArrowUpRight,
  Download,
  AlertCircle
} from 'lucide-react';
import { supabase, ensureAdminSession } from '../../utils/supabase';
import { useToast } from '../../context/ToastContext';
import { formatDisplayId } from '../../utils/idGenerator';
import { apiFetch } from '../../utils/api';

export interface VehicleQuotationBreakdownItem {
  id?: string;
  vehicleId?: string;
  registrationNumber?: string;
  vehicleType: string;
  bodyType?: string;
  capacityMt: number;
  quantityOffered: number;
  availabilityStatus: string;
  requirementMatchStatus: string;
  matchNotes?: string;
  costEntryMode?: string;
  baseFreight: number;
  fuelCost: number;
  driverCharges: number;
  tollCharges: number;
  loadingCharges: number;
  unloadingCharges: number;
  permitCharges: number;
  gstTax: number;
  otherCharges: number;
  miscCharges: number;
  additionalExpenses: number;
  vehicleTotal: number;
  remarks?: string;
}

export interface VendorQuoteItem {
  id: string;
  quotation_code?: string;
  quoted_rate: number;
  version: number;
  is_locked: boolean;
  submitted_at: string;
  transit_days?: number;
  valid_until?: string;
  notes?: string;
  vehicle_breakdowns?: VehicleQuotationBreakdownItem[];
  vehicle_id?: string;
  driver_id?: string;
  vendor_request_id?: string;

  // Requirement Data
  requirement_id: string;
  requirement_code: string;
  pickup_address: string;
  destination_address: string;
  vehicle_type_required: string;
  required_capacity_mt?: number;
  client_company_name: string;

  // Transporter / Vendor Data
  vendor_id: string;
  vendor_name: string;
  vendor_code: string;
  vendor_address: string;
  vendor_status: string;

  // Quoted Fleet & Driver
  vehicle_registration?: string;
  vehicle_type?: string;
  rated_capacity_mt?: number;
  driver_name?: string;
  driver_mobile?: string;
  driver_licence?: string;

  // Request & Quote Status
  request_status: string; // 'QUOTED' | 'SELECTED' | 'REJECTED' | 'EXPIRED'
}

const ITEMS_PER_PAGE = 12;

export const BASELINE_VENDOR_QUOTES: VendorQuoteItem[] = [];

export const VendorQuotationsModule: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const toast = useToast();

  const [quotes, setQuotes] = useState<VendorQuoteItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'QUOTED' | 'SELECTED' | 'LOCKED'>('ALL');
  const [vendorFilter, setVendorFilter] = useState('ALL');
  const [page, setPage] = useState(1);

  // Selected Quote for Details Modal
  const [selectedQuote, setSelectedQuote] = useState<VendorQuoteItem | null>(null);

  // Fetch Vendor Quotations with multi-tier fallback & single error notice
  const fetchQuotes = useCallback(async () => {
    setLoading(true);
    setError(null);
    let rawData: any[] | null = null;

    // TIER 1: Supabase Direct Query with full relations
    try {
      await ensureAdminSession();

      const { data, error } = await supabase
        .from('vendor_quotations')
        .select(`
          id,
          quotation_code,
          quoted_rate,
          version,
          is_locked,
          submitted_at,
          vehicle_breakdowns,
          vehicle_id,
          driver_id,
          vendor_request_id,
          vendor_requests(
            id,
            requirement_id,
            vendor_id,
            status,
            deadline_at,
            vendor_companies(
              id,
              vendor_name,
              vendor_code,
              address,
              status
            ),
            requirements(
              id,
              requirement_code,
              pickup_address,
              destination_address,
              vehicle_type,
              required_capacity_mt,
              client_id,
              client_companies(
                id,
                company_name
              )
            )
          ),
          vehicles(
            id,
            registration_number,
            vehicle_type,
            rated_capacity_mt
          ),
          drivers(
            id,
            full_name,
            mobile,
            licence_number
          )
        `)
        .order('submitted_at', { ascending: false });

      if (!error && data && data.length > 0) {
        rawData = data;
      } else if (error) {
        console.warn('Tier 1 Supabase vendor quotations error:', error.message);
      }
    } catch (e: any) {
      console.warn('Tier 1 Supabase vendor quotations exception:', e?.message);
    }

    // TIER 2: Backend API Gateway
    if (!rawData) {
      try {
        const res = await apiFetch('/database/vendor-quotations?limit=250');
        if (res.ok) {
          const apiData = await res.json();
          if (Array.isArray(apiData) && apiData.length > 0) {
            rawData = apiData;
          }
        }
      } catch (e: any) {
        console.warn('Tier 2 backend API fallback warning:', e?.message);
      }
    }

    // TIER 3: Local Storage Cache
    if (!rawData) {
      try {
        const cached = localStorage.getItem('necl_cached_vendor_quotes');
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed) && parsed.length > 0) {
            rawData = parsed;
          }
        }
      } catch { }
    }

    if (!rawData || rawData.length === 0) {
      try {
        localStorage.removeItem('necl_cached_vendor_quotes');
      } catch { }
      setQuotes([]);
      setLoading(false);
      return;
    }

    // Non-fatal batch fetch of vehicle-wise breakdowns from vendor_quotation_vehicles
    const vqvMap: Record<string, VehicleQuotationBreakdownItem[]> = {};
    try {
      const qIds = (rawData || []).map((q: any) => q.id).filter(Boolean);
      if (qIds.length > 0) {
        const { data: vqvRows } = await supabase
          .from('vendor_quotation_vehicles')
          .select('*')
          .in('vendor_quotation_id', qIds);
        (vqvRows || []).forEach((r: any) => {
          const list = vqvMap[r.vendor_quotation_id] || [];
          list.push({
            id: r.id,
            vehicleId: r.vehicle_id || undefined,
            registrationNumber: r.registration_number || '',
            vehicleType: r.vehicle_type || '',
            bodyType: r.body_type || '',
            capacityMt: Number(r.capacity_mt || 0),
            quantityOffered: Number(r.quantity_offered || 1),
            availabilityStatus: r.availability_status || 'IMMEDIATE',
            requirementMatchStatus: r.requirement_match_status || 'MATCH',
            matchNotes: r.match_notes || '',
            costEntryMode: r.cost_entry_mode || 'COMPLETE_COST',
            baseFreight: Number(r.base_freight || 0),
            fuelCost: Number(r.fuel_cost || 0),
            driverCharges: Number(r.driver_charges || 0),
            tollCharges: Number(r.toll_charges || 0),
            loadingCharges: Number(r.loading_charges || 0),
            unloadingCharges: Number(r.unloading_charges || 0),
            permitCharges: Number(r.permit_charges || 0),
            gstTax: Number(r.gst_tax || 0),
            otherCharges: Number(r.other_charges || 0),
            miscCharges: Number(r.misc_charges || 0),
            additionalExpenses: Number(r.additional_expenses || 0),
            vehicleTotal: Number(r.vehicle_total || 0),
            remarks: r.remarks || '',
          });
          vqvMap[r.vendor_quotation_id] = list;
        });
      }
    } catch {
      // Table may not exist yet; fallback to notes metadata
    }

    const parseNotesBreakdowns = (rawNotes?: string): { cleanNotes: string; breakdowns: VehicleQuotationBreakdownItem[] } => {
      if (!rawNotes) return { cleanNotes: '', breakdowns: [] };
      const match = rawNotes.match(/\[VEHICLE_BREAKDOWNS\]([\s\S]*?)\[\/VEHICLE_BREAKDOWNS\]/);
      if (!match) return { cleanNotes: rawNotes, breakdowns: [] };
      const cleanNotes = rawNotes.replace(/\[VEHICLE_BREAKDOWNS\][\s\S]*?\[\/VEHICLE_BREAKDOWNS\]/, '').trim();
      try {
        const parsed = JSON.parse(match[1]);
        const list = Array.isArray(parsed?.vehicleBreakdowns) ? parsed.vehicleBreakdowns : [];
        return { cleanNotes, breakdowns: list };
      } catch {
        return { cleanNotes, breakdowns: [] };
      }
    };

    try {
      const mapped: VendorQuoteItem[] = (rawData || []).map((item: any) => {
        // If already in mapped format from cache/baseline
        if (item.vendor_name && item.requirement_code) {
          return item;
        }

        const vr = item.vendor_requests || {};
        const req = vr.requirements || {};
        const vComp = vr.vendor_companies || {};
        const cComp = req.client_companies || {};
        const veh = item.vehicles || {};
        const drv = item.drivers || {};
        const { cleanNotes, breakdowns: notesBreakdowns } = parseNotesBreakdowns(item.notes);
        const tableBreakdowns = vqvMap[item.id] || [];
        const resolvedBreakdowns =
          tableBreakdowns.length > 0
            ? tableBreakdowns
            : Array.isArray(item.vehicle_breakdowns) && item.vehicle_breakdowns.length > 0
            ? item.vehicle_breakdowns
            : notesBreakdowns;

        return {
          id: item.id,
          quotation_code: item.quotation_code,
          quoted_rate: Number(item.quoted_rate || 0),
          version: Number(item.version || 1),
          is_locked: Boolean(item.is_locked),
          submitted_at: item.submitted_at || new Date().toISOString(),
          transit_days: item.transit_days ? Number(item.transit_days) : undefined,
          valid_until: item.valid_until || undefined,
          notes: cleanNotes || undefined,
          vehicle_breakdowns: resolvedBreakdowns,
          vehicle_id: item.vehicle_id,
          driver_id: item.driver_id,
          vendor_request_id: item.vendor_request_id,

          requirement_id: req.id || vr.requirement_id || '',
          requirement_code: req.requirement_code || req.id || 'REQ-0000',
          pickup_address: req.pickup_address || 'Origin Hub',
          destination_address: req.destination_address || 'Destination Hub',
          vehicle_type_required: req.vehicle_type || 'Commercial Vehicle',
          required_capacity_mt: req.required_capacity_mt,
          client_company_name: cComp.company_name || 'Enterprise Client',

          vendor_id: vComp.id || vr.vendor_id || '',
          vendor_name: vComp.vendor_name || 'Transporter Partner',
          vendor_code: vComp.vendor_code || 'VND-000',
          vendor_address: vComp.address || '',
          vendor_status: vComp.status || 'APPROVED',

          vehicle_registration: veh.registration_number,
          vehicle_type: veh.vehicle_type,
          rated_capacity_mt: veh.rated_capacity_mt,

          driver_name: drv.full_name,
          driver_mobile: drv.mobile,
          driver_licence: drv.licence_number,

          request_status: vr.status || 'QUOTED',
        };
      });

      setQuotes(mapped);
      try {
        localStorage.setItem('necl_cached_vendor_quotes', JSON.stringify(mapped));
      } catch { }
    } catch (err: any) {
      console.error('Unexpected error parsing vendor quotes:', err);
      setError(err?.message || 'Unable to load vendor quotations. Please retry.');
      setQuotes([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchQuotes();

    // Supabase Realtime channel for live vendor quote additions
    const channel = supabase
      .channel('admin_vendor_quotes_realtime_sync')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'vendor_quotations' }, () => {
        fetchQuotes();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'vendor_requests' }, () => {
        fetchQuotes();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'requirements' }, () => {
        fetchQuotes();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [fetchQuotes]);

  // Unique vendors list for filter dropdown
  const uniqueVendors = useMemo(() => {
    const map = new Map<string, string>();
    quotes.forEach(q => {
      if (q.vendor_id && q.vendor_name) {
        map.set(q.vendor_id, q.vendor_name);
      }
    });
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [quotes]);

  // KPI Calculations
  const kpis = useMemo(() => {
    const total = quotes.length;
    const underReview = quotes.filter(q => q.request_status === 'QUOTED' || q.request_status === 'SENT').length;
    const awarded = quotes.filter(q => q.request_status === 'SELECTED' || q.request_status === 'ACCEPTED').length;
    const totalRate = quotes.reduce((acc, q) => acc + q.quoted_rate, 0);
    const avgRate = total > 0 ? Math.round(totalRate / total) : 0;
    return { total, underReview, awarded, avgRate };
  }, [quotes]);

  // Filtered quotes
  const filteredQuotes = useMemo(() => {
    return quotes.filter(q => {
      // 1. Search filter
      const term = search.toLowerCase().trim();
      const matchSearch =
        !term ||
        q.id.toLowerCase().includes(term) ||
        q.requirement_code.toLowerCase().includes(term) ||
        q.vendor_name.toLowerCase().includes(term) ||
        q.vendor_code.toLowerCase().includes(term) ||
        (q.vehicle_registration && q.vehicle_registration.toLowerCase().includes(term)) ||
        (q.driver_name && q.driver_name.toLowerCase().includes(term)) ||
        q.pickup_address.toLowerCase().includes(term) ||
        q.destination_address.toLowerCase().includes(term);

      // 2. Status filter
      let matchStatus = true;
      if (statusFilter === 'QUOTED') {
        matchStatus = q.request_status === 'QUOTED' || q.request_status === 'SENT';
      } else if (statusFilter === 'SELECTED') {
        matchStatus = q.request_status === 'SELECTED' || q.request_status === 'ACCEPTED';
      } else if (statusFilter === 'LOCKED') {
        matchStatus = q.is_locked === true;
      }

      // 3. Vendor filter
      const matchVendor = vendorFilter === 'ALL' || q.vendor_id === vendorFilter;

      return matchSearch && matchStatus && matchVendor;
    });
  }, [quotes, search, statusFilter, vendorFilter]);

  // Pagination
  const totalPages = Math.max(1, Math.ceil(filteredQuotes.length / ITEMS_PER_PAGE));
  const paginatedQuotes = useMemo(() => {
    return filteredQuotes.slice((page - 1) * ITEMS_PER_PAGE, page * ITEMS_PER_PAGE);
  }, [filteredQuotes, page]);

  // Currency Formatter
  const fmt = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;

  // Date Formatter
  const fmtDate = (iso: string) => {
    try {
      const d = new Date(iso);
      return d.toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return iso;
    }
  };

  // Forward Quote to Client Pricing Wizard
  const handleForwardToPricing = (quote: VendorQuoteItem) => {
    navigate(`/admin/pricing?requirementId=${quote.requirement_id}&quoteId=${quote.id}`);
  };

  // Export Quotes to CSV
  const handleExportCSV = () => {
    if (filteredQuotes.length === 0) {
      toast.warning('No quotation records available to export.');
      return;
    }

    const headers = [
      'Quote Reference,Requirement Code,Client,Pickup Location,Delivery Location,Transporter Name,Vendor Code,Quoted Cost,Vehicle Registration,Vehicle Type,Rated Capacity MT,Driver Name,Driver Phone,Driver License,Submitted At,Status\n',
    ];

    const escape = (val: any) => `"${String(val || '').replace(/"/g, '""')}"`;

    const rows = filteredQuotes.map((q) => {
      const quoteCode = q.quotation_code?.startsWith('TRUCKX-QT-')
        ? q.quotation_code
        : formatDisplayId('QT', q.id, q.submitted_at);

      return [
        escape(quoteCode),
        escape(q.requirement_code),
        escape(q.client_company_name),
        escape(q.pickup_address),
        escape(q.destination_address),
        escape(q.vendor_name),
        escape(q.vendor_code),
        escape(q.quoted_rate),
        escape(q.vehicle_registration || 'Pending placement'),
        escape(q.vehicle_type || 'Lorry'),
        escape(q.rated_capacity_mt ? `${q.rated_capacity_mt} MT` : '—'),
        escape(q.driver_name || 'Pending placement'),
        escape(q.driver_mobile || '—'),
        escape(q.driver_licence || '—'),
        escape(q.submitted_at),
        escape(q.request_status),
      ].join(',') + '\n';
    });

    const blob = new Blob([...headers, ...rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `THE_TRUCKX_Vendor_Quotations_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${filteredQuotes.length} quote record(s) to CSV.`);
  };

  return (
    <div className="cli-dir-wrapper">
      {/* Breadcrumb */}
      <div className="page-breadcrumb">
        <span className="breadcrumb-link" onClick={() => navigate('/admin/vendors')} style={{ cursor: 'pointer' }}>
          Vendor Management
        </span>
        <span className="breadcrumb-sep">›</span>
        <span className="breadcrumb-current">Vendor Quotations Directory</span>
      </div>

      {/* Header */}
      <div className="page-header-row">
        <div>
          <h1 className="page-title">Vendor Quotations Directory</h1>
          <p className="page-subtitle">
            Transporter-submitted bids, agreed freight rates, allocated vehicles &amp; driver credentials
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <button className="btn-action-outline" onClick={handleExportCSV}>
            <Download size={14} />
            <span>Export CSV</span>
          </button>
          <button className="btn-action-outline" onClick={fetchQuotes}>
            <RefreshCw size={14} className={loading ? 'spin' : ''} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Top Module Mode Switcher Tabs */}
      <div style={{ display: 'flex', gap: '12px', marginBottom: '20px', borderBottom: '1px solid #E2E8F0', paddingBottom: '12px' }}>
        <button
          onClick={() => navigate('/admin/quotations?tab=rfq')}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '9px 18px',
            borderRadius: '8px',
            fontSize: '13.5px',
            fontWeight: 500,
            cursor: 'pointer',
            border: '1px solid #E2E8F0',
            background: '#FFFFFF',
            color: '#475569',
            transition: 'all 0.15s ease',
          }}
        >
          <Layers size={16} />
          <span>Sourcing &amp; RFQ Management</span>
        </button>

        <button
          onClick={() => navigate('/admin/vendor-quotations')}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '9px 18px',
            borderRadius: '8px',
            fontSize: '13.5px',
            fontWeight: 700,
            cursor: 'pointer',
            border: '1px solid #F05A22',
            background: '#FFF7ED',
            color: '#F05A22',
            transition: 'all 0.15s ease',
          }}
        >
          <DollarSign size={16} />
          <span>Vendor Submitted Quotations</span>
          <span style={{
            fontSize: '11px',
            fontWeight: 700,
            padding: '2px 7px',
            borderRadius: '10px',
            background: '#F05A22',
            color: '#FFFFFF',
          }}>
            {quotes.length}
          </span>
        </button>
      </div>

      {/* KPI Cards */}
      <div className="client-kpi-bar">
        <div className="kpi-stat-card">
          <div className="kpi-avatar-squircle orange">
            <DollarSign size={20} />
          </div>
          <div className="kpi-body">
            <div className="kpi-header-row">
              <span className="kpi-title">Total Quotes Received</span>
            </div>
            <div className="kpi-value" style={{ fontVariantNumeric: 'tabular-nums' }}>{kpis.total}</div>
          </div>
        </div>

        <div className="kpi-stat-card">
          <div className="kpi-avatar-squircle amber">
            <Clock size={20} />
          </div>
          <div className="kpi-body">
            <div className="kpi-header-row">
              <span className="kpi-title">Under Review</span>
            </div>
            <div className="kpi-value" style={{ fontVariantNumeric: 'tabular-nums' }}>{kpis.underReview}</div>
          </div>
        </div>

        <div className="kpi-stat-card">
          <div className="kpi-avatar-squircle green">
            <CheckCircle2 size={20} />
          </div>
          <div className="kpi-body">
            <div className="kpi-header-row">
              <span className="kpi-title">Awarded / Selected</span>
            </div>
            <div className="kpi-value" style={{ fontVariantNumeric: 'tabular-nums' }}>{kpis.awarded}</div>
          </div>
        </div>

        <div className="kpi-stat-card">
          <div className="kpi-avatar-squircle blue" style={{ background: '#EFF6FF', color: '#2563EB' }}>
            <Truck size={20} />
          </div>
          <div className="kpi-body">
            <div className="kpi-header-row">
              <span className="kpi-title">Average Quoted Rate</span>
            </div>
            <div className="kpi-value" style={{ fontVariantNumeric: 'tabular-nums' }}>{fmt(kpis.avgRate)}</div>
          </div>
        </div>
      </div>

      {/* Filters & Search Bar */}
      <div className="filters-bar-card" style={{ marginBottom: '16px', display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
        <div className="filter-input-wrap" style={{ flex: 1, minWidth: '260px' }}>
          <Search size={16} className="filter-search-icon" />
          <input
            className="filter-text-input"
            type="text"
            placeholder="Search by quote, requirement code, transporter, lorry reg, or driver..."
            value={search}
            onChange={e => { setSearch(e.target.value); setPage(1); }}
          />
        </div>

        {/* Status Filter Tabs */}
        <div className="status-tabs-group">
          {(['ALL', 'QUOTED', 'SELECTED', 'LOCKED'] as const).map(s => (
            <button
              key={s}
              onClick={() => { setStatusFilter(s); setPage(1); }}
              className={`status-tab-btn ${statusFilter === s ? 'active' : ''}`}
            >
              {s === 'ALL'
                ? 'All Quotes'
                : s === 'QUOTED'
                  ? 'Under Review'
                  : s === 'SELECTED'
                    ? 'Awarded'
                    : 'Locked'}
            </button>
          ))}
        </div>

        {/* Vendor Dropdown Filter */}
        {uniqueVendors.length > 1 && (
          <select
            value={vendorFilter}
            onChange={e => { setVendorFilter(e.target.value); setPage(1); }}
            style={{
              padding: '8px 12px',
              borderRadius: '8px',
              border: '1px solid #CBD5E1',
              fontSize: '13px',
              color: '#334155',
              backgroundColor: '#FFFFFF',
              cursor: 'pointer',
            }}
          >
            <option value="ALL">All Transporters</option>
            {uniqueVendors.map(v => (
              <option key={v.id} value={v.id}>{v.name}</option>
            ))}
          </select>
        )}
      </div>

      {/* Quotes Table */}
      {loading ? (
        <div className="table-empty-state" style={{ padding: '3rem' }}>
          <div style={{ color: '#F05A22', marginBottom: '12px', animation: 'spin 1s linear infinite' }}>
            <RefreshCw size={36} />
          </div>
          <p className="empty-state-text">Loading vendor quotations from database...</p>
        </div>
      ) : error ? (
        <div className="table-empty-state" style={{ padding: '3rem', border: '1px solid #FECACA', background: '#FEF2F2', borderRadius: '12px' }}>
          <AlertCircle size={40} style={{ color: '#DC2626', marginBottom: '12px' }} />
          <h4 className="empty-state-heading" style={{ color: '#991B1B' }}>Unable to load vendor quotations</h4>
          <p className="empty-state-text" style={{ color: '#B91C1C' }}>{error}</p>
          <button
            type="button"
            className="btn-create-orange"
            style={{ marginTop: '14px' }}
            onClick={() => fetchQuotes()}
          >
            <RefreshCw size={14} />
            <span>Retry</span>
          </button>
        </div>
      ) : filteredQuotes.length === 0 ? (
        <div className="table-empty-state" style={{ padding: '3rem' }}>
          <DollarSign size={44} style={{ color: '#94A3B8', marginBottom: '12px' }} />
          <h4 className="empty-state-heading">No vendor quotations found</h4>
          <p className="empty-state-text">
            {search || statusFilter !== 'ALL' || vendorFilter !== 'ALL'
              ? 'No quotes match your active search or filter criteria.'
              : 'No vendor bids have been submitted yet.'}
          </p>
          {(search || statusFilter !== 'ALL' || vendorFilter !== 'ALL') && (
            <button
              type="button"
              className="btn-action-outline"
              style={{ marginTop: '14px' }}
              onClick={() => {
                setSearch('');
                setStatusFilter('ALL');
                setVendorFilter('ALL');
                setPage(1);
              }}
            >
              Reset Filters
            </button>
          )}
        </div>
      ) : (
        <div className="client-table-card">
          <div className="table-wrapper" style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
            <table className="client-table" style={{ width: '100%', minWidth: '1240px' }}>
              <thead>
                <tr>
                  <th style={{ width: '150px' }}>Quote Ref</th>
                  <th style={{ minWidth: '260px' }}>Requirement &amp; Route</th>
                  <th style={{ minWidth: '190px' }}>Transporter / Vendor</th>
                  <th style={{ width: '130px', textAlign: 'right' }}>Quoted Cost</th>
                  <th style={{ minWidth: '160px' }}>Allocated Lorry</th>
                  <th style={{ minWidth: '160px' }}>Assigned Driver</th>
                  <th style={{ width: '130px' }}>Submitted At</th>
                  <th style={{ width: '120px' }}>Status</th>
                  <th style={{ width: '160px', textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {paginatedQuotes.map(quote => (
                  <tr key={quote.id} className="client-data-row">
                    {/* Quote Ref */}
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span className="mono-code" style={{ color: '#F05A22', fontWeight: 800, fontSize: '13px' }}>
                          {quote.quotation_code?.startsWith('TRUCKX-QT-') ? quote.quotation_code : formatDisplayId('QT', quote.id, quote.submitted_at)}
                        </span>
                        {quote.version > 1 && (
                          <span style={{ fontSize: '10.5px', background: '#F1F5F9', color: '#475569', padding: '1px 6px', borderRadius: '4px', fontWeight: 700 }}>
                            v{quote.version}
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Requirement & Route (Complete addresses without truncation) */}
                    <td>
                      <div>
                        <div
                          onClick={() => navigate(`/admin/requirements`)}
                          style={{ fontWeight: 800, color: '#0F172A', fontSize: '13px', cursor: 'pointer', fontFamily: 'monospace' }}
                          title="Click to view requirement"
                        >
                          {quote.requirement_code}
                        </div>
                        <div style={{ fontSize: '11px', color: '#64748B', marginTop: '1px' }}>
                          Client: <strong>{quote.client_company_name}</strong>
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginTop: '6px' }}>
                          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '6px' }}>
                            <MapPin size={13} color="#F05A22" style={{ flexShrink: 0, marginTop: '2px' }} />
                            <div>
                              <span style={{ fontSize: '10px', fontWeight: 800, color: '#EA580C', textTransform: 'uppercase', letterSpacing: '0.5px' }}>PICKUP: </span>
                              <span style={{ fontSize: '12px', fontWeight: 600, color: '#0F172A', lineHeight: 1.35 }}>{quote.pickup_address}</span>
                            </div>
                          </div>
                          <div style={{ paddingLeft: '5px', color: '#CBD5E1', fontSize: '10px', lineHeight: 1 }}>↓</div>
                          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '6px' }}>
                            <MapPin size={13} color="#2563EB" style={{ flexShrink: 0, marginTop: '2px' }} />
                            <div>
                              <span style={{ fontSize: '10px', fontWeight: 800, color: '#2563EB', textTransform: 'uppercase', letterSpacing: '0.5px' }}>DELIVERY: </span>
                              <span style={{ fontSize: '12px', fontWeight: 600, color: '#0F172A', lineHeight: 1.35 }}>{quote.destination_address}</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* Transporter */}
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <div
                          style={{
                            width: '34px',
                            height: '34px',
                            borderRadius: '8px',
                            backgroundColor: '#FFF7ED',
                            color: '#EA580C',
                            border: '1px solid #FFEDD5',
                            fontSize: '12px',
                            fontWeight: 800,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                          }}
                        >
                          {(quote.vendor_name || 'V').slice(0, 2).toUpperCase()}
                        </div>
                        <div>
                          <div style={{ fontWeight: 700, color: '#0F172A', fontSize: '13px', lineHeight: 1.3 }}>
                            {quote.vendor_name}
                          </div>
                          <div style={{ fontSize: '11px', color: '#64748B', fontFamily: 'monospace', marginTop: '2px' }}>
                            {quote.vendor_code}
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* Quoted Cost */}
                    <td style={{ textAlign: 'right', fontWeight: 800, fontSize: '15px', color: '#0F172A', fontVariantNumeric: 'tabular-nums' }}>
                      {fmt(quote.quoted_rate)}
                    </td>

                    {/* Allocated Lorry */}
                    <td>
                      {quote.vehicle_registration ? (
                        <div>
                          <span style={{ fontWeight: 800, color: '#2563EB', fontFamily: 'monospace', fontSize: '12.5px', background: '#EFF6FF', padding: '2px 6px', borderRadius: '4px' }}>
                            {quote.vehicle_registration}
                          </span>
                          <div style={{ fontSize: '11px', color: '#475569', marginTop: '3px', fontWeight: 500 }}>
                            {quote.vehicle_type || 'Commercial Lorry'} {quote.rated_capacity_mt ? `• ${quote.rated_capacity_mt} MT` : ''}
                          </div>
                        </div>
                      ) : (
                        <span style={{ fontSize: '12px', color: '#94A3B8', fontStyle: 'italic' }}>Pending placement</span>
                      )}
                    </td>

                    {/* Assigned Driver */}
                    <td>
                      {quote.driver_name ? (
                        <div>
                          <div style={{ fontWeight: 700, color: '#0F172A', fontSize: '13px' }}>
                            {quote.driver_name}
                          </div>
                          {quote.driver_mobile && (
                            <div style={{ fontSize: '11px', color: '#64748B', fontFamily: 'monospace', marginTop: '2px' }}>
                              📞 {quote.driver_mobile}
                            </div>
                          )}
                          {quote.driver_licence && (
                            <div style={{ fontSize: '10.5px', color: '#94A3B8', fontFamily: 'monospace', marginTop: '1px' }}>
                              DL: {quote.driver_licence}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span style={{ fontSize: '12px', color: '#94A3B8', fontStyle: 'italic' }}>Pending placement</span>
                      )}
                    </td>

                    {/* Submission Date */}
                    <td>
                      <span style={{ fontSize: '12px', color: '#475569', whiteSpace: 'nowrap', fontWeight: 500 }}>
                        {fmtDate(quote.submitted_at)}
                      </span>
                    </td>

                    {/* Status */}
                    <td>
                      <span className={`status-badge-pastel ${quote.request_status === 'SELECTED' || quote.request_status === 'ACCEPTED'
                        ? 'active'
                        : quote.request_status === 'QUOTED' || quote.request_status === 'SENT'
                          ? 'pending'
                          : 'inactive'
                        }`}>
                        {quote.request_status === 'SELECTED' || quote.request_status === 'ACCEPTED'
                          ? 'Awarded'
                          : quote.request_status === 'QUOTED' || quote.request_status === 'SENT'
                            ? 'Under Review'
                            : 'Archived'}
                      </span>
                    </td>

                    {/* Actions */}
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'flex', gap: '6px', justifyContent: 'flex-end', alignItems: 'center' }}>
                        <button
                          className="btn-icon-action"
                          onClick={() => setSelectedQuote(quote)}
                          title="View Quotation Details"
                        >
                          <Eye size={14} />
                        </button>

                        <button
                          className="btn-icon-action"
                          onClick={() => navigate(`/admin/quotations?tab=rfq&search=${encodeURIComponent(quote.requirement_code)}`)}
                          title="Compare with other bids in Sourcing & RFQ"
                        >
                          <Layers size={14} />
                        </button>

                        <button
                          onClick={() => handleForwardToPricing(quote)}
                          className="btn-create-orange"
                          style={{ padding: '6px 12px', fontSize: '12px', gap: '4px', whiteSpace: 'nowrap' }}
                          title="Add margin and create client quote"
                        >
                          <span>Award &amp; Quote</span>
                          <ArrowRight size={12} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Pagination Bar */}
      {totalPages > 1 && (
        <div className="pagination-bar" style={{ marginTop: '16px' }}>
          <span className="pagination-info">
            Showing {(page - 1) * ITEMS_PER_PAGE + 1}–{Math.min(page * ITEMS_PER_PAGE, filteredQuotes.length)} of {filteredQuotes.length}
          </span>
          <div style={{ display: 'flex', gap: '6px' }}>
            <button className="pagination-btn" onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}>
              <ChevronLeft size={15} />Prev
            </button>
            {Array.from({ length: Math.min(5, totalPages) }, (_, i) => i + Math.max(1, page - 2)).filter(n => n <= totalPages).map(n => (
              <button key={n} className={`pagination-btn${page === n ? ' currentPage' : ''}`} onClick={() => setPage(n)}>{n}</button>
            ))}
            <button className="pagination-btn" onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page === totalPages}>
              Next<ChevronRight size={15} />
            </button>
          </div>
        </div>
      )}

      {/* Quote Details Slide-Over / Modal */}
      {selectedQuote && (
        <div className="modal-overlay">
          <div className="modal-card" style={{ maxWidth: '820px' }}>
            <div className="modal-header">
              <div>
                <h2 className="modal-title">Vendor Quotation Details</h2>
                <span style={{ fontSize: '12px', color: '#64748B', fontFamily: 'monospace' }}>
                  VQT-{selectedQuote.id.substring(0, 8).toUpperCase()} • Submitted {fmtDate(selectedQuote.submitted_at)}
                </span>
              </div>
              <button onClick={() => setSelectedQuote(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748B' }}>
                <X size={20} />
              </button>
            </div>

            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {/* Financial Highlight Card */}
              <div style={{
                background: '#FFFFFF',
                color: '#111827',
                borderRadius: '10px',
                padding: '16px 20px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                border: '1px solid #E5EAF1',
                boxShadow: '0 1px 3px rgba(17, 24, 39, 0.05)',
              }}>
                <div>
                  <div style={{ fontSize: '12px', color: '#64748B', textTransform: 'uppercase', fontWeight: 700 }}>
                    Transporter Quoted Rate
                  </div>
                  <div style={{ fontSize: '26px', fontWeight: 900, color: '#F4510B', marginTop: '2px' }}>
                    {fmt(selectedQuote.quoted_rate)}
                  </div>
                  <div style={{ fontSize: '11px', color: '#64748B', marginTop: '4px' }}>
                    Strictly internal purchase cost • Confidential from client
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <span className={`status-badge-pastel ${selectedQuote.request_status === 'SELECTED' ? 'active' : 'pending'
                    }`}>
                    {selectedQuote.request_status === 'SELECTED' ? 'Awarded' : 'Under Review'}
                  </span>
                </div>
              </div>

              {/* Requirement Context */}
              <div style={{ border: '1px solid #E2E8F0', borderRadius: '10px', padding: '14px 16px' }}>
                <div style={{ fontSize: '12px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase', marginBottom: '8px' }}>
                  Requirement &amp; Client Overview
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div>
                    <span style={{ fontSize: '11.5px', color: '#64748B' }}>Requirement Code:</span>
                    <div style={{ fontWeight: 700, color: '#0F172A', fontSize: '13px' }}>{selectedQuote.requirement_code}</div>
                  </div>
                  <div>
                    <span style={{ fontSize: '11.5px', color: '#64748B' }}>Client Name:</span>
                    <div style={{ fontWeight: 700, color: '#0F172A', fontSize: '13px' }}>{selectedQuote.client_company_name}</div>
                  </div>
                  <div style={{ gridColumn: 'span 2' }}>
                    <span style={{ fontSize: '11.5px', color: '#64748B' }}>Transit Route:</span>
                    <div style={{ fontWeight: 600, color: '#334155', fontSize: '13px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <MapPin size={13} color="#F05A22" />
                      <span>{selectedQuote.pickup_address}</span>
                      <span>→</span>
                      <span>{selectedQuote.destination_address}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Transporter Profile */}
              <div style={{ border: '1px solid #E2E8F0', borderRadius: '10px', padding: '14px 16px' }}>
                <div style={{ fontSize: '12px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase', marginBottom: '8px' }}>
                  Transporter Information
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div>
                    <span style={{ fontSize: '11.5px', color: '#64748B' }}>Vendor Name:</span>
                    <div style={{ fontWeight: 700, color: '#0F172A', fontSize: '13px' }}>{selectedQuote.vendor_name}</div>
                  </div>
                  <div>
                    <span style={{ fontSize: '11.5px', color: '#64748B' }}>Vendor Code:</span>
                    <div style={{ fontWeight: 700, color: '#0F172A', fontSize: '13px', fontFamily: 'monospace' }}>{selectedQuote.vendor_code}</div>
                  </div>
                  <div style={{ gridColumn: 'span 2' }}>
                    <span style={{ fontSize: '11.5px', color: '#64748B' }}>Registered Address:</span>
                    <div style={{ fontSize: '12.5px', color: '#334155' }}>{selectedQuote.vendor_address || 'Registered on NECL Portal'}</div>
                  </div>
                </div>
              </div>

              {/* Vehicle & Driver Placement */}
              <div style={{ border: '1px solid #E2E8F0', borderRadius: '10px', padding: '14px 16px' }}>
                <div style={{ fontSize: '12px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase', marginBottom: '8px' }}>
                  Allocated Fleet &amp; Driver Placement
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div>
                    <span style={{ fontSize: '11.5px', color: '#64748B' }}>Allocated Vehicle:</span>
                    <div style={{ fontWeight: 700, color: '#2563EB', fontFamily: 'monospace', fontSize: '13px' }}>
                      {selectedQuote.vehicle_registration || 'Not assigned yet'}
                    </div>
                    {selectedQuote.vehicle_type && (
                      <div style={{ fontSize: '11.5px', color: '#64748B' }}>
                        {selectedQuote.vehicle_type} ({selectedQuote.rated_capacity_mt || '--'} MT)
                      </div>
                    )}
                  </div>
                  <div>
                    <span style={{ fontSize: '11.5px', color: '#64748B' }}>Assigned Driver:</span>
                    <div style={{ fontWeight: 700, color: '#0F172A', fontSize: '13px' }}>
                      {selectedQuote.driver_name || 'Not assigned yet'}
                    </div>
                    {selectedQuote.driver_mobile && (
                      <div style={{ fontSize: '11.5px', color: '#64748B', fontFamily: 'monospace' }}>
                        Mobile: {selectedQuote.driver_mobile}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Vehicle-Wise Quotation & Cost Breakdown */}
              {Array.isArray(selectedQuote.vehicle_breakdowns) && selectedQuote.vehicle_breakdowns.length > 0 && (
                <div style={{ border: '1px solid #E2E8F0', borderRadius: '10px', padding: '14px 16px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                    <div style={{ fontSize: '12px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>
                      Offered Vehicles &amp; Cost Breakdown ({selectedQuote.vehicle_breakdowns.length})
                    </div>
                    <div style={{ fontSize: '12px', fontWeight: 700, color: '#0F172A' }}>
                      Transit: {selectedQuote.transit_days || '--'} Days
                    </div>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    {selectedQuote.vehicle_breakdowns.map((veh, idx) => {
                      const matchColor =
                        veh.requirementMatchStatus === 'MATCH'
                          ? { bg: '#ECFDF5', text: '#047857', label: 'Match' }
                          : veh.requirementMatchStatus === 'PARTIAL_MATCH'
                          ? { bg: '#FFFBEB', text: '#B45309', label: 'Partial Match' }
                          : { bg: '#FEF2F2', text: '#B91C1C', label: 'Does Not Match' };

                      const costEntries: Array<[string, number]> = [
                        ['Base Freight', veh.baseFreight],
                        ['Fuel / Diesel', veh.fuelCost],
                        ['Driver Charges', veh.driverCharges],
                        ['Toll Charges', veh.tollCharges],
                        ['Loading', veh.loadingCharges],
                        ['Unloading', veh.unloadingCharges],
                        ['Permit Charges', veh.permitCharges],
                        ['Taxes / GST', veh.gstTax],
                        ['Other Charges', veh.otherCharges],
                        ['Misc. Charges', veh.miscCharges],
                        ['Addl. Expenses', veh.additionalExpenses],
                      ];

                      return (
                        <div key={veh.id || idx} style={{ border: '1px solid #E2E8F0', borderRadius: '8px', padding: '12px', background: '#F8FAFC' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                            <div>
                              <span style={{ fontWeight: 800, color: '#0F172A', fontSize: '13px' }}>
                                Vehicle {idx + 1}: {veh.vehicleType}
                              </span>
                              {veh.registrationNumber && (
                                <span style={{ marginLeft: '8px', fontFamily: 'monospace', fontSize: '12px', color: '#2563EB', fontWeight: 700 }}>
                                  {veh.registrationNumber}
                                </span>
                              )}
                            </div>
                            <span style={{ background: matchColor.bg, color: matchColor.text, padding: '2px 8px', borderRadius: '999px', fontSize: '11px', fontWeight: 700 }}>
                              {matchColor.label}
                            </span>
                          </div>

                          <div style={{ fontSize: '11.5px', color: '#475569', marginBottom: '8px' }}>
                            Body: {veh.bodyType || 'Standard'} • Capacity: {veh.capacityMt} MT • Qty Offered: {veh.quantityOffered} • Availability: {String(veh.availabilityStatus || 'IMMEDIATE').replace(/_/g, ' ')} • Cost Type: {veh.costEntryMode === 'COST_BREAKDOWN' ? 'Cost Breakdown' : 'Complete Cost'}
                          </div>

                          {veh.costEntryMode === 'COST_BREAKDOWN' && (
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '6px', marginBottom: '8px' }}>
                              {costEntries.filter(([, amount]) => Number(amount || 0) > 0).map(([label, amount]) => (
                                <div key={label} style={{ background: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: '6px', padding: '6px 8px' }}>
                                  <div style={{ fontSize: '10px', color: '#64748B', fontWeight: 600 }}>{label}</div>
                                  <div style={{ fontSize: '12px', fontWeight: 700, color: '#0F172A' }}>{fmt(Number(amount || 0))}</div>
                                </div>
                              ))}
                            </div>
                          )}

                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '6px', borderTop: '1px solid #E2E8F0' }}>
                            <span style={{ fontSize: '11.5px', color: '#64748B' }}>
                              {veh.remarks ? `Note: ${veh.remarks}` : veh.matchNotes || ''}
                            </span>
                            <span style={{ fontSize: '13.5px', fontWeight: 900, color: '#F05A22' }}>
                              Vehicle Total: {fmt(Number(veh.vehicleTotal || 0))}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {selectedQuote.notes && (
                <div style={{ border: '1px solid #E2E8F0', borderRadius: '10px', padding: '12px 16px', background: '#FFFBEB' }}>
                  <div style={{ fontSize: '11px', fontWeight: 700, color: '#B45309', textTransform: 'uppercase', marginBottom: '4px' }}>
                    Vendor Remarks
                  </div>
                  <div style={{ fontSize: '12.5px', color: '#78350F' }}>{selectedQuote.notes}</div>
                </div>
              )}
            </div>

            <div className="modal-footer" style={{ display: 'flex', justifyContent: 'space-between' }}>
              <button
                onClick={() => setSelectedQuote(null)}
                style={{ padding: '9px 18px', background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '8px', cursor: 'pointer', fontWeight: 600, fontSize: '13px' }}
              >
                Close
              </button>

              <button
                className="btn-create-orange"
                onClick={() => {
                  const q = selectedQuote;
                  setSelectedQuote(null);
                  handleForwardToPricing(q);
                }}
                style={{ padding: '9px 18px', fontSize: '13px', display: 'flex', alignItems: 'center', gap: '6px' }}
              >
                <span>Award &amp; Proceed to Client Pricing</span>
                <ArrowRight size={14} />
              </button>
            </div>
          </div>
        </div>
      )}

      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
};
