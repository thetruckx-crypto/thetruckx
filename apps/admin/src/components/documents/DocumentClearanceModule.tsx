import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  Search, RefreshCw, FileCheck, AlertCircle,
  CheckCircle, Clock, X, Download, Eye, Calendar, Truck,
  User, Package, ArrowUpDown, ExternalLink, ShieldAlert, Send
} from "lucide-react";
import { supabase } from "../../utils/supabase";
import { apiFetch } from "../../utils/api";
import {
  fetchEvaluatedPreTripQueue,
  EvaluatedPreTripItem,
  MandatoryDocCategoryResult,
} from "../../utils/preTripClearance";

export interface Trip {
  id: string;
  trip_reference: string;
  booking_id: string;
  booking_reference: string;
  vehicle_id: string;
  vehicle_registration: string;
  driver_id: string;
  driver_name: string;
  status: string;
  planned_departure_date: string;
  created_at: string;
  updated_at: string;
  pre_trip_gate_completion: number; // 0-100 percentage
  mandatoryDocs?: MandatoryDocCategoryResult[];
  blockingReasons?: string[];
  needsAction?: boolean;
}

interface DocumentClearanceModuleProps {
  onNavigateToTrip?: (tripId: string) => void;
}

const ITEMS_PER_PAGE = 15;

type StatusFilterType = "ALL" | "PENDING_DOCS" | "PARTIALLY_CLEARED" | "BLOCKED" | "CLEARED";
type SortField =
  | "trip_reference"
  | "booking_reference"
  | "vehicle_registration"
  | "driver_name"
  | "planned_departure_date"
  | "pre_trip_gate_completion"
  | "status";

function getTripStatusBadge(status: string) {
  const statusMap: Record<string, { label: string; className: string }> = {
    PENDING_DOC_CLEARANCE: { label: "Pending Clearance", className: "status-pending" },
    PARTIALLY_CLEARED: { label: "Partially Cleared", className: "status-warning" },
    BLOCKED: { label: "Blocked / Action Required", className: "status-blocked" },
    CLEARED_FOR_DISPATCH: { label: "Cleared", className: "status-success" },
  };
  return statusMap[status] || { label: status, className: "status-default" };
}

function getCompletionColor(percentage: number): string {
  if (percentage === 0) return "#EF4444";
  if (percentage < 50) return "#F59E0B";
  if (percentage < 100) return "#3B82F6";
  return "#10B981";
}

function getDocCategoryBadge(status: MandatoryDocCategoryResult["status"]) {
  switch (status) {
    case "APPROVED":
      return { label: "APPROVED", bg: "#DCFCE7", color: "#15803D" };
    case "PENDING":
      return { label: "PENDING REVIEW", bg: "#FEF3C7", color: "#92400E" };
    case "REJECTED":
      return { label: "REJECTED", bg: "#FEE2E2", color: "#B91C1C" };
    case "EXPIRED":
      return { label: "EXPIRED", bg: "#FEE2E2", color: "#B91C1C" };
    default:
      return { label: "MISSING", bg: "#F1F5F9", color: "#475569" };
  }
}

