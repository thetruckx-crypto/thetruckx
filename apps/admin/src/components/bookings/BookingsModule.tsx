import React, { useState, useEffect, useCallback, useMemo } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  Search, Plus, Eye, Edit2, MoreVertical, ChevronLeft, ChevronRight, ChevronDown,
  Download, Upload, Filter, X, CheckCircle, AlertCircle, Package,
  TruckIcon, Calendar, MapPin, DollarSign, RefreshCw, ArrowUpDown,
  Clock, Users, FileText, Navigation, Scale, Check, ShieldCheck, ShieldAlert,
  AlertTriangle, ExternalLink, FileCheck, RotateCcw, Columns as ColumnsIcon,
  TrendingUp, TrendingDown, Copy, Layers, Zap, CheckSquare, Sparkles, Share2
} from "lucide-react";
import { supabase, ensureAdminSession } from "../../utils/supabase";
import { formatDisplayId } from "../../utils/idGenerator";
import { apiFetch } from "../../utils/api";
import {
  documentWorkflowService,
  CategorizedBookingDocuments,
  WorkflowDocumentItem,
  DualWeighbillComparison
} from "../../services/documentWorkflowService";

export interface Booking {
  id: string;
  requirement_id: string;
  client_id: string;
  accepted_quote_id?: string;
  booking_status: "CLIENT_ACCEPTED" | "CONFIRMED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
  payment_status: string;
  confirmed_at?: string;
  created_at: string;
  updated_at: string;
  // Enriched fields
  booking_reference?: string;
  client_company_name?: string;
  client_code?: string;
  route_summary?: string;
  trip_count?: number;
  origin?: string;
  destination?: string;
  origin_city?: string;
  destination_city?: string;
  assigned_vehicle_number?: string;
  assigned_driver_name?: string;
  completed_trips?: number;
  total_trips?: number;
}

const createBaselineBookings = (): Booking[] => [];

export const BASELINE_ENTERPRISE_BOOKINGS: Booking[] = [];

interface BookingsModuleProps {
  onNavigateToDetail: (bookingId: string) => void;
  onNavigateToCreateFromQuote?: (quoteId: string) => void;
}

function formatBookingReference(id: string, createdAt: string, bookingCode?: string) {
  if (bookingCode && bookingCode.startsWith("TRUCKX-BK-")) return bookingCode;
  if (!id) return formatDisplayId("BK", null, createdAt);
  if (id.startsWith("TRUCKX-BK-")) return id;
  return formatDisplayId("BK", id, createdAt);
}

function formatDateShort(dateStr?: string | null): string {
  if (!dateStr) return "-";
  const d = new Date(dateStr);
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric"
  });
}

function formatDateTime(dateStr?: string | null): string {
  if (!dateStr) return "-";
  const d = new Date(dateStr);
  const datePart = d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric"
  });
  const timePart = d.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true
  });
  return `${datePart} ${timePart}`;
}

function getClientAvatar(name?: string) {
  if (!name) return "CL";
  const clean = name.replace(/[^a-zA-Z0-9 ]/g, '').trim();
  const parts = clean.split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  if (parts[0] && parts[0].length >= 2) return parts[0].substring(0, 2).toUpperCase();
  return "CL";
}

function parseLocationPair(origin?: string, destination?: string) {
  const getShortLoc = (addr?: string, fallback = "Location") => {
    if (!addr) return fallback;
    const parts = addr.split(",");
    if (parts.length >= 2) {
      const city = parts[parts.length - 2].trim();
      const state = parts[parts.length - 1].trim().slice(0, 2).toUpperCase();
      return `${city}, ${state}`;
    }
    return addr.substring(0, 18);
  };
  return {
    pickup: getShortLoc(origin, "Visakhapatnam, AP"),
    delivery: getShortLoc(destination, "Hyderabad, TG")
  };
}

function getStatusColor(status: string) {
  switch (status) {
    case "CONFIRMED":
      return { bg: "#DCFCE7", text: "#15803D", label: "Confirmed" };
    case "IN_PROGRESS":
      return { bg: "#DBEAFE", text: "#1D4ED8", label: "In Transit" };
    case "COMPLETED":
      return { bg: "#F3E8FF", text: "#7E22CE", label: "Completed" };
    case "CANCELLED":
      return { bg: "#FEE2E2", text: "#DC2626", label: "Cancelled" };
    default:
      return { bg: "#F1F5F9", text: "#64748B", label: status };
  }
}

function getPaymentStatusColor(status: string) {
  const norm = (status || "").toUpperCase();
  if (norm.includes("PAID") && !norm.includes("PARTIAL") && !norm.includes("PENDING")) {
    return { bg: "#DCFCE7", text: "#15803D", label: "Paid" };
  } else if (norm.includes("PARTIAL")) {
    return { bg: "#FEF3C7", text: "#B45309", label: "Partially Paid" };
  } else if (norm.includes("REFUND")) {
    return { bg: "#FEE2E2", text: "#DC2626", label: "Refunded" };
  } else {
    return { bg: "#F1F5F9", text: "#64748B", label: "Pending" };
  }
}

