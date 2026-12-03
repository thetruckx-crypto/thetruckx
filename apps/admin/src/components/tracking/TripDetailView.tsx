import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  MapPin, Truck, Calendar, User, Package, Navigation, Clock,
  CheckCircle, AlertTriangle, ArrowLeft, RefreshCw, FileText,
  CheckCircle2, ExternalLink, Phone, Building2, UserCheck,
  Upload, Eye, Download, Flag, Play, ArrowUpDown, ClipboardList,
  ShieldCheck, Send
} from "lucide-react";
import { useParams, useNavigate } from "react-router-dom";
import { supabase } from "../../utils/supabase";
import { formatDisplayId } from "../../utils/idGenerator";

interface StageMeta {
  key: string;
  label: string;
  shortLabel: string;
}

const EXECUTION_STAGES: StageMeta[] = [
  { key: "LORRY_ASSIGNED", label: "Lorry Assigned", shortLabel: "Lorry Assigned" },
  { key: "DRIVER_ACCEPTED", label: "Driver Accepted", shortLabel: "Driver Accepted" },
  { key: "STARTED_TOWARDS_PICKUP", label: "Started Towards Pickup", shortLabel: "Started Towards Pickup" },
  { key: "REACHED_PICKUP", label: "Reached Pickup", shortLabel: "Reached Pickup" },
  { key: "LOADING_STARTED", label: "Loading Started", shortLabel: "Loading Started" },
  { key: "LOADING_COMPLETED", label: "Loading Completed", shortLabel: "Loading Completed" },
  { key: "TRIP_STARTED", label: "Trip Started", shortLabel: "Trip Started" },
  { key: "IN_TRANSIT", label: "In Transit", shortLabel: "In Transit" },
  { key: "REACHED_DESTINATION", label: "Reached Destination", shortLabel: "Reached Destination" },
  { key: "UNLOADING_STARTED", label: "Unloading Started", shortLabel: "Unloading Started" },
  { key: "UNLOADING_COMPLETED", label: "Unloading Completed", shortLabel: "Unloading Completed" },
  { key: "COMPLETED", label: "Delivery Completed", shortLabel: "Delivery Completed" },
];

const STATUS_ALIASES: Record<string, string> = {
  CREATED: "LORRY_ASSIGNED",
  VEHICLE_READY: "DRIVER_ACCEPTED",
  DISPATCHED: "STARTED_TOWARDS_PICKUP",
  AT_LOADING: "REACHED_PICKUP",
  AT_UNLOADING: "REACHED_DESTINATION",
  POD_UPLOADED: "UNLOADING_COMPLETED",
  DELIVERED: "COMPLETED",
};

const STAGE_RANK: Record<string, number> = {
  CREATED: 0,
  LORRY_ASSIGNED: 0,
  DRIVER_ACCEPTED: 1,
  VEHICLE_READY: 1,
  STARTED_TOWARDS_PICKUP: 2,
  DISPATCHED: 2,
  REACHED_PICKUP: 3,
  AT_LOADING: 3,
  LOADING_STARTED: 4,
  LOADING_COMPLETED: 5,
  TRIP_STARTED: 6,
  IN_TRANSIT: 7,
  REACHED_DESTINATION: 8,
  AT_UNLOADING: 8,
  UNLOADING_STARTED: 9,
  UNLOADING_COMPLETED: 10,
  POD_UPLOADED: 10,
  DELIVERED: 11,
  COMPLETED: 11,
};

function getStageIndex(status?: string | null): number {
  if (!status) return 0;
  const key = status.toUpperCase();
  return key in STAGE_RANK ? STAGE_RANK[key] : 0;
}

function getStageLabel(status?: string | null): string {
  if (!status) return "Lorry Assigned";
  const key = status.toUpperCase();
  if (key === "DRIVER_REJECTED" || key === "REJECTED") return "Driver Rejected";
  if (key === "CANCELLED") return "Cancelled";
  const canonical = STATUS_ALIASES[key] || key;
  const found = EXECUTION_STAGES.find((s) => s.key === canonical);
  return found ? found.label : key.replace(/_/g, " ");
}