export const DocumentClearanceModule: React.FC<DocumentClearanceModuleProps> = ({
  onNavigateToTrip,
}) => {
  const [allTrips, setAllTrips] = useState<EvaluatedPreTripItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilterType>("ALL");
  const [sortField, setSortField] = useState<SortField>("planned_departure_date");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [selectedReviewTrip, setSelectedReviewTrip] = useState<EvaluatedPreTripItem | null>(null);
  const [reviewRejectionReason, setReviewRejectionReason] = useState("");
  const [submittingAction, setSubmittingAction] = useState(false);
  const [modalFeedback, setModalFeedback] = useState<{ type: "error" | "success" | "info"; text: string } | null>(null);
  const [viewedDocKeys, setViewedDocKeys] = useState<Set<string>>(new Set());

  const loadQueue = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const evaluated = await fetchEvaluatedPreTripQueue();
      setAllTrips(evaluated);
      setSelectedReviewTrip((prev) =>
        prev ? evaluated.find((t) => t.id === prev.id) || null : null
      );
      window.dispatchEvent(new Event("necl:refresh-badges"));
    } catch (err: any) {
      console.error("Error loading pre-trip document clearance queue:", err);
      setError(err?.message || "Failed to load pre-trip clearance records from database.");
      setAllTrips([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadQueue();

    const channel = supabase
      .channel("doc_clearance_realtime")
      .on("postgres_changes", { event: "*", schema: "public", table: "trips" }, () => loadQueue())
      .on("postgres_changes", { event: "*", schema: "public", table: "bookings" }, () => loadQueue())
      .on("postgres_changes", { event: "*", schema: "public", table: "documents" }, () => loadQueue())
      .on("postgres_changes", { event: "*", schema: "public", table: "vehicles" }, () => loadQueue())
      .on("postgres_changes", { event: "*", schema: "public", table: "drivers" }, () => loadQueue())
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadQueue]);

  // Summary counts derived strictly from the same evaluated database queue
  const kpis = useMemo(() => {
    const total = allTrips.length;
    const pendingDocs = allTrips.filter(
      (t) => t.status === "PENDING_DOC_CLEARANCE" || t.status === "BLOCKED"
    ).length;
    const partiallyClear = allTrips.filter((t) => t.status === "PARTIALLY_CLEARED").length;
    const blocked = allTrips.filter((t) => t.status === "BLOCKED").length;
    const cleared = allTrips.filter((t) => t.status === "CLEARED_FOR_DISPATCH").length;
    return { total, pendingDocs, partiallyClear, blocked, cleared };
  }, [allTrips]);

  // Search + Status Filter + Sorting
  const filteredTrips = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const searched = q
      ? allTrips.filter(
          (t) =>
            t.trip_reference.toLowerCase().includes(q) ||
            t.booking_reference.toLowerCase().includes(q) ||
            t.vehicle_registration.toLowerCase().includes(q) ||
            t.driver_name.toLowerCase().includes(q)
        )
      : allTrips;

    const statusMatched = searched.filter((trip) => {
      if (statusFilter === "PENDING_DOCS") {
        return trip.status === "PENDING_DOC_CLEARANCE" || trip.status === "BLOCKED";
      }
      if (statusFilter === "PARTIALLY_CLEARED") {
        return trip.status === "PARTIALLY_CLEARED";
      }
      if (statusFilter === "BLOCKED") {
        return trip.status === "BLOCKED";
      }
      if (statusFilter === "CLEARED") {
        return trip.status === "CLEARED_FOR_DISPATCH";
      }
      return true;
    });

    return [...statusMatched].sort((a, b) => {
      let valA: any = a[sortField];
      let valB: any = b[sortField];
      if (sortField === "planned_departure_date") {
        valA = new Date(valA).getTime() || 0;
        valB = new Date(valB).getTime() || 0;
      } else if (typeof valA === "string") {
        valA = valA.toLowerCase();
        valB = String(valB || "").toLowerCase();
      }
      if (valA < valB) return sortDirection === "asc" ? -1 : 1;
      if (valA > valB) return sortDirection === "asc" ? 1 : -1;
      return 0;
    });
  }, [allTrips, searchQuery, statusFilter, sortField, sortDirection]);

  const totalCount = filteredTrips.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / ITEMS_PER_PAGE));
  const paginatedTrips = useMemo(() => {
    const from = (page - 1) * ITEMS_PER_PAGE;
    return filteredTrips.slice(from, from + ITEMS_PER_PAGE);
  }, [filteredTrips, page]);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDirection("asc");
    }
    setPage(1);
  };

  const handleRefresh = async () => {
    await loadQueue();
    setToastMessage("Refreshed document clearance queue from database.");
    setTimeout(() => setToastMessage(null), 2500);
  };

  const handleTripClick = (tripId: string) => {
    const foundTrip = allTrips.find((t) => t.id === tripId);
    if (foundTrip) {
      setSelectedReviewTrip(foundTrip);
      setReviewRejectionReason("");
      setModalFeedback(null);
      setViewedDocKeys(new Set());
    } else if (onNavigateToTrip) {
      onNavigateToTrip(tripId);
    }
  };

  const handleExportCSV = () => {
    if (filteredTrips.length === 0) {
      setToastMessage("No trips available to export.");
      setTimeout(() => setToastMessage(null), 2500);
      return;
    }

    const headers = [
      "Trip Reference",
      "Booking Reference",
      "Vehicle Registration",
      "Driver Name",
      "Status",
      "Completion %",
      "Planned Departure",
    ];

    const rows = filteredTrips.map((t) => [
      t.trip_reference,
      t.booking_reference,
      t.vehicle_registration,
      t.driver_name,
      getTripStatusBadge(t.status).label,
      `${t.pre_trip_gate_completion}%`,
      new Date(t.planned_departure_date).toLocaleDateString("en-IN"),
    ]);

    const csvContent =
      "data:text/csv;charset=utf-8," +
      [headers.join(","), ...rows.map((e) => e.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute(
      "download",
      `TRUCKX_Document_Clearance_Export_${new Date().toISOString().slice(0, 10)}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    setToastMessage("Exported document clearance queue to CSV successfully.");
    setTimeout(() => setToastMessage(null), 3000);
  };

  const handleRejectTripDocs = async () => {
    if (!selectedReviewTrip) return;
    const reasonText = reviewRejectionReason.trim() || "Pre-trip document correction / re-upload required";

    setSubmittingAction(true);
    const tripRef = selectedReviewTrip.trip_reference;
    const reason = reasonText;
    const targetTripId = selectedReviewTrip.id;
    const driverId = selectedReviewTrip.driver_id;
    const docIds = selectedReviewTrip.mandatoryDocs
      .map((d) => d.documentId)
      .filter((id): id is string => Boolean(id));

    try {
      if (docIds.length > 0) {
        await supabase
          .from("documents")
          .update({
            verification_status: "REJECTED",
            rejection_reason: reason,
            verified_by: "ADMIN",
          })
          .in("id", docIds);
      }

      await supabase
        .from("trips")
        .update({
          trip_status: "PENDING_DOC_CLEARANCE",
        })
        .eq("id", targetTripId);

      await supabase.from("audit_logs").insert([
        {
          user_id: "ADMIN",
          user_role: "ADMIN",
          action: "PRE_TRIP_DOCS_REJECTED",
          entity_type: "TRIP",
          entity_id: targetTripId,
          payload_after: {
            trip_id: targetTripId,
            trip_reference: tripRef,
            rejection_reason: reason,
          },
        },
      ]);

      if (driverId) {
        await apiFetch("/notifications/send-push", {
          method: "POST",
          body: JSON.stringify({
            userId: driverId,
            role: "DRIVER",
            title: "Pre-Trip Document Flagged",
            body: `Trip ${tripRef}: ${reason}. Please upload corrected documents.`,
            data: {
              entityType: "DOCUMENT_REJECTED",
              entityId: targetTripId,
              category: "document_correction",
              rejectionReason: reason,
            },
          }),
        }).catch(() => {});
      }

      await loadQueue();
      setSelectedReviewTrip(null);
      setToastMessage(`Trip ${tripRef} flagged: ${reason}.`);
    } catch (err: any) {
      setToastMessage(`Error updating trip: ${err?.message || "Failed"}`);
    } finally {
      setSubmittingAction(false);
      setTimeout(() => setToastMessage(null), 3000);
    }
  };

  const handleRequestVendorDocs = async (singleDocLabel?: string) => {
    if (!selectedReviewTrip) return;

    const missingLabels = singleDocLabel
      ? [singleDocLabel]
      : selectedReviewTrip.mandatoryDocs
          .filter((d) => d.status === "MISSING" || d.status === "EXPIRED" || d.status === "REJECTED")
          .map((d) => d.label);

    if (missingLabels.length === 0) {
      setToastMessage("No missing or expired documents to request.");
      setTimeout(() => setToastMessage(null), 2500);
      return;
    }

    setSubmittingAction(true);
    const targetTripId = selectedReviewTrip.id;
    const tripRef = selectedReviewTrip.trip_reference;
    const vehReg = selectedReviewTrip.vehicle_registration;
    const extraRemarks = reviewRejectionReason.trim();

    try {
      // Resolve assigned vendor_id from trip or vehicle
      let vendorId: string | null = null;
      let vendorName = "Assigned Vendor";

      const { data: tripRow } = await supabase
        .from("trips")
        .select("vendor_id")
        .eq("id", targetTripId)
        .maybeSingle();

      vendorId = tripRow?.vendor_id || null;

      if (!vendorId && selectedReviewTrip.vehicle_id) {
        const { data: vehRow } = await supabase
          .from("vehicles")
          .select("vendor_id")
          .eq("id", selectedReviewTrip.vehicle_id)
          .maybeSingle();
        vendorId = vehRow?.vendor_id || null;
      }

      if (!vendorId) {
        setToastMessage("No vendor linked to this trip/vehicle.");
        setTimeout(() => setToastMessage(null), 3000);
        return;
      }

      const { data: vendorRow } = await supabase
        .from("vendor_companies")
        .select("*")
        .eq("id", vendorId)
        .maybeSingle();
      if (vendorRow?.vendor_name) vendorName = vendorRow.vendor_name;

      // Resolve the vendor's user_accounts.id so mobile notifications match session.userId
      const targetUserIds = new Set<string>([vendorId]);
      if (vendorRow?.user_id) targetUserIds.add(vendorRow.user_id);
      const vendorPhone = (vendorRow?.phone || vendorRow?.contact_phone || "").replace(/[^0-9]/g, "").slice(-10);
      if (vendorPhone.length >= 10) {
        const { data: uaRow } = await supabase
          .from("user_accounts")
          .select("id")
          .ilike("mobile", `%${vendorPhone}%`)
          .limit(1)
          .maybeSingle();
        if (uaRow?.id) targetUserIds.add(uaRow.id);
      }

      const missingSummary = missingLabels.join(", ");
      const remarksSuffix = extraRemarks ? ` Note: ${extraRemarks}` : "";
      const requestTitle = "Missing Pre-Trip Documents Requested";
      const requestBody = `Trip ${tripRef} (${vehReg}): Please upload ${missingSummary}.${remarksSuffix}`;

      let pushDelivered = false;
      try {
        const pushRes = await apiFetch("/notifications/send-push", {
          method: "POST",
          body: JSON.stringify({
            userId: vendorRow?.user_id || vendorId,
            role: "VENDOR",
            title: requestTitle,
            body: requestBody,
            notificationType: "VENDOR_DOC_REQUEST",
            category: "document_clearance",
            entityType: "TRIP",
            entityId: targetTripId,
            deepLink: "VENDOR_TRIP_DETAILS",
            data: {
              entityType: "VENDOR_DOC_REQUEST",
              entityId: targetTripId,
              tripId: targetTripId,
              tripReference: tripRef,
              vehicleId: selectedReviewTrip.vehicle_id,
              missingDocs: missingLabels,
            },
          }),
        });
        pushDelivered = pushRes.ok;
      } catch {
        pushDelivered = false;
      }

      if (!pushDelivered) {
        console.warn("FCM push endpoint did not confirm delivery; request will be recorded in audit_logs only.");
      }

      const { error: auditErr } = await supabase.from("audit_logs").insert([
        {
          user_id: "ADMIN",
          user_role: "ADMIN",
          action: "PRE_TRIP_VENDOR_DOCS_REQUESTED",
          entity_type: "TRIP",
          entity_id: targetTripId,
          payload_after: {
            trip_id: targetTripId,
            trip_reference: tripRef,
            vendor_id: vendorId,
            vendor_name: vendorName,
            requested_docs: missingLabels,
            remarks: extraRemarks || null,
          },
        },
      ]);
      if (auditErr && !pushDelivered) {
        throw new Error(auditErr.message || "Could not record vendor document request.");
      }

      const okMsg = `Document request sent to ${vendorName} for: ${missingSummary}`;
      setModalFeedback({ type: "success", text: okMsg });
      setToastMessage(okMsg);
    } catch (err: any) {
      const errMsg = `Failed to send vendor request: ${err?.message || "Error"}`;
      setModalFeedback({ type: "error", text: errMsg });
      setToastMessage(errMsg);
    } finally {
      setSubmittingAction(false);
      setTimeout(() => setToastMessage(null), 3500);
    }
  };

  const handleRequestSingleDocReupload = async (doc: EvaluatedPreTripItem["mandatoryDocs"][number]) => {
    if (!selectedReviewTrip) return;
    const reason = "Document is unclear or blurry. Please re-upload a clear, legible copy.";
    setSubmittingAction(true);
    setModalFeedback(null);
    try {
      if (doc.documentId) {
        const { error: updErr } = await supabase
          .from("documents")
          .update({
            verification_status: "REJECTED",
            rejection_reason: reason,
          })
          .eq("id", doc.documentId);
        if (updErr) throw updErr;
      }

      const tripRef = selectedReviewTrip.trip_reference || selectedReviewTrip.id.slice(0, 8);
      const { data: tripRow } = await supabase
        .from("trips")
        .select("vendor_id, driver_id")
        .eq("id", selectedReviewTrip.id)
        .maybeSingle();
      const targetVendorId = tripRow?.vendor_id;
      const targetDriverId = tripRow?.driver_id || selectedReviewTrip.driver_id;

      if (targetVendorId) {
        await apiFetch("/notifications/send-push", {
          method: "POST",
          body: JSON.stringify({
            userId: targetVendorId,
            role: "VENDOR",
            title: `Re-upload Required: ${doc.label}`,
            body: `Trip ${tripRef}: ${doc.label} is unclear or blurry. Please re-upload a clear copy.`,
            notificationType: "VENDOR_DOC_REQUEST",
            category: "compliance",
            entityType: "TRIP",
            entityId: selectedReviewTrip.id,
            deepLink: "VENDOR_TRIP_DOCUMENTS",
            data: { requestedDocs: [doc.label], reason },
          }),
        }).catch(() => {});
      }

      if (targetDriverId) {
        await apiFetch("/notifications/send-push", {
          method: "POST",
          body: JSON.stringify({
            userId: targetDriverId,
            role: "DRIVER",
            title: `Re-upload Required: ${doc.label}`,
            body: `Trip ${tripRef}: ${doc.label} is unclear or blurry. Please upload a clear copy.`,
            notificationType: "DOCUMENT_REJECTED",
            category: "compliance",
            entityType: "TRIP",
            entityId: selectedReviewTrip.id,
            deepLink: "DRIVER_TRIP_DETAILS",
          }),
        }).catch(() => {});
      }

      setModalFeedback({
        type: "success",
        text: `Re-upload requested for ${doc.label}. Push notification sent to Vendor & Driver.`,
      });
      await loadQueue();
    } catch (err: any) {
      setModalFeedback({
        type: "error",
        text: err?.message || `Failed to request re-upload for ${doc.label}`,
      });
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleVerifySingleDoc = async (doc: EvaluatedPreTripItem["mandatoryDocs"][number]) => {
    if (!selectedReviewTrip || !doc.documentId) return;
    if (!viewedDocKeys.has(doc.key)) {
      setModalFeedback({
        type: "info",
        text: `Please click "View" on ${doc.label} to inspect the uploaded file before marking it Verified.`,
      });
      return;
    }
    setSubmittingAction(true);
    setModalFeedback(null);
    try {
      const { error: upErr } = await supabase
        .from("documents")
        .update({
          verification_status: "APPROVED",
          rejection_reason: null,
          verified_by: "ADMIN",
        })
        .eq("id", doc.documentId);
      if (upErr) throw upErr;

      setModalFeedback({
        type: "success",
        text: `${doc.label} marked as Verified.`,
      });
      await loadQueue();
    } catch (err: any) {
      setModalFeedback({
        type: "error",
        text: `Failed to verify ${doc.label}: ${err?.message || "Database error"}`,
      });
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleApproveUploadedDocs = async () => {
    if (!selectedReviewTrip) return;
    const pendingDocIds = selectedReviewTrip.mandatoryDocs
      .filter((d) => d.documentId && d.status !== "APPROVED")
      .map((d) => d.documentId as string);

    if (pendingDocIds.length === 0) {
      setModalFeedback({ type: "info", text: "All uploaded documents are already approved." });
      return;
    }

    setSubmittingAction(true);
    try {
      const { error: updErr } = await supabase
        .from("documents")
        .update({
          verification_status: "APPROVED",
          rejection_reason: null,
          verified_by: "ADMIN",
        })
        .in("id", pendingDocIds);
      if (updErr) throw updErr;

      await loadQueue();
      setModalFeedback({
        type: "success",
        text: `Approved ${pendingDocIds.length} uploaded document(s). Request remaining missing documents from the vendor before issuing the gate pass.`,
      });
    } catch (err: any) {
      setModalFeedback({ type: "error", text: err?.message || "Failed to approve uploaded documents." });
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleApproveAllDocs = async () => {
    if (!selectedReviewTrip) return;

    const missingAssignment =
      !selectedReviewTrip.vehicle_id ||
      selectedReviewTrip.vehicle_registration === "—" ||
      !selectedReviewTrip.driver_id ||
      selectedReviewTrip.driver_name === "—";

    if (missingAssignment) {
      const msg = "Cannot clear trip: Assigned Vehicle and Driver are mandatory.";
      setModalFeedback({ type: "error", text: msg });
      setToastMessage(msg);
      setTimeout(() => setToastMessage(null), 3500);
      return;
    }

    const missingOrExpiredDocs = selectedReviewTrip.mandatoryDocs.filter(
      (d) => d.status === "MISSING" || d.status === "EXPIRED"
    );
    if (missingOrExpiredDocs.length > 0) {
      const msg = `Cannot issue Gate Pass yet: ${missingOrExpiredDocs.map((d) => d.label).join(", ")} missing or expired. Use "Send Request to Vendor" first.`;
      setModalFeedback({ type: "error", text: msg });
      setToastMessage(msg);
      setTimeout(() => setToastMessage(null), 3500);
      return;
    }

    setSubmittingAction(true);
    const tripRef = selectedReviewTrip.trip_reference;
    const targetTripId = selectedReviewTrip.id;
    const driverId = selectedReviewTrip.driver_id;
    const docIds = selectedReviewTrip.mandatoryDocs
      .map((d) => d.documentId)
      .filter((id): id is string => Boolean(id));

    try {
      if (docIds.length > 0) {
        await supabase
          .from("documents")
          .update({
            verification_status: "APPROVED",
            rejection_reason: null,
            verified_by: "ADMIN",
          })
          .in("id", docIds);
      }

      await supabase
        .from("trips")
        .update({
          trip_status: "CLEARED_FOR_DISPATCH",
        })
        .eq("id", targetTripId);

      await supabase.from("audit_logs").insert([
        {
          user_id: "ADMIN",
          user_role: "ADMIN",
          action: "PRE_TRIP_GATE_CLEARED",
          entity_type: "TRIP",
          entity_id: targetTripId,
          payload_after: {
            trip_id: targetTripId,
            trip_reference: tripRef,
            cleared_by: "ADMIN",
          },
        },
      ]);

      if (driverId) {
        await apiFetch("/notifications/send-push", {
          method: "POST",
          body: JSON.stringify({
            userId: driverId,
            role: "DRIVER",
            title: "Gate Pass Issued",
            body: `Trip ${tripRef} documents cleared! Gate pass generated.`,
            data: {
              entityType: "TRIP",
              entityId: targetTripId,
              category: "shipment",
            },
          }),
        }).catch(() => {});
      }

      await loadQueue();
      setSelectedReviewTrip(null);
      setToastMessage(`Trip ${tripRef} cleared for dispatch! Gate pass generated.`);
    } catch (err: any) {
      setToastMessage(`Error clearing trip: ${err?.message || "Failed"}`);
    } finally {
      setSubmittingAction(false);
      setTimeout(() => setToastMessage(null), 3000);
    }
  };

  return (
    <div className="doc-clearance-wrapper">
      {toastMessage && (
        <div className="toast-success">
          <CheckCircle size={16} />
          <span>{toastMessage}</span>
        </div>
      )}

      {error && (
        <div
          className="alert-error-bar"
          style={{
            background: "var(--brand-soft)",
            border: "1px solid #FCA5A5",
            color: "#DC2626",
            padding: "12px 16px",
            borderRadius: "8px",
            display: "flex",
            alignItems: "center",
            gap: "8px",
            marginBottom: "16px",
          }}
        >
          <AlertCircle size={16} />
          <span>{error}</span>
          <button
            onClick={() => setError(null)}
            style={{
              marginLeft: "auto",
              background: "none",
              border: "none",
              cursor: "pointer",
              color: "#DC2626",
            }}
          >
            <X size={14} />
          </button>
        </div>
      )}

      <div className="page-breadcrumb">
        <span className="breadcrumb-link">Documents</span>
        <span className="breadcrumb-sep">›</span>
        <span className="breadcrumb-current">Pre-Trip Document Clearance</span>
      </div>

      <div className="page-header-row">
        <div>
          <h1 className="page-title">Pre-Trip Document Clearance</h1>
          <p className="page-subtitle">
            Review and approve mandatory pre-trip vehicle & driver documents before dispatch. E-Waybill, LR, Weighbridge & POD appear at their trip stages.
          </p>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="client-kpi-bar">
        <div
          className="kpi-stat-card"
          style={{ cursor: "pointer" }}
          onClick={() => { setStatusFilter("ALL"); setPage(1); }}
        >
          <div className="kpi-stat-icon" style={{ background: "var(--brand-soft)" }}>
            <FileCheck size={20} color="#F45325" />
          </div>
          <div>
            <div className="kpi-stat-label">Total Trips in Queue</div>
            <div className="kpi-stat-value">{kpis.total}</div>
            <div className="kpi-stat-trend positive">
              <span>Active Dispatch Queue</span>
            </div>
          </div>
        </div>

        <div
          className="kpi-stat-card"
          style={{ cursor: "pointer" }}
          onClick={() => { setStatusFilter("PENDING_DOCS"); setPage(1); }}
        >
          <div className="kpi-stat-icon" style={{ background: "var(--brand-soft)" }}>
            <Clock size={20} color="#F45325" />
          </div>
          <div>
            <div className="kpi-stat-label">Pending Documents</div>
            <div className="kpi-stat-value">{kpis.pendingDocs}</div>
            <div className="kpi-stat-trend negative">
              <span>{kpis.blocked > 0 ? `${kpis.blocked} Blocked / Action Req.` : "Requires Verification"}</span>
            </div>
          </div>
        </div>

        <div
          className="kpi-stat-card"
          style={{ cursor: "pointer" }}
          onClick={() => { setStatusFilter("PARTIALLY_CLEARED"); setPage(1); }}
        >
          <div className="kpi-stat-icon" style={{ background: "var(--brand-soft)" }}>
            <AlertCircle size={20} color="#F45325" />
          </div>
          <div>
            <div className="kpi-stat-label">Partially Cleared</div>
            <div className="kpi-stat-value">{kpis.partiallyClear}</div>
            <div className="kpi-stat-trend positive">
              <span>In Progress</span>
            </div>
          </div>
        </div>

        <div
          className="kpi-stat-card"
          style={{ cursor: "pointer" }}
          onClick={() => { setStatusFilter("CLEARED"); setPage(1); }}
        >
          <div className="kpi-stat-icon" style={{ background: "var(--brand-soft)" }}>
            <CheckCircle size={20} color="#10B981" />
          </div>
          <div>
            <div className="kpi-stat-label">Cleared for Dispatch</div>
            <div className="kpi-stat-value">{kpis.cleared}</div>
            <div className="kpi-stat-trend positive">
              <span>100% Verified</span>
            </div>
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="filters-bar-card">
        <div className="search-input-wrap">
          <Search size={15} className="search-icon-abs" />
          <input
            type="text"
            placeholder="Search by trip, booking, vehicle, or driver..."
            className="client-search-input"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setPage(1);
            }}
            id="doc-clearance-search-input"
          />
          {searchQuery && (
            <button className="clear-search-btn" onClick={() => { setSearchQuery(""); setPage(1); }}>
              <X size={14} />
            </button>
          )}
        </div>

        <select
          className="filter-select"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as StatusFilterType);
            setPage(1);
          }}
        >
          <option value="ALL">All Status</option>
          <option value="PENDING_DOCS">Pending / Blocked</option>
          <option value="PARTIALLY_CLEARED">Partially Cleared</option>
          <option value="BLOCKED">Blocked Only</option>
          <option value="CLEARED">Cleared</option>
        </select>

        <button
          className="btn-filter-more"
          onClick={handleRefresh}
          title="Refresh from Database"
        >
          <RefreshCw size={14} />
          <span>Refresh</span>
        </button>

        <button
          className="btn-filter-reset"
          onClick={() => {
            setSearchQuery("");
            setStatusFilter("ALL");
            setSortField("planned_departure_date");
            setSortDirection("desc");
            setPage(1);
          }}
        >
          Reset
        </button>
      </div>

      {/* Status Tabs */}
      <div className="table-sub-bar">
        <div className="status-tabs-list">
          <button
            className={`status-tab-btn ${statusFilter === "ALL" ? "active-tab" : ""}`}
            onClick={() => { setStatusFilter("ALL"); setPage(1); }}
          >
            All ({kpis.total})
          </button>
          <button
            className={`status-tab-btn ${statusFilter === "PENDING_DOCS" ? "active-tab" : ""}`}
            onClick={() => { setStatusFilter("PENDING_DOCS"); setPage(1); }}
          >
            Pending Docs ({kpis.pendingDocs})
          </button>
          <button
            className={`status-tab-btn ${statusFilter === "PARTIALLY_CLEARED" ? "active-tab" : ""}`}
            onClick={() => { setStatusFilter("PARTIALLY_CLEARED"); setPage(1); }}
          >
            Partially Cleared ({kpis.partiallyClear})
          </button>
          <button
            className={`status-tab-btn ${statusFilter === "BLOCKED" ? "active-tab" : ""}`}
            onClick={() => { setStatusFilter("BLOCKED"); setPage(1); }}
          >
            Blocked ({kpis.blocked})
          </button>
          <button
            className={`status-tab-btn ${statusFilter === "CLEARED" ? "active-tab" : ""}`}
            onClick={() => { setStatusFilter("CLEARED"); setPage(1); }}
          >
            Cleared ({kpis.cleared})
          </button>
        </div>

        <div className="sub-bar-actions">
          <button className="btn-sub-action" onClick={handleExportCSV}>
            <Download size={14} />
            <span>Export</span>
          </button>
        </div>
      </div>

      {/* Trips Table */}
      <div className="client-table-card">
        <table className="client-table">
          <thead>
            <tr>
              <th onClick={() => handleSort("trip_reference")} style={{ cursor: "pointer" }}>
                <div className="th-sortable">
                  <span>Trip Reference</span>
                  <ArrowUpDown size={12} color={sortField === "trip_reference" ? "#F45325" : "#94A3B8"} />
                </div>
              </th>
              <th onClick={() => handleSort("booking_reference")} style={{ cursor: "pointer" }}>
                <div className="th-sortable">
                  <span>Booking Reference</span>
                  <ArrowUpDown size={12} color={sortField === "booking_reference" ? "#F45325" : "#94A3B8"} />
                </div>
              </th>
              <th onClick={() => handleSort("vehicle_registration")} style={{ cursor: "pointer" }}>
                <div className="th-sortable">
                  <span>Vehicle</span>
                  <ArrowUpDown size={12} color={sortField === "vehicle_registration" ? "#F45325" : "#94A3B8"} />
                </div>
              </th>
              <th onClick={() => handleSort("driver_name")} style={{ cursor: "pointer" }}>
                <div className="th-sortable">
                  <span>Driver</span>
                  <ArrowUpDown size={12} color={sortField === "driver_name" ? "#F45325" : "#94A3B8"} />
                </div>
              </th>
              <th onClick={() => handleSort("planned_departure_date")} style={{ cursor: "pointer" }}>
                <div className="th-sortable">
                  <span>Planned Departure</span>
                  <ArrowUpDown size={12} color={sortField === "planned_departure_date" ? "#F45325" : "#94A3B8"} />
                </div>
              </th>
              <th onClick={() => handleSort("pre_trip_gate_completion")} style={{ cursor: "pointer" }}>
                <div className="th-sortable">
                  <span>Pre-Trip Gate Completion</span>
                  <ArrowUpDown size={12} color={sortField === "pre_trip_gate_completion" ? "#F45325" : "#94A3B8"} />
                </div>
              </th>
              <th onClick={() => handleSort("status")} style={{ cursor: "pointer" }}>
                <div className="th-sortable">
                  <span>Status</span>
                  <ArrowUpDown size={12} color={sortField === "status" ? "#F45325" : "#94A3B8"} />
                </div>
              </th>
              <th style={{ width: 110, textAlign: "center" }}>Actions</th>
            </tr>
          </thead>

          <tbody>
            {loading ? (
              Array.from({ length: 4 }).map((_, i) => (
                <tr key={i}>
                  <td colSpan={8} style={{ padding: "16px 20px" }}>
                    <div style={{ height: 28, background: "#F1F5F9", borderRadius: 6 }} />
                  </td>
                </tr>
              ))
            ) : paginatedTrips.length === 0 ? (
              <tr>
                <td colSpan={8} style={{ textAlign: "center", padding: "48px 20px" }}>
                  <FileCheck size={40} color="#94A3B8" style={{ marginBottom: 12 }} />
                  <h3 style={{ color: "#111111", margin: "0 0 6px" }}>
                    No trips found in document clearance queue
                  </h3>
                  <p style={{ color: "#64748B", margin: 0, fontSize: 13 }}>
                    {searchQuery
                      ? "No trips matched your search query."
                      : "All trips have been cleared or no trips match the selected filter."}
                  </p>
                </td>
              </tr>
            ) : (
              paginatedTrips.map((trip) => {
                const statusBadge = getTripStatusBadge(trip.status);
                const completionColor = getCompletionColor(trip.pre_trip_gate_completion);

                return (
                  <tr
                    key={trip.id}
                    className="client-row"
                    onClick={() => handleTripClick(trip.id)}
                    style={{ cursor: "pointer" }}
                  >
                    <td>
                      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                        <div
                          style={{
                            width: 32,
                            height: 32,
                            borderRadius: "6px",
                            background: "#FFF7ED",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          <Package size={16} color="#F45325" />
                        </div>
                        <div style={{ fontWeight: 600, color: "#111111" }}>
                          {trip.trip_reference}
                        </div>
                      </div>
                    </td>

                    <td>
                      <span className="mono-text">{trip.booking_reference}</span>
                    </td>

                    <td>
                      <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                        <Truck size={14} color={trip.vehicle_registration === "—" ? "#DC2626" : "#64748B"} />
                        <span
                          style={{
                            fontWeight: 600,
                            color: trip.vehicle_registration === "—" ? "#DC2626" : "#0F172A",
                          }}
                        >
                          {trip.vehicle_registration}
                        </span>
                      </div>
                    </td>

                    <td>
                      <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                        <User size={14} color={trip.driver_name === "—" ? "#DC2626" : "#64748B"} />
                        <span style={{ color: trip.driver_name === "—" ? "#DC2626" : "#0F172A" }}>
                          {trip.driver_name}
                        </span>
                      </div>
                    </td>

                    <td>
                      <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                        <Calendar size={14} color="#64748B" />
                        <span>
                          {new Date(trip.planned_departure_date).toLocaleDateString("en-IN", {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                          })}
                        </span>
                      </div>
                    </td>

                    <td>
                      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                        <div
                          style={{
                            flex: 1,
                            height: 8,
                            background: "#E2E8F0",
                            borderRadius: 4,
                            overflow: "hidden",
                          }}
                        >
                          <div
                            style={{
                              width: `${trip.pre_trip_gate_completion}%`,
                              height: "100%",
                              background: completionColor,
                              transition: "width 0.3s ease",
                            }}
                          />
                        </div>
                        <span
                          style={{
                            fontWeight: 700,
                            fontSize: "0.85rem",
                            color: completionColor,
                            minWidth: "40px",
                            textAlign: "right",
                          }}
                        >
                          {trip.pre_trip_gate_completion}%
                        </span>
                      </div>
                    </td>

                    <td>
                      <span className={`type-badge ${statusBadge.className}`}>
                        {statusBadge.label}
                      </span>
                    </td>

                    <td onClick={(e) => e.stopPropagation()} style={{ textAlign: "center" }}>
                      <button
                        className="btn-icon-action"
                        onClick={() => handleTripClick(trip.id)}
                        title="Review Documents"
                      >
                        <Eye size={16} />
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>

        {!loading && totalPages > 1 && (
          <div className="pagination-bar">
            <div className="pagination-info">
              Showing {(page - 1) * ITEMS_PER_PAGE + 1} to{" "}
              {Math.min(page * ITEMS_PER_PAGE, totalCount)} of {totalCount} trips
            </div>
            <div className="pagination-controls">
              <button
                className="pagination-btn"
                disabled={page === 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </button>
              <span className="pagination-current">
                Page {page} of {totalPages}
              </span>
              <button
                className="pagination-btn"
                disabled={page === totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Real Database Document Review Lightbox Modal */}
      {selectedReviewTrip && (
        <div className="doc-lightbox-overlay" onClick={() => setSelectedReviewTrip(null)}>
          <div className="doc-lightbox-modal" onClick={(e) => e.stopPropagation()}>
            <div className="doc-lightbox-header">
              <div>
                <h2 style={{ fontSize: "1.15rem", fontWeight: 700, color: "#0F172A", margin: 0 }}>
                  Pre-Trip Document Audit — {selectedReviewTrip.trip_reference}
                </h2>
                <div style={{ fontSize: "0.85rem", color: "#64748B", marginTop: "2px" }}>
                  Vehicle: <strong style={{ color: "#0F172A" }}>{selectedReviewTrip.vehicle_registration}</strong> • Driver: <strong style={{ color: "#0F172A" }}>{selectedReviewTrip.driver_name}</strong>
                </div>
              </div>
              <button
                onClick={() => setSelectedReviewTrip(null)}
                style={{ background: "none", border: "none", cursor: "pointer", color: "#64748B", padding: "4px" }}
              >
                <X size={20} />
              </button>
            </div>

            <div style={{ padding: "20px 24px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "16px" }}>
              {modalFeedback && (
                <div
                  style={{
                    background:
                      modalFeedback.type === "success"
                        ? "#ECFDF5"
                        : modalFeedback.type === "info"
                          ? "#EFF6FF"
                          : "#FEF2F2",
                    border: `1px solid ${
                      modalFeedback.type === "success"
                        ? "#6EE7B7"
                        : modalFeedback.type === "info"
                          ? "#93C5FD"
                          : "#FCA5A5"
                    }`,
                    borderRadius: "8px",
                    padding: "10px 14px",
                    color:
                      modalFeedback.type === "success"
                        ? "#065F46"
                        : modalFeedback.type === "info"
                          ? "#1E40AF"
                          : "#991B1B",
                    fontSize: "12.5px",
                    fontWeight: 600,
                  }}
                >
                  {modalFeedback.text}
                </div>
              )}

              {selectedReviewTrip.blockingReasons.length > 0 && (
                <div
                  style={{
                    background: "#FEF2F2",
                    border: "1px solid #FCA5A5",
                    borderRadius: "8px",
                    padding: "10px 14px",
                    display: "flex",
                    alignItems: "flex-start",
                    gap: "10px",
                    color: "#991B1B",
                    fontSize: "12.5px",
                  }}
                >
                  <ShieldAlert size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                  <div>
                    <strong>Action Required Before Clearance:</strong>{" "}
                    {selectedReviewTrip.blockingReasons.join(" • ")}
                  </div>
                </div>
              )}

              {/* 6 Mandatory Document Categories from Database */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                {selectedReviewTrip.mandatoryDocs.map((doc) => {
                  const badge = getDocCategoryBadge(doc.status);
                  return (
                    <div
                      key={doc.key}
                      style={{
                        padding: "12px 14px",
                        borderRadius: "8px",
                        border: "1px solid #E2E8F0",
                        background: "#F8FAFC",
                        display: "flex",
                        flexDirection: "column",
                        gap: "6px",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                        <span style={{ fontSize: "12px", fontWeight: 700, color: "#0F172A" }}>{doc.label}</span>
                        <span
                          style={{
                            fontSize: "10.5px",
                            fontWeight: 700,
                            padding: "2px 8px",
                            borderRadius: "4px",
                            background: badge.bg,
                            color: badge.color,
                            whiteSpace: "nowrap",
                          }}
                        >
                          {badge.label}
                        </span>
                      </div>

                      {doc.expiryDate && (
                        <div style={{ fontSize: "11px", color: doc.status === "EXPIRED" ? "#DC2626" : "#64748B" }}>
                          Valid till: {new Date(doc.expiryDate).toLocaleDateString("en-IN")}
                        </div>
                      )}

                      {doc.rejectionReason && (
                        <div style={{ fontSize: "11px", color: "#DC2626" }}>
                          Reason: {doc.rejectionReason}
                        </div>
                      )}

                      {doc.fileUrl ? (
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", marginTop: "2px" }}>
                          <a
                            href={doc.fileUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => {
                              setViewedDocKeys((prev) => {
                                const next = new Set(prev);
                                next.add(doc.key);
                                return next;
                              });
                            }}
                            style={{
                              fontSize: "11.5px",
                              fontWeight: 700,
                              color: "#F4510B",
                              background: "#FFF7ED",
                              border: "1px solid #FDBA74",
                              borderRadius: "6px",
                              padding: "4px 10px",
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "4px",
                              textDecoration: "none",
                            }}
                          >
                            <Eye size={12} />
                            <span>View</span>
                            <ExternalLink size={11} />
                          </a>

                          {doc.status === "APPROVED" ? (
                            <span
                              style={{
                                fontSize: "11px",
                                fontWeight: 700,
                                color: "#15803D",
                                background: "#DCFCE7",
                                border: "1px solid #86EFAC",
                                borderRadius: "6px",
                                padding: "4px 10px",
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "4px",
                              }}
                            >
                              <CheckCircle size={12} />
                              <span>Verified</span>
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={submittingAction}
                              onClick={() => handleVerifySingleDoc(doc)}
                              style={{
                                fontSize: "11px",
                                fontWeight: 700,
                                color: viewedDocKeys.has(doc.key) ? "#FFFFFF" : "#475569",
                                background: viewedDocKeys.has(doc.key) ? "#16A34A" : "#E2E8F0",
                                border: "none",
                                borderRadius: "6px",
                                padding: "4px 10px",
                                cursor: submittingAction ? "not-allowed" : "pointer",
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "4px",
                              }}
                              title={viewedDocKeys.has(doc.key) ? "Click to mark document as Verified" : "Click View first to inspect before verifying"}
                            >
                              <CheckCircle size={12} />
                              <span>{viewedDocKeys.has(doc.key) ? "Verify" : "View to Verify"}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={submittingAction}
                            onClick={() => handleRequestSingleDocReupload(doc)}
                            style={{
                              fontSize: "11px",
                              fontWeight: 700,
                              color: "#B45309",
                              background: "#FFFBEB",
                              border: "1px solid #FDE68A",
                              borderRadius: "6px",
                              padding: "4px 8px",
                              cursor: submittingAction ? "not-allowed" : "pointer",
                            }}
                            title="Flag as unclear or blurry and notify user to re-upload"
                          >
                            Blurry / Re-upload
                          </button>
                        </div>
                      ) : (
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
                          <span style={{ fontSize: "11px", color: "#94A3B8" }}>No file uploaded yet</span>
                          <button
                            type="button"
                            disabled={submittingAction}
                            onClick={() => handleRequestVendorDocs(doc.label)}
                            style={{
                              background: "#FFF7ED",
                              color: "#F05A22",
                              border: "1px solid #FDBA74",
                              borderRadius: "6px",
                              padding: "3px 8px",
                              fontSize: "10.5px",
                              fontWeight: 700,
                              cursor: submittingAction ? "not-allowed" : "pointer",
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "4px",
                            }}
                          >
                            <Send size={10} />
                            <span>Request Vendor</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="doc-lightbox-footer" style={{ flexWrap: "wrap", gap: "10px" }}>
              <button
                disabled={submittingAction}
                onClick={handleRejectTripDocs}
                style={{
                  padding: "9px 16px",
                  background: "#FEF2F2",
                  color: "#DC2626",
                  border: "1px solid #FCA5A5",
                  borderRadius: "8px",
                  fontSize: "13px",
                  fontWeight: 600,
                  cursor: submittingAction ? "not-allowed" : "pointer",
                }}
              >
                Reject Documents & Request Re-upload
              </button>

              {selectedReviewTrip.mandatoryDocs.some(
                (d) => d.status === "MISSING" || d.status === "EXPIRED" || d.status === "REJECTED"
              ) && (
                <button
                  type="button"
                  disabled={submittingAction}
                  onClick={() => handleRequestVendorDocs()}
                  style={{
                    padding: "9px 16px",
                    background: "#FFF7ED",
                    color: "#F05A22",
                    border: "1px solid #F05A22",
                    borderRadius: "8px",
                    fontSize: "13px",
                    fontWeight: 700,
                    cursor: submittingAction ? "not-allowed" : "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                  }}
                >
                  <Send size={14} />
                  <span>Send Request to Vendor</span>
                </button>
              )}

              {selectedReviewTrip.mandatoryDocs.some((d) => d.documentId && d.status !== "APPROVED") && (
                <button
                  type="button"
                  disabled={submittingAction}
                  onClick={handleApproveUploadedDocs}
                  style={{
                    padding: "9px 16px",
                    background: "#EFF6FF",
                    color: "#1D4ED8",
                    border: "1px solid #93C5FD",
                    borderRadius: "8px",
                    fontSize: "13px",
                    fontWeight: 700,
                    cursor: submittingAction ? "not-allowed" : "pointer",
                  }}
                >
                  Approve Uploaded Docs
                </button>
              )}

              <button
                disabled={submittingAction}
                onClick={handleApproveAllDocs}
                style={{
                  padding: "9px 20px",
                  background: "#10B981",
                  color: "#FFFFFF",
                  border: "none",
                  borderRadius: "8px",
                  fontSize: "13px",
                  fontWeight: 700,
                  cursor: submittingAction ? "not-allowed" : "pointer",
                  boxShadow: "0 2px 8px rgba(16, 185, 129, 0.3)",
                }}
              >
                ✓ Clear All Documents & Issue Gate Pass
              </button>
            </div>
          </div>
        </div>
      )}

      <style>{`
        .status-pending {
          background: #FEF3EE;
          color: #F45325;
          padding: 4px 10px;
          border-radius: 6px;
          font-size: 0.75rem;
          font-weight: 600;
        }
        .status-warning {
          background: #FED7AA;
          color: #9A3412;
          padding: 4px 10px;
          border-radius: 6px;
          font-size: 0.75rem;
          font-weight: 600;
        }
        .status-blocked {
          background: #FEE2E2;
          color: #B91C1C;
          padding: 4px 10px;
          border-radius: 6px;
          font-size: 0.75rem;
          font-weight: 600;
        }
        .status-success {
          background: #DCFCE7;
          color: #166534;
          padding: 4px 10px;
          border-radius: 6px;
          font-size: 0.75rem;
          font-weight: 600;
        }
        .status-default {
          background: #F1F5F9;
          color: #475569;
          padding: 4px 10px;
          border-radius: 6px;
          font-size: 0.75rem;
          font-weight: 600;
        }
      `}</style>
    </div>
  );
};
