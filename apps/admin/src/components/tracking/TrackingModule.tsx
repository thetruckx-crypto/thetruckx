import React, { useState, useEffect, useCallback } from "react";
import {
  Search, AlertTriangle, CheckCircle2, Truck, RefreshCw, Navigation,
  Loader2, ChevronLeft, ChevronRight, Eye, MapPin, User, Building2,
  Clock, RotateCcw, ArrowRight, FileText
} from "lucide-react";
import { supabase } from "../../utils/supabase";
import { formatDisplayId } from "../../utils/idGenerator";

export interface Trip {
  id: string;
  booking_id: string;
  vehicle_id: string;
  driver_id: string;
  vendor_id?: string;
  trip_status: string;
  effective_status?: string;
  created_at: string;
  updated_at?: string;
  started_at?: string;
  completed_at?: string;
  trip_reference?: string;
  booking_reference?: string;
  vehicle_registration?: string;
  vehicle_type?: string;
  driver_name?: string;
  driver_mobile?: string;
  vendor_name?: string;
  client_name?: string;
  origin?: string;
  destination?: string;
  doc_count?: number;
  has_active_exception?: boolean;
}

interface TrackingModuleProps {
  onNavigateToTripDetail?: (tripId: string) => void;
}

const ITEMS_PER_PAGE = 10;

const STAGE_RANK: Record<string, number> = {
  CREATED: 0,
  LORRY_ASSIGNED: 0,
  DRIVER_ACCEPTED: 1,
  VEHICLE_READY: 1,
  STARTED_TOWARDS_PICKUP: 2,
  DISPATCHED: 2,
  REACHED_PICKUP: 3,
  AT_LOADING: 3,
  LOADING: 4,
  LOADING_STARTED: 4,
  LOADING_COMPLETED: 5,
  TRIP_STARTED: 6,
  IN_TRANSIT: 7,
  REACHED_DESTINATION: 8,
  AT_UNLOADING: 8,
  PENDING_UNLOADING: 8,
  UNLOADING: 9,
  UNLOADING_STARTED: 9,
  UNLOADING_COMPLETED: 10,
  POD_UPLOADED: 10,
  DELIVERED: 11,
  COMPLETED: 11,
};

const STAGE_LABELS: Record<string, string> = {
  CREATED: "Booking Created",
  LORRY_ASSIGNED: "Lorry Assigned",
  DRIVER_ACCEPTED: "Driver Accepted",
  VEHICLE_READY: "Vehicle Ready",
  STARTED_TOWARDS_PICKUP: "Started Towards Pickup",
  DISPATCHED: "Dispatched",
  REACHED_PICKUP: "Reached Pickup",
  AT_LOADING: "Reached Pickup",
  LOADING: "Loading Started",
  LOADING_STARTED: "Loading Started",
  LOADING_COMPLETED: "Loading Completed",
  TRIP_STARTED: "Trip Started",
  IN_TRANSIT: "In Transit",
  REACHED_DESTINATION: "Reached Destination",
  AT_UNLOADING: "Reached Destination",
  PENDING_UNLOADING: "Reached Destination",
  UNLOADING: "Unloading Started",
  UNLOADING_STARTED: "Unloading Started",
  UNLOADING_COMPLETED: "Unloading Completed",
  POD_UPLOADED: "POD Uploaded",
  DELIVERED: "Delivery Completed",
  COMPLETED: "Delivery Completed",
  DRIVER_REJECTED: "Driver Rejected",
  CANCELLED: "Cancelled",
};

function getStageRank(status?: string | null): number {
  const key = String(status || "LORRY_ASSIGNED").toUpperCase();
  return key in STAGE_RANK ? STAGE_RANK[key] : 0;
}

function getStageProgressPct(status?: string | null): number {
  const rank = getStageRank(status);
  return Math.min(100, Math.max(8, Math.round(((rank + 1) / 12) * 100)));
}