function formatShortDate(dateVal?: string | null): string {
  if (!dateVal) return "—";
  const d = new Date(dateVal);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

function formatFullDate(dateVal?: string | null): string {
  if (!dateVal) return "—";
  const d = new Date(dateVal);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

function parseActorFromNotes(notes?: string | null): string {
  if (!notes) return "System";
  const match = notes.match(/\[(DRIVER|VENDOR|ADMIN|SYSTEM)(?::\s*([^\]]+))?\]/i);
  if (!match) return "System";
  const role = match[1].charAt(0).toUpperCase() + match[1].slice(1).toLowerCase();
  return match[2] ? `${match[2].trim()} (${role})` : role;
}

function buildGoogleMapsNavUrl(address?: string | null): string | null {
  const clean = (address || "").trim();
  if (!clean) return null;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(clean)}`;
}

type DetailTab = "OVERVIEW" | "PROGRESS" | "DOCUMENTS" | "ACTIVITY" | "ASSIGNMENTS";

export const TripDetailView: React.FC = () => {
  const { tripId } = useParams<{ tripId: string }>();
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [trip, setTrip] = useState<any | null>(null);
  const [documents, setDocuments] = useState<any[]>([]);
  const [waypointEvents, setWaypointEvents] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [activeTab, setActiveTab] = useState<DetailTab>("OVERVIEW");
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!tripId) return;
    fetchTripDetail(false);

    const channel = supabase
      .channel(`admin_trip_detail_${tripId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "trips", filter: `id=eq.${tripId}` },
        () => fetchTripDetail(true)
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "trip_waypoint_events", filter: `trip_id=eq.${tripId}` },
        () => fetchTripDetail(true)
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "documents", filter: `reference_id=eq.${tripId}` },
        () => fetchTripDetail(true)
      )
      .subscribe();

    const syncInterval = window.setInterval(() => {
      fetchTripDetail(true);
    }, 5000);

    const onWindowFocus = () => fetchTripDetail(true);
    window.addEventListener("focus", onWindowFocus);

    return () => {
      supabase.removeChannel(channel);
      window.clearInterval(syncInterval);
      window.removeEventListener("focus", onWindowFocus);
    };
  }, [tripId]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3200);
  };

  const fetchTripDetail = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const { data: tripData, error: tripErr } = await supabase
        .from("trips")
        .select("*")
        .eq("id", tripId)
        .single();

      if (tripErr) throw tripErr;
      if (!tripData) {
        setTrip(null);
        return;
      }

      const [bookingRes, vehRes, drvRes, docRes, wpRes, auditRes] = await Promise.all([
        tripData.booking_id
          ? supabase.from("bookings").select("*").eq("id", tripData.booking_id).maybeSingle()
          : Promise.resolve({ data: null }),
        tripData.vehicle_id
          ? supabase.from("vehicles").select("*").eq("id", tripData.vehicle_id).maybeSingle()
          : Promise.resolve({ data: null }),
        tripData.driver_id
          ? supabase.from("drivers").select("*").eq("id", tripData.driver_id).maybeSingle()
          : Promise.resolve({ data: null }),
        supabase
          .from("documents")
          .select("*")
          .eq("reference_id", tripId)
          .order("created_at", { ascending: false }),
        supabase
          .from("trip_waypoint_events")
          .select("*")
          .eq("trip_id", tripId)
          .order("triggered_at", { ascending: true }),
        supabase
          .from("audit_logs")
          .select("*")
          .eq("entity_id", tripId)
          .order("created_at", { ascending: false })
          .limit(20),
      ]);

      let reqData: any = null;
      if (bookingRes.data?.requirement_id) {
        const { data: req } = await supabase
          .from("requirements")
          .select("*")
          .eq("id", bookingRes.data.requirement_id)
          .maybeSingle();
        reqData = req;
      }

      const resolvedVendorId =
        tripData.vendor_id || vehRes.data?.vendor_id || bookingRes.data?.vendor_id || null;
      let vendorData: any = null;
      if (resolvedVendorId) {
        const { data: ven } = await supabase
          .from("vendor_companies")
          .select("*")
          .eq("id", resolvedVendorId)
          .maybeSingle();
        vendorData = ven;
      }

      const resolvedClientId =
        bookingRes.data?.client_id || reqData?.client_id || tripData.client_id || null;
      let clientData: any = null;
      if (resolvedClientId) {
        const { data: cl } = await supabase
          .from("client_companies")
          .select("*")
          .eq("id", resolvedClientId)
          .maybeSingle();
        clientData = cl;
      }

      // If driver_id was missing on trip but vehicle has assigned_driver_id, resolve driver
      let driverData: any = drvRes.data;
      if (!driverData && vehRes.data?.assigned_driver_id) {
        const { data: drvFallback } = await supabase
          .from("drivers")
          .select("*")
          .eq("id", vehRes.data.assigned_driver_id)
          .maybeSingle();
        driverData = drvFallback;
      }

      const wpList = wpRes.data || [];
      let effectiveStatus = tripData.trip_status || "LORRY_ASSIGNED";
      if (wpList.length > 0) {
        const latestWp = wpList[wpList.length - 1];
        if (latestWp?.event_type && getStageIndex(latestWp.event_type) >= getStageIndex(effectiveStatus)) {
          effectiveStatus = latestWp.event_type;
        }
      }

      const canonicalTripRef = tripData.trip_code?.startsWith("TRUCKX-TR-")
        ? tripData.trip_code
        : formatDisplayId("TR", tripData.id, tripData.created_at);

      setTrip({
        ...tripData,
        effective_status: effectiveStatus,
        trip_reference: canonicalTripRef,
        booking: bookingRes.data,
        requirement: reqData,
        client: clientData,
        vehicle: vehRes.data,
        driver: driverData,
        vendor: vendorData,
      });

      setDocuments(docRes.data || []);
      setWaypointEvents(wpList);
      setAuditLogs(auditRes.data || []);
    } catch (err: any) {
      console.error("Error fetching trip detail:", err);
      if (!silent) setTrip(null);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  const handleUpdateStatus = async (newStatus: string) => {
    if (!tripId || !trip) return;
    setUpdating(true);
    try {
      const now = new Date().toISOString();
      const payload: any = { trip_status: newStatus };
      if ((newStatus === "TRIP_STARTED" || newStatus === "IN_TRANSIT") && !trip.started_at) {
        payload.started_at = now;
      }
      if ((newStatus === "DELIVERED" || newStatus === "COMPLETED") && !trip.completed_at) {
        payload.completed_at = now;
      }

      let { error: updErr } = await supabase.from("trips").update(payload).eq("id", tripId);
      if (updErr) {
        const legacyMap: Record<string, string> = {
          DRIVER_ACCEPTED: "DISPATCHED",
          STARTED_TOWARDS_PICKUP: "DISPATCHED",
          REACHED_PICKUP: "AT_LOADING",
          LOADING_STARTED: "AT_LOADING",
          LOADING_COMPLETED: "AT_LOADING",
          TRIP_STARTED: "IN_TRANSIT",
          REACHED_DESTINATION: "AT_UNLOADING",
          UNLOADING_STARTED: "AT_UNLOADING",
          UNLOADING_COMPLETED: "AT_UNLOADING",
        };
        const retry = await supabase
          .from("trips")
          .update({ ...payload, trip_status: legacyMap[newStatus] || newStatus })
          .eq("id", tripId);
        updErr = retry.error;
      }
      if (updErr) throw updErr;

      await supabase.from("trip_waypoint_events").insert([
        {
          trip_id: tripId,
          event_type: newStatus,
          notes: `Stage updated to ${getStageLabel(newStatus)} [ADMIN]`,
          triggered_at: now,
          created_at: now,
        },
      ]);

      if (trip.booking_id) {
        if (["TRIP_STARTED", "IN_TRANSIT", "REACHED_PICKUP", "LOADING_STARTED"].includes(newStatus)) {
          await supabase.from("bookings").update({ booking_status: "IN_PROGRESS" }).eq("id", trip.booking_id);
        } else if (newStatus === "COMPLETED" || newStatus === "DELIVERED") {
          await supabase.from("bookings").update({ booking_status: "COMPLETED" }).eq("id", trip.booking_id);
        }
      }

      showToast(`Trip stage updated to ${getStageLabel(newStatus)}`);
      fetchTripDetail();
    } catch (err: any) {
      showToast(`Update failed: ${err.message}`);
    } finally {
      setUpdating(false);
    }
  };

  const handleUploadTripDocument = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !tripId) return;
    setUploadingDoc(true);
    try {
      const ext = file.name.split(".").pop() || "pdf";
      const storagePath = `trips/${tripId}/admin-${Date.now()}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from("documents")
        .upload(storagePath, file, { upsert: true });

      let fileUrl = "";
      if (!upErr) {
        const { data: pubData } = supabase.storage.from("documents").getPublicUrl(storagePath);
        fileUrl = pubData?.publicUrl || storagePath;
      }

      const { error: insErr } = await supabase.from("documents").insert([
        {
          category: "TRIP",
          document_type: file.name.toLowerCase().includes("pod")
            ? "POD_LR"
            : file.name.toLowerCase().includes("weigh")
              ? "WEIGHBRIDGE_SLIP"
              : "WAYBILL",
          reference_id: tripId,
          file_name: file.name,
          file_url: fileUrl || storagePath,
          storage_path: storagePath,
          verification_status: "APPROVED",
          uploaded_by: "ADMIN",
        },
      ]);
      if (insErr) throw insErr;

      showToast(`Uploaded ${file.name}`);
      fetchTripDetail();
    } catch (err: any) {
      showToast(`Upload failed: ${err?.message || "Error"}`);
    } finally {
      setUploadingDoc(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const currentStageIndex = useMemo(
    () => getStageIndex(trip?.effective_status || trip?.trip_status),
    [trip?.effective_status, trip?.trip_status]
  );

  const overallProgressPct = useMemo(() => {
    if (!trip) return 0;
    const total = EXECUTION_STAGES.length - 1;
    return Math.min(100, Math.max(8, Math.round(((currentStageIndex + 1) / EXECUTION_STAGES.length) * 100)));
  }, [trip, currentStageIndex]);

  const stageTimestampMap = useMemo(() => {
    const map: Record<string, { time: string; actor: string }> = {};
    for (const wp of waypointEvents) {
      const canonical = STATUS_ALIASES[wp.event_type] || wp.event_type;
      map[canonical] = {
        time: formatShortDate(wp.triggered_at || wp.created_at),
        actor: parseActorFromNotes(wp.notes),
      };
    }
    if (!map["LORRY_ASSIGNED"] && trip?.created_at) {
      map["LORRY_ASSIGNED"] = {
        time: formatShortDate(trip.created_at),
        actor: "Admin",
      };
    }
    return map;
  }, [waypointEvents, trip?.created_at]);

  if (loading) {
    return (
      <div className="cli-dir-wrapper" style={{ display: "flex", justifyContent: "center", alignItems: "center", minHeight: "60vh" }}>
        <div style={{ textAlign: "center", color: "#64748B" }}>
          <RefreshCw size={28} className="spin-animation" style={{ color: "#F05A22", marginBottom: 12 }} />
          <p style={{ margin: 0, fontWeight: 600 }}>Loading live trip execution telemetry...</p>
        </div>
      </div>
    );
  }

  if (!trip) {
    return (
      <div className="cli-dir-wrapper">
        <div style={{ textAlign: "center", padding: "4rem" }}>
          <AlertTriangle size={48} color="#F05A22" style={{ opacity: 0.5 }} />
          <h3 style={{ color: "#0F172A", margin: "1rem 0 0.5rem" }}>Trip not found</h3>
          <p style={{ color: "#64748B", margin: 0 }}>The requested trip record does not exist in the database.</p>
          <button onClick={() => navigate("/admin/tracking")} className="btn-create-gold" style={{ marginTop: "1.5rem" }}>
            Back to Tracking
          </button>
        </div>
      </div>
    );
  }

  const bookingCode = trip.booking?.booking_code?.startsWith("TRUCKX-BK-")
    ? trip.booking.booking_code
    : trip.booking?.id
      ? formatDisplayId("BK", trip.booking.id, trip.booking.created_at)
      : "N/A";

  const formatFullLocation = (
    addr?: string | null,
    city?: string | null,
    state?: string | null,
    pin?: string | null,
    fallback?: string
  ) => {
    const base = (addr || "").trim();
    const lower = base.toLowerCase();
    const extras = [city, state, pin].filter(
      (part): part is string => Boolean(part && part.trim() && !lower.includes(part.trim().toLowerCase()))
    );
    const full = [base, ...extras].filter(Boolean).join(", ");
    return full || fallback || "Not specified";
  };

  const pickupAddress = formatFullLocation(
    trip.requirement?.pickup_address || trip.requirement?.origin || trip.pickup_address,
    trip.requirement?.pickup_city,
    trip.requirement?.pickup_state,
    trip.requirement?.pickup_pincode,
    "Pickup address not specified"
  );
  const destinationAddress = formatFullLocation(
    trip.requirement?.destination_address || trip.requirement?.destination || trip.destination_address,
    trip.requirement?.destination_city,
    trip.requirement?.destination_state,
    trip.requirement?.destination_pincode,
    "Destination address not specified"
  );
  const pickupMapsUrl = buildGoogleMapsNavUrl(pickupAddress);
  const destMapsUrl = buildGoogleMapsNavUrl(destinationAddress);
  const driverVerified = (trip.driver?.status || trip.driver?.verification_status || "").toUpperCase() === "APPROVED";
  const vehicleCap = trip.vehicle?.capacity_mt || trip.vehicle?.rated_capacity_mt || trip.requirement?.required_capacity_mt;

  const recentActivityItems = [...waypointEvents].reverse();

  return (
    <div className="cli-dir-wrapper" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Toast */}
      {toastMessage && (
        <div className="toast-success" style={{ position: "fixed", bottom: 24, right: 24, zIndex: 9999 }}>
          <CheckCircle2 size={16} />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Hidden file input for trip document upload */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,image/*"
        style={{ display: "none" }}
        onChange={handleUploadTripDocument}
      />

      {/* Breadcrumb */}
      <div className="page-breadcrumb" style={{ marginBottom: 0 }}>
        <span className="breadcrumb-link" onClick={() => navigate("/admin/tracking")} style={{ cursor: "pointer" }}>
          Trip Tracking
        </span>
        <span className="breadcrumb-sep">›</span>
        <span className="breadcrumb-current">{trip.trip_reference}</span>
      </div>

      {/* Header Row */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          flexWrap: "wrap",
          gap: 12,
        }}
      >
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <Truck size={22} color="#F05A22" />
            <h1 style={{ fontSize: "1.45rem", fontWeight: 800, color: "#0F172A", margin: 0, letterSpacing: "-0.01em" }}>
              {trip.trip_reference}
            </h1>
            <span
              style={{
                padding: "5px 12px",
                borderRadius: 999,
                fontSize: 12,
                fontWeight: 700,
                background: "#F05A22",
                color: "#FFFFFF",
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              <Clock size={12} />
              <span>{getStageLabel(trip.effective_status)}</span>
            </span>
          </div>
          <p style={{ margin: "6px 0 0", fontSize: 12.5, color: "#64748B", fontWeight: 500 }}>
            Booking ID: <strong style={{ color: "#0F172A" }}>{bookingCode}</strong> &nbsp;|&nbsp; Booking Date:{" "}
            <strong style={{ color: "#0F172A" }}>
              {formatFullDate(trip.booking?.confirmed_at || trip.booking?.created_at || trip.created_at)}
            </strong>
          </p>
        </div>

        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <button
            onClick={() => fetchTripDetail(false)}
            className="btn-sub-action"
            style={{ height: 38, padding: "0 14px", borderRadius: 8, background: "#FFFFFF" }}
          >
            <RefreshCw size={14} />
            <span>Refresh</span>
          </button>
          <button
            onClick={() => navigate("/admin/tracking")}
            className="btn-sub-action"
            style={{ height: 38, padding: "0 14px", borderRadius: 8, background: "#FFFFFF" }}
          >
            <ArrowLeft size={14} />
            <span>Back to Trips</span>
          </button>
        </div>
      </div>

      {/* 5 Top Summary Cards */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(5, minmax(0, 1fr))",
          gap: 12,
        }}
      >
        {/* 1. Assigned Vehicle */}
        <div className="content-card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, color: "#64748B", fontSize: 12, fontWeight: 600 }}>
            <Truck size={15} color="#F05A22" />
            <span>Assigned Vehicle</span>
          </div>
          <div style={{ fontSize: 16, fontWeight: 800, color: "#0F172A" }}>
            {trip.vehicle?.registration_number || "Unassigned"}
          </div>
          <div style={{ fontSize: 12, color: "#64748B" }}>
            {trip.vehicle?.vehicle_type || "Commercial Vehicle"}
            {vehicleCap ? ` (${vehicleCap} MT)` : ""}
          </div>
          <div style={{ marginTop: "auto", paddingTop: 4 }}>
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                padding: "3px 9px",
                borderRadius: 999,
                fontSize: 11,
                fontWeight: 700,
                background: trip.vehicle ? "#ECFDF5" : "#F1F5F9",
                color: trip.vehicle ? "#059669" : "#64748B",
              }}
            >
              {trip.vehicle ? "✓ Assigned" : "Pending"}
            </span>
          </div>
        </div>

        {/* 2. Assigned Driver */}
        <div className="content-card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, color: "#64748B", fontSize: 12, fontWeight: 600 }}>
            <User size={15} color="#F05A22" />
            <span>Assigned Driver</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 2 }}>
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: "50%",
                background: "#FFF7ED",
                border: "1px solid #FDBA74",
                color: "#F05A22",
                fontWeight: 800,
                fontSize: 14,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              {(trip.driver?.full_name || "D").slice(0, 2).toUpperCase()}
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 800, color: "#0F172A", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                {trip.driver?.full_name || "Unassigned"}
              </div>
              <div style={{ fontSize: 12, color: "#475569", display: "flex", alignItems: "center", gap: 4, marginTop: 2 }}>
                <Phone size={11} color="#64748B" />
                <span>{trip.driver?.mobile || trip.driver?.phone || "No mobile"}</span>
              </div>
            </div>
          </div>
          <div style={{ marginTop: "auto", paddingTop: 4 }}>
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                padding: "3px 9px",
                borderRadius: 999,
                fontSize: 11,
                fontWeight: 700,
                background: driverVerified ? "#ECFDF5" : "#FFF7ED",
                color: driverVerified ? "#059669" : "#D97706",
              }}
            >
              {driverVerified ? "✓ Verified" : trip.driver ? "Pending Audit" : "Unassigned"}
            </span>
          </div>
        </div>

        {/* 3. Vendor (Transporter) */}
        <div className="content-card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 5 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, color: "#64748B", fontSize: 12, fontWeight: 600 }}>
            <Building2 size={15} color="#F05A22" />
            <span>Vendor (Transporter)</span>
          </div>
          <div style={{ fontSize: 12.5, color: "#0F172A", lineHeight: 1.4 }}>
            <span style={{ color: "#64748B" }}>Company: </span>
            <strong>{trip.vendor?.vendor_name || "Unassigned"}</strong>
          </div>
          {trip.vendor?.vendor_code && (
            <div style={{ fontSize: 11.5, color: "#64748B" }}>
              ID: <strong style={{ color: "#0F172A" }}>{trip.vendor.vendor_code}</strong>
            </div>
          )}
          <div style={{ fontSize: 12, color: "#475569", display: "flex", alignItems: "center", gap: 4 }}>
            <User size={11} color="#64748B" />
            <span>Contact: {trip.vendor?.contact_person || "Operations Desk"}</span>
          </div>
          <div style={{ fontSize: 12, color: "#475569", display: "flex", alignItems: "center", gap: 4 }}>
            <Phone size={11} color="#F05A22" />
            <span>{trip.vendor?.phone || trip.vendor?.contact_phone || "—"}</span>
          </div>
        </div>

        {/* 4. Client (Shipper) */}
        <div className="content-card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 5 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, color: "#64748B", fontSize: 12, fontWeight: 600 }}>
            <Building2 size={15} color="#F05A22" />
            <span>Client (Shipper)</span>
          </div>
          <div style={{ fontSize: 12.5, color: "#0F172A", lineHeight: 1.4 }}>
            <span style={{ color: "#64748B" }}>Company: </span>
            <strong>{trip.client?.company_name || "Enterprise Client"}</strong>
          </div>
          <div style={{ fontSize: 12, color: "#475569", display: "flex", alignItems: "center", gap: 4 }}>
            <User size={11} color="#64748B" />
            <span>
              Contact: {trip.requirement?.loading_contact_person || trip.client?.contact_person || "Dispatch Desk"}
            </span>
          </div>
          <div style={{ fontSize: 12, color: "#475569", display: "flex", alignItems: "center", gap: 4 }}>
            <Phone size={11} color="#F05A22" />
            <span>{trip.requirement?.loading_contact_phone || trip.client?.phone || trip.client?.contact_phone || "—"}</span>
          </div>
        </div>

        {/* 5. Origin & Destination */}
        <div className="content-card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, color: "#64748B", fontSize: 12, fontWeight: 600 }}>
            <MapPin size={15} color="#F05A22" />
            <span>Origin & Destination</span>
          </div>
          <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 6 }}>
            <div style={{ fontSize: 11.5, color: "#0F172A", lineHeight: 1.35, minWidth: 0 }}>
              <span style={{ color: "#F05A22", fontWeight: 700 }}>● From: </span>
              {pickupAddress}
            </div>
            {pickupMapsUrl && (
              <a
                href={pickupMapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                title="Navigate to Pickup in Google Maps"
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: 6,
                  border: "1px solid #FED7AA",
                  background: "#FFF7ED",
                  color: "#F05A22",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                <Send size={12} />
              </a>
            )}
          </div>
          <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 6 }}>
            <div style={{ fontSize: 11.5, color: "#0F172A", lineHeight: 1.35, minWidth: 0 }}>
              <span style={{ color: "#10B981", fontWeight: 700 }}>● To: </span>
              {destinationAddress}
            </div>
            {destMapsUrl && (
              <a
                href={destMapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                title="Navigate to Destination in Google Maps"
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: 6,
                  border: "1px solid #A7F3D0",
                  background: "#ECFDF5",
                  color: "#059669",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                <Send size={12} />
              </a>
            )}
          </div>
        </div>
      </div>

      {/* Trip Progress (Execution Lifecycle) */}
      <div className="content-card" style={{ padding: "16px 20px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Truck size={18} color="#F05A22" />
            <h2 style={{ fontSize: 15, fontWeight: 800, color: "#0F172A", margin: 0 }}>
              Trip Progress (Execution Lifecycle)
            </h2>
          </div>
          <div style={{ fontSize: 13, fontWeight: 700, color: "#475569" }}>
            Overall Progress: <span style={{ color: "#F05A22", fontWeight: 800 }}>{overallProgressPct}%</span>
          </div>
        </div>

        {/* Orange Progress Bar */}
        <div style={{ height: 6, borderRadius: 999, background: "#E2E8F0", overflow: "hidden", marginBottom: 18 }}>
          <div
            style={{
              height: "100%",
              width: `${overallProgressPct}%`,
              background: "#F05A22",
              borderRadius: 999,
              transition: "width 0.3s ease",
            }}
          />
        </div>

        {/* 12-Step Horizontal Timeline */}
        <div style={{ display: "flex", alignItems: "flex-start", overflowX: "auto", paddingBottom: 4, gap: 4 }}>
          {EXECUTION_STAGES.map((stage, idx) => {
            const isDone = idx < currentStageIndex || (currentStageIndex === EXECUTION_STAGES.length - 1 && idx === currentStageIndex);
            const isCurrent = idx === currentStageIndex && currentStageIndex !== EXECUTION_STAGES.length - 1;
            const meta = stageTimestampMap[stage.key];

            return (
              <div
                key={stage.key}
                style={{
                  flex: 1,
                  minWidth: 88,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  textAlign: "center",
                  position: "relative",
                }}
              >
                {/* Connector line */}
                {idx < EXECUTION_STAGES.length - 1 && (
                  <div
                    style={{
                      position: "absolute",
                      top: 15,
                      left: "55%",
                      right: "-45%",
                      height: 2,
                      background: isDone ? "#10B981" : "#E2E8F0",
                      zIndex: 0,
                    }}
                  />
                )}

                <div
                  style={{
                    width: 30,
                    height: 30,
                    borderRadius: "50%",
                    zIndex: 1,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    background: isDone ? "#10B981" : isCurrent ? "#F05A22" : "#F8FAFC",
                    border: isDone
                      ? "2px solid #10B981"
                      : isCurrent
                        ? "3px solid #FED7AA"
                        : "1.5px solid #CBD5E1",
                    color: isDone || isCurrent ? "#FFFFFF" : "#64748B",
                    marginBottom: 6,
                  }}
                >
                  {isDone ? (
                    <CheckCircle2 size={15} />
                  ) : isCurrent ? (
                    <Truck size={14} />
                  ) : (
                    <Clock size={13} />
                  )}
                </div>

                <div
                  style={{
                    fontSize: 11,
                    fontWeight: isCurrent || isDone ? 700 : 500,
                    color: isCurrent ? "#F05A22" : isDone ? "#0F172A" : "#64748B",
                    lineHeight: 1.25,
                    padding: "0 2px",
                  }}
                >
                  {stage.shortLabel}
                </div>
                {meta?.time && (
                  <div style={{ fontSize: 10, color: "#64748B", marginTop: 2 }}>
                    {meta.time}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* 5 Navigation Tabs */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        {[
          { id: "OVERVIEW" as DetailTab, label: "Trip Overview", icon: <ClipboardList size={14} /> },
          { id: "PROGRESS" as DetailTab, label: "Trip Progress", icon: <Truck size={14} /> },
          { id: "DOCUMENTS" as DetailTab, label: "Documents & POD", icon: <FileText size={14} />, count: documents.length },
          { id: "ACTIVITY" as DetailTab, label: "Activity History", icon: <Clock size={14} /> },
          { id: "ASSIGNMENTS" as DetailTab, label: "Assignment History", icon: <UserCheck size={14} /> },
        ].map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 7,
                height: 38,
                padding: "0 16px",
                borderRadius: 8,
                fontSize: 13,
                fontWeight: 700,
                cursor: "pointer",
                background: active ? "#F05A22" : "#FFFFFF",
                color: active ? "#FFFFFF" : "#334155",
                border: active ? "1px solid #F05A22" : "1px solid #E2E8F0",
              }}
            >
              {tab.icon}
              <span>{tab.label}</span>
              {typeof tab.count === "number" && (
                <span
                  style={{
                    minWidth: 18,
                    height: 18,
                    padding: "0 5px",
                    borderRadius: 999,
                    fontSize: 11,
                    fontWeight: 800,
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    background: active ? "#FFFFFF" : "#F05A22",
                    color: active ? "#F05A22" : "#FFFFFF",
                  }}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB 1: TRIP OVERVIEW (3-Column Grid matching target design) */}
      {activeTab === "OVERVIEW" && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1.15fr 1.15fr 0.85fr",
            gap: 14,
            alignItems: "start",
          }}
        >
          {/* Left Card: Trip Details */}
          <div className="content-card" style={{ padding: 16 }}>
            <h3 style={{ fontSize: 15, fontWeight: 800, color: "#0F172A", margin: "0 0 14px", display: "flex", alignItems: "center", gap: 8 }}>
              <ClipboardList size={16} color="#F05A22" />
              <span>Trip Details</span>
            </h3>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 14 }}>
              <div>
                <div style={{ fontSize: 11, color: "#64748B", fontWeight: 600 }}>Transport Type</div>
                <div style={{ fontSize: 13, color: "#0F172A", fontWeight: 700, marginTop: 2 }}>
                  {trip.requirement?.transport_type || "Full Truck Load (FTL)"}
                </div>
              </div>
              <div>
                <div style={{ fontSize: 11, color: "#64748B", fontWeight: 600 }}>Load Type</div>
                <div style={{ fontSize: 13, color: "#0F172A", fontWeight: 700, marginTop: 2 }}>
                  {trip.requirement?.material_type || "General Goods"}
                </div>
              </div>
              <div>
                <div style={{ fontSize: 11, color: "#64748B", fontWeight: 600 }}>Pickup Date & Time</div>
                <div style={{ fontSize: 13, color: "#0F172A", fontWeight: 700, marginTop: 2 }}>
                  {formatFullDate(trip.requirement?.loading_datetime || trip.started_at)}
                </div>
              </div>
              <div>
                <div style={{ fontSize: 11, color: "#64748B", fontWeight: 600 }}>Delivery (Expected)</div>
                <div style={{ fontSize: 13, color: "#0F172A", fontWeight: 700, marginTop: 2 }}>
                  {formatFullDate(trip.requirement?.expected_delivery_datetime || trip.completed_at)}
                </div>
              </div>
            </div>

            {/* Pickup Details & Destination Details Sub-cards */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <div
                style={{
                  background: "#FFF7ED",
                  border: "1px solid #FED7AA",
                  borderRadius: 10,
                  padding: 12,
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                }}
              >
                <div style={{ fontSize: 12, fontWeight: 800, color: "#EA580C", display: "flex", alignItems: "center", gap: 5 }}>
                  <MapPin size={13} />
                  <span>Pickup Details</span>
                </div>
                <div style={{ fontSize: 11.5, color: "#0F172A", lineHeight: 1.4 }}>{pickupAddress}</div>
                <div style={{ fontSize: 11.5, color: "#334155" }}>
                  <strong>Contact:</strong> {trip.requirement?.loading_contact_person || "Loading Desk"}
                </div>
                <div style={{ fontSize: 11.5, color: "#334155" }}>
                  {trip.requirement?.loading_contact_phone || "—"}
                </div>
                {pickupMapsUrl && (
                  <a
                    href={pickupMapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      marginTop: "auto",
                      padding: "7px 10px",
                      borderRadius: 8,
                      border: "1px solid #FDBA74",
                      background: "#FFFFFF",
                      color: "#EA580C",
                      fontSize: 11.5,
                      fontWeight: 700,
                      textDecoration: "none",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 5,
                    }}
                  >
                    <Send size={11} />
                    <span>Navigate to Pickup</span>
                  </a>
                )}
              </div>

              <div
                style={{
                  background: "#ECFDF5",
                  border: "1px solid #A7F3D0",
                  borderRadius: 10,
                  padding: 12,
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                }}
              >
                <div style={{ fontSize: 12, fontWeight: 800, color: "#059669", display: "flex", alignItems: "center", gap: 5 }}>
                  <MapPin size={13} />
                  <span>Destination Details</span>
                </div>
                <div style={{ fontSize: 11.5, color: "#0F172A", lineHeight: 1.4 }}>{destinationAddress}</div>
                <div style={{ fontSize: 11.5, color: "#334155" }}>
                  <strong>Contact:</strong> {trip.requirement?.unloading_contact_person || "Consignee"}
                </div>
                <div style={{ fontSize: 11.5, color: "#334155" }}>
                  {trip.requirement?.unloading_contact_phone || "—"}
                </div>
                {destMapsUrl && (
                  <a
                    href={destMapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      marginTop: "auto",
                      padding: "7px 10px",
                      borderRadius: 8,
                      border: "1px solid #6EE7B7",
                      background: "#FFFFFF",
                      color: "#059669",
                      fontSize: 11.5,
                      fontWeight: 700,
                      textDecoration: "none",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 5,
                    }}
                  >
                    <Send size={11} />
                    <span>Navigate to Destination</span>
                  </a>
                )}
              </div>
            </div>
          </div>

          {/* Middle Card: Trip Documents & Proof of Delivery (POD) */}
          <div className="content-card" style={{ padding: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14, gap: 8 }}>
              <h3 style={{ fontSize: 15, fontWeight: 800, color: "#0F172A", margin: 0, display: "flex", alignItems: "center", gap: 8 }}>
                <FileText size={16} color="#F05A22" />
                <span>Trip Documents & POD</span>
              </h3>
              <button
                type="button"
                disabled={uploadingDoc}
                onClick={() => fileInputRef.current?.click()}
                style={{
                  background: "#F05A22",
                  color: "#FFFFFF",
                  border: "none",
                  borderRadius: 8,
                  padding: "7px 12px",
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: uploadingDoc ? "not-allowed" : "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <Upload size={13} />
                <span>{uploadingDoc ? "Uploading..." : "Upload Document"}</span>
              </button>
            </div>

            {documents.length === 0 ? (
              <div style={{ padding: "28px 16px", textAlign: "center", color: "#64748B", background: "#F8FAFC", borderRadius: 10, border: "1px dashed #CBD5E1" }}>
                <FileText size={28} color="#94A3B8" style={{ marginBottom: 6 }} />
                <div style={{ fontWeight: 700, color: "#0F172A", fontSize: 13 }}>No documents uploaded yet</div>
                <div style={{ fontSize: 12, marginTop: 4 }}>
                  POD, Lorry Receipt, and Weighbridge Slips uploaded by Driver, Vendor, or Admin appear here.
                </div>
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {documents.map((doc) => {
                  const isVerified = doc.verification_status === "APPROVED" || doc.verification_status === "VERIFIED";
                  return (
                    <div
                      key={doc.id}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 10,
                        padding: "10px 12px",
                        borderRadius: 10,
                        border: "1px solid #E2E8F0",
                        background: "#F8FAFC",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0, flex: 1 }}>
                        <div
                          style={{
                            width: 34,
                            height: 34,
                            borderRadius: 8,
                            background: "#FEF2F2",
                            color: "#DC2626",
                            fontSize: 10,
                            fontWeight: 800,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            flexShrink: 0,
                          }}
                        >
                          PDF
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 13, fontWeight: 700, color: "#0F172A", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                            {doc.file_name || doc.document_type}
                          </div>
                          <div style={{ fontSize: 11, color: "#64748B" }}>
                            Uploaded: {formatShortDate(doc.created_at)}
                          </div>
                        </div>
                      </div>

                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                        <span
                          style={{
                            padding: "3px 8px",
                            borderRadius: 999,
                            fontSize: 11,
                            fontWeight: 700,
                            background: isVerified ? "#ECFDF5" : "#FFF7ED",
                            color: isVerified ? "#059669" : "#D97706",
                          }}
                        >
                          {isVerified ? "Verified" : doc.verification_status || "Pending"}
                        </span>
                        {doc.file_url && (
                          <a
                            href={doc.file_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Preview / Download"
                            style={{ color: "#475569", display: "inline-flex" }}
                          >
                            <Eye size={15} />
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Card: Recent Activity */}
          <div className="content-card" style={{ padding: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
              <h3 style={{ fontSize: 15, fontWeight: 800, color: "#0F172A", margin: 0, display: "flex", alignItems: "center", gap: 8 }}>
                <Clock size={16} color="#F05A22" />
                <span>Recent Activity</span>
              </h3>
              <button
                type="button"
                onClick={() => setActiveTab("ACTIVITY")}
                style={{ background: "none", border: "none", color: "#F05A22", fontSize: 12, fontWeight: 700, cursor: "pointer" }}
              >
                View All
              </button>
            </div>

            {recentActivityItems.length === 0 ? (
              <div style={{ fontSize: 12, color: "#64748B", padding: "16px 0" }}>
                Trip created on {formatShortDate(trip.created_at)}. Waiting for driver/vendor stage updates.
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                {recentActivityItems.slice(0, 5).map((ev) => (
                  <div key={ev.id} style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
                    <CheckCircle2 size={16} color="#10B981" style={{ marginTop: 2, flexShrink: 0 }} />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 12.5, fontWeight: 700, color: "#0F172A" }}>
                        {getStageLabel(ev.event_type)}
                      </div>
                      <div style={{ fontSize: 11.5, color: "#64748B" }}>
                        Updated by: {parseActorFromNotes(ev.notes)}
                      </div>
                      <div style={{ fontSize: 11, color: "#94A3B8" }}>
                        {formatShortDate(ev.triggered_at || ev.created_at)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: TRIP PROGRESS (Full 13-stage timeline + Admin Controls) */}
      {activeTab === "PROGRESS" && (
        <div className="content-card" style={{ padding: 20 }}>
          <h3 style={{ fontSize: 16, fontWeight: 800, color: "#0F172A", margin: "0 0 14px" }}>
            Detailed Execution Milestones & Admin Controls
          </h3>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 20 }}>
            {EXECUTION_STAGES.map((st, idx) => {
              const isCurrentOrPast = idx <= currentStageIndex;
              return (
                <button
                  key={st.key}
                  type="button"
                  disabled={updating || idx <= currentStageIndex}
                  onClick={() => handleUpdateStatus(st.key)}
                  style={{
                    padding: "7px 12px",
                    borderRadius: 8,
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: idx <= currentStageIndex ? "default" : "pointer",
                    background: isCurrentOrPast ? "#ECFDF5" : "#FFF7ED",
                    color: isCurrentOrPast ? "#059669" : "#F05A22",
                    border: isCurrentOrPast ? "1px solid #A7F3D0" : "1px solid #FDBA74",
                  }}
                >
                  {idx + 1}. {st.label}
                </button>
              );
            })}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {recentActivityItems.map((ev) => (
              <div
                key={ev.id}
                style={{
                  padding: "10px 14px",
                  borderRadius: 8,
                  border: "1px solid #E2E8F0",
                  background: "#F8FAFC",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 12,
                }}
              >
                <div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: "#0F172A" }}>{getStageLabel(ev.event_type)}</div>
                  <div style={{ fontSize: 12, color: "#64748B" }}>{ev.notes || "Stage updated"}</div>
                </div>
                <div style={{ fontSize: 12, color: "#64748B", whiteSpace: "nowrap" }}>
                  {formatFullDate(ev.triggered_at || ev.created_at)}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: DOCUMENTS & POD */}
      {activeTab === "DOCUMENTS" && (
        <div className="content-card" style={{ padding: 20 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
            <h3 style={{ fontSize: 16, fontWeight: 800, color: "#0F172A", margin: 0 }}>
              Trip Documents & Proof of Delivery ({documents.length})
            </h3>
            <button
              type="button"
              disabled={uploadingDoc}
              onClick={() => fileInputRef.current?.click()}
              style={{
                background: "#F05A22",
                color: "#FFFFFF",
                border: "none",
                borderRadius: 8,
                padding: "8px 14px",
                fontSize: 12.5,
                fontWeight: 700,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              <Upload size={14} />
              <span>{uploadingDoc ? "Uploading..." : "Upload Document"}</span>
            </button>
          </div>
          {documents.length === 0 ? (
            <p style={{ color: "#64748B", fontSize: 13 }}>No documents uploaded for this trip yet.</p>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 12 }}>
              {documents.map((doc) => (
                <div key={doc.id} style={{ padding: 14, borderRadius: 10, border: "1px solid #E2E8F0", background: "#F8FAFC" }}>
                  <div style={{ fontSize: 13.5, fontWeight: 700, color: "#0F172A" }}>{doc.file_name || doc.document_type}</div>
                  <div style={{ fontSize: 12, color: "#64748B", marginTop: 4 }}>
                    Status: <strong>{doc.verification_status}</strong> • {formatFullDate(doc.created_at)}
                  </div>
                  {doc.file_url && (
                    <a
                      href={doc.file_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ display: "inline-flex", alignItems: "center", gap: 5, marginTop: 8, color: "#F05A22", fontSize: 12, fontWeight: 700, textDecoration: "none" }}
                    >
                      <ExternalLink size={13} />
                      <span>Open / Download</span>
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: ACTIVITY HISTORY */}
      {activeTab === "ACTIVITY" && (
        <div className="content-card" style={{ padding: 20 }}>
          <h3 style={{ fontSize: 16, fontWeight: 800, color: "#0F172A", margin: "0 0 14px" }}>
            Complete Activity History
          </h3>
          {recentActivityItems.length === 0 && auditLogs.length === 0 ? (
            <p style={{ color: "#64748B", fontSize: 13 }}>No activity events recorded yet.</p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {recentActivityItems.map((ev) => (
                <div key={ev.id} style={{ padding: "10px 14px", borderRadius: 8, border: "1px solid #E2E8F0", background: "#F8FAFC" }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: "#0F172A" }}>{getStageLabel(ev.event_type)}</div>
                  <div style={{ fontSize: 12, color: "#64748B" }}>
                    Updated by: {parseActorFromNotes(ev.notes)} • {formatFullDate(ev.triggered_at || ev.created_at)}
                  </div>
                </div>
              ))}
              {auditLogs.map((log) => (
                <div key={log.id} style={{ padding: "10px 14px", borderRadius: 8, border: "1px solid #E2E8F0", background: "#FFFFFF" }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: "#0F172A" }}>{log.action}</div>
                  <div style={{ fontSize: 12, color: "#64748B" }}>
                    By: {log.user_role || "ADMIN"} • {formatFullDate(log.created_at)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 5: ASSIGNMENT HISTORY */}
      {activeTab === "ASSIGNMENTS" && (
        <div className="content-card" style={{ padding: 20 }}>
          <h3 style={{ fontSize: 16, fontWeight: 800, color: "#0F172A", margin: "0 0 14px" }}>
            Vehicle & Driver Assignment Record
          </h3>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 12 }}>
            <div style={{ padding: 14, borderRadius: 10, border: "1px solid #E2E8F0", background: "#F8FAFC" }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: "#64748B" }}>ASSIGNED VEHICLE</div>
              <div style={{ fontSize: 14, fontWeight: 800, color: "#0F172A", marginTop: 4 }}>
                {trip.vehicle?.registration_number || "Not Assigned"}
              </div>
              <div style={{ fontSize: 12, color: "#64748B" }}>{trip.vehicle?.vehicle_type || "—"}</div>
            </div>
            <div style={{ padding: 14, borderRadius: 10, border: "1px solid #E2E8F0", background: "#F8FAFC" }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: "#64748B" }}>ASSIGNED DRIVER</div>
              <div style={{ fontSize: 14, fontWeight: 800, color: "#0F172A", marginTop: 4 }}>
                {trip.driver?.full_name || "Not Assigned"}
              </div>
              <div style={{ fontSize: 12, color: "#64748B" }}>{trip.driver?.mobile || trip.driver?.phone || "—"}</div>
            </div>
            <div style={{ padding: 14, borderRadius: 10, border: "1px solid #E2E8F0", background: "#F8FAFC" }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: "#64748B" }}>ASSIGNED AT</div>
              <div style={{ fontSize: 14, fontWeight: 800, color: "#0F172A", marginTop: 4 }}>
                {formatFullDate(trip.created_at)}
              </div>
              <div style={{ fontSize: 12, color: "#64748B" }}>Vendor: {trip.vendor?.vendor_name || "—"}</div>
            </div>
          </div>
        </div>
      )}

      <style>{`
        .spin-animation {
          animation: spin 2s linear infinite;
        }
        @keyframes spin {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
};