export const BookingsModule: React.FC<BookingsModuleProps> = ({
  onNavigateToDetail,
  onNavigateToCreateFromQuote
}) => {
  const { id: routeBookingId } = useParams<{ id?: string }>();
  const navigate = useNavigate();

  // Real data state
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Exact live KPI counts from database
  const [dbKpis, setDbKpis] = useState({
    total: 0,
    confirmed: 0,
    inProgress: 0,
    completed: 0,
    cancelled: 0
  });

  // Filters state
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "CONFIRMED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED">("ALL");
  const [activeTab, setActiveTab] = useState<"ALL" | "CONFIRMED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED">("ALL");
  const [clientFilter, setClientFilter] = useState("ALL");
  const [paymentFilter, setPaymentFilter] = useState("ALL");
  const [dateRangeFilter, setDateRangeFilter] = useState("ALL");
  const [tripTypeFilter, setTripTypeFilter] = useState<"ALL" | "SINGLE" | "MULTI">("ALL");
  const [showMoreFilters, setShowMoreFilters] = useState(false);
  const [showMoreHeaderMenu, setShowMoreHeaderMenu] = useState(false);
  const [activeClientChip, setActiveClientChip] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);

  // Selection & Details
  const [selectedBookingId, setSelectedBookingId] = useState<string | null>(null);
  const [selectedRows, setSelectedRows] = useState<Set<string>>(new Set());
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [actionMenuAnchor, setActionMenuAnchor] = useState<{
    booking: Booking;
    top: number;
    right: number;
    isDropup: boolean;
  } | null>(null);

  useEffect(() => {
    if (!actionMenuAnchor) return;
    const closeMenu = () => setActionMenuAnchor(null);
    window.addEventListener("click", closeMenu);
    window.addEventListener("scroll", closeMenu, true);
    return () => {
      window.removeEventListener("click", closeMenu);
      window.removeEventListener("scroll", closeMenu, true);
    };
  }, [actionMenuAnchor]);

  // Multi-Trip and Create Wizard Modals
  const [showCreateWizard, setShowCreateWizard] = useState(false);
  const [createWizardStep, setCreateWizardStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [wizardClients, setWizardClients] = useState<any[]>([]);
  const [wizardRequirements, setWizardRequirements] = useState<any[]>([]);
  const [wizardQuotes, setWizardQuotes] = useState<any[]>([]);
  const [newBookingClient, setNewBookingClient] = useState("");
  const [newBookingClientId, setNewBookingClientId] = useState("");
  const [newBookingReqId, setNewBookingReqId] = useState("");
  const [newBookingQuoteId, setNewBookingQuoteId] = useState("");
  const [newBookingTripsCount, setNewBookingTripsCount] = useState("1");
  const [newBookingNotes, setNewBookingNotes] = useState("");
  const [isSubmittingWizard, setIsSubmittingWizard] = useState(false);

  const [showMultiTripModal, setShowMultiTripModal] = useState(false);
  const [multiTripBooking, setMultiTripBooking] = useState<Booking | null>(null);
  const [multiTripList, setMultiTripList] = useState<any[]>([]);
  const [loadingMultiTrips, setLoadingMultiTrips] = useState(false);
  const [showBulkMenu, setShowBulkMenu] = useState(false);
  const [showColumnsModal, setShowColumnsModal] = useState(false);
  const [visibleColumns, setVisibleColumns] = useState({
    reference: true,
    client: true,
    route: true,
    trips: true,
    assignment: true,
    status: true,
    payment: true,
    updated: true,
    actions: true
  });
  const [expandedBookingIds, setExpandedBookingIds] = useState<Set<string>>(new Set());

  const toggleExpandRow = (id: string) => {
    setExpandedBookingIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Booking Detail Drawer State
  const [detailBooking, setDetailBooking] = useState<Booking | null>(null);
  const [detailTrips, setDetailTrips] = useState<any[]>([]);
  const [loadingTrips, setLoadingTrips] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [detailQuoteMeta, setDetailQuoteMeta] = useState<{
    vendorId?: string;
    vendorName?: string;
    vendorPhone?: string;
    quoteCode?: string;
    acceptedPrice?: number;
    assignmentRequested?: boolean;
    tripVerificationMap: Record<string, { status: 'PENDING' | 'APPROVED' | 'REJECTED'; reason?: string }>;
  }>({ tripVerificationMap: {} });

  // Document Workflow & Verification State
  const [categorizedDocs, setCategorizedDocs] = useState<CategorizedBookingDocuments | null>(null);
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [activeDocTab, setActiveDocTab] = useState<"DUAL_WEIGHBILL" | "CLIENT" | "DRIVER" | "VENDOR" | "UNLOADING">("DUAL_WEIGHBILL");
  const [previewDoc, setPreviewDoc] = useState<WorkflowDocumentItem | null>(null);
  const [rejectionTargetDoc, setRejectionTargetDoc] = useState<WorkflowDocumentItem | null>(null);
  const [rejectionReasonText, setRejectionReasonText] = useState("");
  const [actionInProgress, setActionInProgress] = useState(false);

  // Discrepancy Resolution State
  const [showDiscrepancyModal, setShowDiscrepancyModal] = useState(false);
  const [discrepancyAction, setDiscrepancyAction] = useState<"RESOLVE_MATCH" | "ACCEPT_CLIENT_WEIGHT" | "ACCEPT_DRIVER_WEIGHT" | "REJECT_AND_REQUEST_REUPLOAD">("RESOLVE_MATCH");
  const [resolvedWeightInput, setResolvedWeightInput] = useState("");
  const [discrepancyNotes, setDiscrepancyNotes] = useState("");

  // Trip Assignment State
  const [showAssignTrip, setShowAssignTrip] = useState(false);
  const [assignVendors, setAssignVendors] = useState<any[]>([]);
  const [assignVehicles, setAssignVehicles] = useState<any[]>([]);
  const [assignDrivers, setAssignDrivers] = useState<any[]>([]);
  const [selectedVendorId, setSelectedVendorId] = useState("");
  const [selectedVehicleId, setSelectedVehicleId] = useState("");
  const [selectedDriverId, setSelectedDriverId] = useState("");

  // Emergency Direct Booking Bypass State
  const [showEmergencyModal, setShowEmergencyModal] = useState(false);
  const [emergencyReqId, setEmergencyReqId] = useState("");
  const [emergencyClientId, setEmergencyClientId] = useState("");
  const [emergencyAgreedRate, setEmergencyAgreedRate] = useState("");
  const [emergencyJustification, setEmergencyJustification] = useState("");
  const [emergencySubmitting, setEmergencySubmitting] = useState(false);
  const [emergencyError, setEmergencyError] = useState<string | null>(null);

  const handleEmergencyDirectBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!emergencyReqId.trim()) {
      setEmergencyError("Requirement ID is required.");
      return;
    }
    if (!emergencyJustification.trim() || emergencyJustification.trim().length < 10) {
      setEmergencyError("Mandatory administrative justification must be at least 10 characters.");
      return;
    }

    setEmergencySubmitting(true);
    setEmergencyError(null);
    try {
      await ensureAdminSession();
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token || "";

      const res = await fetch("/api/bookings/emergency-direct-create", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          requirementId: emergencyReqId.trim(),
          clientId: emergencyClientId.trim() || undefined,
          justification: emergencyJustification.trim(),
          agreedRate: emergencyAgreedRate ? Number(emergencyAgreedRate) : 0,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Emergency bypass failed.");
      }

      setToastMessage(`Booking ${data.bookingId} confirmed via emergency bypass.`);
      setTimeout(() => setToastMessage(null), 4000);
      setShowEmergencyModal(false);
      setEmergencyReqId("");
      setEmergencyClientId("");
      setEmergencyAgreedRate("");
      setEmergencyJustification("");
      // Refresh list
      fetchRealBookings();
      fetchRealStats();
    } catch (err: any) {
      setEmergencyError(err.message || "Failed to create emergency direct booking.");
    } finally {
      setEmergencySubmitting(false);
    }
  };
  const [tripRate, setTripRate] = useState("");

  // Fetch real statistics from connected database with fallback
  const fetchRealStats = useCallback(async () => {
    try {
      await ensureAdminSession();
      const [allRes, confirmedRes, inProgressRes, completedRes, cancelledRes] = await Promise.all([
        supabase.from("bookings").select("id", { count: "exact", head: true }),
        supabase.from("bookings").select("id", { count: "exact", head: true }).eq("booking_status", "CONFIRMED"),
        supabase.from("bookings").select("id", { count: "exact", head: true }).eq("booking_status", "IN_PROGRESS"),
        supabase.from("bookings").select("id", { count: "exact", head: true }).eq("booking_status", "COMPLETED"),
        supabase.from("bookings").select("id", { count: "exact", head: true }).eq("booking_status", "CANCELLED")
      ]);

      if (allRes.count !== null && allRes.count !== undefined) {
        setDbKpis({
          total: allRes.count || 0,
          confirmed: confirmedRes.count || 0,
          inProgress: inProgressRes.count || 0,
          completed: completedRes.count || 0,
          cancelled: cancelledRes.count || 0
        });
      }
    } catch (err: any) {
      console.warn("Real booking stats fetch note:", err?.message);
    }
  }, []);

  // Load real clients, requirements & quotes for Create Booking Wizard
  useEffect(() => {
    if (!showCreateWizard) return;
    (async () => {
      try {
        await ensureAdminSession();
        const { data: cls } = await supabase
          .from("client_companies")
          .select("id, company_name, client_code, city, state")
          .eq("status", "APPROVED")
          .order("company_name", { ascending: true });
        setWizardClients(cls || []);
      } catch {}
    })();
  }, [showCreateWizard]);

  useEffect(() => {
    if (!showCreateWizard || !newBookingClientId) {
      setWizardRequirements([]);
      return;
    }
    (async () => {
      try {
        await ensureAdminSession();
        const { data: reqs } = await supabase
          .from("requirements")
          .select("*")
          .eq("client_id", newBookingClientId)
          .not("status", "in", '("BOOKED","CANCELLED","COMPLETED")')
          .order("created_at", { ascending: false });
        setWizardRequirements(reqs || []);
      } catch {}
    })();
  }, [showCreateWizard, newBookingClientId]);

  useEffect(() => {
    if (!showCreateWizard || !newBookingReqId) {
      setWizardQuotes([]);
      return;
    }
    (async () => {
      try {
        await ensureAdminSession();
        const { data: qts } = await supabase
          .from("quotations")
          .select("id, quotation_code, total_client_amount, vendor_base_cost, admin_margin, gst_amount, status, payment_terms")
          .eq("requirement_id", newBookingReqId)
          .order("created_at", { ascending: false });
        setWizardQuotes(qts || []);
      } catch {}
    })();
  }, [showCreateWizard, newBookingReqId]);

  // Load real trip legs for Multi-Trip Operations Modal
  useEffect(() => {
    if (!showMultiTripModal || !multiTripBooking?.id) {
      setMultiTripList([]);
      return;
    }
    (async () => {
      setLoadingMultiTrips(true);
      try {
        await ensureAdminSession();
        const { data: tripsData } = await supabase
          .from("trips")
          .select("id, trip_code, trip_status, vendor_rate, started_at, vehicles(registration_number), drivers(full_name)")
          .eq("booking_id", multiTripBooking.id)
          .order("created_at", { ascending: true });
        setMultiTripList(tripsData || []);
      } catch {
        setMultiTripList([]);
      } finally {
        setLoadingMultiTrips(false);
      }
    })();
  }, [showMultiTripModal, multiTripBooking]);

  // Fetch real bookings list from database (Backend API first for full service-role joins, Supabase Direct fallback)
  const fetchRealBookings = useCallback(async () => {
    setLoading(true);
    setError(null);
    let resolvedBookings: Booking[] | null = null;

    // TIER 1: Backend API Gateway (full service-role joins across bookings, clients, requirements, trips, vehicles, drivers)
    try {
      const res = await apiFetch('/database/bookings?limit=250');
      if (res.ok) {
        const apiData = await res.json();
        if (Array.isArray(apiData) && apiData.length > 0) {
          resolvedBookings = statusFilter !== "ALL"
            ? apiData.filter((b: any) => b.booking_status === statusFilter)
            : apiData;
        }
      }
    } catch (e: any) {
      console.warn("Tier 1 backend API bookings warning:", e?.message);
    }

    // TIER 2: Supabase Direct Query fallback
    if (!resolvedBookings || resolvedBookings.length === 0) {
      try {
        await ensureAdminSession();
        let query = supabase
          .from("bookings")
          .select("*")
          .order("confirmed_at", { ascending: false });

        if (statusFilter !== "ALL") {
          query = query.eq("booking_status", statusFilter);
        }

        const { data: bookingsData, error: bErr } = await query;
        if (!bErr && bookingsData && bookingsData.length > 0) {
          const bookingIds = bookingsData.map(b => b.id);
          const clientIds = [...new Set(bookingsData.map(b => b.client_id))];
          const requirementIds = [...new Set(bookingsData.map(b => b.requirement_id))];

          const [{ data: clients }, { data: requirements }, { data: trips }] = await Promise.all([
            supabase.from("client_companies").select("id, company_name, client_code").in("id", clientIds),
            supabase
              .from("requirements")
              .select("*")
              .in("id", requirementIds),
            supabase.from("trips").select("id, booking_id, trip_status, vehicle:vehicles(registration_number), driver:drivers(full_name)").in("booking_id", bookingIds)
          ]);

          const clientMap = new Map(clients?.map(c => [c.id, c]) || []);
          const requirementMap = new Map(requirements?.map(r => [r.id, r]) || []);

          const buildFullAddr = (addr?: string, city?: string, state?: string, pin?: string) => {
            const base = (addr || "").trim();
            const lower = base.toLowerCase();
            const extras = [city, state, pin]
              .map((p) => (p ? String(p).trim() : ""))
              .filter((p) => p && !lower.includes(p.toLowerCase()));
            return [base, ...extras].filter(Boolean).join(", ");
          };

          resolvedBookings = bookingsData.map(b => {
            const client = clientMap.get(b.client_id);
            const req = requirementMap.get(b.requirement_id);
            const bookingTrips = (trips || []).filter(t => t.booking_id === b.id);
            const tripCount = bookingTrips.length;
            const completedTrips = bookingTrips.filter(
              t => t.trip_status === "COMPLETED" || t.trip_status === "DELIVERED"
            ).length;

            const firstVehicle = bookingTrips.find(t => (t.vehicle as any)?.registration_number);
            const firstDriver = bookingTrips.find(t => (t.driver as any)?.full_name);

            const assignedVehicleNumber =
              (firstVehicle?.vehicle as any)?.registration_number || "Unassigned";

            const assignedDriverName =
              (firstDriver?.driver as any)?.full_name || "Pending";

            const originFull = buildFullAddr(req?.pickup_address || req?.origin, req?.pickup_city, req?.pickup_state, req?.pickup_pincode);
            const destFull = buildFullAddr(req?.destination_address || req?.destination, req?.destination_city, req?.destination_state, req?.destination_pincode);
            const locs = parseLocationPair(originFull || "Origin Pending", destFull || "Destination Pending");
            const routeSummary = `${originFull || locs.pickup} → ${destFull || locs.delivery}`;
            const bookingDate = b.confirmed_at || b.created_at || new Date().toISOString();

            return {
              id: b.id,
              requirement_id: b.requirement_id,
              client_id: b.client_id,
              accepted_quote_id: b.accepted_quote_id,
              booking_status: b.booking_status,
              payment_status: b.payment_status || "Pending",
              confirmed_at: b.confirmed_at,
              created_at: bookingDate,
              updated_at: b.updated_at || bookingDate,
              booking_reference: formatBookingReference(b.id, b.confirmed_at || b.created_at, b.booking_code),
              client_company_name: client?.company_name || "Unlinked Client",
              client_code: client?.client_code || (b.client_id ? formatDisplayId(b.client_id, "CLI") : "—"),
              route_summary: routeSummary,
              trip_count: tripCount,
              total_trips: tripCount,
              completed_trips: completedTrips,
              origin: originFull || "Origin Address Not Specified",
              destination: destFull || "Destination Address Not Specified",
              origin_city: locs.pickup,
              destination_city: locs.delivery,
              assigned_vehicle_number: assignedVehicleNumber,
              assigned_driver_name: assignedDriverName,
            };
          });
        } else if (bErr) {
          console.warn("Tier 2 Supabase bookings error:", bErr.message);
        }
      } catch (e: any) {
        console.warn("Tier 2 Supabase bookings exception:", e?.message);
      }
    }

    if (!resolvedBookings || resolvedBookings.length === 0) {
      try {
        localStorage.removeItem('necl_cached_bookings');
      } catch {}
      resolvedBookings = [];
    }

    setBookings(resolvedBookings);
    if (resolvedBookings.length > 0) {
      try {
        localStorage.setItem('necl_cached_bookings', JSON.stringify(resolvedBookings));
      } catch {}
    }

    // Synchronize KPI counts consistently with resolved records only when viewing ALL statuses
    if (statusFilter === "ALL") {
      const totalCount = resolvedBookings.length;
      const confirmedCount = resolvedBookings.filter(b => b.booking_status === "CONFIRMED").length;
      const inProgressCount = resolvedBookings.filter(b => b.booking_status === "IN_PROGRESS").length;
      const completedCount = resolvedBookings.filter(b => b.booking_status === "COMPLETED").length;
      const cancelledCount = resolvedBookings.filter(b => b.booking_status === "CANCELLED").length;

      setDbKpis({
        total: totalCount,
        confirmed: confirmedCount,
        inProgress: inProgressCount,
        completed: completedCount,
        cancelled: cancelledCount
      });
    }

    setSelectedBookingId(resolvedBookings?.[0]?.id ?? null);
    setLoading(false);
  }, [statusFilter]);

  // Initial load and real-time subscription
  useEffect(() => {
    fetchRealStats();
    fetchRealBookings();

    const channel = supabase
      .channel('bookings_realtime_sync')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'bookings' },
        (payload) => {
          console.log('[Bookings Realtime] bookings change detected:', payload.eventType);
          fetchRealStats();
          fetchRealBookings();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'trips' },
        (payload) => {
          console.log('[Bookings Realtime] trips change detected:', payload.eventType);
          fetchRealStats();
          fetchRealBookings();
        }
      )
      .subscribe((status) => {
        console.log('[Bookings Realtime] Channel status:', status);
      });

    const pollInterval = setInterval(() => {
      fetchRealStats();
      fetchRealBookings();
    }, 10000);

    return () => {
      supabase.removeChannel(channel);
      clearInterval(pollInterval);
    };
  }, [fetchRealStats, fetchRealBookings]);

  // Sync URL param :id with detail drawer
  useEffect(() => {
    if (!routeBookingId) return;
    const found = bookings.find(b => b.id === routeBookingId);
    if (found) {
      openBookingDetail(found);
    } else {
      (async () => {
        try {
          const { data: bData } = await supabase.from("bookings").select("*").eq("id", routeBookingId).maybeSingle();
          if (bData) {
            let clientName = "Unknown Client";
            if (bData.client_id) {
              const { data: c } = await supabase.from("client_companies").select("company_name").eq("id", bData.client_id).maybeSingle();
              if (c) clientName = c.company_name;
            }
            const directBooking: Booking = {
              id: bData.id,
              requirement_id: bData.requirement_id,
              client_id: bData.client_id,
              booking_status: bData.booking_status,
              payment_status: bData.payment_status || "PAYMENT_PENDING",
              created_at: bData.confirmed_at || new Date().toISOString(),
              updated_at: bData.confirmed_at || new Date().toISOString(),
              booking_reference: formatBookingReference(bData.id, bData.confirmed_at, bData.booking_code),
              client_company_name: clientName
            };
            openBookingDetail(directBooking);
          }
        } catch (e) {
          console.error("Failed to load booking from route param:", e);
        }
      })();
    }
  }, [routeBookingId, bookings]);

  const handleCloseDetail = () => {
    setDetailBooking(null);
    if (routeBookingId) {
      navigate('/admin/bookings');
    }
  };

  // Filtered Bookings across Status, Client, Payment, and Search
  const filteredBookings = useMemo(() => {
    return bookings.filter(b => {
      // 1. Status Filter / Active Tab
      const effectiveStatus = statusFilter !== "ALL" ? statusFilter : activeTab;
      if (effectiveStatus !== "ALL" && b.booking_status !== effectiveStatus) {
        return false;
      }
      // 2. Client Filter
      if (clientFilter !== "ALL" && b.client_id !== clientFilter && b.client_company_name !== clientFilter) {
        return false;
      }
      // 3. Payment Filter
      if (paymentFilter !== "ALL") {
        const norm = (b.payment_status || "").toUpperCase();
        if (paymentFilter === "Paid" && (!norm.includes("PAID") || norm.includes("PARTIAL") || norm.includes("PENDING"))) return false;
        if (paymentFilter === "Partially Paid" && !norm.includes("PARTIAL")) return false;
        if (paymentFilter === "Pending" && !norm.includes("PENDING")) return false;
        if (paymentFilter === "Refunded" && !norm.includes("REFUND")) return false;
      }
      // 4. Date Range Filter
      if (dateRangeFilter && dateRangeFilter !== "ALL") {
        const created = new Date(b.created_at).getTime();
        const now = Date.now();
        if (dateRangeFilter === "TODAY") {
          const startOfDay = new Date();
          startOfDay.setHours(0, 0, 0, 0);
          if (created < startOfDay.getTime()) return false;
        } else if (dateRangeFilter === "WEEK") {
          if (created < now - 7 * 86400000) return false;
        } else if (dateRangeFilter === "MONTH") {
          if (created < now - 30 * 86400000) return false;
        }
      }
      // 5. Trip Type Filter (Single vs Multi-Trip)
      if (tripTypeFilter !== "ALL") {
        const trips = b.total_trips ?? b.trip_count ?? 1;
        if (tripTypeFilter === "SINGLE" && trips > 1) return false;
        if (tripTypeFilter === "MULTI" && trips <= 1) return false;
      }
      // 6. Search Query
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const match =
          b.booking_reference?.toLowerCase().includes(q) ||
          b.client_company_name?.toLowerCase().includes(q) ||
          b.route_summary?.toLowerCase().includes(q) ||
          b.assigned_vehicle_number?.toLowerCase().includes(q) ||
          b.assigned_driver_name?.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [bookings, activeTab, statusFilter, clientFilter, paymentFilter, dateRangeFilter, tripTypeFilter, searchQuery]);

  // List of unique clients for filter dropdown
  const uniqueClients = useMemo(() => {
    const map = new Map<string, string>();
    bookings.forEach(b => {
      if (b.client_company_name) {
        map.set(b.client_id || b.client_company_name, b.client_company_name);
      }
    });
    return Array.from(map.entries());
  }, [bookings]);

  // Pagination calculation
  const totalCount = filteredBookings.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / itemsPerPage));
  const paginatedBookings = useMemo(() => {
    const from = (page - 1) * itemsPerPage;
    const limit = (page === 1 && itemsPerPage === 10) ? 5 : itemsPerPage;
    return filteredBookings.slice(from, from + limit);
  }, [filteredBookings, page, itemsPerPage]);

  // Row selection
  const handleSelectAll = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.checked) {
      setSelectedRows(new Set(paginatedBookings.map(b => b.id)));
    } else {
      setSelectedRows(new Set());
    }
  };

  const handleSelectRow = (id: string) => {
    setSelectedRows(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Export CSV
  const handleExportCSV = () => {
    if (filteredBookings.length === 0) {
      setToastMessage("No booking records available to export.");
      setTimeout(() => setToastMessage(null), 2500);
      return;
    }

    const headers = ["Booking ID", "Client", "Route", "Trips", "Status", "Payment Status", "Created"];
    const rows = filteredBookings.map(b => [
      b.booking_reference,
      `"${b.client_company_name}"`,
      `"${b.route_summary}"`,
      b.trip_count?.toString() || "0",
      b.booking_status,
      b.payment_status,
      new Date(b.created_at).toLocaleDateString()
    ]);

    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map(e => e.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `NECL_Bookings_Export_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    setToastMessage("Exported bookings to CSV successfully.");
    setTimeout(() => setToastMessage(null), 3000);
  };

  // Open booking details drawer and fetch connected trips
  const openBookingDetail = async (booking: Booking) => {
    setDetailBooking(booking);
    setLoadingTrips(true);
    setShowAssignTrip(false);
    fetchBookingDocs(booking.id);
    try {
      await ensureAdminSession();
      const { data: tripData } = await supabase
        .from("trips")
        .select(`
          id,
          booking_id,
          vendor_id,
          vehicle_id,
          driver_id,
          vendor_rate,
          trip_status,
          started_at,
          completed_at,
          created_at
        `)
        .eq("booking_id", booking.id);

      // Fetch metadata for vehicles, drivers, vendors
      if (tripData && tripData.length > 0) {
        const vIds = tripData.map(t => t.vehicle_id).filter(Boolean);
        const dIds = tripData.map(t => t.driver_id).filter(Boolean);
        const vnIds = tripData.map(t => t.vendor_id).filter(Boolean);

        const [vehRes, drvRes, venRes] = await Promise.all([
          vIds.length > 0
            ? supabase.from("vehicles").select("id, registration_number, vehicle_type, body_type, rated_capacity_mt, verification_status").in("id", vIds)
            : { data: [] },
          dIds.length > 0
            ? supabase.from("drivers").select("id, full_name, mobile, licence_number, licence_expiry_date, verification_status").in("id", dIds)
            : { data: [] },
          vnIds.length > 0
            ? supabase.from("vendor_companies").select("id, vendor_name, phone").in("id", vnIds)
            : { data: [] },
        ]);

        const vMap = new Map((vehRes.data || []).map((v: any) => [v.id, v]));
        const dMap = new Map((drvRes.data || []).map((d: any) => [d.id, d]));
        const vnMap = new Map((venRes.data || []).map((vn: any) => [vn.id, vn]));

        const enriched = tripData.map(t => ({
          ...t,
          vehicle: vMap.get(t.vehicle_id),
          driver: dMap.get(t.driver_id),
          vendor: vnMap.get(t.vendor_id),
        }));
        setDetailTrips(enriched);
      } else {
        setDetailTrips([]);
      }

      // Fetch accepted quotation, selected vendor, and assignment verification audit trail
      try {
        let vendorId: string | undefined;
        let vendorName: string | undefined;
        let vendorPhone: string | undefined;
        let quoteCode: string | undefined;
        let acceptedPrice: number | undefined;

        const { data: bFull } = await supabase
          .from("bookings")
          .select("id, accepted_quote_id, grand_total")
          .eq("id", booking.id)
          .maybeSingle();

        if (bFull?.grand_total) acceptedPrice = Number(bFull.grand_total);
        const quoteId = bFull?.accepted_quote_id || booking.accepted_quote_id;

        if (quoteId) {
          const { data: cq } = await supabase
            .from("client_quotes")
            .select("id, quote_code, total_client_amount, vendor_quotation_id")
            .eq("id", quoteId)
            .maybeSingle();
          if (cq) {
            quoteCode = cq.quote_code || formatDisplayId("QT", cq.id, booking.created_at);
            if (!acceptedPrice && cq.total_client_amount) acceptedPrice = Number(cq.total_client_amount);
            if (cq.vendor_quotation_id) {
              const { data: vq } = await supabase
                .from("vendor_quotations")
                .select("vendor_request_id, vendor_requests(vendor_id, vendor_companies(id, vendor_name, phone))")
                .eq("id", cq.vendor_quotation_id)
                .maybeSingle();
              const vComp = (vq as any)?.vendor_requests?.vendor_companies;
              if (vComp) {
                vendorId = vComp.id;
                vendorName = vComp.vendor_name;
                vendorPhone = vComp.phone;
              }
            }
          }
        }

        const { data: logs } = await supabase
          .from("auth_audit_log")
          .select("event_type, details, created_at")
          .eq("details->>bookingId", booking.id)
          .order("created_at", { ascending: true });

        let assignmentRequested = false;
        const tripVerificationMap: Record<string, { status: "PENDING" | "APPROVED" | "REJECTED"; reason?: string }> = {};

        (logs || []).forEach((l: any) => {
          if (l.event_type === "ADMIN_VENDOR_ASSIGNMENT_REQUESTED") {
            assignmentRequested = true;
          } else if (l.event_type === "VENDOR_FLEET_ASSIGNMENT_SUBMITTED" && l.details?.tripId) {
            tripVerificationMap[l.details.tripId] = { status: "PENDING" };
          } else if (l.event_type === "ADMIN_TRIP_ASSIGNMENT_APPROVED" && l.details?.tripId) {
            tripVerificationMap[l.details.tripId] = { status: "APPROVED" };
          } else if (l.event_type === "ADMIN_TRIP_ASSIGNMENT_REJECTED" && l.details?.tripId) {
            tripVerificationMap[l.details.tripId] = { status: "REJECTED", reason: l.details?.reason };
          }
        });

        setDetailQuoteMeta({
          vendorId,
          vendorName,
          vendorPhone,
          quoteCode,
          acceptedPrice,
          assignmentRequested,
          tripVerificationMap,
        });
        if (vendorId) setSelectedVendorId(vendorId);
      } catch (metaErr) {
        console.warn("Booking quote/verification meta notice:", metaErr);
      }

      // Pre-fetch vendors, vehicles (via vendor_vehicle_links), and drivers for trip assignment
      const [allVen, allVehLinks, allDrv] = await Promise.all([
        supabase.from("vendor_companies").select("id, vendor_name").eq("status", "APPROVED"),
        supabase.from("vendor_vehicle_links").select("vendor_id, vehicles(id, registration_number, vehicle_type, verification_status, eligible_for_operations)"),
        supabase.from("drivers").select("id, primary_vendor_id, full_name, mobile, licence_number, licence_expiry_date, verification_status, is_active").eq("verification_status", "APPROVED").eq("is_active", true),
      ]);

      const mappedVehicles = (allVehLinks.data || [])
        .map((l: any) => l.vehicles ? { ...l.vehicles, vendor_id: l.vendor_id } : null)
        .filter((v: any) => v && v.verification_status === "APPROVED" && v.eligible_for_operations);

      setAssignVendors(allVen.data || []);
      setAssignVehicles(mappedVehicles);
      setAssignDrivers(allDrv.data || []);
    } catch (err: any) {
      console.error("Error loading booking details:", err);
    } finally {
      setLoadingTrips(false);
    }
  };

  // Fetch real categorized booking documents
  const fetchBookingDocs = async (bookingId: string) => {
    setLoadingDocs(true);
    try {
      const data = await documentWorkflowService.getCategorizedBookingDocuments(bookingId);
      setCategorizedDocs(data);
    } catch (err: any) {
      console.error("Failed to load booking documents:", err);
    } finally {
      setLoadingDocs(false);
    }
  };

  // Admin Approve / Verify document
  const handleVerifyDocument = async (docId: string) => {
    if (!detailBooking) return;
    setActionInProgress(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      const adminId = user?.id || "admin-system";
      const res = await documentWorkflowService.adminVerifyDocument(docId, adminId);
      if (res.success) {
        setToastMessage(res.message);
        if (previewDoc?.id === docId) {
          setPreviewDoc(null);
        }
        await fetchBookingDocs(detailBooking.id);
      } else {
        setToastMessage(`Error: ${res.message}`);
      }
    } catch (err: any) {
      setToastMessage(`Verification failed: ${err.message}`);
    } finally {
      setActionInProgress(false);
      setTimeout(() => setToastMessage(null), 3000);
    }
  };

  // Admin Reject document with reason
  const handleRejectDocument = async () => {
    if (!detailBooking || !rejectionTargetDoc || !rejectionReasonText.trim()) return;
    setActionInProgress(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      const adminId = user?.id || "admin-system";
      const res = await documentWorkflowService.adminRejectDocument(
        rejectionTargetDoc.id,
        adminId,
        rejectionReasonText.trim()
      );
      if (res.success) {
        setToastMessage(res.message);
        setRejectionTargetDoc(null);
        setRejectionReasonText("");
        if (previewDoc?.id === rejectionTargetDoc.id) {
          setPreviewDoc(null);
        }
        await fetchBookingDocs(detailBooking.id);
      } else {
        setToastMessage(`Error: ${res.message}`);
      }
    } catch (err: any) {
      setToastMessage(`Rejection failed: ${err.message}`);
    } finally {
      setActionInProgress(false);
      setTimeout(() => setToastMessage(null), 3000);
    }
  };

  // Admin Resolve Weighbill Discrepancy
  const handleResolveDiscrepancy = async () => {
    if (!detailBooking) return;
    setActionInProgress(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      const adminId = user?.id || "admin-system";
      const adminName = user?.email || "NECL Operations Desk";

      const weightNum = resolvedWeightInput ? parseFloat(resolvedWeightInput) : undefined;

      const res = await documentWorkflowService.adminResolveDiscrepancy({
        bookingId: detailBooking.id,
        adminId,
        adminName,
        action: discrepancyAction,
        resolvedWeightMt: weightNum,
        reason: discrepancyNotes.trim() || `Administrative decision via ${discrepancyAction}`,
      });

      if (res.success) {
        setToastMessage(res.message);
        setShowDiscrepancyModal(false);
        setDiscrepancyNotes("");
        setResolvedWeightInput("");
        await fetchBookingDocs(detailBooking.id);
      } else {
        setToastMessage(`Resolution error: ${res.message}`);
      }
    } catch (err: any) {
      setToastMessage(`Failed to resolve discrepancy: ${err.message}`);
    } finally {
      setActionInProgress(false);
      setTimeout(() => setToastMessage(null), 3000);
    }
  };

  // Update booking status in database
  const handleUpdateBookingStatus = async (bookingId: string, newStatus: Booking["booking_status"]) => {
    setUpdatingStatus(true);
    try {
      const { error: updErr } = await supabase
        .from("bookings")
        .update({ booking_status: newStatus })
        .eq("id", bookingId);

      if (updErr) throw updErr;

      setToastMessage(`Booking status updated to ${newStatus}`);
      setTimeout(() => setToastMessage(null), 3000);
      if (detailBooking && detailBooking.id === bookingId) {
        setDetailBooking({ ...detailBooking, booking_status: newStatus });
      }
      fetchRealStats();
      fetchRealBookings();
    } catch (err: any) {
      console.error("Failed to update status:", err);
      setToastMessage(`Update failed: ${err.message}`);
      setTimeout(() => setToastMessage(null), 3000);
    } finally {
      setUpdatingStatus(false);
    }
  };

  // Update payment status in database
  const handleUpdatePaymentStatus = async (bookingId: string, newPaymentStatus: string) => {
    setUpdatingStatus(true);
    try {
      const { error: updErr } = await supabase
        .from("bookings")
        .update({ payment_status: newPaymentStatus })
        .eq("id", bookingId);

      if (updErr) throw updErr;

      setToastMessage(`Payment status updated to ${newPaymentStatus}`);
      setTimeout(() => setToastMessage(null), 3000);
      if (detailBooking && detailBooking.id === bookingId) {
        setDetailBooking({ ...detailBooking, payment_status: newPaymentStatus });
      }
      fetchRealStats();
      fetchRealBookings();
    } catch (err: any) {
      console.error("Failed to update payment status:", err);
      setToastMessage(`Update failed: ${err.message}`);
      setTimeout(() => setToastMessage(null), 3000);
    } finally {
      setUpdatingStatus(false);
    }
  };

  // Assign vehicle and driver to trip
  const handleAssignTrip = async () => {
    if (!detailBooking || !selectedVendorId || !selectedVehicleId || !selectedDriverId) {
      setToastMessage("Please select vendor, vehicle, and driver");
      setTimeout(() => setToastMessage(null), 3000);
      return;
    }

    // Compliance Guard: Verify vehicle eligibility
    const chosenVehicle = assignVehicles.find(v => v.id === selectedVehicleId);
    if (chosenVehicle && (chosenVehicle.verification_status !== 'APPROVED' || !chosenVehicle.eligible_for_operations)) {
      setToastMessage(`Compliance Warning: Vehicle ${chosenVehicle.registration_number} is pending document verification. Assignment blocked.`);
      setTimeout(() => setToastMessage(null), 4000);
      return;
    }

    // ISS-016: Verify driver license compliance & verification status
    const chosenDriver = assignDrivers.find(d => d.id === selectedDriverId);
    if (chosenDriver && (chosenDriver.verification_status !== 'APPROVED' || !chosenDriver.is_active)) {
      setToastMessage(`Compliance Warning: Driver ${chosenDriver.full_name || ''} is unverified or inactive. Assignment blocked.`);
      setTimeout(() => setToastMessage(null), 4000);
      return;
    }

    if (chosenDriver?.licence_expiry_date) {
      const expiry = new Date(chosenDriver.licence_expiry_date);
      if (expiry < new Date()) {
        setToastMessage(`Compliance Warning: Driver ${chosenDriver.full_name || ''} has an expired license (${chosenDriver.licence_expiry_date}). Assignment blocked.`);
        setTimeout(() => setToastMessage(null), 4000);
        return;
      }
    }

    setUpdatingStatus(true);
    try {
      await ensureAdminSession();
      const rateNum = parseFloat(tripRate) || 0;
      const { data: insertedTrip, error: insErr } = await supabase
        .from("trips")
        .insert({
          booking_id: detailBooking.id,
          vendor_id: selectedVendorId,
          vehicle_id: selectedVehicleId,
          driver_id: selectedDriverId,
          vendor_rate: rateNum,
          trip_status: "LORRY_ASSIGNED",
          created_at: new Date().toISOString(),
        })
        .select("id")
        .single();

      if (insErr) throw insErr;

      if (selectedDriverId && selectedVehicleId) {
        try {
          await supabase.from("vehicles").update({ assigned_driver_id: selectedDriverId }).eq("id", selectedVehicleId);
        } catch {}
      }

      if (insertedTrip?.id) {
        await supabase.from("auth_audit_log").insert([{
          user_id: detailBooking.client_id,
          user_type: "ADMIN",
          event_type: "ADMIN_TRIP_ASSIGNMENT_APPROVED",
          details: {
            bookingId: detailBooking.id,
            tripId: insertedTrip.id,
            vendorId: selectedVendorId,
            vehicleId: selectedVehicleId,
            driverId: selectedDriverId,
          },
        }]);

        apiFetch("/notifications/send-push", {
          method: "POST",
          body: JSON.stringify({
            userId: detailBooking.client_id,
            role: "CLIENT",
            title: "Verified Vehicle & Driver Assigned",
            body: `Vehicle ${chosenVehicle?.registration_number || ""} & Driver ${chosenDriver?.full_name || ""} (${chosenDriver?.mobile || ""}) approved for Booking ${detailBooking.booking_reference}.`,
            notificationType: "CLIENT_DRIVER_ASSIGNED",
            category: "shipment",
            entityType: "BOOKING",
            entityId: detailBooking.id,
            deepLink: "BOOKING_DETAILS",
          }),
        }).catch(() => {});

        apiFetch("/notifications/send-push", {
          method: "POST",
          body: JSON.stringify({
            userId: selectedDriverId,
            role: "DRIVER",
            title: "New Trip Assigned",
            body: `You are assigned to Booking ${detailBooking.booking_reference} (${detailBooking.origin} → ${detailBooking.destination}).`,
            notificationType: "DRIVER_NEW_TRIP_ASSIGNMENT",
            category: "shipment",
            entityType: "TRIP",
            entityId: insertedTrip.id,
            deepLink: "DRIVER_TRIP_DETAILS",
          }),
        }).catch(() => {});
      }

      setToastMessage("Vehicle & Driver assigned, verified, and shared with Client!");
      setTimeout(() => setToastMessage(null), 3000);
      setShowAssignTrip(false);
      setSelectedVendorId("");
      setSelectedVehicleId("");
      setSelectedDriverId("");
      setTripRate("");
      openBookingDetail(detailBooking);
      fetchRealBookings();
    } catch (err: any) {
      console.error("Trip assignment failed:", err);
      setToastMessage(`Assignment failed: ${err.message}`);
      setTimeout(() => setToastMessage(null), 3000);
    } finally {
      setUpdatingStatus(false);
    }
  };

  // Admin initiates transport & sends fleet/driver assignment request to selected Vendor
  const handleSendAssignmentRequestToVendor = async () => {
    if (!detailBooking) return;
    const targetVendorId = detailQuoteMeta.vendorId || selectedVendorId;
    if (!targetVendorId) {
      setToastMessage("No selected vendor found for this booking. Use Assign Trip to Fleet to select a vendor.");
      setTimeout(() => setToastMessage(null), 3500);
      return;
    }

    setUpdatingStatus(true);
    try {
      await ensureAdminSession();
      if (detailBooking.booking_status === "CLIENT_ACCEPTED") {
        await supabase
          .from("bookings")
          .update({ booking_status: "CONFIRMED" })
          .eq("id", detailBooking.id);
      }

      await supabase.from("auth_audit_log").insert([{
        user_id: targetVendorId,
        user_type: "ADMIN",
        event_type: "ADMIN_VENDOR_ASSIGNMENT_REQUESTED",
        details: {
          bookingId: detailBooking.id,
          bookingCode: detailBooking.booking_reference,
          vendorId: targetVendorId,
        },
      }]);

      await apiFetch("/notifications/send-push", {
        method: "POST",
        body: JSON.stringify({
          userId: targetVendorId,
          role: "VENDOR",
          title: "Assign Vehicle & Driver Required",
          body: `Booking ${detailBooking.booking_reference} (${detailBooking.origin} → ${detailBooking.destination}) is ready. Please submit vehicle and driver details.`,
          notificationType: "VENDOR_VEHICLE_DETAILS_REQUIRED",
          category: "booking",
          entityType: "BOOKING",
          entityId: detailBooking.id,
          deepLink: "VENDOR_BOOKING_DETAILS",
        }),
      }).catch(() => {});

      setToastMessage(`Assignment request sent to ${detailQuoteMeta.vendorName || "Vendor"}.`);
      setTimeout(() => setToastMessage(null), 3500);
      openBookingDetail(detailBooking);
      fetchRealBookings();
    } catch (err: any) {
      setToastMessage(`Failed to send assignment request: ${err.message}`);
      setTimeout(() => setToastMessage(null), 3500);
    } finally {
      setUpdatingStatus(false);
    }
  };

  // Admin verifies & approves Vendor-submitted Vehicle & Driver assignment and shares with Client
  const handleApproveTripAssignment = async (trip: any) => {
    if (!detailBooking || !trip?.id) return;
    setUpdatingStatus(true);
    try {
      await ensureAdminSession();
      await supabase
        .from("bookings")
        .update({ booking_status: "CONFIRMED" })
        .eq("id", detailBooking.id);

      if (trip.driver_id && trip.vehicle_id) {
        try {
          await supabase.from("vehicles").update({ assigned_driver_id: trip.driver_id }).eq("id", trip.vehicle_id);
        } catch {}
      }

      await supabase.from("auth_audit_log").insert([{
        user_id: detailBooking.client_id,
        user_type: "ADMIN",
        event_type: "ADMIN_TRIP_ASSIGNMENT_APPROVED",
        details: {
          bookingId: detailBooking.id,
          tripId: trip.id,
          vendorId: trip.vendor_id,
          vehicleId: trip.vehicle_id,
          driverId: trip.driver_id,
          driverName: trip.driver?.full_name,
          driverMobile: trip.driver?.mobile,
          vehicleNumber: trip.vehicle?.registration_number,
        },
      }]);

      // Notify Client with verified Driver & Vehicle details
      apiFetch("/notifications/send-push", {
        method: "POST",
        body: JSON.stringify({
          userId: detailBooking.client_id,
          role: "CLIENT",
          title: "Verified Driver & Vehicle Assigned",
          body: `Vehicle ${trip.vehicle?.registration_number || ""} • Driver: ${trip.driver?.full_name || ""} (${trip.driver?.mobile || ""}) verified for Booking ${detailBooking.booking_reference}.`,
          notificationType: "CLIENT_DRIVER_ASSIGNED",
          category: "shipment",
          entityType: "BOOKING",
          entityId: detailBooking.id,
          deepLink: "BOOKING_DETAILS",
        }),
      }).catch(() => {});

      // Notify Driver of confirmed trip assignment
      if (trip.driver_id) {
        apiFetch("/notifications/send-push", {
          method: "POST",
          body: JSON.stringify({
            userId: trip.driver_id,
            role: "DRIVER",
            title: "Trip Assignment Approved",
            body: `Trip for Booking ${detailBooking.booking_reference} (${detailBooking.origin} → ${detailBooking.destination}) is approved.`,
            notificationType: "DRIVER_NEW_TRIP_ASSIGNMENT",
            category: "shipment",
            entityType: "TRIP",
            entityId: trip.id,
            deepLink: "DRIVER_TRIP_DETAILS",
          }),
        }).catch(() => {});
      }

      setToastMessage("Assignment approved & verified driver details shared with Client!");
      setTimeout(() => setToastMessage(null), 3500);
      openBookingDetail(detailBooking);
      fetchRealBookings();
    } catch (err: any) {
      setToastMessage(`Approval failed: ${err.message}`);
      setTimeout(() => setToastMessage(null), 3500);
    } finally {
      setUpdatingStatus(false);
    }
  };

  // Admin rejects Vendor-submitted Vehicle & Driver assignment with reason
  const handleRejectTripAssignment = async (trip: any) => {
    if (!detailBooking || !trip?.id) return;
    const reason = window.prompt("Enter rejection reason to send back to Vendor for correction:");
    if (!reason || !reason.trim()) return;

    setUpdatingStatus(true);
    try {
      await ensureAdminSession();
      await supabase.from("auth_audit_log").insert([{
        user_id: trip.vendor_id || detailBooking.id,
        user_type: "ADMIN",
        event_type: "ADMIN_TRIP_ASSIGNMENT_REJECTED",
        details: {
          bookingId: detailBooking.id,
          tripId: trip.id,
          vendorId: trip.vendor_id,
          reason: reason.trim(),
        },
      }]);

      if (trip.vendor_id) {
        apiFetch("/notifications/send-push", {
          method: "POST",
          body: JSON.stringify({
            userId: trip.vendor_id,
            role: "VENDOR",
            title: "Vehicle/Driver Assignment Rejected",
            body: `Booking ${detailBooking.booking_reference}: ${reason.trim()}. Please assign a compliant vehicle and driver.`,
            notificationType: "VENDOR_VEHICLE_DRIVER_DETAILS_REJECTED",
            category: "booking",
            entityType: "BOOKING",
            entityId: detailBooking.id,
            deepLink: "VENDOR_BOOKING_DETAILS",
          }),
        }).catch(() => {});
      }

      setToastMessage("Assignment rejected and sent back to Vendor.");
      setTimeout(() => setToastMessage(null), 3500);
      openBookingDetail(detailBooking);
    } catch (err: any) {
      setToastMessage(`Rejection failed: ${err.message}`);
      setTimeout(() => setToastMessage(null), 3500);
    } finally {
      setUpdatingStatus(false);
    }
  };

  return (
    <div className="bookings-wrapper">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="toast-success">
          <CheckCircle size={16} />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Database Error Banner */}
      {error && (
        <div className="alert-error-bar" style={{ background: "var(--brand-soft)", border: "1px solid #FCA5A5", color: "#F45325" }}>
          <AlertCircle size={16} />
          <span>{error}</span>
          <button onClick={() => setError(null)} style={{ marginLeft: "auto", background: "none", border: "none", cursor: "pointer", color: "#F45325" }}>
            <X size={14} />
          </button>
        </div>
      )}

      {/* 1. Compact Page Header */}
      <div className="directory-hero-banner" style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '16px 22px', marginBottom: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', flexWrap: 'wrap', gap: 16 }}>
          <div className="directory-hero-info">
            {/* Breadcrumb matching Operations > Bookings */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: '#94A3B8', marginBottom: 6, fontWeight: 500 }}>
              <span className="hover:text-slate-700 cursor-pointer" onClick={() => navigate('/admin')}>Operations</span>
              <span>›</span>
              <span style={{ color: '#0F172A', fontWeight: 600 }}>Bookings</span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <div
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 12,
                  background: '#FFF7ED',
                  border: '1px solid #FED7AA',
                  color: '#F05A22',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <Calendar size={22} />
              </div>
              <div>
                <h1 className="directory-hero-title">Bookings & Multi-Trip Operations</h1>
                <p className="directory-hero-desc">
                  Manage confirmed bookings, assign vehicles and drivers to trips, and track multi-trip operations.
                </p>
              </div>
            </div>
          </div>

          {/* Right Action Buttons: Clear Primary CTA + Secondary Actions + More Menu */}
          <div className="directory-hero-actions" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            {/* + Create Booking Primary Orange CTA */}
            <button
              className="directory-btn-orange"
              onClick={() => {
                setShowCreateWizard(true);
                setCreateWizardStep(1);
              }}
              id="btn-create-booking"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                height: 40,
                padding: '0 20px',
                background: '#F05A22',
                border: '1px solid #F05A22',
                borderRadius: 8,
                color: '#FFFFFF',
                fontWeight: 700,
                fontSize: 13.5,
                cursor: 'pointer',
                boxShadow: '0 2px 8px rgba(240, 90, 34, 0.25)'
              }}
            >
              <Plus size={16} strokeWidth={2.5} />
              <span>Create Booking</span>
            </button>

            <button
              className="directory-btn-outline"
              style={{ display: 'flex', alignItems: 'center', gap: 6, height: 40, padding: '0 14px', borderRadius: 8, fontSize: 13, fontWeight: 600, background: '#FFFFFF', border: '1px solid #E2E8F0', color: '#334155', cursor: 'pointer' }}
              onClick={() => navigate('/requirements')}
              title="Open Fleet Sourcing & Dispatch"
            >
              <TruckIcon size={15} />
              <span>Fleet Sourcing</span>
            </button>

            <button
              className="directory-btn-outline"
              style={{ display: 'flex', alignItems: 'center', gap: 6, height: 40, padding: '0 14px', borderRadius: 8, fontSize: 13, fontWeight: 600, background: '#FFFFFF', border: '1px solid #E2E8F0', color: '#334155', cursor: 'pointer' }}
              onClick={handleExportCSV}
              id="btn-export-bookings-header"
            >
              <Download size={15} />
              <span>Export</span>
            </button>

            {/* Bulk Actions Dropdown */}
            <div style={{ position: 'relative' }}>
              <button
                className="directory-btn-outline"
                style={{ display: 'flex', alignItems: 'center', gap: 6, height: 40, padding: '0 14px', borderRadius: 8, fontSize: 13, fontWeight: 600, background: '#FFFFFF', border: '1px solid #E2E8F0', color: '#334155', cursor: 'pointer' }}
                onClick={() => {
                  setShowMoreHeaderMenu(false);
                  setShowBulkMenu(!showBulkMenu);
                }}
                id="btn-bulk-actions"
              >
                <Layers size={15} />
                <span>Bulk</span>
                <ChevronDown size={14} className="text-slate-400" />
              </button>

              {showBulkMenu && (
                <div
                  style={{
                    position: 'absolute',
                    top: '100%',
                    right: 0,
                    marginTop: 6,
                    background: '#FFFFFF',
                    borderRadius: 10,
                    border: '1px solid #E2E8F0',
                    boxShadow: '0 10px 25px rgba(0,0,0,0.1)',
                    zIndex: 50,
                    minWidth: 210,
                    padding: 6
                  }}
                  onClick={() => setShowBulkMenu(false)}
                >
                  <button
                    className="w-full text-left px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 rounded-md flex items-center gap-2"
                    onClick={() => {
                      if (selectedRows.size === 0) {
                        setToastMessage("Please select at least one booking row.");
                        setTimeout(() => setToastMessage(null), 3000);
                        return;
                      }
                      handleExportCSV();
                    }}
                  >
                    <Download size={13} className="text-slate-400" />
                    <span>Export Selected ({selectedRows.size})</span>
                  </button>
                  <button
                    className="w-full text-left px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 rounded-md flex items-center gap-2"
                    onClick={() => {
                      setToastMessage("Selected bookings assigned to active operations queue.");
                      setTimeout(() => setToastMessage(null), 3000);
                    }}
                  >
                    <CheckSquare size={13} className="text-blue-500" />
                    <span>Assign to Operations Queue</span>
                  </button>
                  <button
                    className="w-full text-left px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 rounded-md flex items-center gap-2"
                    onClick={() => {
                      setToastMessage("Metadata refreshed for selected bookings.");
                      setTimeout(() => setToastMessage(null), 3000);
                    }}
                  >
                    <RefreshCw size={13} className="text-emerald-500" />
                    <span>Refresh Selected Metadata</span>
                  </button>
                </div>
              )}
            </div>

            {/* More Dropdown (Contains Emergency Bypass) */}
            <div style={{ position: 'relative' }}>
              <button
                className="directory-btn-outline"
                style={{ display: 'flex', alignItems: 'center', gap: 6, height: 40, padding: '0 14px', borderRadius: 8, fontSize: 13, fontWeight: 600, background: '#FFFFFF', border: '1px solid #E2E8F0', color: '#334155', cursor: 'pointer' }}
                onClick={() => {
                  setShowBulkMenu(false);
                  setShowMoreHeaderMenu(!showMoreHeaderMenu);
                }}
              >
                <span>More</span>
                <ChevronDown size={14} className="text-slate-400" />
              </button>

              {showMoreHeaderMenu && (
                <div
                  style={{
                    position: 'absolute',
                    top: '100%',
                    right: 0,
                    marginTop: 6,
                    background: '#FFFFFF',
                    borderRadius: 10,
                    border: '1px solid #E2E8F0',
                    boxShadow: '0 10px 25px rgba(0,0,0,0.1)',
                    zIndex: 50,
                    minWidth: 215,
                    padding: 6
                  }}
                  onClick={() => setShowMoreHeaderMenu(false)}
                >
                  <button
                    id="btn-emergency-bypass"
                    className="w-full text-left px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-50 rounded-md flex items-center gap-2"
                    onClick={() => {
                      setEmergencyError(null);
                      setShowEmergencyModal(true);
                    }}
                    title="Administrative Emergency Direct Booking Bypass"
                  >
                    <Zap size={14} className="text-rose-600" />
                    <span>Emergency Bypass</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 2. 5 Dynamic KPI Cards (Matching Reference Image 2, calculated from DB) */}
      <div className="directory-kpi-grid-5">
        {/* Total Bookings */}
        <div
          className={`directory-kpi-card ${activeTab === "ALL" && statusFilter === "ALL" ? "active-kpi" : ""}`}
          style={activeTab === "ALL" && statusFilter === "ALL" ? { border: '2px solid #F05A22', boxShadow: '0 0 0 1px #F05A22' } : {}}
          onClick={() => {
            setActiveTab("ALL");
            setStatusFilter("ALL");
            setPage(1);
          }}
          title="Filter by All Bookings"
        >
          <div className="kpi-icon-squircle" style={{ background: '#FFF7ED', color: '#F05A22', border: '1px solid #FFEDD5' }}>
            <Package size={22} />
          </div>
          <div className="directory-kpi-content">
            <div className="directory-kpi-header">
              <span className="directory-kpi-title">Total Bookings</span>
            </div>
            <div className="directory-kpi-value">{loading ? "..." : dbKpis.total}</div>
            <div className="text-xs font-semibold text-slate-500 flex items-center gap-1" style={{ marginTop: 2 }}>
              <span>Live database records</span>
            </div>
          </div>
        </div>

        {/* Confirmed */}
        <div
          className={`directory-kpi-card ${activeTab === "CONFIRMED" || statusFilter === "CONFIRMED" ? "active-kpi" : ""}`}
          style={activeTab === "CONFIRMED" || statusFilter === "CONFIRMED" ? { border: '2px solid #059669', boxShadow: '0 0 0 1px #059669' } : {}}
          onClick={() => {
            setActiveTab("CONFIRMED");
            setStatusFilter("ALL");
            setPage(1);
          }}
          title="Filter by Confirmed"
        >
          <div className="kpi-icon-squircle green">
            <CheckCircle size={22} />
          </div>
          <div className="directory-kpi-content">
            <div className="directory-kpi-header">
              <span className="directory-kpi-title">Confirmed</span>
            </div>
            <div className="directory-kpi-value">{loading ? "..." : dbKpis.confirmed}</div>
            <div className="text-xs font-semibold text-emerald-700 flex items-center gap-1" style={{ marginTop: 2 }}>
              <span>Ready for dispatch</span>
            </div>
          </div>
        </div>

        {/* In Progress */}
        <div
          className={`directory-kpi-card ${activeTab === "IN_PROGRESS" || statusFilter === "IN_PROGRESS" ? "active-kpi" : ""}`}
          style={activeTab === "IN_PROGRESS" || statusFilter === "IN_PROGRESS" ? { border: '2px solid #D97706', boxShadow: '0 0 0 1px #D97706' } : {}}
          onClick={() => {
            setActiveTab("IN_PROGRESS");
            setStatusFilter("ALL");
            setPage(1);
          }}
          title="Filter by In Progress"
        >
          <div className="kpi-icon-squircle amber">
            <TruckIcon size={22} />
          </div>
          <div className="directory-kpi-content">
            <div className="directory-kpi-header">
              <span className="directory-kpi-title">In Progress</span>
            </div>
            <div className="directory-kpi-value">{loading ? "..." : dbKpis.inProgress}</div>
            <div className="text-xs font-semibold text-amber-700 flex items-center gap-1" style={{ marginTop: 2 }}>
              <span>Active corridor trips</span>
            </div>
          </div>
        </div>

        {/* Completed */}
        <div
          className={`directory-kpi-card ${activeTab === "COMPLETED" || statusFilter === "COMPLETED" ? "active-kpi" : ""}`}
          style={activeTab === "COMPLETED" || statusFilter === "COMPLETED" ? { border: '2px solid #7C3AED', boxShadow: '0 0 0 1px #7C3AED' } : {}}
          onClick={() => {
            setActiveTab("COMPLETED");
            setStatusFilter("ALL");
            setPage(1);
          }}
          title="Filter by Completed"
        >
          <div className="kpi-icon-squircle purple">
            <FileText size={22} />
          </div>
          <div className="directory-kpi-content">
            <div className="directory-kpi-header">
              <span className="directory-kpi-title">Completed</span>
            </div>
            <div className="directory-kpi-value">{loading ? "..." : dbKpis.completed}</div>
            <div className="text-xs font-semibold text-purple-700 flex items-center gap-1" style={{ marginTop: 2 }}>
              <span>Delivered &amp; settled</span>
            </div>
          </div>
        </div>

        {/* Cancelled */}
        <div
          className={`directory-kpi-card ${activeTab === "CANCELLED" || statusFilter === "CANCELLED" ? "active-kpi" : ""}`}
          style={activeTab === "CANCELLED" || statusFilter === "CANCELLED" ? { border: '2px solid #DC2626', boxShadow: '0 0 0 1px #DC2626' } : {}}
          onClick={() => {
            setActiveTab("CANCELLED");
            setStatusFilter("ALL");
            setPage(1);
          }}
          title="Filter by Cancelled"
        >
          <div className="kpi-icon-squircle red">
            <X size={22} />
          </div>
          <div className="directory-kpi-content">
            <div className="directory-kpi-header">
              <span className="directory-kpi-title">Cancelled</span>
            </div>
            <div className="directory-kpi-value">{loading ? "..." : dbKpis.cancelled}</div>
            <div className="text-xs font-semibold text-rose-700 flex items-center gap-1" style={{ marginTop: 2 }}>
              <span>Voided consignments</span>
            </div>
          </div>
        </div>
      </div>

      {/* 3. Search & Filters Toolbar (2-row responsive layout) */}
      <div className="directory-filter-card" style={{ marginBottom: 12, display: 'flex', flexDirection: 'column', gap: 10, padding: '14px 16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', width: '100%' }}>
          {/* Search */}
          <div className="directory-search-box" style={{ flex: '1 1 280px' }}>
            <Search size={16} className="text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  setPage(1);
                  fetchRealBookings();
                }
              }}
              placeholder="Search Booking ID, Client, Route, Vendor, Vehicle or Driver (Press Enter)..."
              className="directory-search-input"
            />
            {loading && <RefreshCw size={14} className="text-[#F05A22] animate-spin" />}
            {searchQuery && !loading && (
              <button
                onClick={() => {
                  setSearchQuery("");
                  setPage(1);
                }}
                className="text-slate-400 hover:text-slate-600"
              >
                <X size={14} />
              </button>
            )}
          </div>

          {/* Status Dropdown */}
          <div className="directory-select-box">
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as any);
                setPage(1);
              }}
              className="directory-select"
            >
              <option value="ALL">All Status</option>
              <option value="CONFIRMED">Confirmed</option>
              <option value="IN_PROGRESS">In Transit</option>
              <option value="COMPLETED">Completed</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
            <ChevronDown size={14} className="text-slate-400 pointer-events-none" />
          </div>

          {/* Client Filter */}
          <div className="directory-select-box">
            <Users size={14} className="text-slate-400" />
            <select
              value={clientFilter}
              onChange={(e) => {
                setClientFilter(e.target.value);
                setPage(1);
              }}
              className="directory-select"
            >
              <option value="ALL">All Clients</option>
              {uniqueClients.map(([cId, cName]) => (
                <option key={cId} value={cId}>
                  {cName}
                </option>
              ))}
            </select>
            <ChevronDown size={14} className="text-slate-400 pointer-events-none" />
          </div>

          {/* Date Range */}
          <div className="directory-select-box">
            <Calendar size={14} className="text-slate-400" />
            <select
              value={dateRangeFilter || "ALL"}
              onChange={(e) => {
                setDateRangeFilter(e.target.value);
                setPage(1);
              }}
              className="directory-select"
            >
              <option value="ALL">Date: All Time</option>
              <option value="TODAY">Today</option>
              <option value="WEEK">This Week</option>
              <option value="MONTH">This Month</option>
            </select>
            <ChevronDown size={14} className="text-slate-400 pointer-events-none" />
          </div>

          {/* More Filters Toggle */}
          <button
            type="button"
            onClick={() => setShowMoreFilters(!showMoreFilters)}
            className="directory-btn-outline"
            style={{ height: 40 }}
          >
            <Filter size={14} />
            <span>{showMoreFilters ? "Less Filters" : "More Filters"}</span>
          </button>

          {/* Refresh Button */}
          <button
            onClick={() => {
              fetchRealStats();
              fetchRealBookings();
              setToastMessage("Synchronized bookings from database.");
              setTimeout(() => setToastMessage(null), 2500);
            }}
            className="directory-btn-outline"
            title="Refresh from database"
          >
            <RefreshCw size={14} />
            <span>Refresh</span>
          </button>
        </div>

        {/* Second Row (Optional Filters: Payment Status, Trip Type, Reset) */}
        {(showMoreFilters || paymentFilter !== "ALL" || tripTypeFilter !== "ALL") && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', paddingTop: 10, borderTop: '1px solid #F1F5F9' }}>
            <div className="directory-select-box">
              <DollarSign size={14} className="text-slate-400" />
              <select
                value={paymentFilter}
                onChange={(e) => {
                  setPaymentFilter(e.target.value);
                  setPage(1);
                }}
                className="directory-select"
              >
                <option value="ALL">Payment Status</option>
                <option value="Paid">Paid</option>
                <option value="Partially Paid">Partially Paid</option>
                <option value="Pending">Pending</option>
                <option value="Refunded">Refunded</option>
              </select>
              <ChevronDown size={14} className="text-slate-400 pointer-events-none" />
            </div>

            <div className="directory-select-box">
              <Layers size={14} className="text-slate-400" />
              <select
                value={tripTypeFilter}
                onChange={(e) => {
                  setTripTypeFilter(e.target.value as any);
                  setPage(1);
                }}
                className="directory-select"
              >
                <option value="ALL">Trip Mode: All</option>
                <option value="SINGLE">Single Trip</option>
                <option value="MULTI">Multi-Trip</option>
              </select>
              <ChevronDown size={14} className="text-slate-400 pointer-events-none" />
            </div>

            <button
              onClick={() => {
                setSearchQuery("");
                setStatusFilter("ALL");
                setActiveTab("ALL");
                setClientFilter("ALL");
                setPaymentFilter("ALL");
                setDateRangeFilter("ALL");
                setTripTypeFilter("ALL");
                setPage(1);
              }}
              className="directory-btn-reset"
            >
              <RotateCcw size={14} />
              <span>Clear Filters</span>
            </button>
          </div>
        )}
      </div>

      {/* 3b. Active Filters Strip matching reference image */}
      {((dateRangeFilter && dateRangeFilter !== "ALL") || activeClientChip || clientFilter !== "ALL" || statusFilter !== "ALL" || paymentFilter !== "ALL" || searchQuery) && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16, paddingLeft: 4, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: '#334155' }}>Active Filters:</span>
          {dateRangeFilter && dateRangeFilter !== "ALL" && (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '4px 10px',
                borderRadius: 20,
                background: '#F1F5F9',
                border: '1px solid #E2E8F0',
                fontSize: 12,
                fontWeight: 600,
                color: '#334155'
              }}
            >
              <Calendar size={13} className="text-slate-500" />
              <span>Date: {dateRangeFilter}</span>
              <X
                size={12}
                className="cursor-pointer hover:text-rose-600"
                onClick={() => setDateRangeFilter("")}
              />
            </span>
          )}
          {(activeClientChip || clientFilter !== "ALL") && (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '4px 10px',
                borderRadius: 20,
                background: '#F1F5F9',
                border: '1px solid #E2E8F0',
                fontSize: 12,
                fontWeight: 600,
                color: '#334155'
              }}
            >
              <Users size={13} className="text-slate-500" />
              <span>Client: {clientFilter !== "ALL" ? (uniqueClients.find(([id]) => id === clientFilter)?.[1] || clientFilter) : activeClientChip}</span>
              <X
                size={12}
                className="cursor-pointer hover:text-rose-600"
                onClick={() => {
                  setActiveClientChip(null);
                  setClientFilter("ALL");
                }}
              />
            </span>
          )}
          {statusFilter !== "ALL" && (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '4px 10px',
                borderRadius: 20,
                background: '#F1F5F9',
                border: '1px solid #E2E8F0',
                fontSize: 12,
                fontWeight: 600,
                color: '#334155'
              }}
            >
              <span>Status: {statusFilter}</span>
              <X
                size={12}
                className="cursor-pointer hover:text-rose-600"
                onClick={() => setStatusFilter("ALL")}
              />
            </span>
          )}
          {paymentFilter !== "ALL" && (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '4px 10px',
                borderRadius: 20,
                background: '#F1F5F9',
                border: '1px solid #E2E8F0',
                fontSize: 12,
                fontWeight: 600,
                color: '#334155'
              }}
            >
              <span>Payment: {paymentFilter}</span>
              <X
                size={12}
                className="cursor-pointer hover:text-rose-600"
                onClick={() => setPaymentFilter("ALL")}
              />
            </span>
          )}
          {searchQuery && (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '4px 10px',
                borderRadius: 20,
                background: '#F1F5F9',
                border: '1px solid #E2E8F0',
                fontSize: 12,
                fontWeight: 600,
                color: '#334155'
              }}
            >
              <span>Search: "{searchQuery}"</span>
              <X
                size={12}
                className="cursor-pointer hover:text-rose-600"
                onClick={() => setSearchQuery("")}
              />
            </span>
          )}
          <button
            onClick={() => {
              setSearchQuery("");
              setStatusFilter("ALL");
              setActiveTab("ALL");
              setClientFilter("ALL");
              setPaymentFilter("ALL");
              setDateRangeFilter("");
              setActiveClientChip(null);
            }}
            style={{
              background: 'none',
              border: 'none',
              color: '#F05A22',
              fontSize: 13,
              fontWeight: 700,
              cursor: 'pointer',
              marginLeft: 4
            }}
          >
            Clear All
          </button>
        </div>
      )}

      {/* 4. Sub-bar with Status Tabs & Export */}
      <div className="directory-subbar">
        <div className="directory-tabs">
          <button
            className={`directory-tab-btn ${activeTab === "ALL" && statusFilter === "ALL" ? "active" : ""}`}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 7,
              ...(activeTab === "ALL" && statusFilter === "ALL" ? { background: '#F05A22', color: '#FFFFFF', borderColor: '#F05A22' } : {}),
            }}
            onClick={() => {
              setActiveTab("ALL");
              setStatusFilter("ALL");
              setPage(1);
            }}
          >
            <Package size={14} />
            <span>All ({dbKpis.total})</span>
          </button>
          <button
            className={`directory-tab-btn ${activeTab === "CONFIRMED" ? "active" : ""}`}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 7,
              ...(activeTab === "CONFIRMED" ? { background: '#F05A22', color: '#FFFFFF', borderColor: '#F05A22' } : {}),
            }}
            onClick={() => {
              setActiveTab("CONFIRMED");
              setStatusFilter("ALL");
              setPage(1);
            }}
          >
            <CheckCircle size={14} color={activeTab === "CONFIRMED" ? "#FFFFFF" : "#059669"} />
            <span>Confirmed ({dbKpis.confirmed})</span>
          </button>
          <button
            className={`directory-tab-btn ${activeTab === "IN_PROGRESS" ? "active" : ""}`}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 7,
              ...(activeTab === "IN_PROGRESS" ? { background: '#F05A22', color: '#FFFFFF', borderColor: '#F05A22' } : {}),
            }}
            onClick={() => {
              setActiveTab("IN_PROGRESS");
              setStatusFilter("ALL");
              setPage(1);
            }}
          >
            <TruckIcon size={14} color={activeTab === "IN_PROGRESS" ? "#FFFFFF" : "#D97706"} />
            <span>In Progress ({dbKpis.inProgress})</span>
          </button>
          <button
            className={`directory-tab-btn ${activeTab === "COMPLETED" ? "active" : ""}`}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 7,
              ...(activeTab === "COMPLETED" ? { background: '#F05A22', color: '#FFFFFF', borderColor: '#F05A22' } : {}),
            }}
            onClick={() => {
              setActiveTab("COMPLETED");
              setStatusFilter("ALL");
              setPage(1);
            }}
          >
            <FileText size={14} color={activeTab === "COMPLETED" ? "#FFFFFF" : "#7C3AED"} />
            <span>Completed ({dbKpis.completed})</span>
          </button>
          <button
            className={`directory-tab-btn ${activeTab === "CANCELLED" ? "active" : ""}`}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 7,
              ...(activeTab === "CANCELLED" ? { background: '#F05A22', color: '#FFFFFF', borderColor: '#F05A22' } : {}),
            }}
            onClick={() => {
              setActiveTab("CANCELLED");
              setStatusFilter("ALL");
              setPage(1);
            }}
          >
            <X size={14} color={activeTab === "CANCELLED" ? "#FFFFFF" : "#E11D48"} />
            <span>Cancelled ({dbKpis.cancelled})</span>
          </button>
        </div>

        <div className="directory-tab-actions">
          <button
            className="directory-btn-outline"
            onClick={() => setShowColumnsModal(true)}
            id="btn-columns-modal"
          >
            <ColumnsIcon size={14} />
            <span>Columns</span>
          </button>
        </div>
      </div>

      {/* 4b. Contextual Bulk Actions Bar */}
      {selectedRows.size > 0 && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 12,
            background: "#FFFFFF",
            border: "1.5px solid #E2E8F0",
            borderLeft: "5px solid #F05A22",
            borderRadius: 12,
            padding: "10px 18px",
            marginBottom: 14,
            boxShadow: "0 4px 14px rgba(15, 23, 42, 0.06)",
          }}
          role="region"
          aria-label="Bulk booking actions"
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span
              style={{
                background: "#FFF7ED",
                color: "#C2410C",
                border: "1.5px solid #FDBA74",
                borderRadius: 9999,
                padding: "3px 12px",
                fontSize: 12.5,
                fontWeight: 800,
              }}
            >
              {selectedRows.size} booking{selectedRows.size > 1 ? "s" : ""} selected
            </span>
            <span style={{ fontSize: 13, fontWeight: 700, color: "#0F172A" }}>
              Apply bulk operations to selected bookings:
            </span>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={handleExportCSV}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                background: "#FFFFFF",
                color: "#0F172A",
                border: "1.5px solid #CBD5E1",
                borderRadius: 8,
                padding: "7px 14px",
                fontSize: 12.5,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              <Download size={14} />
              <span>Export Selected</span>
            </button>
            <button
              type="button"
              onClick={() => setSelectedRows(new Set())}
              style={{
                background: "#F1F5F9",
                color: "#1E293B",
                border: "1.5px solid #CBD5E1",
                borderRadius: 8,
                padding: "7px 14px",
                fontSize: 12.5,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              Deselect All
            </button>
          </div>
        </div>
      )}

      {/* 5. Bookings Directory Table Card */}
      <div className="directory-table-card" style={{ overflowX: "auto" }}>
        {loading ? (
          <div className="p-16 text-center">
            <RefreshCw size={36} className="text-[#F05A22] animate-spin mx-auto mb-3" />
            <p className="text-slate-600 font-semibold">Loading real bookings from database...</p>
          </div>
        ) : paginatedBookings.length === 0 ? (
          <div style={{ padding: '64px 24px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>
            <div style={{ width: 68, height: 68, borderRadius: 18, background: '#FFF7ED', border: '1px solid #FED7AA', color: '#F05A22', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 16 }}>
              <Package size={32} />
            </div>
            <h3 style={{ fontSize: 18, fontWeight: 800, color: '#0F172A', marginBottom: 6 }}>
              {searchQuery || statusFilter !== "ALL" || clientFilter !== "ALL" || paymentFilter !== "ALL" || tripTypeFilter !== "ALL"
                ? "No Bookings Match Your Filters"
                : "No Bookings Yet"}
            </h3>
            <p style={{ fontSize: 13.5, color: '#64748B', maxWidth: 460, lineHeight: 1.55, marginBottom: 20 }}>
              {searchQuery || statusFilter !== "ALL" || clientFilter !== "ALL" || paymentFilter !== "ALL" || tripTypeFilter !== "ALL"
                ? "Try adjusting your search query or clearing active filters to view bookings."
                : "Accepted quotations automatically generate confirmed bookings. Create a booking directly or review accepted client quotations."}
            </p>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => {
                  setShowCreateWizard(true);
                  setCreateWizardStep(1);
                }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  height: 40,
                  padding: '0 20px',
                  background: '#F05A22',
                  border: 'none',
                  borderRadius: 8,
                  color: '#FFFFFF',
                  fontWeight: 700,
                  fontSize: 13.5,
                  cursor: 'pointer',
                  boxShadow: '0 2px 8px rgba(240, 90, 34, 0.25)',
                }}
              >
                <Plus size={16} strokeWidth={2.5} />
                <span>Create Booking</span>
              </button>
              <button
                type="button"
                onClick={() => navigate('/quotations')}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  height: 40,
                  padding: '0 16px',
                  background: '#FFFFFF',
                  border: '1px solid #CBD5E1',
                  borderRadius: 8,
                  color: '#334155',
                  fontWeight: 600,
                  fontSize: 13,
                  cursor: 'pointer',
                }}
              >
                <FileText size={15} />
                <span>View Accepted Quotations</span>
              </button>
              {(searchQuery || statusFilter !== "ALL" || clientFilter !== "ALL" || paymentFilter !== "ALL" || tripTypeFilter !== "ALL") && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setStatusFilter("ALL");
                    setActiveTab("ALL");
                    setClientFilter("ALL");
                    setPaymentFilter("ALL");
                    setDateRangeFilter("ALL");
                    setTripTypeFilter("ALL");
                    setPage(1);
                  }}
                  style={{
                    height: 40,
                    padding: '0 14px',
                    background: '#F1F5F9',
                    border: 'none',
                    borderRadius: 8,
                    color: '#334155',
                    fontWeight: 700,
                    fontSize: 13,
                    cursor: 'pointer',
                  }}
                >
                  Clear All Filters
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
          <div className="bookings-desktop-table-wrap" style={{ maxHeight: 'calc(100vh - 360px)', overflowY: 'auto' }}>
          <table className="bookings-table" style={{ minWidth: 1120 }}>
            <thead style={{ position: 'sticky', top: 0, zIndex: 4, backgroundColor: '#F8FAFC' }}>
              <tr>
                <th style={{ width: 38, paddingLeft: 12, paddingRight: 4 }} aria-label="Expand row" />
                <th style={{ width: 40, paddingLeft: 6 }}>
                  <input
                    type="checkbox"
                    className="row-checkbox"
                    checked={paginatedBookings.length > 0 && selectedRows.size === paginatedBookings.length}
                    onChange={handleSelectAll}
                  />
                </th>
                {visibleColumns.reference && (
                  <th style={{ minWidth: 225, whiteSpace: "nowrap" }}>
                    <div className="bk-th-inner">
                      <span>Booking Reference</span>
                    </div>
                  </th>
                )}
                {visibleColumns.client && (
                  <th style={{ minWidth: 235, whiteSpace: "nowrap" }}>
                    <div className="bk-th-stack">
                      <span>Client Company</span>
                      <span className="bk-th-sub">Client ID</span>
                    </div>
                  </th>
                )}
                {visibleColumns.route && (
                  <th style={{ minWidth: 330 }}>
                    <div className="bk-th-inner">
                      <span>
                        Route Summary <span className="bk-th-sub">(Pickup → Destination)</span>
                      </span>
                    </div>
                  </th>
                )}
                {visibleColumns.trips && (
                  <th style={{ minWidth: 96, whiteSpace: "nowrap", textAlign: "center" }}>
                    <div className="bk-th-inner">
                      <span>Total Trips</span>
                    </div>
                  </th>
                )}
                {visibleColumns.assignment && (
                  <th style={{ minWidth: 185, whiteSpace: "nowrap" }}>
                    <div className="bk-th-inner">
                      <span>Assigned Vehicle / Driver</span>
                    </div>
                  </th>
                )}
                {visibleColumns.status && (
                  <th style={{ minWidth: 132, whiteSpace: "nowrap" }}>
                    <div className="bk-th-inner">
                      <span>Booking Status</span>
                    </div>
                  </th>
                )}
                {visibleColumns.payment && (
                  <th style={{ minWidth: 128, whiteSpace: "nowrap" }}>
                    <div className="bk-th-inner">
                      <span>Payment Status</span>
                    </div>
                  </th>
                )}
                {visibleColumns.updated && (
                  <th style={{ minWidth: 125, whiteSpace: "nowrap" }}>
                    <div className="bk-th-inner">
                      <span>Last Updated</span>
                    </div>
                  </th>
                )}
                {visibleColumns.actions && (
                  <th
                    style={{
                      minWidth: 100,
                      textAlign: "right",
                      position: "sticky",
                      right: 0,
                      backgroundColor: "#F8FAFC",
                      zIndex: 5,
                      boxShadow: "-4px 0 10px rgba(15, 23, 42, 0.04)",
                      paddingRight: 16,
                      whiteSpace: "nowrap",
                    }}
                  >
                    Actions
                  </th>
                )}
              </tr>
            </thead>

            <tbody>
              {paginatedBookings.map((booking) => {
                const isSelected = selectedBookingId === booking.id;
                const isExpanded = expandedBookingIds.has(booking.id);
                const statusStyle = getStatusColor(booking.booking_status);
                const paymentStyle = getPaymentStatusColor(booking.payment_status);
                const isMenuOpen = actionMenuAnchor?.booking.id === booking.id;
                const completedTrips = booking.completed_trips ?? 0;
                const totalTrips = booking.total_trips || 1;
                const tripPercent = Math.min(100, Math.round((completedTrips / Math.max(1, totalTrips)) * 100));
                const visibleColCount =
                  2 +
                  (visibleColumns.reference ? 1 : 0) +
                  (visibleColumns.client ? 1 : 0) +
                  (visibleColumns.route ? 1 : 0) +
                  (visibleColumns.trips ? 1 : 0) +
                  (visibleColumns.assignment ? 1 : 0) +
                  (visibleColumns.status ? 1 : 0) +
                  (visibleColumns.payment ? 1 : 0) +
                  (visibleColumns.updated ? 1 : 0) +
                  (visibleColumns.actions ? 1 : 0);

                return (
                  <React.Fragment key={booking.id}>
                    <tr
                      className={`bk-main-row ${isSelected ? "is-selected" : ""} ${isExpanded ? "is-expanded" : ""}`}
                      onClick={() => {
                        setSelectedBookingId(booking.id);
                        openBookingDetail(booking);
                      }}
                      style={{ cursor: "pointer" }}
                    >
                      {/* Expand Chevron */}
                      <td onClick={(e) => e.stopPropagation()} style={{ paddingLeft: 12, paddingRight: 4 }}>
                        <button
                          type="button"
                          onClick={() => toggleExpandRow(booking.id)}
                          aria-label={isExpanded ? "Collapse booking details" : "Expand booking details"}
                          title={isExpanded ? "Collapse details" : "Expand details"}
                          className={`bk-expand-btn ${isExpanded ? "is-open" : ""}`}
                        >
                          <ChevronDown
                            size={15}
                            style={{
                              transform: isExpanded ? "rotate(180deg)" : "rotate(0deg)",
                              transition: "transform 180ms ease",
                            }}
                          />
                        </button>
                      </td>

                      {/* Checkbox */}
                      <td onClick={(e) => e.stopPropagation()} style={{ paddingLeft: 6 }}>
                        <input
                          type="checkbox"
                          className="row-checkbox"
                          checked={selectedRows.has(booking.id)}
                          onChange={() => handleSelectRow(booking.id)}
                        />
                      </td>

                      {/* Booking Reference (Single-line) */}
                      {visibleColumns.reference && (
                        <td style={{ whiteSpace: "nowrap" }}>
                          <div className="bk-ref-wrap">
                            <div className="bk-ref-row">
                              <span>{booking.booking_reference}</span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  navigator.clipboard?.writeText(booking.booking_reference || booking.id);
                                  setToastMessage(`Copied ${booking.booking_reference || booking.id} to clipboard!`);
                                  setTimeout(() => setToastMessage(null), 2500);
                                }}
                                className="bk-copy-btn"
                                title="Copy booking reference"
                              >
                                <Copy size={12} />
                              </button>
                            </div>
                            <div className="bk-date-row">
                              <Calendar size={11} color="#94A3B8" />
                              <span>{formatDateShort(booking.created_at)}</span>
                            </div>
                          </div>
                        </td>
                      )}

                      {/* Client Company (Single-line name + Client ID below) */}
                      {visibleColumns.client && (
                        <td style={{ whiteSpace: "nowrap" }}>
                          <div className="bk-client-cell">
                            <div className="bk-client-avatar">
                              {getClientAvatar(booking.client_company_name)}
                            </div>
                            <div className="bk-client-meta">
                              <span className="bk-client-name">
                                {booking.client_company_name}
                              </span>
                              <span className="bk-client-id">
                                Client ID: {booking.client_code || "—"}
                              </span>
                            </div>
                          </div>
                        </td>
                      )}

                      {/* Route Summary (Separate Pickup & Destination, Full Text) */}
                      {visibleColumns.route && (
                        <td style={{ minWidth: 330, maxWidth: 460, whiteSpace: "normal" }}>
                          <div className="bk-route-cell">
                            <div className="bk-route-line">
                              <MapPin size={14} color="#EA580C" style={{ flexShrink: 0, marginTop: 2 }} />
                              <div className="bk-route-text">
                                <span style={{ fontWeight: 700, color: "#EA580C" }}>Pickup: </span>
                                <span style={{ fontWeight: 500, color: "#1E293B" }}>
                                  {booking.origin || booking.origin_city || "Origin Not Specified"}
                                </span>
                              </div>
                            </div>

                            <div className="bk-route-line">
                              <MapPin size={14} color="#0284C7" style={{ flexShrink: 0, marginTop: 2 }} />
                              <div className="bk-route-text">
                                <span style={{ fontWeight: 700, color: "#0284C7" }}>Destination: </span>
                                <span style={{ fontWeight: 500, color: "#334155" }}>
                                  {booking.destination || booking.destination_city || "Destination Not Specified"}
                                </span>
                              </div>
                            </div>
                          </div>
                        </td>
                      )}

                      {/* Trips */}
                      {visibleColumns.trips && (
                        <td style={{ whiteSpace: "nowrap", textAlign: "center" }}>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setMultiTripBooking(booking);
                              setShowMultiTripModal(true);
                            }}
                            className="bk-trips-pill"
                            title={`${completedTrips} of ${totalTrips} trips completed — Click to view & manage trips`}
                          >
                            {completedTrips > 0 ? `${completedTrips}/${totalTrips}` : totalTrips}
                          </button>
                        </td>
                      )}

                      {/* Assigned Vehicle / Driver */}
                      {visibleColumns.assignment && (
                        <td style={{ whiteSpace: "nowrap" }}>
                          {booking.assigned_vehicle_number &&
                           booking.assigned_vehicle_number !== "Unassigned" &&
                           booking.assigned_vehicle_number !== "— Not Assigned" ? (
                            <div className="bk-vehicle-cell">
                              <div className="bk-vehicle-num">
                                <TruckIcon size={14} color="#475569" />
                                <span>{booking.assigned_vehicle_number}</span>
                              </div>
                              <div className="bk-driver-name">
                                <Users size={11} color="#94A3B8" />
                                <span>{booking.assigned_driver_name || "Assigned Driver"}</span>
                              </div>
                            </div>
                          ) : (
                            <span style={{ color: "#94A3B8", fontWeight: 500, fontSize: 12.5 }}>
                              — Not Assigned
                            </span>
                          )}
                        </td>
                      )}

                      {/* Booking Status */}
                      {visibleColumns.status && (
                        <td style={{ whiteSpace: "nowrap" }}>
                          <span
                            className="bk-pill"
                            style={{
                              background: booking.booking_status === "COMPLETED" ? "#F3E8FF" : statusStyle.bg,
                              color: booking.booking_status === "COMPLETED" ? "#7E22CE" : statusStyle.text,
                            }}
                          >
                            {booking.booking_status === "IN_PROGRESS" ? (
                              <TruckIcon size={12} />
                            ) : booking.booking_status === "CANCELLED" ? (
                              <X size={12} />
                            ) : (
                              <CheckCircle size={12} />
                            )}
                            <span>{statusStyle.label}</span>
                          </span>
                        </td>
                      )}

                      {/* Payment Status */}
                      {visibleColumns.payment && (
                        <td style={{ whiteSpace: "nowrap" }}>
                          <span
                            className="bk-pill"
                            style={{
                              background: paymentStyle.label === "Paid" ? "#DCFCE7" : paymentStyle.bg,
                              color: paymentStyle.label === "Paid" ? "#15803D" : paymentStyle.text,
                            }}
                          >
                            {paymentStyle.label === "Paid" ? (
                              <CheckCircle size={12} />
                            ) : (
                              <DollarSign size={12} />
                            )}
                            <span>{paymentStyle.label}</span>
                          </span>
                        </td>
                      )}

                      {/* Last Updated */}
                      {visibleColumns.updated && (
                        <td style={{ whiteSpace: "nowrap" }}>
                          <div style={{ color: "#0F172A", fontSize: 12.5, fontWeight: 600 }}>
                            {formatDateShort(booking.updated_at || booking.created_at)}
                          </div>
                          <div style={{ color: "#64748B", fontSize: 11, marginTop: 2 }}>
                            {new Date(booking.updated_at || booking.created_at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true }).toLowerCase()}
                          </div>
                        </td>
                      )}

                      {/* Actions */}
                      {visibleColumns.actions && (
                        <td
                          style={{
                            textAlign: "right",
                            position: "sticky",
                            right: 0,
                            backgroundColor: isSelected ? "#FFF7ED" : isExpanded ? "#F8FAFC" : "#FFFFFF",
                            zIndex: 4,
                            boxShadow: "-4px 0 10px rgba(15, 23, 42, 0.04)",
                            paddingRight: 16,
                            whiteSpace: "nowrap",
                          }}
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="bk-actions-wrap">
                            <button
                              type="button"
                              className="bk-icon-btn"
                              onClick={() => {
                                setSelectedBookingId(booking.id);
                                openBookingDetail(booking);
                              }}
                              title="View Booking"
                            >
                              <Eye size={14} />
                            </button>

                            <button
                              type="button"
                              className="bk-icon-btn"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (isMenuOpen) {
                                  setActionMenuAnchor(null);
                                  return;
                                }
                                const rect = e.currentTarget.getBoundingClientRect();
                                const spaceBelow = window.innerHeight - rect.bottom;
                                const isDropup = spaceBelow < 230;
                                setActionMenuAnchor({
                                  booking,
                                  top: isDropup ? rect.top - 6 : rect.bottom + 6,
                                  right: Math.max(12, window.innerWidth - rect.right),
                                  isDropup,
                                });
                              }}
                              title="Actions"
                            >
                              <MoreVertical size={15} />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>

                    {/* Expandable Inline Booking Details Drawer */}
                    {isExpanded && (
                      <tr style={{ background: "#F8FAFC" }} onClick={(e) => e.stopPropagation()}>
                        <td colSpan={visibleColCount} style={{ padding: "0 18px 16px 56px", borderBottom: "1px solid #E2E8F0" }}>
                          <div className="bk-expanded-drawer">
                            <div className="bk-expanded-grid">
                              <div>
                                <div style={{ fontSize: 10, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.05em", color: "#94A3B8" }}>
                                  Requirement ID
                                </div>
                                <div style={{ fontSize: 12, fontFamily: "monospace", fontWeight: 700, color: "#1E293B", marginTop: 4 }}>
                                  {booking.requirement_id ? formatDisplayId(booking.requirement_id, "REQ") : "—"}
                                </div>
                              </div>
                              <div>
                                <div style={{ fontSize: 10, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.05em", color: "#94A3B8" }}>
                                  Accepted Quote ID
                                </div>
                                <div style={{ fontSize: 12, fontFamily: "monospace", fontWeight: 700, color: "#1E293B", marginTop: 4 }}>
                                  {booking.accepted_quote_id ? formatDisplayId(booking.accepted_quote_id, "QUO") : "—"}
                                </div>
                              </div>
                              <div>
                                <div style={{ fontSize: 10, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.05em", color: "#94A3B8" }}>
                                  Confirmed At
                                </div>
                                <div style={{ fontSize: 12, fontWeight: 600, color: "#334155", marginTop: 4 }}>
                                  {formatDateShort(booking.confirmed_at || booking.created_at)}
                                </div>
                              </div>
                              <div>
                                <div style={{ fontSize: 10, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.05em", color: "#94A3B8", marginBottom: 6 }}>
                                  Trip Completion ({completedTrips}/{totalTrips})
                                </div>
                                <div style={{ width: "100%", height: 8, borderRadius: 999, background: "#F1F5F9", overflow: "hidden" }}>
                                  <div style={{ height: "100%", borderRadius: 999, background: "#F05A22", width: `${tripPercent}%`, transition: "width 250ms ease" }} />
                                </div>
                              </div>
                            </div>

                            <div className="bk-expanded-routes">
                              <div style={{ borderRadius: 8, background: "#FFF7ED", border: "1px solid #FFEDD5", padding: "8px 12px" }}>
                                <div style={{ fontSize: 10, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.05em", color: "#C2410C" }}>
                                  Full Pickup Address
                                </div>
                                <div style={{ fontSize: 12, fontWeight: 600, color: "#1E293B", marginTop: 2, lineHeight: 1.45 }}>
                                  {booking.origin || booking.origin_city || "Origin Not Specified"}
                                </div>
                              </div>
                              <div style={{ borderRadius: 8, background: "#F0F9FF", border: "1px solid #E0F2FE", padding: "8px 12px" }}>
                                <div style={{ fontSize: 10, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.05em", color: "#0369A1" }}>
                                  Full Destination Address
                                </div>
                                <div style={{ fontSize: 12, fontWeight: 600, color: "#1E293B", marginTop: 2, lineHeight: 1.45 }}>
                                  {booking.destination || booking.destination_city || "Destination Not Specified"}
                                </div>
                              </div>
                            </div>

                            <div className="bk-expanded-footer">
                              <div style={{ fontSize: 12, color: "#64748B" }}>
                                Vehicle: <strong style={{ fontFamily: "monospace", color: "#0F172A" }}>{booking.assigned_vehicle_number || "Unassigned"}</strong>
                                {" · "}
                                Driver: <strong style={{ color: "#334155" }}>{booking.assigned_driver_name || "Unassigned"}</strong>
                              </div>
                              <div className="bk-quick-actions">
                                <button type="button" onClick={() => openBookingDetail(booking)} className="bk-quick-btn">
                                  <Eye size={13} />
                                  <span>View Full Details</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setMultiTripBooking(booking);
                                    setShowMultiTripModal(true);
                                  }}
                                  className="bk-quick-btn"
                                  style={{ background: "#FAF5FF", borderColor: "#E9D5FF", color: "#7E22CE" }}
                                >
                                  <Navigation size={13} />
                                  <span>Manage Trips</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    openBookingDetail(booking);
                                    setShowAssignTrip(true);
                                  }}
                                  className="bk-quick-btn"
                                  style={{ background: "#EFF6FF", borderColor: "#BFDBFE", color: "#1D4ED8" }}
                                >
                                  <TruckIcon size={13} />
                                  <span>Assign Vehicle &amp; Driver</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    openBookingDetail(booking);
                                    setActiveDocTab("DUAL_WEIGHBILL");
                                  }}
                                  className="bk-quick-btn"
                                  style={{ background: "#FFFBEB", borderColor: "#FDE68A", color: "#92400E" }}
                                >
                                  <FileText size={13} />
                                  <span>Documents</span>
                                </button>
                              </div>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
          </div>

          {/* Mobile Responsive Booking Cards (<768px) */}
          <div className="bookings-mobile-cards">
            {paginatedBookings.map((booking) => {
              const isExpanded = expandedBookingIds.has(booking.id);
              const statusStyle = getStatusColor(booking.booking_status);
              const paymentStyle = getPaymentStatusColor(booking.payment_status);
              const completedTrips = booking.completed_trips ?? 0;
              const totalTrips = booking.total_trips || 1;
              const tripPercent = Math.min(100, Math.round((completedTrips / Math.max(1, totalTrips)) * 100));

              return (
                <div
                  key={`mobile-${booking.id}`}
                  className="bk-mobile-card"
                  onClick={() => {
                    setSelectedBookingId(booking.id);
                    openBookingDetail(booking);
                  }}
                >
                  {/* Top row: Checkbox + Booking Reference + Expand */}
                  <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
                    <div style={{ display: "flex", alignItems: "flex-start", gap: 10, minWidth: 0 }}>
                      <input
                        type="checkbox"
                        className="row-checkbox"
                        style={{ marginTop: 3 }}
                        checked={selectedRows.has(booking.id)}
                        onChange={(e) => {
                          e.stopPropagation();
                          handleSelectRow(booking.id);
                        }}
                        onClick={(e) => e.stopPropagation()}
                      />
                      <div className="bk-ref-wrap">
                        <div className="bk-ref-row" style={{ flexWrap: "wrap" }}>
                          <span>{booking.booking_reference}</span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              navigator.clipboard?.writeText(booking.booking_reference || booking.id);
                              setToastMessage(`Copied ${booking.booking_reference || booking.id} to clipboard!`);
                              setTimeout(() => setToastMessage(null), 2500);
                            }}
                            className="bk-copy-btn"
                            title="Copy booking reference"
                          >
                            <Copy size={12} />
                          </button>
                        </div>
                        <div className="bk-date-row">
                          <Calendar size={11} color="#94A3B8" />
                          <span>{formatDateShort(booking.created_at)}</span>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleExpandRow(booking.id);
                      }}
                      className={`bk-expand-btn ${isExpanded ? "is-open" : ""}`}
                      aria-label={isExpanded ? "Collapse booking details" : "Expand booking details"}
                    >
                      <ChevronDown
                        size={15}
                        style={{
                          transform: isExpanded ? "rotate(180deg)" : "rotate(0deg)",
                          transition: "transform 180ms ease",
                        }}
                      />
                    </button>
                  </div>

                  {/* Client Row */}
                  <div className="bk-client-cell">
                    <div className="bk-client-avatar">
                      {getClientAvatar(booking.client_company_name)}
                    </div>
                    <div className="bk-client-meta" style={{ minWidth: 0 }}>
                      <span className="bk-client-name" style={{ whiteSpace: "normal" }}>
                        {booking.client_company_name}
                      </span>
                      <span className="bk-client-id">
                        Client ID: {booking.client_code || "—"}
                      </span>
                    </div>
                  </div>

                  {/* Route Block */}
                  <div style={{ borderRadius: 10, background: "#F8FAFC", border: "1px solid #E2E8F0", padding: 10 }}>
                    <div className="bk-route-cell">
                      <div className="bk-route-line">
                        <MapPin size={13} color="#EA580C" style={{ flexShrink: 0, marginTop: 2 }} />
                        <div className="bk-route-text">
                          <span style={{ fontWeight: 700, color: "#EA580C" }}>Pickup: </span>
                          <span>{booking.origin || booking.origin_city || "Origin Not Specified"}</span>
                        </div>
                      </div>
                      <div className="bk-route-line">
                        <MapPin size={13} color="#0284C7" style={{ flexShrink: 0, marginTop: 2 }} />
                        <div className="bk-route-text">
                          <span style={{ fontWeight: 700, color: "#0284C7" }}>Destination: </span>
                          <span>{booking.destination || booking.destination_city || "Destination Not Specified"}</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Status + Trips */}
                  <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
                      <span
                        className="bk-pill"
                        style={{
                          background: booking.booking_status === "COMPLETED" ? "#F3E8FF" : statusStyle.bg,
                          color: booking.booking_status === "COMPLETED" ? "#7E22CE" : statusStyle.text,
                          fontSize: 11,
                          padding: "4px 10px",
                        }}
                      >
                        {booking.booking_status === "IN_PROGRESS" ? (
                          <TruckIcon size={11} />
                        ) : booking.booking_status === "CANCELLED" ? (
                          <X size={11} />
                        ) : (
                          <CheckCircle size={11} />
                        )}
                        <span>{statusStyle.label}</span>
                      </span>

                      <span
                        className="bk-pill"
                        style={{
                          background: paymentStyle.label === "Paid" ? "#DCFCE7" : paymentStyle.bg,
                          color: paymentStyle.label === "Paid" ? "#15803D" : paymentStyle.text,
                          fontSize: 11,
                          padding: "4px 10px",
                        }}
                      >
                        {paymentStyle.label === "Paid" ? <CheckCircle size={11} /> : <DollarSign size={11} />}
                        <span>{paymentStyle.label}</span>
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setMultiTripBooking(booking);
                        setShowMultiTripModal(true);
                      }}
                      className="bk-trips-pill"
                    >
                      Trips: {completedTrips > 0 ? `${completedTrips}/${totalTrips}` : totalTrips}
                    </button>
                  </div>

                  {/* Vehicle & Actions Row */}
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                      paddingTop: 8,
                      borderTop: "1px solid #F1F5F9",
                    }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div style={{ fontSize: 12, color: "#475569" }}>
                      {booking.assigned_vehicle_number &&
                       booking.assigned_vehicle_number !== "Unassigned" &&
                       booking.assigned_vehicle_number !== "— Not Assigned" ? (
                        <span style={{ fontFamily: "monospace", fontWeight: 700, color: "#0F172A" }}>
                          {booking.assigned_vehicle_number} · {booking.assigned_driver_name || "Driver"}
                        </span>
                      ) : (
                        <span style={{ color: "#94A3B8" }}>— Not Assigned</span>
                      )}
                    </div>
                    <div className="bk-actions-wrap">
                      <button
                        type="button"
                        onClick={() => openBookingDetail(booking)}
                        className="bk-quick-btn"
                        style={{ padding: "5px 10px" }}
                      >
                        <Eye size={13} />
                        <span>View</span>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          const rect = e.currentTarget.getBoundingClientRect();
                          const spaceBelow = window.innerHeight - rect.bottom;
                          const isDropup = spaceBelow < 230;
                          setActionMenuAnchor({
                            booking,
                            top: isDropup ? rect.top - 6 : rect.bottom + 6,
                            right: Math.max(12, window.innerWidth - rect.right),
                            isDropup,
                          });
                        }}
                        className="bk-icon-btn"
                        title="Actions"
                      >
                        <MoreVertical size={14} />
                      </button>
                    </div>
                  </div>

                  {/* Mobile Expandable Details */}
                  {isExpanded && (
                    <div
                      style={{
                        paddingTop: 10,
                        borderTop: "1px solid #E2E8F0",
                        display: "flex",
                        flexDirection: "column",
                        gap: 10,
                      }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, fontSize: 12 }}>
                        <div>
                          <div style={{ fontSize: 10, fontWeight: 800, textTransform: "uppercase", color: "#94A3B8" }}>Requirement ID</div>
                          <div style={{ fontFamily: "monospace", fontWeight: 700, color: "#1E293B" }}>
                            {booking.requirement_id ? formatDisplayId(booking.requirement_id, "REQ") : "—"}
                          </div>
                        </div>
                        <div>
                          <div style={{ fontSize: 10, fontWeight: 800, textTransform: "uppercase", color: "#94A3B8" }}>Quote ID</div>
                          <div style={{ fontFamily: "monospace", fontWeight: 700, color: "#1E293B" }}>
                            {booking.accepted_quote_id ? formatDisplayId(booking.accepted_quote_id, "QUO") : "—"}
                          </div>
                        </div>
                      </div>
                      <div>
                        <div style={{ fontSize: 10, fontWeight: 800, textTransform: "uppercase", color: "#94A3B8", marginBottom: 4 }}>
                          Trip Completion ({completedTrips}/{totalTrips})
                        </div>
                        <div style={{ width: "100%", height: 7, borderRadius: 999, background: "#F1F5F9", overflow: "hidden" }}>
                          <div style={{ height: "100%", borderRadius: 999, background: "#F05A22", width: `${tripPercent}%` }} />
                        </div>
                      </div>
                      <div className="bk-quick-actions">
                        <button
                          type="button"
                          onClick={() => {
                            setMultiTripBooking(booking);
                            setShowMultiTripModal(true);
                          }}
                          className="bk-quick-btn"
                          style={{ background: "#FAF5FF", borderColor: "#E9D5FF", color: "#7E22CE", fontSize: 11.5 }}
                        >
                          Manage Trips
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            openBookingDetail(booking);
                            setShowAssignTrip(true);
                          }}
                          className="bk-quick-btn"
                          style={{ background: "#EFF6FF", borderColor: "#BFDBFE", color: "#1D4ED8", fontSize: 11.5 }}
                        >
                          Assign Vehicle &amp; Driver
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            openBookingDetail(booking);
                            setActiveDocTab("DUAL_WEIGHBILL");
                          }}
                          className="bk-quick-btn"
                          style={{ background: "#FFFBEB", borderColor: "#FDE68A", color: "#92400E", fontSize: 11.5 }}
                        >
                          Documents
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          </>
        )}

        {/* 6. Pagination Row */}
        {!loading && paginatedBookings.length > 0 && (
          <div
            style={{
              padding: "14px 20px",
              borderTop: "1px solid #E2E8F0",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: 12,
            }}
          >
            <div className="text-xs text-slate-600 font-semibold">
              Showing {(page - 1) * itemsPerPage + 1} to {Math.min(page * itemsPerPage, totalCount)} of {totalCount} bookings
            </div>

            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2 text-xs text-slate-500 font-medium">
                <span>Rows per page:</span>
                <select
                  value={itemsPerPage}
                  onChange={(e) => {
                    setItemsPerPage(Number(e.target.value));
                    setPage(1);
                  }}
                  className="px-2 py-1 rounded border border-slate-200 text-xs font-semibold text-slate-700 bg-white cursor-pointer"
                >
                  <option value={10}>10</option>
                  <option value={20}>20</option>
                  <option value={50}>50</option>
                </select>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page === 1}
                  className="w-8 h-8 rounded-lg border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed"
                  title="Previous page"
                >
                  <ChevronLeft size={14} />
                </button>

                {(() => {
                  const pages: (number | string)[] = [];
                  if (totalPages <= 6) {
                    for (let i = 1; i <= totalPages; i++) pages.push(i);
                  } else {
                    pages.push(1);
                    if (page > 3) pages.push("...");
                    const start = Math.max(2, page - 1);
                    const end = Math.min(totalPages - 1, page + 1);
                    for (let i = start; i <= end; i++) {
                      if (!pages.includes(i)) pages.push(i);
                    }
                    if (page < totalPages - 2) pages.push("...");
                    if (!pages.includes(totalPages)) pages.push(totalPages);
                  }

                  return pages.map((pNum, idx) => {
                    if (pNum === "...") {
                      return (
                        <span key={`dots-${idx}`} className="px-1 text-slate-400 text-xs">
                          ...
                        </span>
                      );
                    }
                    return (
                      <button
                        key={pNum}
                        onClick={() => setPage(Number(pNum))}
                        className={`w-8 h-8 rounded-lg text-xs font-bold transition-colors ${
                          page === pNum
                            ? "bg-[#F05A22] text-white"
                            : "border border-slate-200 text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        {pNum}
                      </button>
                    );
                  });
                })()}

                <button
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={page === totalPages}
                  className="w-8 h-8 rounded-lg border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed"
                  title="Next page"
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Booking Details Drawer / Modal */}
      {detailBooking && (
        <div className="modal-overlay" onClick={handleCloseDetail}>
          <div className="modal-card" style={{ maxWidth: 800 }} onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <h2 className="modal-title">Booking Details</h2>
                  <span style={{
                    padding: "3px 10px",
                    borderRadius: 6,
                    fontSize: 12,
                    fontWeight: 700,
                    background: getStatusColor(detailBooking.booking_status).bg,
                    color: getStatusColor(detailBooking.booking_status).text
                  }}>
                    {detailBooking.booking_reference}
                  </span>
                </div>
                <p className="modal-subtitle">
                  Client: {detailBooking.client_company_name} • Created {new Date(detailBooking.created_at).toLocaleDateString()}
                </p>
              </div>
              <button className="modal-close-btn" onClick={handleCloseDetail}>
                <X size={18} />
              </button>
            </div>

            <div className="modal-body" style={{ maxHeight: "72vh", overflowY: "auto" }}>
              {/* Route & Consignor/Consignee Summary */}
              <div style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: 12,
                padding: 14,
                background: "#F8FAFC",
                border: "1px solid #E2E8F0",
                borderRadius: 8,
                marginBottom: 20,
                fontSize: 13,
              }}>
                <div>
                  <div style={{ color: "#64748B", fontSize: 12, marginBottom: 2 }}>Origin / Pickup</div>
                  <strong style={{ color: "#111111" }}>{detailBooking.origin || "Pickup Point"}</strong>
                </div>
                <div>
                  <div style={{ color: "#64748B", fontSize: 12, marginBottom: 2 }}>Destination / Delivery</div>
                  <strong style={{ color: "#111111" }}>{detailBooking.destination || "Destination Point"}</strong>
                </div>
                <div>
                  <div style={{ color: "#64748B", fontSize: 12, marginBottom: 2 }}>Requirement ID</div>
                  <strong style={{ color: "#111111" }}>{detailBooking.requirement_id}</strong>
                </div>
                <div>
                  <div style={{ color: "#64748B", fontSize: 12, marginBottom: 2 }}>Payment Status</div>
                  <span style={{
                    display: "inline-block",
                    padding: "2px 8px",
                    borderRadius: 4,
                    fontSize: 12,
                    fontWeight: 600,
                    background: getPaymentStatusColor(detailBooking.payment_status).bg,
                    color: getPaymentStatusColor(detailBooking.payment_status).text
                  }}>
                    {detailBooking.payment_status}
                  </span>
                </div>
                <div>
                  <div style={{ color: "#64748B", fontSize: 12, marginBottom: 2 }}>Selected Vendor</div>
                  <strong style={{ color: "#111111" }}>
                    {detailQuoteMeta.vendorName || "Pending Assignment"}
                    {detailQuoteMeta.vendorPhone ? ` (${detailQuoteMeta.vendorPhone})` : ""}
                  </strong>
                </div>
                <div>
                  <div style={{ color: "#64748B", fontSize: 12, marginBottom: 2 }}>Accepted Quote & Price</div>
                  <strong style={{ color: "#111111" }}>
                    {detailQuoteMeta.quoteCode || "—"}
                    {detailQuoteMeta.acceptedPrice ? ` • ₹${detailQuoteMeta.acceptedPrice.toLocaleString("en-IN")}` : ""}
                  </strong>
                </div>
              </div>

              {/* Administrative Status Progression Controls */}
              <div style={{
                padding: 14,
                background: "#FFFFFF",
                border: "1px solid #E2E8F0",
                borderRadius: 8,
                marginBottom: 20,
              }}>
                <h4 style={{ margin: "0 0 10px", fontSize: 13, fontWeight: 700, color: "#111111" }}>
                  Booking Status Actions
                </h4>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
                  <button
                    className="btn-sub-action"
                    disabled={updatingStatus}
                    onClick={handleSendAssignmentRequestToVendor}
                    style={{
                      padding: "6px 12px",
                      fontSize: 12,
                      borderRadius: 6,
                      border: "1px solid #F45325",
                      background: detailQuoteMeta.assignmentRequested ? "#ECFDF5" : "#FFF7ED",
                      color: detailQuoteMeta.assignmentRequested ? "#047857" : "#C2410C",
                      fontWeight: 700,
                      cursor: "pointer"
                    }}
                  >
                    {detailQuoteMeta.assignmentRequested ? "✓ Assignment Requested (Resend)" : "Send Assignment Request to Vendor"}
                  </button>
                  <button
                    className="btn-sub-action"
                    disabled={updatingStatus || detailBooking.booking_status === "CONFIRMED"}
                    onClick={() => handleUpdateBookingStatus(detailBooking.id, "CONFIRMED")}
                    style={{
                      background: detailBooking.booking_status === "CONFIRMED" ? "#DBEAFE" : undefined,
                      color: detailBooking.booking_status === "CONFIRMED" ? "#1D4ED8" : undefined,
                    }}
                  >
                    Confirm Booking
                  </button>
                  <button
                    className="btn-sub-action"
                    disabled={updatingStatus || detailBooking.booking_status === "IN_PROGRESS"}
                    onClick={() => handleUpdateBookingStatus(detailBooking.id, "IN_PROGRESS")}
                    style={{
                      background: detailBooking.booking_status === "IN_PROGRESS" ? "#EDE9FE" : undefined,
                      color: detailBooking.booking_status === "IN_PROGRESS" ? "#6D28D9" : undefined,
                    }}
                  >
                    Start Operation (In Progress)
                  </button>
                  <button
                    className="btn-sub-action"
                    disabled={updatingStatus || detailBooking.booking_status === "COMPLETED"}
                    onClick={() => handleUpdateBookingStatus(detailBooking.id, "COMPLETED")}
                    style={{
                      background: detailBooking.booking_status === "COMPLETED" ? "#D1FAE5" : undefined,
                      color: detailBooking.booking_status === "COMPLETED" ? "#047857" : undefined,
                    }}
                  >
                    Mark Completed
                  </button>
                  <button
                    className="btn-sub-action"
                    disabled={updatingStatus || detailBooking.booking_status === "CANCELLED"}
                    onClick={() => handleUpdateBookingStatus(detailBooking.id, "CANCELLED")}
                    style={{
                      background: detailBooking.booking_status === "CANCELLED" ? "#FEE2E2" : undefined,
                      color: detailBooking.booking_status === "CANCELLED" ? "#B91C1C" : undefined,
                    }}
                  >
                    Cancel Booking
                  </button>
                </div>

                <h4 style={{ margin: "0 0 8px", fontSize: 13, fontWeight: 700, color: "#111111" }}>
                  Payment Status Actions
                </h4>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button
                    className="btn-sub-action"
                    disabled={updatingStatus || detailBooking.payment_status === "PAID"}
                    onClick={() => handleUpdatePaymentStatus(detailBooking.id, "PAID")}
                  >
                    Mark Paid
                  </button>
                  <button
                    className="btn-sub-action"
                    disabled={updatingStatus || detailBooking.payment_status === "PARTIALLY_PAID"}
                    onClick={() => handleUpdatePaymentStatus(detailBooking.id, "PARTIALLY_PAID")}
                  >
                    Mark Partially Paid
                  </button>
                  <button
                    className="btn-sub-action"
                    disabled={updatingStatus || detailBooking.payment_status === "PAYMENT_PENDING"}
                    onClick={() => handleUpdatePaymentStatus(detailBooking.id, "PAYMENT_PENDING")}
                  >
                    Set Payment Pending
                  </button>
                </div>
              </div>

              {/* Connected Trips & Fleet Assignment */}
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                  <h3 style={{ fontSize: 14, fontWeight: 700, margin: 0, color: "#111111", display: "flex", alignItems: "center", gap: 6 }}>
                    <TruckIcon size={16} color="#F45325" />
                    <span>Assigned Trips & Vehicle Operations ({detailTrips.length})</span>
                  </h3>
                  <button
                    className="btn-create-gold"
                    onClick={() => setShowAssignTrip(!showAssignTrip)}
                    style={{ fontSize: 12, padding: "6px 12px" }}
                  >
                    <Plus size={14} />
                    <span>{showAssignTrip ? "Cancel Assignment" : "Assign Trip to Fleet"}</span>
                  </button>
                </div>

                {/* Inline Assign Trip Form */}
                {showAssignTrip && (
                  <div style={{
                    padding: 16,
                    background: "#FFF5F0",
                    border: "1px solid rgba(244,83,37,0.3)",
                    borderRadius: 8,
                    marginBottom: 16,
                  }}>
                    <h4 style={{ margin: "0 0 12px", fontSize: 13, fontWeight: 700, color: "#F45325" }}>
                      Assign Vehicle & Driver to New Trip
                    </h4>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 12, marginBottom: 12 }}>
                      <div>
                        <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "#334155", marginBottom: 4 }}>
                          Vendor Partner <span style={{ color: "#F45325" }}>*</span>
                        </label>
                        <select
                          value={selectedVendorId}
                          onChange={e => setSelectedVendorId(e.target.value)}
                          style={{ width: "100%", padding: "8px 10px", borderRadius: 6, border: "1px solid #CBD5E1", fontSize: 13 }}
                        >
                          <option value="">-- Choose Vendor --</option>
                          {assignVendors.map(v => (
                            <option key={v.id} value={v.id}>{v.vendor_name}</option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "#334155", marginBottom: 4 }}>
                          Vehicle <span style={{ color: "#F45325" }}>*</span>
                        </label>
                        <select
                          value={selectedVehicleId}
                          onChange={e => setSelectedVehicleId(e.target.value)}
                          style={{ width: "100%", padding: "8px 10px", borderRadius: 6, border: "1px solid #CBD5E1", fontSize: 13 }}
                        >
                          <option value="">-- Choose Vehicle --</option>
                          {assignVehicles
                            .filter(veh => !selectedVendorId || veh.vendor_id === selectedVendorId)
                            .map(veh => (
                              <option key={veh.id} value={veh.id}>
                                {veh.registration_number || veh.vehicle_number} ({veh.vehicle_type || "Truck"})
                              </option>
                            ))}
                        </select>
                      </div>

                      <div>
                        <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "#334155", marginBottom: 4 }}>
                          Driver <span style={{ color: "#F45325" }}>*</span>
                        </label>
                        <select
                          value={selectedDriverId}
                          onChange={e => setSelectedDriverId(e.target.value)}
                          style={{ width: "100%", padding: "8px 10px", borderRadius: 6, border: "1px solid #CBD5E1", fontSize: 13 }}
                        >
                          <option value="">-- Choose Driver --</option>
                          {assignDrivers
                            .filter(drv => !selectedVendorId || drv.primary_vendor_id === selectedVendorId)
                            .map(drv => (
                              <option key={drv.id} value={drv.id}>
                                {drv.full_name} ({drv.mobile || "No Mobile"})
                              </option>
                            ))}
                        </select>
                      </div>

                      <div>
                        <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "#334155", marginBottom: 4 }}>
                          Vendor Freight Rate (₹)
                        </label>
                        <input
                          type="number"
                          placeholder="e.g. 35000"
                          value={tripRate}
                          onChange={e => setTripRate(e.target.value)}
                          style={{ width: "100%", padding: "8px 10px", borderRadius: 6, border: "1px solid #CBD5E1", fontSize: 13 }}
                        />
                      </div>
                    </div>

                    <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                      <button
                        className="btn-secondary"
                        onClick={() => setShowAssignTrip(false)}
                        disabled={updatingStatus}
                        style={{ padding: "6px 14px", fontSize: 12 }}
                      >
                        Cancel
                      </button>
                      <button
                        className="btn-create-gold"
                        onClick={handleAssignTrip}
                        disabled={updatingStatus || !selectedVendorId || !selectedVehicleId || !selectedDriverId}
                        style={{ padding: "6px 14px", fontSize: 12 }}
                      >
                        {updatingStatus ? "Assigning..." : "Confirm Trip Assignment"}
                      </button>
                    </div>
                  </div>
                )}

                {/* Trips List */}
                {loadingTrips ? (
                  <div style={{ padding: 24, textAlign: "center", color: "#64748B" }}>
                    <RefreshCw size={20} color="#F45325" className="spin-animation" />
                    <p style={{ marginTop: 8, fontSize: 13 }}>Loading assigned trips...</p>
                  </div>
                ) : detailTrips.length === 0 ? (
                  <div style={{
                    padding: 24,
                    textAlign: "center",
                    background: "#FFFFFF",
                    border: "1px dashed #CBD5E1",
                    borderRadius: 8,
                    color: "#64748B",
                  }}>
                    <TruckIcon size={28} color="#94A3B8" style={{ marginBottom: 6 }} />
                    <p style={{ margin: "0 0 4px", fontWeight: 600, color: "#111111" }}>
                      No trips assigned to this booking yet
                    </p>
                    <p style={{ margin: 0, fontSize: 12 }}>
                      Click "Assign Trip to Fleet" above to assign an approved vehicle and driver.
                    </p>
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {detailTrips.map(trip => {
                      const verif = detailQuoteMeta.tripVerificationMap[trip.id];
                      const verifStatus = verif?.status || "PENDING";
                      return (
                      <div
                        key={trip.id}
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 10,
                          padding: 12,
                          background: "#FFFFFF",
                          border: "1px solid #E2E8F0",
                          borderRadius: 8,
                        }}
                      >
                        <div style={{ flex: 1, minWidth: 260 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 4 }}>
                            <span style={{ fontWeight: 700, fontSize: 13, color: "#111111" }}>
                              TRP-{trip.id.substring(0, 8)}
                            </span>
                            <span style={{
                              fontSize: 11,
                              padding: "2px 8px",
                              borderRadius: 4,
                              background: "#FEF3EE",
                              color: "#F45325",
                              fontWeight: 600,
                            }}>
                              {trip.trip_status}
                            </span>
                            <span style={{
                              fontSize: 11,
                              padding: "2px 8px",
                              borderRadius: 4,
                              background: verifStatus === "APPROVED" ? "#DCFCE7" : verifStatus === "REJECTED" ? "#FEE2E2" : "#FEF3C7",
                              color: verifStatus === "APPROVED" ? "#166534" : verifStatus === "REJECTED" ? "#991B1B" : "#92400E",
                              fontWeight: 700,
                            }}>
                              {verifStatus === "APPROVED"
                                ? "Verified & Shared with Client"
                                : verifStatus === "REJECTED"
                                  ? `Rejected: ${verif?.reason || "Correction Required"}`
                                  : "Pending Admin Verification"}
                            </span>
                          </div>
                          <div style={{ fontSize: 12, color: "#64748B", display: "flex", flexWrap: "wrap", gap: 12 }}>
                            <span>Vendor: <strong>{trip.vendor?.vendor_name || "Vendor"}</strong></span>
                            <span>Vehicle: <strong>{trip.vehicle?.registration_number || "Unassigned"}</strong> ({trip.vehicle?.vehicle_type || "—"}, {trip.vehicle?.rated_capacity_mt || "—"} MT)</span>
                            <span>Driver: <strong>{trip.driver?.full_name || "Unassigned"}</strong> ({trip.driver?.mobile || "No Mobile"})</span>
                            <span>Rate: <strong>₹{Number(trip.vendor_rate || 0).toLocaleString("en-IN")}</strong></span>
                          </div>
                        </div>

                        <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                          {verifStatus !== "APPROVED" && (
                            <button
                              type="button"
                              disabled={updatingStatus}
                              onClick={() => handleApproveTripAssignment(trip)}
                              style={{
                                padding: "6px 12px",
                                fontSize: 12,
                                fontWeight: 700,
                                borderRadius: 6,
                                border: "none",
                                background: "#10B981",
                                color: "#FFFFFF",
                                cursor: "pointer",
                              }}
                            >
                              Approve & Share with Client
                            </button>
                          )}
                          {verifStatus !== "REJECTED" && (
                            <button
                              type="button"
                              disabled={updatingStatus}
                              onClick={() => handleRejectTripAssignment(trip)}
                              style={{
                                padding: "6px 12px",
                                fontSize: 12,
                                fontWeight: 600,
                                borderRadius: 6,
                                border: "1px solid #FCA5A5",
                                background: "#FEF2F2",
                                color: "#DC2626",
                                cursor: "pointer",
                              }}
                            >
                              Reject
                            </button>
                          )}
                        </div>
                      </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* ─────────────────────────────────────────────────────────── */}
              {/* Section: Document Verification & Dual Weighbill Clearance   */}
              {/* ─────────────────────────────────────────────────────────── */}
              <div style={{
                marginTop: 20,
                padding: 16,
                background: "#FFFFFF",
                border: "1px solid #E2E8F0",
                borderRadius: 8,
              }}>
                {/* Header */}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <div style={{
                      width: 32,
                      height: 32,
                      borderRadius: 6,
                      background: "#FEF3EE",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}>
                      <Scale size={18} color="#F45325" />
                    </div>
                    <div>
                      <h3 style={{ fontSize: 14, fontWeight: 700, margin: 0, color: "#111111" }}>
                        Document Management & Verification
                      </h3>
                      <p style={{ margin: 0, fontSize: 11, color: "#64748B" }}>
                        Loading documents, dual weighbill reconciliation & unloading PODs
                      </p>
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{
                      fontSize: 11,
                      padding: "2px 8px",
                      borderRadius: 12,
                      background: "#F1F5F9",
                      color: "#475569",
                      fontWeight: 600,
                    }}>
                      {categorizedDocs?.totalCount || 0} Total Docs
                    </span>
                    <button
                      className="btn-sub-action"
                      onClick={() => detailBooking && fetchBookingDocs(detailBooking.id)}
                      disabled={loadingDocs}
                      style={{ padding: "4px 8px", fontSize: 12 }}
                    >
                      <RefreshCw size={12} className={loadingDocs ? "spin-animation" : ""} />
                      <span>Refresh</span>
                    </button>
                  </div>
                </div>

                {/* 5-Category Tabs Navigation */}
                <div style={{
                  display: "flex",
                  gap: 6,
                  borderBottom: "1px solid #E2E8F0",
                  paddingBottom: 8,
                  marginBottom: 16,
                  overflowX: "auto",
                }}>
                  {[
                    { key: "DUAL_WEIGHBILL", label: "Dual Weighbill Reconciliation", count: null },
                    { key: "CLIENT", label: "Client Loading Docs", count: categorizedDocs?.clientLoadingDocs.length ?? 0 },
                    { key: "DRIVER", label: "Driver Loading Docs", count: categorizedDocs?.driverLoadingDocs.length ?? 0 },
                    { key: "VENDOR", label: "Vendor-Uploaded Driver Docs", count: categorizedDocs?.vendorUploadedDriverDocs.length ?? 0 },
                    { key: "UNLOADING", label: "Unloading Docs / POD", count: categorizedDocs?.unloadingDocs.length ?? 0 },
                  ].map((tab) => (
                    <button
                      key={tab.key}
                      onClick={() => setActiveDocTab(tab.key as any)}
                      style={{
                        padding: "6px 12px",
                        borderRadius: 6,
                        border: "none",
                        cursor: "pointer",
                        fontSize: 12,
                        fontWeight: activeDocTab === tab.key ? 700 : 500,
                        background: activeDocTab === tab.key ? "#FEF3EE" : "#F8FAFC",
                        color: activeDocTab === tab.key ? "#F45325" : "#64748B",
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                        whiteSpace: "nowrap",
                      }}
                    >
                      <span>{tab.label}</span>
                      {tab.count !== null && (
                        <span style={{
                          fontSize: 10,
                          padding: "1px 6px",
                          borderRadius: 10,
                          background: activeDocTab === tab.key ? "rgba(244,83,37,0.15)" : "#E2E8F0",
                          color: activeDocTab === tab.key ? "#F45325" : "#475569",
                          fontWeight: 700,
                        }}>
                          {tab.count}
                        </span>
                      )}
                    </button>
                  ))}
                </div>

                {loadingDocs ? (
                  <div style={{ padding: 24, textAlign: "center", color: "#64748B" }}>
                    <RefreshCw size={20} color="#F45325" className="spin-animation" />
                    <p style={{ marginTop: 8, fontSize: 13 }}>Loading verification documents...</p>
                  </div>
                ) : (
                  <>
                    {/* Tab 1: Dual Weighbill Reconciliation */}
                    {activeDocTab === "DUAL_WEIGHBILL" && (
                      <div>
                        {/* Status Alert Banner */}
                        {(() => {
                          const dual = categorizedDocs?.dualComparison;
                          const badge = dual?.statusBadge || { bg: "#FEF3C7", text: "#B45309", label: "Pending Confirmation" };
                          return (
                            <div style={{
                              padding: "12px 16px",
                              borderRadius: 8,
                              background: badge.bg,
                              color: badge.text,
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                              marginBottom: 16,
                            }}>
                              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                {dual?.dualStatus === "CONFIRMED_BY_BOTH" ? (
                                  <CheckCircle size={20} color="#15803D" />
                                ) : dual?.dualStatus === "WEIGHT_MISMATCH" ? (
                                  <AlertCircle size={20} color="#B91C1C" />
                                ) : (
                                  <Clock size={20} color="#B45309" />
                                )}
                                <div>
                                  <div style={{ fontWeight: 700, fontSize: 13 }}>
                                    {badge.label}
                                  </div>
                                  <div style={{ fontSize: 11, opacity: 0.9 }}>
                                    {dual?.dualStatus === "CONFIRMED_BY_BOTH"
                                      ? "Loading weights matched within ±0.05 MT tolerance. Dispatch gate approved."
                                      : dual?.dualStatus === "WEIGHT_MISMATCH"
                                      ? `Discrepancy of ${dual?.weightDeltaMt.toFixed(2)} MT exceeds 0.05 MT tolerance. Requires administrative review.`
                                      : dual?.uploadedByVendorOnBehalf && !dual?.driverConfirmed
                                      ? "Weighbill uploaded by transport vendor on driver's behalf. Pending independent driver weight certification."
                                      : "Awaiting loading weighbill uploads and weight confirmations from both parties."}
                                  </div>
                                </div>
                              </div>

                              <div style={{ display: "flex", gap: 8 }}>
                                <button
                                  className="btn-create-gold"
                                  onClick={() => {
                                    setDiscrepancyAction(dual?.dualStatus === "WEIGHT_MISMATCH" ? "ACCEPT_CLIENT_WEIGHT" : "RESOLVE_MATCH");
                                    setResolvedWeightInput(dual?.clientWeightMt ? String(dual.clientWeightMt) : "");
                                    setShowDiscrepancyModal(true);
                                  }}
                                  style={{ fontSize: 11, padding: "5px 10px" }}
                                >
                                  Resolve Discrepancy / Override
                                </button>
                              </div>
                            </div>
                          );
                        })()}

                        {/* Side-by-Side Comparison Container */}
                        <div style={{
                          display: "grid",
                          gridTemplateColumns: "1fr 1fr",
                          gap: 16,
                          marginBottom: 16,
                        }}>
                          {/* Client Weighbill Card */}
                          {(() => {
                            const cDoc = categorizedDocs?.dualComparison.clientDoc;
                            const cWeight = categorizedDocs?.dualComparison.clientWeightMt;
                            const isConfirmed = categorizedDocs?.dualComparison.clientConfirmed;
                            return (
                              <div style={{
                                padding: 14,
                                background: "#F8FAFC",
                                border: "1px solid #E2E8F0",
                                borderRadius: 8,
                              }}>
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                                  <span style={{ fontSize: 11, fontWeight: 700, color: "#64748B", textTransform: "uppercase" }}>
                                    1. Client Loading Weighbill
                                  </span>
                                  <span style={{
                                    fontSize: 10,
                                    fontWeight: 700,
                                    padding: "2px 6px",
                                    borderRadius: 4,
                                    background: isConfirmed ? "#DCFCE7" : "#FEF3C7",
                                    color: isConfirmed ? "#15803D" : "#B45309",
                                  }}>
                                    {isConfirmed ? "Confirmed by Client" : "Pending Upload"}
                                  </span>
                                </div>

                                <div style={{ marginBottom: 12 }}>
                                  <div style={{ fontSize: 11, color: "#64748B" }}>Recorded Loading Weight</div>
                                  <div style={{ fontSize: 20, fontWeight: 800, color: cWeight ? "#0F172A" : cDoc ? "#2563EB" : "#94A3B8" }}>
                                    {cWeight ? `${cWeight.toFixed(2)} MT` : cDoc ? "Slip Uploaded ✓" : "— MT"}
                                  </div>
                                </div>

                                {cDoc?.fileUrl && !cDoc.fileUrl.includes("trucks-storage.s3.ap-south-1.amazonaws.com") && /\.(jpg|jpeg|png|webp|gif)(\?|$)/i.test(cDoc.fileUrl) && (
                                  <div style={{ marginBottom: 10 }}>
                                    <img
                                      src={cDoc.fileUrl}
                                      alt="Client Weighbill Slip"
                                      onClick={() => setPreviewDoc(cDoc)}
                                      style={{
                                        width: "100%",
                                        maxHeight: 150,
                                        objectFit: "contain",
                                        borderRadius: 6,
                                        border: "1px solid #CBD5E1",
                                        background: "#FFFFFF",
                                        cursor: "pointer",
                                      }}
                                    />
                                  </div>
                                )}

                                {cDoc ? (
                                  <div style={{ fontSize: 11, color: "#64748B", display: "flex", flexDirection: "column", gap: 3 }}>
                                    <div>File: <strong style={{ color: "#0F172A" }}>{cDoc.fileName}</strong></div>
                                    <div>Timestamp: <strong>{new Date(cDoc.createdAt).toLocaleString("en-IN")}</strong></div>
                                    <div>Status: <span style={{ fontWeight: 600, color: cDoc.verificationStatus === "VERIFIED" ? "#15803D" : "#B45309" }}>{cDoc.verificationStatus}</span></div>
                                    <div style={{ marginTop: 8, display: "flex", gap: 6 }}>
                                      <button
                                        className="btn-sub-action"
                                        onClick={() => setPreviewDoc(cDoc)}
                                        style={{ fontSize: 11, padding: "3px 8px" }}
                                      >
                                        <Eye size={12} />
                                        <span>Preview Slip</span>
                                      </button>
                                      {cDoc.verificationStatus !== "VERIFIED" && (
                                        <button
                                          className="btn-sub-action"
                                          onClick={() => handleVerifyDocument(cDoc.id)}
                                          disabled={actionInProgress}
                                          style={{ fontSize: 11, padding: "3px 8px", background: "#DCFCE7", color: "#15803D" }}
                                        >
                                          <Check size={12} />
                                          <span>Verify</span>
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                ) : (
                                  <div style={{ fontSize: 12, color: "#94A3B8", fontStyle: "italic", padding: "10px 0" }}>
                                    Client has not uploaded loading weighbridge slip yet.
                                  </div>
                                )}
                              </div>
                            );
                          })()}

                          {/* Driver / Vendor Weighbill Card */}
                          {(() => {
                            const dDoc = categorizedDocs?.dualComparison.driverDoc;
                            const dWeight = categorizedDocs?.dualComparison.driverWeightMt;
                            const isConfirmed = categorizedDocs?.dualComparison.driverConfirmed;
                            const isVendorOnBehalf = categorizedDocs?.dualComparison.uploadedByVendorOnBehalf;
                            return (
                              <div style={{
                                padding: 14,
                                background: "#F8FAFC",
                                border: "1px solid #E2E8F0",
                                borderRadius: 8,
                              }}>
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                                  <span style={{ fontSize: 11, fontWeight: 700, color: "#64748B", textTransform: "uppercase" }}>
                                    2. Driver Loading Weighbill
                                  </span>
                                  <span style={{
                                    fontSize: 10,
                                    fontWeight: 700,
                                    padding: "2px 6px",
                                    borderRadius: 4,
                                    background: isConfirmed ? "#DCFCE7" : isVendorOnBehalf ? "#FED7AA" : "#FEF3C7",
                                    color: isConfirmed ? "#15803D" : isVendorOnBehalf ? "#C2410C" : "#B45309",
                                  }}>
                                    {isConfirmed
                                      ? "Confirmed by Driver"
                                      : isVendorOnBehalf
                                      ? "Pending Driver Weight Confirmation"
                                      : "Pending Upload"}
                                  </span>
                                </div>

                                {isVendorOnBehalf && (
                                  <div style={{
                                    marginBottom: 8,
                                    padding: "4px 8px",
                                    background: "#FFF7ED",
                                    border: "1px solid #FED7AA",
                                    borderRadius: 4,
                                    fontSize: 11,
                                    fontWeight: 700,
                                    color: "#C2410C",
                                    display: "flex",
                                    alignItems: "center",
                                    gap: 4,
                                  }}>
                                    <AlertTriangle size={12} color="#C2410C" />
                                    <span>Uploaded by Vendor on Behalf of Driver</span>
                                  </div>
                                )}

                                <div style={{ marginBottom: 12 }}>
                                  <div style={{ fontSize: 11, color: "#64748B" }}>Recorded Loading Weight</div>
                                  <div style={{ fontSize: 20, fontWeight: 800, color: dWeight ? "#0F172A" : dDoc ? "#2563EB" : "#94A3B8" }}>
                                    {dWeight ? `${dWeight.toFixed(2)} MT` : dDoc ? "Slip Uploaded ✓" : "— MT"}
                                  </div>
                                </div>

                                {dDoc?.fileUrl && !dDoc.fileUrl.includes("trucks-storage.s3.ap-south-1.amazonaws.com") && /\.(jpg|jpeg|png|webp|gif)(\?|$)/i.test(dDoc.fileUrl) && (
                                  <div style={{ marginBottom: 10 }}>
                                    <img
                                      src={dDoc.fileUrl}
                                      alt="Vendor/Driver Weighbill Slip"
                                      onClick={() => setPreviewDoc(dDoc)}
                                      style={{
                                        width: "100%",
                                        maxHeight: 150,
                                        objectFit: "contain",
                                        borderRadius: 6,
                                        border: "1px solid #CBD5E1",
                                        background: "#FFFFFF",
                                        cursor: "pointer",
                                      }}
                                    />
                                  </div>
                                )}

                                {dDoc ? (
                                  <div style={{ fontSize: 11, color: "#64748B", display: "flex", flexDirection: "column", gap: 3 }}>
                                    <div>File: <strong style={{ color: "#0F172A" }}>{dDoc.fileName}</strong></div>
                                    <div>Uploader: <strong>{dDoc.uploaderName || dDoc.uploaderRole}</strong></div>
                                    <div>Timestamp: <strong>{new Date(dDoc.createdAt).toLocaleString("en-IN")}</strong></div>
                                    <div>Driver Confirmation: <strong style={{ color: isConfirmed ? "#15803D" : "#C2410C" }}>{isConfirmed ? "Certified" : "Awaiting Driver Confirmation"}</strong></div>
                                    <div style={{ marginTop: 8, display: "flex", gap: 6 }}>
                                      <button
                                        className="btn-sub-action"
                                        onClick={() => setPreviewDoc(dDoc)}
                                        style={{ fontSize: 11, padding: "3px 8px" }}
                                      >
                                        <Eye size={12} />
                                        <span>Preview Slip</span>
                                      </button>
                                      {dDoc.verificationStatus !== "VERIFIED" && (
                                        <button
                                          className="btn-sub-action"
                                          onClick={() => handleVerifyDocument(dDoc.id)}
                                          disabled={actionInProgress}
                                          style={{ fontSize: 11, padding: "3px 8px", background: "#DCFCE7", color: "#15803D" }}
                                        >
                                          <Check size={12} />
                                          <span>Verify</span>
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                ) : (
                                  <div style={{ fontSize: 12, color: "#94A3B8", fontStyle: "italic", padding: "10px 0" }}>
                                    Driver has not uploaded loading weighbridge slip yet.
                                  </div>
                                )}
                              </div>
                            );
                          })()}
                        </div>

                        {/* Reconciliation Metrics Row */}
                        <div style={{
                          display: "grid",
                          gridTemplateColumns: "repeat(4, 1fr)",
                          gap: 12,
                          padding: 12,
                          background: "#F1F5F9",
                          borderRadius: 8,
                          fontSize: 12,
                          marginBottom: 16,
                        }}>
                          <div>
                            <div style={{ color: "#64748B", fontSize: 11 }}>Client Weight</div>
                            <strong style={{ color: "#0F172A" }}>
                              {categorizedDocs?.dualComparison.clientWeightMt ? `${categorizedDocs.dualComparison.clientWeightMt.toFixed(2)} MT` : "Pending"}
                            </strong>
                          </div>
                          <div>
                            <div style={{ color: "#64748B", fontSize: 11 }}>Driver Weight</div>
                            <strong style={{ color: "#0F172A" }}>
                              {categorizedDocs?.dualComparison.driverWeightMt ? `${categorizedDocs.dualComparison.driverWeightMt.toFixed(2)} MT` : "Pending"}
                            </strong>
                          </div>
                          <div>
                            <div style={{ color: "#64748B", fontSize: 11 }}>Calculated Delta</div>
                            <strong style={{
                              color: categorizedDocs?.dualComparison.isMatching
                                ? "#15803D"
                                : categorizedDocs?.dualComparison.weightDeltaMt
                                ? "#B91C1C"
                                : "#64748B"
                            }}>
                              Δ {categorizedDocs?.dualComparison.weightDeltaMt ? `${categorizedDocs.dualComparison.weightDeltaMt.toFixed(2)} MT` : "0.00 MT"}
                            </strong>
                          </div>
                          <div>
                            <div style={{ color: "#64748B", fontSize: 11 }}>Allowed Tolerance</div>
                            <strong style={{ color: "#0F172A" }}>±0.05 MT</strong>
                          </div>
                        </div>

                        {/* Audit Trail of Discrepancies if any */}
                        {categorizedDocs?.dualComparison.auditTrail && categorizedDocs.dualComparison.auditTrail.length > 0 && (
                          <div style={{
                            padding: 12,
                            background: "#FFFFFF",
                            border: "1px solid #E2E8F0",
                            borderRadius: 8,
                            fontSize: 11,
                          }}>
                            <div style={{ fontWeight: 700, color: "#0F172A", marginBottom: 6 }}>
                              Administrative Resolution Audit Trail:
                            </div>
                            {categorizedDocs.dualComparison.auditTrail.map((entry: any, idx: number) => (
                              <div key={idx} style={{ padding: "4px 0", borderBottom: idx < categorizedDocs.dualComparison.auditTrail.length - 1 ? "1px dashed #E2E8F0" : "none" }}>
                                <span style={{ color: "#64748B" }}>{new Date(entry.timestamp).toLocaleString("en-IN")}: </span>
                                <strong style={{ color: "#0F172A" }}>{entry.resolvedBy}</strong> resolved via <em>{entry.action}</em>
                                {entry.resolvedWeightMt && ` (Weight: ${entry.resolvedWeightMt} MT)`}
                                {entry.reason && ` — Reason: "${entry.reason}"`}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Tab 2, 3, 4, 5: Document Category Lists */}
                    {activeDocTab !== "DUAL_WEIGHBILL" && (
                      <div>
                        {(() => {
                          const docList =
                            activeDocTab === "CLIENT"
                              ? categorizedDocs?.clientLoadingDocs || []
                              : activeDocTab === "DRIVER"
                              ? categorizedDocs?.driverLoadingDocs || []
                              : activeDocTab === "VENDOR"
                              ? categorizedDocs?.vendorUploadedDriverDocs || []
                              : categorizedDocs?.unloadingDocs || [];

                          if (docList.length === 0) {
                            return (
                              <div style={{
                                padding: 24,
                                textAlign: "center",
                                background: "#F8FAFC",
                                border: "1px dashed #CBD5E1",
                                borderRadius: 8,
                                color: "#64748B",
                              }}>
                                <FileText size={28} color="#94A3B8" style={{ marginBottom: 6 }} />
                                <p style={{ margin: "0 0 4px", fontWeight: 600, color: "#111111" }}>
                                  No documents found in this category
                                </p>
                                <p style={{ margin: 0, fontSize: 12 }}>
                                  {activeDocTab === "CLIENT"
                                    ? "Client has not uploaded Invoice or Material documents yet."
                                    : activeDocTab === "DRIVER"
                                    ? "Driver has not uploaded loading weighbridge slip directly."
                                    : activeDocTab === "VENDOR"
                                    ? "No documents uploaded by vendor on behalf of driver."
                                    : "No unloading Proof of Delivery (POD) uploaded yet."}
                                </p>
                              </div>
                            );
                          }

                          return (
                            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                              {docList.map((doc) => {
                                const isVerified = doc.verificationStatus === "VERIFIED";
                                const isRejected = doc.verificationStatus === "REJECTED";
                                const isPendingDriver = doc.verificationStatus === "PENDING_DRIVER_CONFIRMATION";

                                return (
                                  <div
                                    key={doc.id}
                                    style={{
                                      padding: 12,
                                      background: "#FFFFFF",
                                      border: "1px solid #E2E8F0",
                                      borderRadius: 8,
                                      display: "flex",
                                      alignItems: "center",
                                      justifyContent: "space-between",
                                      gap: 12,
                                    }}
                                  >
                                    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                                      <div style={{
                                        width: 36,
                                        height: 36,
                                        borderRadius: 6,
                                        background: isVerified ? "#DCFCE7" : isRejected ? "#FEE2E2" : "#FEF3EE",
                                        display: "flex",
                                        alignItems: "center",
                                        justifyContent: "center",
                                      }}>
                                        <FileText size={18} color={isVerified ? "#15803D" : isRejected ? "#B91C1C" : "#F45325"} />
                                      </div>

                                      <div>
                                        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 2 }}>
                                          <strong style={{ fontSize: 13, color: "#0F172A" }}>
                                            {doc.fileName}
                                          </strong>
                                          <span style={{
                                            fontSize: 10,
                                            padding: "2px 6px",
                                            borderRadius: 4,
                                            background: "#F1F5F9",
                                            color: "#475569",
                                            fontWeight: 600,
                                          }}>
                                            {doc.documentType}
                                          </span>
                                          {doc.recordedWeightMt && (
                                            <span style={{
                                              fontSize: 10,
                                              padding: "2px 6px",
                                              borderRadius: 4,
                                              background: "#FEF3EE",
                                              color: "#F45325",
                                              fontWeight: 700,
                                            }}>
                                              Weight: {doc.recordedWeightMt} MT
                                            </span>
                                          )}
                                        </div>

                                        <div style={{ fontSize: 11, color: "#64748B", display: "flex", gap: 12, flexWrap: "wrap" }}>
                                          <span>Uploaded: {new Date(doc.createdAt).toLocaleDateString("en-IN")}</span>
                                          <span>Role: <strong>{doc.uploaderRole}</strong></span>
                                          {doc.uploaderRole === "VENDOR_ON_BEHALF_OF_DRIVER" && (
                                            <span style={{
                                              color: "#C2410C",
                                              background: "#FFF7ED",
                                              padding: "1px 6px",
                                              borderRadius: 4,
                                              fontWeight: 700,
                                            }}>
                                              Uploaded by Vendor on Behalf of Driver
                                            </span>
                                          )}
                                        </div>

                                        {doc.rejectionReason && (
                                          <div style={{
                                            marginTop: 4,
                                            fontSize: 11,
                                            color: "#B91C1C",
                                            background: "#FEF2F2",
                                            padding: "2px 6px",
                                            borderRadius: 4,
                                          }}>
                                            Rejection note: {doc.rejectionReason}
                                          </div>
                                        )}
                                      </div>
                                    </div>

                                    {/* Actions & Status Badge */}
                                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                      <span style={{
                                        fontSize: 11,
                                        padding: "3px 8px",
                                        borderRadius: 4,
                                        fontWeight: 700,
                                        background: isVerified
                                          ? "#DCFCE7"
                                          : isRejected
                                          ? "#FEE2E2"
                                          : isPendingDriver
                                          ? "#FED7AA"
                                          : "#FEF3C7",
                                        color: isVerified
                                          ? "#15803D"
                                          : isRejected
                                          ? "#B91C1C"
                                          : isPendingDriver
                                          ? "#C2410C"
                                          : "#B45309",
                                      }}>
                                        {doc.verificationStatus}
                                      </span>

                                      <button
                                        className="btn-sub-action"
                                        onClick={() => setPreviewDoc(doc)}
                                        title="Preview Document"
                                        style={{ padding: "4px 8px", fontSize: 11 }}
                                      >
                                        <Eye size={13} />
                                        <span>Preview</span>
                                      </button>

                                      {!isVerified && (
                                        <button
                                          className="btn-sub-action"
                                          onClick={() => handleVerifyDocument(doc.id)}
                                          disabled={actionInProgress}
                                          title="Verify and Approve"
                                          style={{ padding: "4px 8px", fontSize: 11, background: "#DCFCE7", color: "#15803D" }}
                                        >
                                          <Check size={13} />
                                          <span>Approve</span>
                                        </button>
                                      )}

                                      {!isRejected && (
                                        <button
                                          className="btn-sub-action"
                                          onClick={() => {
                                            setRejectionTargetDoc(doc);
                                            setRejectionReasonText("");
                                          }}
                                          disabled={actionInProgress}
                                          title="Reject with Reason"
                                          style={{ padding: "4px 8px", fontSize: 11, background: "#FEE2E2", color: "#B91C1C" }}
                                        >
                                          <X size={13} />
                                          <span>Reject</span>
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          );
                        })()}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>

            <div className="modal-footer">
              <button className="btn-secondary" onClick={handleCloseDetail}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Document Preview Lightbox Modal ── */}
      {previewDoc && (
        <div className="modal-overlay" style={{ zIndex: 1100 }} onClick={() => setPreviewDoc(null)}>
          <div className="modal-container" style={{ maxWidth: 640 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3 className="modal-title">{previewDoc.fileName}</h3>
                <p className="modal-subtitle">
                  {previewDoc.documentType} • Uploaded by {previewDoc.uploaderRole}
                  {previewDoc.recordedWeightMt ? ` • Weight: ${previewDoc.recordedWeightMt} MT` : ""}
                </p>
              </div>
              <button className="modal-close-btn" onClick={() => setPreviewDoc(null)}>
                <X size={18} />
              </button>
            </div>

            <div className="modal-body" style={{ textAlign: "center", padding: 20 }}>
              <div style={{
                background: "#F8FAFC",
                border: "1px solid #E2E8F0",
                borderRadius: 8,
                padding: 30,
                minHeight: 280,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
              }}>
                <FileText size={48} color="#F45325" style={{ marginBottom: 12 }} />
                <strong style={{ fontSize: 15, color: "#0F172A", marginBottom: 4 }}>
                  {previewDoc.fileName}
                </strong>
                <p style={{ fontSize: 12, color: "#64748B", margin: "0 0 16px" }}>
                  Official NECL Document • {previewDoc.fileSize} • Uploaded {new Date(previewDoc.createdAt).toLocaleString("en-IN")}
                </p>

                {previewDoc.fileUrl && previewDoc.fileUrl.startsWith("http") && (
                  <a
                    href={previewDoc.fileUrl}
                    target="_blank"
                    rel="noreferrer"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      padding: "8px 16px",
                      background: "#F45325",
                      color: "#FFFFFF",
                      borderRadius: 6,
                      textDecoration: "none",
                      fontSize: 12,
                      fontWeight: 700,
                    }}
                  >
                    <ExternalLink size={14} />
                    <span>Open Full Document in New Tab</span>
                  </a>
                )}
              </div>
            </div>

            <div className="modal-footer" style={{ display: "flex", justifyContent: "space-between" }}>
              <div style={{ display: "flex", gap: 8 }}>
                {previewDoc.verificationStatus !== "VERIFIED" && (
                  <button
                    className="btn-create-gold"
                    onClick={() => handleVerifyDocument(previewDoc.id)}
                    disabled={actionInProgress}
                    style={{ fontSize: 12, background: "#10B981" }}
                  >
                    <Check size={14} />
                    <span>Approve & Verify</span>
                  </button>
                )}
                {previewDoc.verificationStatus !== "REJECTED" && (
                  <button
                    className="btn-secondary"
                    onClick={() => {
                      setRejectionTargetDoc(previewDoc);
                      setRejectionReasonText("");
                    }}
                    disabled={actionInProgress}
                    style={{ fontSize: 12, color: "#DC2626", borderColor: "#FCA5A5" }}
                  >
                    <X size={14} />
                    <span>Reject</span>
                  </button>
                )}
              </div>
              <button className="btn-secondary" onClick={() => setPreviewDoc(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Document Rejection Modal with Preset Reason Chips ── */}
      {rejectionTargetDoc && (
        <div className="modal-overlay" style={{ zIndex: 1200 }} onClick={() => setRejectionTargetDoc(null)}>
          <div className="modal-container" style={{ maxWidth: 520 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3 className="modal-title" style={{ color: "#B91C1C" }}>
                  Reject Document — {rejectionTargetDoc.fileName}
                </h3>
                <p className="modal-subtitle">
                  Specify reason for rejection. Both parties will be notified to re-upload.
                </p>
              </div>
              <button className="modal-close-btn" onClick={() => setRejectionTargetDoc(null)}>
                <X size={18} />
              </button>
            </div>

            <div className="modal-body" style={{ padding: 20 }}>
              <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#0F172A", marginBottom: 6 }}>
                Common Rejection Reasons
              </label>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 12 }}>
                {[
                  "Blurry / Illegible Document Scan",
                  "Missing Weighbridge Official Seal / Stamp",
                  "Gross / Tare / Net Weight Discrepancy",
                  "Consignee Details Mismatch",
                  "Missing Driver / Receiver Signature on Slip",
                ].map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => setRejectionReasonText(chip)}
                    style={{
                      fontSize: 11,
                      padding: "4px 10px",
                      borderRadius: 16,
                      border: "1px solid #CBD5E1",
                      background: rejectionReasonText === chip ? "#FEE2E2" : "#F8FAFC",
                      color: rejectionReasonText === chip ? "#B91C1C" : "#475569",
                      fontWeight: rejectionReasonText === chip ? 700 : 500,
                      cursor: "pointer",
                    }}
                  >
                    {chip}
                  </button>
                ))}
              </div>

              <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#0F172A", marginBottom: 4 }}>
                Detailed Rejection Note *
              </label>
              <textarea
                rows={3}
                placeholder="Enter exact feedback for the uploader explaining what needs correction..."
                value={rejectionReasonText}
                onChange={(e) => setRejectionReasonText(e.target.value)}
                style={{
                  width: "100%",
                  padding: "8px 12px",
                  borderRadius: 6,
                  border: "1px solid #CBD5E1",
                  fontSize: 13,
                  resize: "vertical",
                }}
              />
            </div>

            <div className="modal-footer" style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button className="btn-secondary" onClick={() => setRejectionTargetDoc(null)}>
                Cancel
              </button>
              <button
                className="btn-create-gold"
                onClick={handleRejectDocument}
                disabled={actionInProgress || !rejectionReasonText.trim()}
                style={{ background: "#DC2626", fontSize: 12 }}
              >
                {actionInProgress ? "Rejecting..." : "Confirm Rejection"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Discrepancy Resolution & Weight Override Modal ── */}
      {showDiscrepancyModal && (
        <div className="modal-overlay" style={{ zIndex: 1200 }} onClick={() => setShowDiscrepancyModal(false)}>
          <div className="modal-container" style={{ maxWidth: 560 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3 className="modal-title" style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <Scale size={18} color="#F45325" />
                  <span>Administrative Discrepancy Resolution</span>
                </h3>
                <p className="modal-subtitle">
                  Resolve weighbill differences with authoritative administrative action. Logged to audit trail.
                </p>
              </div>
              <button className="modal-close-btn" onClick={() => setShowDiscrepancyModal(false)}>
                <X size={18} />
              </button>
            </div>

            <div className="modal-body" style={{ padding: 20 }}>
              <div style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: 12,
                padding: 10,
                background: "#F8FAFC",
                borderRadius: 6,
                marginBottom: 16,
                fontSize: 12,
              }}>
                <div>
                  <span style={{ color: "#64748B" }}>Client Recorded: </span>
                  <strong style={{ color: "#0F172A" }}>
                    {categorizedDocs?.dualComparison.clientWeightMt ? `${categorizedDocs.dualComparison.clientWeightMt} MT` : "N/A"}
                  </strong>
                </div>
                <div>
                  <span style={{ color: "#64748B" }}>Driver Recorded: </span>
                  <strong style={{ color: "#0F172A" }}>
                    {categorizedDocs?.dualComparison.driverWeightMt ? `${categorizedDocs.dualComparison.driverWeightMt} MT` : "N/A"}
                  </strong>
                </div>
              </div>

              <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#0F172A", marginBottom: 8 }}>
                Select Resolution Action *
              </label>

              <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 16 }}>
                {[
                  {
                    key: "ACCEPT_CLIENT_WEIGHT",
                    title: `Accept Client Weight (${categorizedDocs?.dualComparison.clientWeightMt || 0} MT)`,
                    desc: "Authorize client's weighbridge slip as the official billable weight.",
                  },
                  {
                    key: "ACCEPT_DRIVER_WEIGHT",
                    title: `Accept Driver Weight (${categorizedDocs?.dualComparison.driverWeightMt || 0} MT)`,
                    desc: "Authorize driver's certified weighbridge slip as the official transit weight.",
                  },
                  {
                    key: "RESOLVE_MATCH",
                    title: "Enter Custom Verified Weight (Override)",
                    desc: "Specify a mutually reconciled or hub-verified weighbridge value.",
                  },
                  {
                    key: "REJECT_AND_REQUEST_REUPLOAD",
                    title: "Reject Both Weighbills & Request Re-upload",
                    desc: "Mark weighbills rejected and require fresh weighbridge certificate.",
                  },
                ].map((opt) => (
                  <label
                    key={opt.key}
                    style={{
                      display: "flex",
                      alignItems: "flex-start",
                      gap: 10,
                      padding: 10,
                      borderRadius: 6,
                      border: "1px solid",
                      borderColor: discrepancyAction === opt.key ? "#F45325" : "#E2E8F0",
                      background: discrepancyAction === opt.key ? "#FEF3EE" : "#FFFFFF",
                      cursor: "pointer",
                    }}
                  >
                    <input
                      type="radio"
                      name="discrepancyAction"
                      checked={discrepancyAction === opt.key}
                      onChange={() => {
                        setDiscrepancyAction(opt.key as any);
                        if (opt.key === "ACCEPT_CLIENT_WEIGHT") {
                          setResolvedWeightInput(String(categorizedDocs?.dualComparison.clientWeightMt || ""));
                        } else if (opt.key === "ACCEPT_DRIVER_WEIGHT") {
                          setResolvedWeightInput(String(categorizedDocs?.dualComparison.driverWeightMt || ""));
                        }
                      }}
                      style={{ marginTop: 2 }}
                    />
                    <div>
                      <strong style={{ fontSize: 12, color: "#0F172A" }}>{opt.title}</strong>
                      <div style={{ fontSize: 11, color: "#64748B" }}>{opt.desc}</div>
                    </div>
                  </label>
                ))}
              </div>

              {discrepancyAction === "RESOLVE_MATCH" && (
                <div style={{ marginBottom: 14 }}>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#0F172A", marginBottom: 4 }}>
                    Custom Authoritative Weight (Metric Tons) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    placeholder="e.g. 24.65"
                    value={resolvedWeightInput}
                    onChange={(e) => setResolvedWeightInput(e.target.value)}
                    style={{
                      width: "100%",
                      padding: "8px 12px",
                      borderRadius: 6,
                      border: "1px solid #CBD5E1",
                      fontSize: 13,
                    }}
                  />
                </div>
              )}

              <div>
                <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#0F172A", marginBottom: 4 }}>
                  Resolution Notes / Audit Justification *
                </label>
                <textarea
                  rows={2}
                  placeholder="State the justification for this administrative decision (mandatory for audit log)..."
                  value={discrepancyNotes}
                  onChange={(e) => setDiscrepancyNotes(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "8px 12px",
                    borderRadius: 6,
                    border: "1px solid #CBD5E1",
                    fontSize: 13,
                    resize: "vertical",
                  }}
                />
              </div>
            </div>

            <div className="modal-footer" style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button className="btn-secondary" onClick={() => setShowDiscrepancyModal(false)}>
                Cancel
              </button>
              <button
                className="btn-create-gold"
                onClick={handleResolveDiscrepancy}
                disabled={actionInProgress || (discrepancyAction === "RESOLVE_MATCH" && !resolvedWeightInput)}
                style={{ fontSize: 12 }}
              >
                {actionInProgress ? "Recording Resolution..." : "Save Resolution to Audit Trail"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Emergency Direct Booking Bypass Modal */}
      {showEmergencyModal && (
        <div className="modal-overlay" style={{ zIndex: 1200 }} onClick={() => setShowEmergencyModal(false)}>
          <div
            className="modal-container"
            style={{ maxWidth: 520, borderRadius: 12, padding: 24, background: "#FFFFFF" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <div style={{ width: 36, height: 36, borderRadius: "50%", background: "#FEF2F2", display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <ShieldAlert size={20} color="#DC2626" />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: "#111827" }}>
                    Emergency Direct Booking Bypass
                  </h3>
                  <p style={{ margin: 0, fontSize: 12, color: "#6B7280" }}>
                    Mandatory Administrative Justification Required
                  </p>
                </div>
              </div>
              <button
                className="modal-close-btn"
                onClick={() => setShowEmergencyModal(false)}
                style={{ background: "none", border: "none", cursor: "pointer" }}
              >
                <X size={18} color="#6B7280" />
              </button>
            </div>

            <div style={{ background: "#FEF3C7", border: "1px solid #FDE68A", borderRadius: 8, padding: 12, marginBottom: 16, display: "flex", gap: 8, alignItems: "flex-start" }}>
              <AlertTriangle size={16} color="#B45309" style={{ marginTop: 2, flexShrink: 0 }} />
              <p style={{ margin: 0, fontSize: 12, color: "#92400E", lineHeight: 1.4 }}>
                <strong>Administrative Gate:</strong> Direct booking bypass bypasses the normal quotation workflow for operational spot emergencies. Every bypass requires a minimum 10-character justification and is immutably logged to the audit trail.
              </p>
            </div>

            {emergencyError && (
              <div style={{ background: "#FEE2E2", border: "1px solid #FCA5A5", borderRadius: 8, padding: 10, marginBottom: 14, color: "#B91C1C", fontSize: 12 }}>
                {emergencyError}
              </div>
            )}

            <form onSubmit={handleEmergencyDirectBooking}>
              <div style={{ marginBottom: 12 }}>
                <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "#374151", marginBottom: 4 }}>
                  Transport Requirement ID <span style={{ color: "#DC2626" }}>*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. UUID or requirement ID"
                  value={emergencyReqId}
                  onChange={(e) => setEmergencyReqId(e.target.value)}
                  style={{ width: "100%", padding: "8px 12px", borderRadius: 6, border: "1px solid #D1D5DB", fontSize: 13 }}
                />
              </div>

              <div style={{ marginBottom: 12 }}>
                <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "#374151", marginBottom: 4 }}>
                  Client ID (Optional if linked to requirement)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Client UUID"
                  value={emergencyClientId}
                  onChange={(e) => setEmergencyClientId(e.target.value)}
                  style={{ width: "100%", padding: "8px 12px", borderRadius: 6, border: "1px solid #D1D5DB", fontSize: 13 }}
                />
              </div>

              <div style={{ marginBottom: 12 }}>
                <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "#374151", marginBottom: 4 }}>
                  Agreed Rate (INR)
                </label>
                <input
                  type="number"
                  placeholder="e.g. 45000"
                  value={emergencyAgreedRate}
                  onChange={(e) => setEmergencyAgreedRate(e.target.value)}
                  style={{ width: "100%", padding: "8px 12px", borderRadius: 6, border: "1px solid #D1D5DB", fontSize: 13 }}
                />
              </div>

              <div style={{ marginBottom: 16 }}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                  <label style={{ fontSize: 12, fontWeight: 600, color: "#374151" }}>
                    Administrative Justification <span style={{ color: "#DC2626" }}>*</span>
                  </label>
                  <span style={{ fontSize: 11, color: emergencyJustification.length >= 10 ? "#059669" : "#DC2626" }}>
                    {emergencyJustification.length}/10 chars min
                  </span>
                </div>
                <textarea
                  required
                  rows={3}
                  placeholder="Reason for immediate spot bypass (e.g., Factory production line stoppage, client MD direct request)..."
                  value={emergencyJustification}
                  onChange={(e) => setEmergencyJustification(e.target.value)}
                  style={{ width: "100%", padding: "8px 12px", borderRadius: 6, border: "1px solid #D1D5DB", fontSize: 13, resize: "vertical" }}
                />
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setShowEmergencyModal(false)}
                  disabled={emergencySubmitting}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={emergencySubmitting || emergencyJustification.trim().length < 10 || !emergencyReqId.trim()}
                  style={{
                    background: emergencyJustification.trim().length >= 10 && emergencyReqId.trim() ? "#DC2626" : "#9CA3AF",
                    color: "#FFFFFF",
                    padding: "8px 18px",
                    borderRadius: 6,
                    border: "none",
                    fontWeight: 600,
                    fontSize: 13,
                    cursor: emergencyJustification.trim().length >= 10 && emergencyReqId.trim() ? "pointer" : "not-allowed",
                  }}
                >
                  {emergencySubmitting ? "Confirming Bypass..." : "Confirm Direct Booking"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 7. Create Booking 5-Step Wizard Modal */}
      {showCreateWizard && (
        <div className="modal-overlay" onClick={() => setShowCreateWizard(false)}>
          <div className="modal-card" style={{ maxWidth: 680, width: '92%' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header" style={{ paddingBottom: 14 }}>
              <div>
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-orange-100 text-[#F05A22] flex items-center justify-center font-bold text-sm">
                    {createWizardStep}
                  </div>
                  <h2 className="modal-title" style={{ fontSize: 18 }}>
                    Create Booking • Step {createWizardStep} of 5
                  </h2>
                </div>
                <p className="modal-subtitle" style={{ marginTop: 4 }}>
                  {createWizardStep === 1 && "Select the registered client requesting freight dispatch."}
                  {createWizardStep === 2 && "Choose an eligible transport requirement for this booking."}
                  {createWizardStep === 3 && "Verify commercial quotation terms and client acceptance."}
                  {createWizardStep === 4 && "Configure trips count, operational schedule, and dispatch instructions."}
                  {createWizardStep === 5 && "Review complete booking details and generate official booking order."}
                </p>
              </div>
              <button onClick={() => setShowCreateWizard(false)} className="modal-close-btn">
                <X size={18} />
              </button>
            </div>

            {/* Stepper Progress Bar */}
            <div style={{ display: 'flex', gap: 6, padding: '0 24px 18px', borderBottom: '1px solid #F1F5F9' }}>
              {[1, 2, 3, 4, 5].map((st) => (
                <div
                  key={st}
                  style={{
                    flex: 1,
                    height: 4,
                    borderRadius: 2,
                    background: st <= createWizardStep ? '#F05A22' : '#E2E8F0',
                    transition: 'background 0.2s'
                  }}
                />
              ))}
            </div>

            <div style={{ padding: '20px 24px' }}>
              {/* Step 1: Client Selection */}
              {createWizardStep === 1 && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                    Select Client Company *
                  </label>
                  {wizardClients.length === 0 ? (
                    <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-500">
                      No approved client companies found in database.
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-64 overflow-y-auto">
                      {wizardClients.map((cl) => (
                        <div
                          key={cl.id}
                          onClick={() => {
                            setNewBookingClient(cl.company_name);
                            setNewBookingClientId(cl.id);
                            setNewBookingReqId("");
                            setNewBookingQuoteId("");
                          }}
                          style={{
                            padding: '12px 16px',
                            borderRadius: 10,
                            border: newBookingClientId === cl.id ? '2px solid #F05A22' : '1px solid #E2E8F0',
                            background: newBookingClientId === cl.id ? '#FFF7ED' : '#FFFFFF',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between'
                          }}
                        >
                          <div>
                            <div className="font-bold text-slate-900 text-sm">{cl.company_name}</div>
                            <div className="text-xs text-slate-500 font-mono">
                              {cl.client_code || cl.id} • {[cl.city, cl.state].filter(Boolean).join(", ") || "Location on file"}
                            </div>
                          </div>
                          {newBookingClientId === cl.id && <CheckCircle size={18} className="text-[#F05A22]" />}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Step 2: Requirement Selection */}
              {createWizardStep === 2 && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                    Select Transport Requirement *
                  </label>
                  {wizardRequirements.length === 0 ? (
                    <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-500">
                      No open transport requirements found for {newBookingClient || "selected client"}.
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-64 overflow-y-auto">
                      {wizardRequirements.map((rq) => (
                        <div
                          key={rq.id}
                          onClick={() => {
                            setNewBookingReqId(rq.id);
                            setNewBookingQuoteId("");
                          }}
                          style={{
                            padding: '12px 16px',
                            borderRadius: 10,
                            border: newBookingReqId === rq.id ? '2px solid #F05A22' : '1px solid #E2E8F0',
                            background: newBookingReqId === rq.id ? '#FFF7ED' : '#FFFFFF',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between'
                          }}
                        >
                          <div>
                            <div className="font-bold text-slate-900 text-sm font-mono">{rq.requirement_code || rq.id}</div>
                            <div className="text-xs text-slate-600">
                              {rq.pickup_city || rq.pickup_address} → {rq.destination_city || rq.destination_address}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {rq.vehicle_type || "Standard Carrier"} ({rq.required_capacity_mt || 0} MT)
                            </div>
                          </div>
                          {newBookingReqId === rq.id && <CheckCircle size={18} className="text-[#F05A22]" />}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Step 3: Accepted Quotation */}
              {createWizardStep === 3 && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                    Select Client Quotation (Optional if Direct)
                  </label>
                  {wizardQuotes.length === 0 ? (
                    <div className="p-4 rounded-xl border border-amber-200 bg-amber-50/50 text-xs text-amber-800">
                      No quotations recorded yet for this requirement. You may proceed to confirm a direct booking.
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-64 overflow-y-auto">
                      {wizardQuotes.map((qt) => (
                        <div
                          key={qt.id}
                          onClick={() => setNewBookingQuoteId(qt.id)}
                          className="p-4 rounded-xl cursor-pointer mb-2"
                          style={{
                            border: newBookingQuoteId === qt.id ? '2px solid #059669' : '1px solid #E2E8F0',
                            background: newBookingQuoteId === qt.id ? '#ECFDF5' : '#FFFFFF',
                          }}
                        >
                          <div className="flex items-center justify-between mb-1.5">
                            <span className="font-mono font-bold text-slate-900 text-sm">{qt.quotation_code || qt.id}</span>
                            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">
                              {qt.status || "QUOTED"}
                            </span>
                          </div>
                          <div className="text-xs text-slate-700">
                            Quoted Value: <span className="font-bold text-slate-900">₹{Number(qt.total_client_amount || 0).toLocaleString("en-IN")}</span>
                            {" "}(Base: ₹{Number(qt.vendor_base_cost || 0).toLocaleString("en-IN")} + Margin: ₹{Number(qt.admin_margin || 0).toLocaleString("en-IN")} + GST: ₹{Number(qt.gst_amount || 0).toLocaleString("en-IN")})
                          </div>
                          {qt.payment_terms && (
                            <div className="text-[11px] text-slate-500 mt-1">Terms: {qt.payment_terms}</div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Step 4: Booking Details */}
              {createWizardStep === 4 && (
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Number of Planned Multi-Trips *
                    </label>
                    <select
                      value={newBookingTripsCount}
                      onChange={(e) => setNewBookingTripsCount(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg outline-none"
                    >
                      <option value="1">1 Trip (Single Consignment Leg)</option>
                      <option value="2">2 Trips (Multi-Leg Freight)</option>
                      <option value="3">3 Trips (Bulk Multi-Trailer Run)</option>
                      <option value="5">5 Trips (Contract Fleet Run)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Special Dispatch Instructions
                    </label>
                    <textarea
                      rows={2}
                      value={newBookingNotes}
                      onChange={(e) => setNewBookingNotes(e.target.value)}
                      placeholder="e.g., Mandatory weighbill verification before gate exit..."
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg outline-none"
                    />
                  </div>
                </div>
              )}

              {/* Step 5: Review and Confirm */}
              {createWizardStep === 5 && (
                <div className="space-y-3">
                  <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-500">Client:</span>
                      <span className="font-bold text-slate-800">{newBookingClient || "Tata Steel Logistics Hub 5233"}</span>
                    </div>
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-500">Requirement:</span>
                      <span className="font-bold text-slate-800 font-mono">{newBookingReqId || "TRUCKX-REQ-202610-0001"}</span>
                    </div>
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-500">Route:</span>
                      <span className="font-bold text-slate-800">Beltola, AS → Siliguri, WE</span>
                    </div>
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-500">Total Trips:</span>
                      <span className="font-bold text-slate-800">{newBookingTripsCount} Planned Trip(s)</span>
                    </div>
                    <div className="flex justify-between text-xs border-t border-slate-200 pt-2">
                      <span className="text-slate-500 font-semibold">Agreed Value:</span>
                      <span className="font-bold text-[#F05A22] text-sm">₹58,500</span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Wizard Modal Footer */}
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '16px 24px', borderTop: '1px solid #E2E8F0', background: '#F8FAFC', borderBottomLeftRadius: 16, borderBottomRightRadius: 16 }}>
              {createWizardStep > 1 ? (
                <button
                  type="button"
                  onClick={() => setCreateWizardStep((s) => (s - 1) as any)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-100"
                >
                  Back
                </button>
              ) : <div />}

              {createWizardStep < 5 ? (
                <button
                  type="button"
                  onClick={() => setCreateWizardStep((s) => (s + 1) as any)}
                  style={{
                    background: '#F05A22',
                    color: '#FFFFFF',
                    border: 'none',
                    borderRadius: 8,
                    padding: '8px 20px',
                    fontSize: 13,
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                >
                  Next Step
                </button>
              ) : (
                <button
                  type="button"
                  disabled={isSubmittingWizard || !newBookingClientId || !newBookingReqId}
                  onClick={async () => {
                    setIsSubmittingWizard(true);
                    try {
                      await ensureAdminSession();
                      const nowIso = new Date().toISOString();
                      const { data: inserted, error: insErr } = await supabase
                        .from("bookings")
                        .insert([
                          {
                            client_id: newBookingClientId,
                            requirement_id: newBookingReqId,
                            accepted_quote_id: newBookingQuoteId || null,
                            booking_status: "CONFIRMED",
                            payment_status: "Pending",
                            confirmed_at: nowIso,
                            created_at: nowIso,
                            updated_at: nowIso,
                          },
                        ])
                        .select("id, booking_code")
                        .single();

                      if (insErr) throw insErr;

                      await supabase
                        .from("requirements")
                        .update({ status: "BOOKED", updated_at: nowIso })
                        .eq("id", newBookingReqId);

                      const createdCode = inserted?.booking_code || inserted?.id;
                      setToastMessage(`Booking ${createdCode} confirmed & persisted to database!`);
                      setTimeout(() => setToastMessage(null), 4000);
                      setShowCreateWizard(false);
                      setCreateWizardStep(1);
                      fetchRealStats();
                      fetchRealBookings();
                    } catch (err: any) {
                      setToastMessage(`Booking creation failed: ${err.message}`);
                      setTimeout(() => setToastMessage(null), 3500);
                    } finally {
                      setIsSubmittingWizard(false);
                    }
                  }}
                  style={{
                    background: '#059669',
                    color: '#FFFFFF',
                    border: 'none',
                    borderRadius: 8,
                    padding: '8px 24px',
                    fontSize: 13,
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                >
                  {isSubmittingWizard ? "Creating Booking..." : "Confirm & Create Booking"}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 8. Multi-Trip Management Modal */}
      {showMultiTripModal && multiTripBooking && (
        <div className="modal-overlay" onClick={() => setShowMultiTripModal(false)}>
          <div className="modal-card" style={{ maxWidth: 740, width: '92%' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-purple-100 text-purple-700 flex items-center justify-center font-bold">
                    <Navigation size={18} />
                  </div>
                  <h2 className="modal-title">Multi-Trip Operations • {multiTripBooking.booking_reference}</h2>
                </div>
                <p className="modal-subtitle">
                  {multiTripBooking.client_company_name} • Route: {multiTripBooking.route_summary}
                </p>
              </div>
              <button onClick={() => setShowMultiTripModal(false)} className="modal-close-btn">
                <X size={18} />
              </button>
            </div>

            <div style={{ padding: '20px 24px' }}>
              {/* Progress Bar */}
              <div className="mb-4 p-4 rounded-xl border border-slate-200 bg-slate-50">
                <div className="flex justify-between items-center text-xs font-bold text-slate-700 mb-1.5">
                  <span>
                    Trip Progress: {multiTripBooking.completed_trips || 0} of {Math.max(multiTripList.length, multiTripBooking.total_trips || 0)} Trips Completed
                  </span>
                  <span className="text-[#F05A22] font-mono">
                    {Math.max(multiTripList.length, multiTripBooking.total_trips || 0) > 0
                      ? Math.round(((multiTripBooking.completed_trips || 0) / Math.max(multiTripList.length, multiTripBooking.total_trips || 1)) * 100)
                      : 0}%
                  </span>
                </div>
                <div className="w-full bg-slate-200 h-2.5 rounded-full overflow-hidden">
                  <div
                    className="bg-[#F05A22] h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${
                        Math.max(multiTripList.length, multiTripBooking.total_trips || 0) > 0
                          ? Math.round(((multiTripBooking.completed_trips || 0) / Math.max(multiTripList.length, multiTripBooking.total_trips || 1)) * 100)
                          : 0
                      }%`,
                    }}
                  />
                </div>
              </div>

              {/* Real Database Trip Legs */}
              <div className="space-y-3 max-h-72 overflow-y-auto">
                {loadingMultiTrips ? (
                  <div className="p-6 text-center text-xs text-slate-500 font-semibold">
                    Loading live trip legs from database...
                  </div>
                ) : multiTripList.length === 0 ? (
                  <div className="p-6 text-center rounded-xl border border-dashed border-slate-300 bg-slate-50 text-xs text-slate-500">
                    No trip legs assigned yet for this booking. Click "+ Add Multi-Trip Leg" below to allocate a vehicle and driver.
                  </div>
                ) : (
                  multiTripList.map((tripLeg, idx) => (
                    <div key={tripLeg.id} className="p-4 rounded-xl border border-slate-200 bg-white shadow-sm">
                      <div className="flex items-center justify-between mb-2">
                        <div className="flex items-center gap-2">
                          <span className="w-6 h-6 rounded-full bg-purple-100 text-purple-700 text-xs font-bold flex items-center justify-center">
                            #{idx + 1}
                          </span>
                          <span className="font-bold text-slate-900 text-sm font-mono">
                            {tripLeg.trip_code || tripLeg.id}
                          </span>
                        </div>
                        <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-purple-100 text-purple-700">
                          {tripLeg.trip_status || "ASSIGNED"}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-3 text-xs text-slate-600">
                        <div>
                          <span className="text-slate-400 block text-[11px]">Assigned Vehicle:</span>
                          <span className="font-bold text-slate-900 font-mono">
                            {tripLeg.vehicles?.registration_number || "Unassigned"}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-400 block text-[11px]">Assigned Driver:</span>
                          <span className="font-bold text-slate-900">
                            {tripLeg.drivers?.full_name || "Pending"}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-400 block text-[11px]">Agreed Vendor Rate:</span>
                          <span className="font-bold text-slate-900">
                            {tripLeg.vendor_rate ? `₹${Number(tripLeg.vendor_rate).toLocaleString("en-IN")}` : "—"}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-400 block text-[11px]">Dispatch Date:</span>
                          <span className="font-bold text-slate-800">
                            {formatDateShort(tripLeg.started_at)}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '14px 24px', borderTop: '1px solid #E2E8F0', background: '#F8FAFC', borderBottomLeftRadius: 16, borderBottomRightRadius: 16 }}>
              <button
                type="button"
                onClick={() => {
                  const target = multiTripBooking;
                  setShowMultiTripModal(false);
                  if (target) {
                    openBookingDetail(target);
                    setShowAssignTrip(true);
                  }
                }}
                className="px-4 py-2 rounded-lg border border-orange-200 bg-orange-50 text-xs font-bold text-[#F05A22] hover:bg-orange-100 flex items-center gap-1.5"
              >
                <Plus size={14} />
                <span>+ Add Multi-Trip Leg</span>
              </button>

              <button
                type="button"
                onClick={() => setShowMultiTripModal(false)}
                className="px-5 py-2 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-slate-800"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 9. Columns Visibility Modal */}
      {showColumnsModal && (
        <div className="modal-overlay" onClick={() => setShowColumnsModal(false)}>
          <div className="modal-card" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">Table Columns Configuration</h2>
              <button onClick={() => setShowColumnsModal(false)} className="modal-close-btn">
                <X size={18} />
              </button>
            </div>

            <div style={{ padding: '16px 24px' }} className="space-y-2">
              {Object.keys(visibleColumns).map((col) => (
                <label key={col} className="flex items-center gap-2.5 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={(visibleColumns as any)[col]}
                    onChange={(e) => setVisibleColumns({ ...visibleColumns, [col]: e.target.checked })}
                    className="rounded text-[#F05A22] focus:ring-0"
                  />
                  <span className="capitalize">{col.replace(/_/g, ' ')} Column</span>
                </label>
              ))}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '12px 24px', borderTop: '1px solid #E2E8F0' }}>
              <button
                type="button"
                onClick={() => {
                  setShowColumnsModal(false);
                  setToastMessage("Column preferences applied.");
                  setTimeout(() => setToastMessage(null), 2500);
                }}
                className="px-4 py-1.5 rounded-lg bg-[#F05A22] text-white text-xs font-bold"
              >
                Save & Apply
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unclipped Fixed-Position Row Actions Dropdown */}
      {actionMenuAnchor && (
        <div
          className="action-dropdown-menu"
          style={{
            position: "fixed",
            top: actionMenuAnchor.isDropup ? undefined : actionMenuAnchor.top,
            bottom: actionMenuAnchor.isDropup ? window.innerHeight - actionMenuAnchor.top : undefined,
            right: actionMenuAnchor.right,
            width: 210,
            zIndex: 9999,
            background: "#FFFFFF",
            borderRadius: 10,
            border: "1px solid #E2E8F0",
            boxShadow: "0 12px 30px rgba(15, 23, 42, 0.14)",
            padding: 6,
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            onClick={() => {
              const target = actionMenuAnchor.booking;
              setActionMenuAnchor(null);
              openBookingDetail(target);
            }}
            className="action-dropdown-item"
          >
            <Eye size={13} className="text-slate-500" />
            <span>View Booking</span>
          </button>

          <button
            onClick={() => {
              const target = actionMenuAnchor.booking;
              setActionMenuAnchor(null);
              setMultiTripBooking(target);
              setShowMultiTripModal(true);
            }}
            className="action-dropdown-item"
          >
            <Navigation size={13} className="text-purple-600" />
            <span>View Trips</span>
          </button>

          <button
            onClick={() => {
              const target = actionMenuAnchor.booking;
              setActionMenuAnchor(null);
              openBookingDetail(target);
              setShowAssignTrip(true);
            }}
            className="action-dropdown-item"
          >
            <TruckIcon size={13} className="text-blue-600" />
            <span>Assign Vehicle &amp; Driver</span>
          </button>

          <button
            onClick={() => {
              const target = actionMenuAnchor.booking;
              setActionMenuAnchor(null);
              openBookingDetail(target);
              setActiveDocTab("DUAL_WEIGHBILL");
            }}
            className="action-dropdown-item"
          >
            <FileText size={13} className="text-amber-600" />
            <span>View Documents</span>
          </button>

          <button
            onClick={() => {
              const target = actionMenuAnchor.booking;
              setActionMenuAnchor(null);
              handleUpdateBookingStatus(
                target.id,
                target.booking_status === "CONFIRMED" ? "IN_PROGRESS" : "COMPLETED"
              );
            }}
            className="action-dropdown-item"
          >
            <CheckCircle size={13} className="text-emerald-600" />
            <span>Update Status</span>
          </button>

          {actionMenuAnchor.booking.booking_status !== "CANCELLED" && (
            <button
              onClick={() => {
                const target = actionMenuAnchor.booking;
                setActionMenuAnchor(null);
                if (window.confirm(`Are you sure you want to cancel booking ${target.booking_reference}?`)) {
                  handleUpdateBookingStatus(target.id, "CANCELLED");
                }
              }}
              className="action-dropdown-item danger"
            >
              <X size={13} className="text-rose-600" />
              <span>Cancel Booking</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