function formatTripReference(id: string, createdAt: string, tripCode?: string) {
  if (tripCode && tripCode.startsWith("TRUCKX-TR-")) return tripCode;
  if (!id) return formatDisplayId("TR", null, createdAt);
  if (id.startsWith("TRUCKX-TR-")) return id;
  return formatDisplayId("TR", id, createdAt);
}

function getStatusStyle(status: string) {
  const key = String(status || "").toUpperCase();
  const label = STAGE_LABELS[key] || key.replace(/_/g, " ");
  if (key === "DELIVERED" || key === "COMPLETED") {
    return { bg: "#ECFDF5", text: "#059669", border: "#A7F3D0", label };
  }
  if (key === "DRIVER_REJECTED" || key === "CANCELLED") {
    return { bg: "#FEF2F2", text: "#DC2626", border: "#FECACA", label };
  }
  if (["REACHED_DESTINATION", "AT_UNLOADING", "UNLOADING", "UNLOADING_STARTED", "UNLOADING_COMPLETED", "PENDING_UNLOADING"].includes(key)) {
    return { bg: "#F5F3FF", text: "#7C3AED", border: "#DDD6FE", label };
  }
  return { bg: "#FFF7ED", text: "#EA580C", border: "#FED7AA", label };
}

export const TrackingModule: React.FC<TrackingModuleProps> = ({
  onNavigateToTripDetail,
}) => {
  const [trips, setTrips] = useState<Trip[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [page, setPage] = useState(1);

  const fetchTrips = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const { data: tripsData, error: tErr } = await supabase
        .from("trips")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100);

      if (tErr) throw tErr;
      if (!tripsData || tripsData.length === 0) {
        setTrips([]);
        return;
      }

      const bookingIds = [...new Set(tripsData.map((t) => t.booking_id).filter(Boolean))];
      const vehicleIds = [...new Set(tripsData.map((t) => t.vehicle_id).filter(Boolean))];
      const driverIds = [...new Set(tripsData.map((t) => t.driver_id).filter(Boolean))];
      const tripIds = tripsData.map((t) => t.id);

      const [bookingsRes, vehiclesRes, driversRes, exceptionsRes, wpRes, docsRes] = await Promise.all([
        bookingIds.length > 0 ? supabase.from("bookings").select("*").in("id", bookingIds) : Promise.resolve({ data: [] }),
        vehicleIds.length > 0 ? supabase.from("vehicles").select("*").in("id", vehicleIds) : Promise.resolve({ data: [] }),
        driverIds.length > 0 ? supabase.from("drivers").select("*").in("id", driverIds) : Promise.resolve({ data: [] }),
        supabase.from("exceptions").select("id, trip_id, status").in("trip_id", tripIds).eq("status", "OPEN"),
        supabase.from("trip_waypoint_events").select("*").in("trip_id", tripIds).order("triggered_at", { ascending: true }),
        supabase.from("documents").select("id, reference_id").in("reference_id", tripIds),
      ]);

      const bookingMap = new Map<string, any>((bookingsRes.data || []).map((b: any) => [b.id, b]));
      const vehicleMap = new Map<string, any>((vehiclesRes.data || []).map((v: any) => [v.id, v]));
      const driverMap = new Map<string, any>((driversRes.data || []).map((d: any) => [d.id, d]));

      const allVendorIds = [
        ...new Set(
          tripsData
            .map((t) => t.vendor_id || vehicleMap.get(t.vehicle_id)?.vendor_id || bookingMap.get(t.booking_id)?.vendor_id)
            .filter(Boolean)
        ),
      ];
      const reqIds = [...new Set((bookingsRes.data || []).map((b: any) => b.requirement_id).filter(Boolean))];

      const [vendorsRes, reqsRes] = await Promise.all([
        allVendorIds.length > 0 ? supabase.from("vendor_companies").select("*").in("id", allVendorIds) : Promise.resolve({ data: [] }),
        reqIds.length > 0 ? supabase.from("requirements").select("*").in("id", reqIds) : Promise.resolve({ data: [] }),
      ]);

      const vendorMap = new Map<string, any>((vendorsRes.data || []).map((vd: any) => [vd.id, vd]));
      const reqMap = new Map<string, any>((reqsRes.data || []).map((r: any) => [r.id, r]));

      const allClientIds = [
        ...new Set(
          [
            ...(bookingsRes.data || []).map((b: any) => b.client_id),
            ...(reqsRes.data || []).map((r: any) => r.client_id),
          ].filter(Boolean)
        ),
      ];
      const clientsRes =
        allClientIds.length > 0
          ? await supabase.from("client_companies").select("*").in("id", allClientIds)
          : { data: [] };
      const clientMap = new Map<string, any>((clientsRes.data || []).map((c: any) => [c.id, c]));

      const exceptionMap = new Map<string, boolean>();
      (exceptionsRes.data || []).forEach((e: any) => exceptionMap.set(e.trip_id, true));

      const latestWpMap = new Map<string, string>();
      (wpRes.data || []).forEach((wp: any) => {
        const prev = latestWpMap.get(wp.trip_id);
        if (!prev || getStageRank(wp.event_type) >= getStageRank(prev)) {
          latestWpMap.set(wp.trip_id, wp.event_type);
        }
      });

      const docCountMap = new Map<string, number>();
      (docsRes.data || []).forEach((d: any) => {
        docCountMap.set(d.reference_id, (docCountMap.get(d.reference_id) || 0) + 1);
      });

      const enriched: Trip[] = tripsData.map((t) => {
        const booking = bookingMap.get(t.booking_id);
        const req = booking ? reqMap.get(booking.requirement_id) : null;
        const vehicle = vehicleMap.get(t.vehicle_id);
        const driver = driverMap.get(t.driver_id);
        const resolvedVendorId = t.vendor_id || vehicle?.vendor_id || booking?.vendor_id;
        const vendor = resolvedVendorId ? vendorMap.get(resolvedVendorId) : null;
        const resolvedClientId = booking?.client_id || req?.client_id || t.client_id;
        const client = resolvedClientId ? clientMap.get(resolvedClientId) : null;

        const wpStatus = latestWpMap.get(t.id);
        const effectiveStatus =
          wpStatus && getStageRank(wpStatus) >= getStageRank(t.trip_status)
            ? wpStatus
            : t.trip_status || "LORRY_ASSIGNED";

        return {
          ...t,
          effective_status: effectiveStatus,
          trip_reference: formatTripReference(t.id, t.created_at, t.trip_code),
          booking_reference: booking?.booking_code?.startsWith("TRUCKX-BK-")
            ? booking.booking_code
            : t.booking_id
              ? formatDisplayId("BK", t.booking_id, booking?.created_at || t.created_at)
              : "N/A",
          vehicle_registration: vehicle?.registration_number || "Unassigned",
          vehicle_type: vehicle?.vehicle_type || "",
          driver_name: driver?.full_name || driver?.name || "Unassigned",
          driver_mobile: driver?.mobile || driver?.phone || "",
          vendor_name: vendor?.vendor_name || "Unassigned",
          client_name: client?.company_name || "Client Enterprise",
          origin: req?.pickup_address || req?.origin || t.pickup_address || "Pickup Terminal",
          destination: req?.destination_address || req?.destination || t.destination_address || "Delivery Terminal",
          doc_count: docCountMap.get(t.id) || 0,
          has_active_exception: exceptionMap.has(t.id),
        };
      });

      setTrips(enriched);
    } catch (err: any) {
      console.error("Error fetching trips:", err);
      if (!silent) setError(err.message || "Failed to load trips");
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTrips(false);

    const channel = supabase
      .channel("tracking_module_live")
      .on("postgres_changes", { event: "*", schema: "public", table: "trips" }, () => fetchTrips(true))
      .on("postgres_changes", { event: "*", schema: "public", table: "trip_waypoint_events" }, () => fetchTrips(true))
      .on("postgres_changes", { event: "*", schema: "public", table: "documents" }, () => fetchTrips(true))
      .subscribe();

    const syncTimer = window.setInterval(() => fetchTrips(true), 6000);
    return () => {
      supabase.removeChannel(channel);
      window.clearInterval(syncTimer);
    };
  }, [fetchTrips]);

  const classifyBucket = (status?: string): "IN_TRANSIT" | "UNLOADING" | "DELIVERED" => {
    const key = String(status || "").toUpperCase();
    if (["DELIVERED", "COMPLETED"].includes(key)) return "DELIVERED";
    if (["REACHED_DESTINATION", "AT_UNLOADING", "UNLOADING", "UNLOADING_STARTED", "UNLOADING_COMPLETED", "PENDING_UNLOADING", "POD_UPLOADED"].includes(key)) {
      return "UNLOADING";
    }
    return "IN_TRANSIT";
  };

  const kpis = {
    total: trips.length,
    inTransit: trips.filter((t) => classifyBucket(t.effective_status) === "IN_TRANSIT").length,
    unloading: trips.filter((t) => classifyBucket(t.effective_status) === "UNLOADING").length,
    delivered: trips.filter((t) => classifyBucket(t.effective_status) === "DELIVERED").length,
  };

  const filteredTrips = trips.filter((t) => {
    if (statusFilter !== "ALL" && classifyBucket(t.effective_status) !== statusFilter) {
      return false;
    }
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      (t.trip_reference || "").toLowerCase().includes(q) ||
      (t.booking_reference || "").toLowerCase().includes(q) ||
      (t.vehicle_registration || "").toLowerCase().includes(q) ||
      (t.driver_name || "").toLowerCase().includes(q) ||
      (t.vendor_name || "").toLowerCase().includes(q) ||
      (t.client_name || "").toLowerCase().includes(q) ||
      (t.origin || "").toLowerCase().includes(q) ||
      (t.destination || "").toLowerCase().includes(q)
    );
  });

  const totalPages = Math.max(1, Math.ceil(filteredTrips.length / ITEMS_PER_PAGE));
  const paginatedTrips = filteredTrips.slice((page - 1) * ITEMS_PER_PAGE, page * ITEMS_PER_PAGE);

  const handleReset = () => {
    setSearchQuery("");
    setStatusFilter("ALL");
    setPage(1);
  };

  return (
    <div className="cli-dir-wrapper" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Breadcrumb */}
      <div className="page-breadcrumb" style={{ marginBottom: 0 }}>
        <span>Trip Execution</span>
        <span className="breadcrumb-sep">›</span>
        <span className="breadcrumb-current">Trip Tracking</span>
      </div>

      {/* Gradient Hero Header Card (Matching Reference Design) */}
      <div
        style={{
          background: "linear-gradient(135deg, #FFF7ED 0%, #FFFFFF 55%, #FFEDD5 100%)",
          border: "1px solid #FED7AA",
          borderRadius: 16,
          padding: "20px 24px",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 16,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 16, minWidth: 0 }}>
          <div
            style={{
              width: 50,
              height: 50,
              borderRadius: 14,
              background: "#F05A22",
              color: "#FFFFFF",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
              boxShadow: "0 4px 12px rgba(240, 90, 34, 0.25)",
            }}
          >
            <Truck size={24} />
          </div>
          <div>
            <h1 style={{ fontSize: "1.35rem", fontWeight: 800, color: "#0F172A", margin: 0 }}>
              Live Trip Tracking & Execution
            </h1>
            <p style={{ margin: "4px 0 0", fontSize: 13, color: "#475569", maxWidth: 620 }}>
              Monitor real-time trip progress, assigned vehicles, drivers, vendors, and delivery milestones in one dedicated workspace.
            </p>
          </div>
        </div>

        <button
          onClick={() => fetchTrips(false)}
          disabled={loading}
          style={{
            height: 38,
            padding: "0 16px",
            borderRadius: 10,
            border: "1px solid #CBD5E1",
            background: "#FFFFFF",
            color: "#0F172A",
            fontSize: 13,
            fontWeight: 700,
            cursor: "pointer",
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
          }}
        >
          <RefreshCw size={14} className={loading ? "spin-animation" : ""} />
          <span>Refresh</span>
        </button>
      </div>

      {/* 4 Summary KPI Cards */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
          gap: 14,
        }}
      >
        {[
          {
            id: "ALL",
            label: "Total Trips",
            value: kpis.total,
            icon: <Truck size={20} color="#F05A22" />,
            iconBg: "#FFF7ED",
          },
          {
            id: "IN_TRANSIT",
            label: "Active / In Transit",
            value: kpis.inTransit,
            icon: <Navigation size={20} color="#D97706" />,
            iconBg: "#FFFBEB",
          },
          {
            id: "UNLOADING",
            label: "At Destination / Unloading",
            value: kpis.unloading,
            icon: <Clock size={20} color="#7C3AED" />,
            iconBg: "#F5F3FF",
          },
          {
            id: "DELIVERED",
            label: "Delivered / Completed",
            value: kpis.delivered,
            icon: <CheckCircle2 size={20} color="#059669" />,
            iconBg: "#ECFDF5",
          },
        ].map((card) => {
          const active = statusFilter === card.id;
          return (
            <div
              key={card.id}
              onClick={() => {
                setStatusFilter(card.id === "ALL" ? "ALL" : active ? "ALL" : card.id);
                setPage(1);
              }}
              style={{
                background: "#FFFFFF",
                borderRadius: 14,
                border: active ? "1.5px solid #F05A22" : "1px solid #E2E8F0",
                padding: "16px 18px",
                display: "flex",
                alignItems: "center",
                gap: 14,
                cursor: "pointer",
                boxShadow: active ? "0 4px 14px rgba(240, 90, 34, 0.1)" : "0 1px 3px rgba(15, 23, 42, 0.04)",
              }}
            >
              <div
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 12,
                  background: card.iconBg,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                {card.icon}
              </div>
              <div>
                <div style={{ fontSize: 12, fontWeight: 600, color: "#64748B" }}>{card.label}</div>
                <div style={{ fontSize: 22, fontWeight: 800, color: "#0F172A", marginTop: 2 }}>{card.value}</div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Search & Filter Toolbar */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 12,
          flexWrap: "wrap",
          background: "#FFFFFF",
          border: "1px solid #E2E8F0",
          borderRadius: 12,
          padding: "10px 14px",
        }}
      >
        <div style={{ flex: 1, minWidth: 240, position: "relative", display: "flex", alignItems: "center" }}>
          <Search size={16} color="#94A3B8" style={{ position: "absolute", left: 12 }} />
          <input
            type="text"
            placeholder="Search by Trip ID, Booking ID, Vehicle, Driver, Vendor, or Route..."
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setPage(1);
            }}
            style={{
              width: "100%",
              height: 38,
              paddingLeft: 36,
              paddingRight: 12,
              borderRadius: 8,
              border: "1px solid #E2E8F0",
              background: "#F8FAFC",
              fontSize: 13,
              color: "#0F172A",
              outline: "none",
            }}
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          style={{
            height: 38,
            padding: "0 12px",
            borderRadius: 8,
            border: "1px solid #E2E8F0",
            background: "#FFFFFF",
            fontSize: 13,
            fontWeight: 600,
            color: "#0F172A",
          }}
        >
          <option value="ALL">All Trip States</option>
          <option value="IN_TRANSIT">Active / In Transit</option>
          <option value="UNLOADING">At Destination / Unloading</option>
          <option value="DELIVERED">Delivered / Completed</option>
        </select>

        <button
          onClick={handleReset}
          style={{
            height: 38,
            padding: "0 14px",
            borderRadius: 8,
            border: "1px solid #E2E8F0",
            background: "#FFFFFF",
            color: "#475569",
            fontSize: 13,
            fontWeight: 600,
            cursor: "pointer",
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
          }}
        >
          <RotateCcw size={14} />
          <span>Reset</span>
        </button>
      </div>

      {/* Trip Cards List (Matching Vendor Document Approvals Card Layout) */}
      {loading ? (
        <div className="empty-state-box" style={{ background: "#FFFFFF", borderRadius: 14, padding: 48 }}>
          <Loader2 size={40} style={{ animation: "spin 1s linear infinite", color: "#F05A22" }} />
          <p style={{ color: "#64748B", marginTop: 12 }}>Loading live trips...</p>
        </div>
      ) : error ? (
        <div className="alert-error-bar">
          <AlertTriangle size={16} />
          <span>Error: {error}</span>
        </div>
      ) : paginatedTrips.length === 0 ? (
        <div className="empty-state-box" style={{ background: "#FFFFFF", borderRadius: 14, padding: 48, border: "1px solid #E2E8F0" }}>
          <Truck size={40} color="#94A3B8" />
          <h4 style={{ margin: "12px 0 4px", color: "#0F172A" }}>No Trips Found</h4>
          <p style={{ color: "#64748B", margin: 0, fontSize: 13 }}>No trips match the selected filter or search query.</p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {paginatedTrips.map((trip) => {
            const st = getStatusStyle(trip.effective_status || trip.trip_status);
            const progressPct = getStageProgressPct(trip.effective_status || trip.trip_status);

            return (
              <div
                key={trip.id}
                style={{
                  background: "#FFFFFF",
                  borderRadius: 16,
                  border: "1px solid #E2E8F0",
                  padding: "18px 20px",
                  boxShadow: "0 1px 4px rgba(15, 23, 42, 0.04)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 14,
                }}
              >
                {/* Card Header: Trip ID + Status Badge on Left, Progress % + Bar on Right */}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                    <div
                      style={{
                        width: 44,
                        height: 44,
                        borderRadius: 12,
                        background: "#FFF7ED",
                        border: "1px solid #FED7AA",
                        color: "#F05A22",
                        fontWeight: 800,
                        fontSize: 14,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                      }}
                    >
                      TR
                    </div>
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                        <span style={{ fontSize: 16, fontWeight: 800, color: "#0F172A" }}>
                          {trip.trip_reference}
                        </span>
                        <span
                          style={{
                            padding: "3px 10px",
                            borderRadius: 999,
                            fontSize: 11.5,
                            fontWeight: 700,
                            background: st.bg,
                            color: st.text,
                            border: `1px solid ${st.border}`,
                          }}
                        >
                          {st.label}
                        </span>
                        {trip.has_active_exception && (
                          <span
                            style={{
                              padding: "3px 8px",
                              borderRadius: 999,
                              fontSize: 11,
                              fontWeight: 700,
                              background: "#FEF2F2",
                              color: "#DC2626",
                              border: "1px solid #FECACA",
                            }}
                          >
                            ⚠ Active Exception
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: 12, color: "#64748B", marginTop: 2 }}>
                        Booking: <strong style={{ color: "#334155" }}>{trip.booking_reference}</strong>
                      </div>
                    </div>
                  </div>

                  {/* Progress % + Bar */}
                  <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 220 }}>
                    <span style={{ fontSize: 13, fontWeight: 800, color: "#F05A22", whiteSpace: "nowrap" }}>
                      {progressPct}% Progress
                    </span>
                    <div style={{ flex: 1, height: 7, borderRadius: 999, background: "#F1F5F9", overflow: "hidden", minWidth: 110 }}>
                      <div
                        style={{
                          height: "100%",
                          width: `${progressPct}%`,
                          background: progressPct === 100 ? "#10B981" : "#F05A22",
                          borderRadius: 999,
                        }}
                      />
                    </div>
                  </div>
                </div>

                {/* 5-Column Info Strip */}
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(5, minmax(0, 1fr))",
                    gap: 14,
                    padding: "14px 16px",
                    borderRadius: 12,
                    background: "#F8FAFC",
                    border: "1px solid #F1F5F9",
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 11, fontWeight: 600, color: "#64748B", display: "flex", alignItems: "center", gap: 5 }}>
                      <MapPin size={12} color="#F05A22" />
                      <span>Route</span>
                    </div>
                    <div style={{ fontSize: 12.5, fontWeight: 700, color: "#0F172A", marginTop: 4 }} title={`${trip.origin} → ${trip.destination}`}>
                      {trip.origin} → {trip.destination}
                    </div>
                  </div>

                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 11, fontWeight: 600, color: "#64748B", display: "flex", alignItems: "center", gap: 5 }}>
                      <Truck size={12} color="#64748B" />
                      <span>Vehicle</span>
                    </div>
                    <div style={{ fontSize: 12.5, fontWeight: 700, color: "#0F172A", marginTop: 4 }}>
                      {trip.vehicle_registration}
                    </div>
                    {trip.vehicle_type && (
                      <div style={{ fontSize: 11, color: "#64748B" }}>{trip.vehicle_type}</div>
                    )}
                  </div>

                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 11, fontWeight: 600, color: "#64748B", display: "flex", alignItems: "center", gap: 5 }}>
                      <User size={12} color="#64748B" />
                      <span>Driver</span>
                    </div>
                    <div style={{ fontSize: 12.5, fontWeight: 700, color: "#0F172A", marginTop: 4 }}>
                      {trip.driver_name}
                    </div>
                    {trip.driver_mobile && (
                      <div style={{ fontSize: 11, color: "#64748B" }}>{trip.driver_mobile}</div>
                    )}
                  </div>

                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 11, fontWeight: 600, color: "#64748B", display: "flex", alignItems: "center", gap: 5 }}>
                      <Building2 size={12} color="#64748B" />
                      <span>Vendor (Transporter)</span>
                    </div>
                    <div style={{ fontSize: 12.5, fontWeight: 700, color: "#0F172A", marginTop: 4 }}>
                      {trip.vendor_name}
                    </div>
                  </div>

                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 11, fontWeight: 600, color: "#64748B", display: "flex", alignItems: "center", gap: 5 }}>
                      <Building2 size={12} color="#64748B" />
                      <span>Client (Shipper)</span>
                    </div>
                    <div style={{ fontSize: 12.5, fontWeight: 700, color: "#0F172A", marginTop: 4 }}>
                      {trip.client_name}
                    </div>
                  </div>
                </div>

                {/* Card Footer: Documents & Stage Summary on Left, Actions on Right */}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 18, flexWrap: "wrap" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <FileText size={15} color="#F05A22" />
                      <span style={{ fontSize: 12.5, fontWeight: 700, color: "#0F172A" }}>
                        Trip Documents ({trip.doc_count || 0})
                      </span>
                    </div>
                    <div style={{ fontSize: 12, color: "#64748B" }}>
                      Created: <strong style={{ color: "#334155" }}>{new Date(trip.created_at).toLocaleDateString("en-IN")}</strong>
                    </div>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <button
                      type="button"
                      onClick={() => onNavigateToTripDetail?.(trip.id)}
                      style={{
                        height: 38,
                        padding: "0 18px",
                        borderRadius: 10,
                        border: "none",
                        background: "#F05A22",
                        color: "#FFFFFF",
                        fontSize: 13,
                        fontWeight: 700,
                        cursor: "pointer",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        boxShadow: "0 2px 8px rgba(240, 90, 34, 0.25)",
                      }}
                    >
                      <Eye size={14} />
                      <span>Track Trip</span>
                      <ArrowRight size={14} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="table-pagination" style={{ justifyContent: "space-between" }}>
          <div className="pagination-info">
            Showing {(page - 1) * ITEMS_PER_PAGE + 1} to {Math.min(page * ITEMS_PER_PAGE, filteredTrips.length)} of {filteredTrips.length} trips
          </div>
          <div className="pagination-controls">
            <button
              className="btn-page"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
            >
              <ChevronLeft size={16} />
            </button>
            <span className="page-indicator">Page {page} of {totalPages}</span>
            <button
              className="btn-page"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      )}

      <style>{`
        .spin-animation {
          animation: spin 1.5s linear infinite;
        }
        @keyframes spin {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
};
