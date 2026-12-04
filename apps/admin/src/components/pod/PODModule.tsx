import React, { useState, useEffect, useCallback } from "react";
import {
  CheckSquare, X, CheckCircle, Loader2, RefreshCw,
  Search, Truck, ChevronLeft, ChevronRight, FileText, ExternalLink, ShieldCheck, AlertTriangle
} from "lucide-react";
import { supabase, ensureAdminSession } from "../../utils/supabase";
import { apiFetch } from "../../utils/api";
import { formatDisplayId } from "../../utils/idGenerator";

interface Trip {
  id: string;
  booking_id: string;
  trip_status: string;
  trip_reference?: string;
  booking_reference?: string;
  vehicle_registration?: string;
  driver_name?: string;
  delivery_date?: string;
  updated_at?: string;
  pod_status?: string;
}

const ITEMS_PER_PAGE = 15;

export const PODModule: React.FC = () => {
  const [trips, setTrips] = useState<Trip[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedTrip, setSelectedTrip] = useState<Trip | null>(null);
  const [showReviewModal, setShowReviewModal] = useState(false);
  const [rejectionReason, setRejectionReason] = useState("");
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [toastType, setToastType] = useState<"success" | "error">("success");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [counts, setCounts] = useState({ pending: 0, approvedToday: 0, rejectedToday: 0, tripsClosedTotal: 0 });
  const [podDocs, setPodDocs] = useState<any[]>([]);
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<{
    id: string;
    title: string;
    url: string;
    isPdf: boolean;
    isPlaceholder: boolean;
    status: string;
    uploadedAt?: string;
  } | null>(null);
  const [verifyingDocId, setVerifyingDocId] = useState<string | null>(null);
  const [viewedDocIds, setViewedDocIds] = useState<Record<string, boolean>>({});

  const showToast = (msg: string, type: "success" | "error" = "success") => {
    setToastMessage(msg);
    setToastType(type);
    setTimeout(() => setToastMessage(null), 3500);
  };

  const fetchTrips = useCallback(async () => {
    setLoading(true);
    try {
      await ensureAdminSession();
      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);
      const startOfDayIso = startOfDay.toISOString();

      const [tripsRes, closedRes, approvedTodayRes, rejectedTodayRes] = await Promise.all([
        supabase
          .from("trips")
          .select("*, vehicles(registration_number), drivers(full_name)")
          .in("trip_status", ["DELIVERED", "COMPLETED", "IN_TRANSIT", "UNLOADING"])
          .or("pod_approved.is.null,pod_approved.eq.false")
          .order("created_at", { ascending: false }),
        supabase
          .from("trips")
          .select("id", { count: "exact", head: true })
          .eq("trip_status", "COMPLETED"),
        supabase
          .from("trips")
          .select("id", { count: "exact", head: true })
          .eq("pod_approved", true)
          .gte("pod_approved_at", startOfDayIso),
        supabase
          .from("trips")
          .select("id", { count: "exact", head: true })
          .eq("pod_approved", false)
          .gte("pod_reviewed_at", startOfDayIso),
      ]);

      const tripsData = tripsRes.data || [];
      const enriched = tripsData.map((t: any, idx: number) => ({
        ...t,
        trip_reference: t.trip_code?.startsWith('TRUCKX-TR-') ? t.trip_code : formatDisplayId('TR', t.id, t.created_at),
        booking_reference: t.booking_code?.startsWith('TRUCKX-BK-') ? t.booking_code : (t.booking_id ? formatDisplayId('BK', t.booking_id) : 'N/A'),
        vehicle_registration: t.vehicles?.registration_number || t.vehicle_registration || "Unassigned",
        driver_name: t.drivers?.full_name || t.driver_name || "Unassigned",
        pod_status: t.pod_approved === false ? "REJECTED" : "PENDING",
      }));
      setTrips(enriched);
      setCounts({
        pending: enriched.length,
        approvedToday: approvedTodayRes.count || 0,
        rejectedToday: rejectedTodayRes.count || 0,
        tripsClosedTotal: closedRes.count || 0,
      });
    } catch (err: any) {
      console.error("Error fetching trips:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchTrips(); }, [fetchTrips]);

  const handleViewDoc = async (doc: any) => {
    const rawUrl = String(doc.file_url || "");
    const storagePath = String(doc.storage_path || "");
    let resolvedUrl = rawUrl;

    // Resolve signed URL if stored in Supabase storage
    if (storagePath && !rawUrl.startsWith("data:") && (!rawUrl || rawUrl.includes("supabase.co/storage"))) {
      try {
        const { data: signed } = await supabase.storage.from("documents").createSignedUrl(storagePath, 300);
        if (signed?.signedUrl) resolvedUrl = signed.signedUrl;
      } catch {}
    }

    const isPlaceholder =
      !resolvedUrl ||
      resolvedUrl.includes("trucks-storage.s3.ap-south-1.amazonaws.com");
    const isPdf =
      resolvedUrl.toLowerCase().includes(".pdf") ||
      String(doc.file_name || "").toLowerCase().endsWith(".pdf");

    if (doc.id) {
      setViewedDocIds((prev) => ({ ...prev, [doc.id]: true }));
    }
    setPreviewDoc({
      id: doc.id,
      title: `${doc.document_type || "POD_LR"} — ${doc.file_name || "Document"}`,
      url: resolvedUrl,
      isPdf,
      isPlaceholder,
      status: doc.verification_status || "PENDING",
      uploadedAt: doc.created_at,
    });
  };

  const handleVerifySingleDoc = async (doc: any) => {
    if (!doc?.id) return;
    setVerifyingDocId(doc.id);
    try {
      await ensureAdminSession();
      const { data: { user } } = await supabase.auth.getUser();
      const adminId = user?.id || "5fa0f865-0388-4779-99ad-03d8979c484a";
      const nowIso = new Date().toISOString();
      const { error } = await supabase
        .from("documents")
        .update({
          verification_status: "VERIFIED",
          consignee_stamp_verified: true,
          verified_by: adminId,
          verified_at: nowIso,
        })
        .eq("id", doc.id);
      if (error) throw error;
      setPodDocs((prev) =>
        prev.map((d) => (d.id === doc.id ? { ...d, verification_status: "VERIFIED", consignee_stamp_verified: true } : d))
      );
      if (previewDoc?.id === doc.id) {
        setPreviewDoc((prev) => (prev ? { ...prev, status: "VERIFIED" } : null));
      }
      showToast(`${doc.document_type || "Document"} marked as VERIFIED`);
    } catch (err: any) {
      showToast(err?.message || "Failed to verify document", "error");
    } finally {
      setVerifyingDocId(null);
    }
  };

  const handleRequestSingleDocReupload = async (doc: { id: string; document_type?: string }) => {
    if (!doc?.id || !selectedTrip) return;
    const reason = "Document is unclear or blurry. Please re-upload a clear, legible copy.";
    setVerifyingDocId(doc.id);
    try {
      await ensureAdminSession();
      const { error } = await supabase
        .from("documents")
        .update({
          verification_status: "REJECTED",
          consignee_stamp_verified: false,
          rejection_reason: reason,
        })
        .eq("id", doc.id);
      if (error) throw error;

      setPodDocs((prev) =>
        prev.map((d) => (d.id === doc.id ? { ...d, verification_status: "REJECTED", rejection_reason: reason } : d))
      );
      if (previewDoc?.id === doc.id) {
        setPreviewDoc((prev) => (prev ? { ...prev, status: "REJECTED" } : null));
      }

      const { data: tripRow } = await supabase
        .from("trips")
        .select("vendor_id, driver_id")
        .eq("id", selectedTrip.id)
        .maybeSingle();

      const ref = selectedTrip.trip_reference || selectedTrip.id.slice(0, 8);
      if (tripRow?.driver_id) {
        apiFetch("/notifications/send-push", {
          method: "POST",
          body: JSON.stringify({
            userId: tripRow.driver_id,
            role: "DRIVER",
            title: `Re-upload Blurry POD (${ref})`,
            body: `${doc.document_type || "POD"} for Trip ${ref} is unclear/blurry. Please re-upload a clear copy.`,
            notificationType: "DOCUMENT_REJECTED",
            category: "document_correction",
            entityType: "TRIP",
            entityId: selectedTrip.id,
            deepLink: "DRIVER_TRIP_DETAILS",
          }),
        }).catch(() => {});
      }
      if (tripRow?.vendor_id) {
        apiFetch("/notifications/send-push", {
          method: "POST",
          body: JSON.stringify({
            userId: tripRow.vendor_id,
            role: "VENDOR",
            title: `Re-upload Blurry POD (${ref})`,
            body: `${doc.document_type || "POD"} for Trip ${ref} is unclear/blurry. Please re-upload a clear copy.`,
            notificationType: "VENDOR_DOC_REQUEST",
            category: "compliance",
            entityType: "TRIP",
            entityId: selectedTrip.id,
            deepLink: "VENDOR_TRIP_DOCUMENTS",
            data: { requestedDocs: [doc.document_type || "POD_LR"], reason },
          }),
        }).catch(() => {});
      }
      showToast("Re-upload requested — push notification sent to Driver & Vendor");
    } catch (err: any) {
      showToast(err?.message || "Failed to request re-upload", "error");
    } finally {
      setVerifyingDocId(null);
    }
  };

  const openTripReview = async (trip: Trip) => {
    setSelectedTrip(trip);
    setShowReviewModal(true);
    setLoadingDocs(true);
    setPodDocs([]);
    setRejectionReason("");
    try {
      await ensureAdminSession();
      const { data: docs } = await supabase
        .from("documents")
        .select("*")
        .or(`reference_id.eq.${trip.id},reference_id.eq.${trip.booking_id}`);
      setPodDocs(docs || []);
    } catch (e) {
      console.error("Failed to load trip documents", e);
      setPodDocs([]);
    } finally {
      setLoadingDocs(false);
    }
  };

  const handleApprovePOD = async () => {
    if (!selectedTrip) return;
    setLoading(true);
    try {
      await ensureAdminSession();
      const { data: { user } } = await supabase.auth.getUser();
      const adminId = user?.id || '5fa0f865-0388-4779-99ad-03d8979c484a';
      const { error } = await supabase
        .from("trips")
        .update({
          pod_approved: true,
          trip_status: "COMPLETED",
          pod_approved_by: adminId,
          pod_approved_at: new Date().toISOString(),
        })
        .eq("id", selectedTrip.id);
      if (error) throw error;

      // Verify physical document stamp in documents table
      try {
        await supabase
          .from("documents")
          .update({
            verification_status: "VERIFIED",
            consignee_stamp_verified: true,
            verified_by: adminId,
            verified_at: new Date().toISOString(),
          })
          .or(`reference_id.eq.${selectedTrip.id},reference_id.eq.${selectedTrip.booking_id}`)
          .in("document_type", ["POD_LR", "POD", "DELIVERY_RECEIPT", "WAYBILL", "LOADING_WEIGHBILL", "WEIGHBRIDGE_SLIP"]);
      } catch {}

      showToast("POD approved — trip completed and closed successfully");
      try {
        const { data: tripRow } = await supabase
          .from("trips")
          .select("id, vendor_id, driver_id, bookings(client_id)")
          .eq("id", selectedTrip.id)
          .maybeSingle();
        const ref = selectedTrip.trip_reference || selectedTrip.id.slice(0, 8);
        const clientId = (tripRow as any)?.bookings?.client_id;
        if (clientId) {
          apiFetch("/notifications/send-push", {
            method: "POST",
            body: JSON.stringify({
              userId: clientId,
              role: "CLIENT",
              title: `Delivery & e-POD Approved (${ref})`,
              body: `Proof of Delivery for Trip ${ref} has been verified and the trip is now completed.`,
              notificationType: "POD_APPROVED",
              category: "shipment",
              entityType: "POD",
              entityId: selectedTrip.id,
              deepLink: "PROOF_OF_DELIVERY",
            }),
          }).catch(() => {});
        }
        if (tripRow?.vendor_id) {
          apiFetch("/notifications/send-push", {
            method: "POST",
            body: JSON.stringify({
              userId: tripRow.vendor_id,
              role: "VENDOR",
              title: `Trip Completed & POD Approved (${ref})`,
              body: `POD for Trip ${ref} is approved. Trip is closed for settlement.`,
              notificationType: "POD_APPROVED",
              category: "shipment",
              entityType: "TRIP",
              entityId: selectedTrip.id,
              deepLink: "VENDOR_TRIP_DETAILS",
            }),
          }).catch(() => {});
        }
        if (tripRow?.driver_id) {
          apiFetch("/notifications/send-push", {
            method: "POST",
            body: JSON.stringify({
              userId: tripRow.driver_id,
              role: "DRIVER",
              title: `POD Approved (${ref})`,
              body: `Your Proof of Delivery for Trip ${ref} was approved. Great job!`,
              notificationType: "POD_APPROVED",
              category: "shipment",
              entityType: "TRIP",
              entityId: selectedTrip.id,
              deepLink: "DRIVER_TRIP_DETAILS",
            }),
          }).catch(() => {});
        }
      } catch {}
      setShowReviewModal(false);
      fetchTrips();
    } catch (err: any) {
      showToast(err.message || "Failed to approve POD", "error");
    } finally {
      setLoading(false);
    }
  };

  const handleRejectPOD = async () => {
    if (!selectedTrip) return;
    if (!rejectionReason.trim()) {
      showToast("Rejection reason is required", "error");
      return;
    }
    setLoading(true);
    try {
      await ensureAdminSession();
      const { data: { user } } = await supabase.auth.getUser();
      const adminId = user?.id || '5fa0f865-0388-4779-99ad-03d8979c484a';
      const { error } = await supabase
        .from("trips")
        .update({
          pod_approved: false,
          pod_rejection_reason: rejectionReason,
          pod_reviewed_by: adminId,
          pod_reviewed_at: new Date().toISOString(),
        })
        .eq("id", selectedTrip.id);
      if (error) throw error;

      // Update documents to REJECTED
      try {
        await supabase
          .from("documents")
          .update({
            verification_status: "REJECTED",
            rejection_reason: rejectionReason,
            verified_by: adminId,
            verified_at: new Date().toISOString(),
          })
          .or(`reference_id.eq.${selectedTrip.id},reference_id.eq.${selectedTrip.booking_id}`)
          .in("document_type", ["POD_LR", "POD", "DELIVERY_RECEIPT", "LOADING_WEIGHBILL", "WEIGHBRIDGE_SLIP"]);
      } catch {}

      showToast("POD rejected — vendor/driver notified for re-upload");
      try {
        const { data: tripRow } = await supabase
          .from("trips")
          .select("id, vendor_id, driver_id")
          .eq("id", selectedTrip.id)
          .maybeSingle();
        const ref = selectedTrip.trip_reference || selectedTrip.id.slice(0, 8);
        if (tripRow?.vendor_id) {
          apiFetch("/notifications/send-push", {
            method: "POST",
            body: JSON.stringify({
              userId: tripRow.vendor_id,
              role: "VENDOR",
              title: `e-POD Rejected (${ref})`,
              body: `Reason: ${rejectionReason}. Please re-upload a clear stamped POD.`,
              notificationType: "DOCUMENT_REJECTED",
              category: "document_correction",
              entityType: "POD",
              entityId: selectedTrip.id,
              deepLink: "VENDOR_TRIP_DOCUMENTS",
            }),
          }).catch(() => {});
        }
        if (tripRow?.driver_id) {
          apiFetch("/notifications/send-push", {
            method: "POST",
            body: JSON.stringify({
              userId: tripRow.driver_id,
              role: "DRIVER",
              title: `e-POD Rejected (${ref})`,
              body: `Reason: ${rejectionReason}. Please re-upload a clear stamped POD.`,
              notificationType: "DOCUMENT_REJECTED",
              category: "document_correction",
              entityType: "POD",
              entityId: selectedTrip.id,
              deepLink: "DRIVER_POD_UPLOAD",
            }),
          }).catch(() => {});
        }
      } catch {}
      setShowReviewModal(false);
      setRejectionReason("");
      fetchTrips();
    } catch (err: any) {
      showToast(err.message || "Failed to reject POD", "error");
    } finally {
      setLoading(false);
    }
  };

  const filtered = trips.filter(t =>
    !search ||
    t.trip_reference?.toLowerCase().includes(search.toLowerCase()) ||
    t.booking_reference?.toLowerCase().includes(search.toLowerCase()) ||
    t.vehicle_registration?.toLowerCase().includes(search.toLowerCase()) ||
    t.driver_name?.toLowerCase().includes(search.toLowerCase())
  );
  const totalPages = Math.max(1, Math.ceil(filtered.length / ITEMS_PER_PAGE));
  const paginated = filtered.slice((page - 1) * ITEMS_PER_PAGE, page * ITEMS_PER_PAGE);

  return (
    <div className="cli-dir-wrapper">
      {/* Toast */}
      {toastMessage && (
        <div className={toastType === "success" ? "toast-success" : "toast-error"}>
          <CheckCircle size={16} />{toastMessage}
        </div>
      )}

      {/* Breadcrumb */}
      <div className="page-breadcrumb">
        <span className="breadcrumb-link">Operations</span>
        <span className="breadcrumb-sep">›</span>
        <span className="breadcrumb-current">POD & Booking Closure</span>
      </div>

      {/* Header */}
      <div className="page-header-row">
        <div>
          <h1 className="page-title">
            <CheckSquare size={26} color="#F45325" style={{ display: "inline", marginRight: "0.6rem" }} />
            POD & Booking Closure
            {counts.pending > 0 && (
              <span style={{
                display: "inline-flex", marginLeft: "0.75rem",
                background: "#F45325", color: "#fff",
                padding: "2px 10px", borderRadius: "20px",
                fontSize: "13px", fontWeight: 700, verticalAlign: "middle",
              }}>
                {counts.pending}
              </span>
            )}
          </h1>
          <p className="page-subtitle">Review driver-submitted POD documents and close delivered trips</p>
        </div>
        <button
          className="btn-action-outline"
          onClick={fetchTrips}
        >
          <RefreshCw size={14} className={loading ? "spin" : ""} /><span>Refresh</span>
        </button>
      </div>

      {/* KPI Cards */}
      <div className="client-kpi-bar">
        <div className="kpi-stat-card">
          <div className="kpi-avatar-squircle orange">
            <CheckSquare size={20} />
          </div>
          <div className="kpi-body">
            <div className="kpi-header-row">
              <span className="kpi-title">Awaiting Review</span>
            </div>
            <div className="kpi-value">{counts.pending}</div>
          </div>
        </div>
        <div className="kpi-stat-card">
          <div className="kpi-avatar-squircle green">
            <CheckCircle size={20} />
          </div>
          <div className="kpi-body">
            <div className="kpi-header-row">
              <span className="kpi-title">Approved Today</span>
            </div>
            <div className="kpi-value">{counts.approvedToday}</div>
          </div>
        </div>
        <div className="kpi-stat-card">
          <div className="kpi-avatar-squircle red">
            <X size={20} />
          </div>
          <div className="kpi-body">
            <div className="kpi-header-row">
              <span className="kpi-title">Rejected Today</span>
            </div>
            <div className="kpi-value">{counts.rejectedToday}</div>
          </div>
        </div>
        <div className="kpi-stat-card">
          <div className="kpi-avatar-squircle blue">
            <Truck size={20} />
          </div>
          <div className="kpi-body">
            <div className="kpi-header-row">
              <span className="kpi-title">Trips Closed (Total)</span>
            </div>
            <div className="kpi-value">{counts.tripsClosedTotal}</div>
          </div>
        </div>
      </div>

      {/* Toolbar */}
      <div className="filters-bar-card" style={{ marginBottom: "16px" }}>
        <div className="filter-input-wrap" style={{ flex: 1 }}>
          <Search size={16} className="filter-search-icon" />
          <input
            className="filter-text-input"
            type="text"
            placeholder="Search by trip ref, vehicle, or driver..."
            value={search}
            onChange={e => { setSearch(e.target.value); setPage(1); }}
          />
        </div>
      </div>

      {/* Table */}
      {loading && trips.length === 0 ? (
        <div className="table-empty-state" style={{ padding: "3rem" }}>
          <Loader2 size={36} color="#F05A22" style={{ animation: "spin 1s linear infinite", marginBottom: "12px" }} />
          <p className="empty-state-text">Loading trips...</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="table-empty-state" style={{ padding: "3rem" }}>
          <CheckSquare size={44} style={{ color: "#94A3B8", marginBottom: "12px" }} />
          <h4 className="empty-state-heading">No trips found</h4>
          <p className="empty-state-text">{search ? "No trips match your search" : "No delivered trips awaiting POD verification"}</p>
        </div>
      ) : (
        <>
          <div className="client-table-card">
            <div className="table-wrapper">
              <table className="client-table">
                <thead>
                  <tr>
                    <th>Trip Ref</th>
                    <th>Booking Ref</th>
                    <th>Vehicle</th>
                    <th>Driver</th>
                    <th>Delivery Date</th>
                    <th style={{ textAlign: "right" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {paginated.map(trip => (
                    <tr key={trip.id} className="client-data-row">
                      <td>
                        <span className="mono-code" style={{ color: "#F05A22", fontWeight: 700 }}>
                          {trip.trip_reference}
                        </span>
                      </td>
                      <td>
                        <span className="mono-code" style={{ color: "#64748B" }}>
                          {trip.booking_reference}
                        </span>
                      </td>
                      <td>
                        <span className="client-name-bold">{trip.vehicle_registration || "N/A"}</span>
                      </td>
                      <td>
                        <span className="table-cell-sub">{trip.driver_name || "N/A"}</span>
                      </td>
                      <td>
                        <span className="table-cell-sub">
                          {trip.updated_at ? new Date(trip.updated_at).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "N/A"}
                        </span>
                      </td>
                      <td style={{ textAlign: "right" }}>
                        <button
                          onClick={() => openTripReview(trip)}
                          className="btn-create-orange"
                          style={{ padding: "6px 14px", fontSize: "13px" }}
                        >
                          Review POD
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {totalPages > 1 && (
            <div className="pagination-bar">
              <span className="pagination-info">
                Showing {(page - 1) * ITEMS_PER_PAGE + 1}–{Math.min(page * ITEMS_PER_PAGE, filtered.length)} of {filtered.length}
              </span>
              <div style={{ display: "flex", gap: "6px" }}>
                <button className="pagination-btn" onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}>
                  <ChevronLeft size={14} />Prev
                </button>
                <button className="pagination-btn" onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page === totalPages}>
                  Next<ChevronRight size={14} />
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Review Modal */}
      {showReviewModal && selectedTrip && (
        <div className="modal-overlay">
          <div className="modal-card">
            <div className="modal-header">
              <h2 className="modal-title">Review POD — {selectedTrip.trip_reference}</h2>
              <button onClick={() => { setShowReviewModal(false); setRejectionReason(""); }}
                style={{ background: "none", border: "none", cursor: "pointer", color: "#64748B", padding: "4px" }}>
                <X size={20} />
              </button>
            </div>

            <div className="modal-body">
              {/* Trip Summary */}
              <div style={{ padding: "14px 16px", background: "#FFFFFF", borderRadius: "10px", border: "1px solid rgba(244,83,37,0.25)" }}>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                  {[
                    { label: "Trip Ref", value: selectedTrip.trip_reference },
                    { label: "Booking Ref", value: selectedTrip.booking_reference },
                    { label: "Vehicle", value: selectedTrip.vehicle_registration || "N/A" },
                    { label: "Driver", value: selectedTrip.driver_name || "N/A" },
                  ].map(item => (
                    <div key={item.label}>
                      <div style={{ fontSize: "11px", color: "#94A3B8", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.04em" }}>
                        {item.label}
                      </div>
                      <div style={{ fontSize: "13.5px", fontWeight: 600, color: "#111111", marginTop: "2px" }}>
                        {item.value}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Trip Documents & Proof of Delivery */}
              <div style={{ marginTop: "12px" }}>
                <div style={{ fontSize: "12px", fontWeight: 700, color: "#0F172A", marginBottom: "8px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span>Consignee Proof of Delivery & Execution Documents</span>
                  {loadingDocs && <Loader2 size={14} className="spin" style={{ color: "#F05A22" }} />}
                </div>

                {loadingDocs ? (
                  <div style={{ padding: "20px", textAlign: "center", background: "#F8FAFC", borderRadius: "8px", border: "1px solid #E2E8F0" }}>
                    <Loader2 size={20} className="spin" style={{ color: "#F05A22", margin: "0 auto 8px" }} />
                    <div style={{ fontSize: "12px", color: "#64748B" }}>Loading submitted documents...</div>
                  </div>
                ) : podDocs.length === 0 ? (
                  <div style={{ padding: "16px", background: "#FFFBEB", borderRadius: "8px", border: "1px solid #FDE68A", display: "flex", gap: "10px", alignItems: "flex-start" }}>
                    <AlertTriangle size={18} color="#D97706" style={{ flexShrink: 0, marginTop: "2px" }} />
                    <div>
                      <div style={{ fontSize: "13px", fontWeight: 600, color: "#92400E" }}>No Physical POD Document Found</div>
                      <div style={{ fontSize: "12px", color: "#B45309", marginTop: "2px" }}>
                        The assigned vendor or driver has marked the trip, but a signed POD/LR voucher has not been uploaded yet to Supabase storage.
                      </div>
                    </div>
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                    {podDocs.map((doc, dIdx) => (
                      <div
                        key={doc.id || dIdx}
                        style={{
                          padding: "12px 14px",
                          background: "#FFFFFF",
                          borderRadius: "8px",
                          border: "1px solid #E2E8F0",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          boxShadow: "0 1px 3px rgba(0,0,0,0.05)"
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
                          <div style={{
                            width: "36px", height: "36px", borderRadius: "6px",
                            background: doc.document_type === "POD_LR" ? "#ECFDF5" : "#EFF6FF",
                            display: "flex", alignItems: "center", justifyContent: "center",
                            color: doc.document_type === "POD_LR" ? "#10B981" : "#3B82F6",
                            flexShrink: 0
                          }}>
                            <FileText size={18} />
                          </div>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                              <span style={{ fontSize: "12.5px", fontWeight: 700, color: "#0F172A" }}>
                                {doc.document_type || "POD_LR"}
                              </span>
                              <span style={{
                                fontSize: "10.5px",
                                fontWeight: 700,
                                padding: "1px 6px",
                                borderRadius: "4px",
                                background: doc.verification_status === "VERIFIED" ? "#D1FAE5" : doc.verification_status === "REJECTED" ? "#FEE2E2" : "#FEF3C7",
                                color: doc.verification_status === "VERIFIED" ? "#065F46" : doc.verification_status === "REJECTED" ? "#991B1B" : "#92400E"
                              }}>
                                {doc.verification_status || "PENDING"}
                              </span>
                            </div>
                            <div style={{ fontSize: "11px", color: "#64748B", marginTop: "2px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              {doc.file_name || doc.file_url?.split("/").pop() || "Signed_POD_Document.pdf"}
                            </div>
                          </div>
                        </div>

                        <div style={{ display: "flex", alignItems: "center", gap: "6px", flexShrink: 0 }}>
                          <button
                            type="button"
                            onClick={() => handleViewDoc(doc)}
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "4px",
                              padding: "6px 12px",
                              background: "#F1F5F9",
                              color: "#334155",
                              border: "none",
                              borderRadius: "6px",
                              fontSize: "12px",
                              fontWeight: 600,
                              cursor: "pointer",
                            }}
                          >
                            <span>View</span>
                            <ExternalLink size={12} />
                          </button>
                          {doc.verification_status !== "VERIFIED" && (
                            <button
                              type="button"
                              disabled={verifyingDocId === doc.id}
                              onClick={() => {
                                if (!viewedDocIds[doc.id]) {
                                  handleViewDoc(doc);
                                  showToast("Please inspect the document first, then click Verify", "error");
                                  return;
                                }
                                handleVerifySingleDoc(doc);
                              }}
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "4px",
                                padding: "6px 12px",
                                background: viewedDocIds[doc.id] ? "#10B981" : "#E2E8F0",
                                color: viewedDocIds[doc.id] ? "#FFFFFF" : "#475569",
                                border: "none",
                                borderRadius: "6px",
                                fontSize: "12px",
                                fontWeight: 700,
                                cursor: verifyingDocId === doc.id ? "not-allowed" : "pointer",
                              }}
                            >
                              <CheckCircle size={12} />
                              <span>{verifyingDocId === doc.id ? "..." : "Verify"}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* 3-Point Clearance Checklist */}
              <div style={{ background: "#F8FAFC", padding: "14px 16px", borderRadius: "8px", border: "1px solid #E2E8F0" }}>
                <div style={{ fontSize: "12px", fontWeight: 700, color: "#0F172A", marginBottom: "8px" }}>
                  Pre-Approval Verification Checklist
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: "6px", fontSize: "12.5px", color: "#334155" }}>
                  <label style={{ display: "flex", alignItems: "center", gap: "8px", cursor: "pointer" }}>
                    <input type="checkbox" defaultChecked />
                    <span>Consignee Receiver signature verified on challan</span>
                  </label>
                  <label style={{ display: "flex", alignItems: "center", gap: "8px", cursor: "pointer" }}>
                    <input type="checkbox" defaultChecked />
                    <span>Official company rubber stamp visible and legible</span>
                  </label>
                  <label style={{ display: "flex", alignItems: "center", gap: "8px", cursor: "pointer" }}>
                    <input type="checkbox" defaultChecked />
                    <span>Zero cargo shortage or damage remarks endorsed</span>
                  </label>
                </div>
              </div>

              {/* Quick Rejection Chips */}
              <div>
                <label className="form-label" style={{ display: "block", marginBottom: "4px" }}>
                  Rejection Reason (Required only when rejecting)
                </label>
                <div className="rejection-chip-group">
                  {[
                    "Unclear Receiver Signature",
                    "Missing Consignee Rubber Stamp",
                    "Challan Image Blurry / Cut Off",
                    "Cargo Damage Remark Endorsed"
                  ].map(chip => (
                    <button
                      key={chip}
                      type="button"
                      className={`rejection-chip ${rejectionReason === chip ? 'active' : ''}`}
                      onClick={() => setRejectionReason(chip)}
                    >
                      {chip}
                    </button>
                  ))}
                </div>
                <textarea
                  className="form-textarea"
                  rows={2}
                  placeholder="Select a reason chip above or type specific feedback for driver..."
                  value={rejectionReason}
                  onChange={e => setRejectionReason(e.target.value)}
                  style={{ width: "100%", padding: "8px 12px", borderRadius: "6px", border: "1px solid #CBD5E1", fontSize: "13px" }}
                />
              </div>
            </div>

            <div className="modal-footer" style={{ display: "flex", justifyContent: "space-between", padding: "16px 20px", background: "#F8FAFC", borderTop: "1px solid #E2E8F0" }}>
              <button
                onClick={handleRejectPOD}
                disabled={loading}
                style={{
                  display: "inline-flex", alignItems: "center", gap: "6px",
                  padding: "9px 18px", background: "#FEF2F2", color: "#DC2626",
                  border: "1px solid #FCA5A5", borderRadius: "8px",
                  fontSize: "13px", fontWeight: 600, cursor: loading ? "not-allowed" : "pointer",
                  opacity: loading ? 0.6 : 1,
                }}
              >
                <X size={15} /> Reject POD & Send Back
              </button>
              <button
                onClick={handleApprovePOD}
                disabled={loading}
                style={{
                  display: "inline-flex", alignItems: "center", gap: "6px",
                  padding: "9px 20px", background: "#10B981", color: "#FFFFFF",
                  border: "none", borderRadius: "8px",
                  fontSize: "13px", fontWeight: 700, cursor: loading ? "not-allowed" : "pointer",
                  opacity: loading ? 0.6 : 1,
                  boxShadow: "0 2px 8px rgba(16, 185, 129, 0.3)"
                }}
              >
                <CheckCircle size={15} /> Approve POD & Close Trip
              </button>
            </div>
          </div>
        </div>
      )}

      {/* In-App Document Preview Modal */}
      {previewDoc && (
        <div
          className="modal-overlay"
          style={{ zIndex: 1100 }}
          onClick={() => setPreviewDoc(null)}
        >
          <div
            className="modal-card"
            style={{ maxWidth: "780px", width: "calc(100vw - 32px)", maxHeight: "90vh", display: "flex", flexDirection: "column" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <h3 className="modal-title" style={{ margin: 0, fontSize: "15px" }}>{previewDoc.title}</h3>
                <span style={{ fontSize: "11.5px", color: "#64748B" }}>
                  Status: <strong>{previewDoc.status}</strong>
                  {previewDoc.uploadedAt ? ` • Uploaded ${new Date(previewDoc.uploadedAt).toLocaleString()}` : ""}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setPreviewDoc(null)}
                style={{ background: "none", border: "none", cursor: "pointer", color: "#64748B", padding: "4px" }}
              >
                <X size={20} />
              </button>
            </div>
            <div className="modal-body" style={{ flex: 1, overflow: "auto", background: "#F8FAFC", padding: "16px", minHeight: "360px", display: "flex", alignItems: "center", justifyContent: "center" }}>
              {previewDoc.isPlaceholder ? (
                <div style={{ textAlign: "center", maxWidth: "460px", padding: "24px", background: "#FFFFFF", borderRadius: "12px", border: "1px solid #E2E8F0" }}>
                  <AlertTriangle size={32} color="#F59E0B" style={{ margin: "0 auto 10px" }} />
                  <div style={{ fontSize: "14px", fontWeight: 700, color: "#0F172A", marginBottom: "6px" }}>
                    Legacy / Sample S3 File Link
                  </div>
                  <div style={{ fontSize: "12.5px", color: "#64748B", marginBottom: "14px" }}>
                    This record points to a legacy sample URL (<code>{previewDoc.url}</code>) that is not hosted in Supabase Storage. Ask the driver/vendor to re-upload the signed POD photo/PDF if a fresh copy is needed, or verify below if already confirmed.
                  </div>
                </div>
              ) : previewDoc.isPdf ? (
                <iframe
                  src={previewDoc.url}
                  title={previewDoc.title}
                  style={{ width: "100%", height: "520px", border: "1px solid #E2E8F0", borderRadius: "8px", background: "#FFFFFF" }}
                />
              ) : (
                <img
                  src={previewDoc.url}
                  alt={previewDoc.title}
                  style={{ maxWidth: "100%", maxHeight: "520px", borderRadius: "8px", objectFit: "contain", boxShadow: "0 4px 12px rgba(0,0,0,0.08)" }}
                />
              )}
            </div>
            <div className="modal-footer" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 18px", borderTop: "1px solid #E2E8F0", background: "#FFFFFF" }}>
              <a
                href={previewDoc.url}
                target="_blank"
                rel="noopener noreferrer"
                style={{ fontSize: "12.5px", fontWeight: 600, color: "#0F172A", display: "inline-flex", alignItems: "center", gap: "4px", textDecoration: "none" }}
              >
                <ExternalLink size={14} /> Open in New Tab
              </a>
              <div style={{ display: "flex", gap: "8px" }}>
                <button
                  type="button"
                  onClick={() => setPreviewDoc(null)}
                  style={{ padding: "8px 14px", borderRadius: "8px", border: "1px solid #CBD5E1", background: "#FFFFFF", fontSize: "12.5px", fontWeight: 600, cursor: "pointer" }}
                >
                  Close
                </button>
                <button
                  type="button"
                  disabled={verifyingDocId === previewDoc.id}
                  onClick={() => handleRequestSingleDocReupload({ id: previewDoc.id, document_type: previewDoc.title.split(" — ")[0] })}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "5px",
                    padding: "8px 14px",
                    borderRadius: "8px",
                    border: "1px solid #FDE68A",
                    background: "#FFFBEB",
                    color: "#B45309",
                    fontSize: "12.5px",
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  <AlertTriangle size={14} /> Blurry / Request Re-upload
                </button>
                {previewDoc.status !== "VERIFIED" && (
                  <button
                    type="button"
                    disabled={verifyingDocId === previewDoc.id}
                    onClick={() => handleVerifySingleDoc({ id: previewDoc.id, document_type: previewDoc.title.split(" — ")[0] })}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "5px",
                      padding: "8px 16px",
                      borderRadius: "8px",
                      border: "none",
                      background: "#10B981",
                      color: "#FFFFFF",
                      fontSize: "12.5px",
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    <CheckCircle size={14} /> Verify Document
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
};
