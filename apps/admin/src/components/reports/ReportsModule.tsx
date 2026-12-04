import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  BarChart3,
  Download,
  Calendar,
  FileText,
  TrendingUp,
  Truck,
  IndianRupee,
  RefreshCw,
  CheckCircle,
  Users,
  User,
  Building2,
  Search,
  Eye,
  X,
  ExternalLink,
  FileSpreadsheet,
  Lock,
} from "lucide-react";
import { supabase, ensureAdminSession } from "../../utils/supabase";
import { useAuth } from "../../context/AuthContext";
import { formatDisplayId } from "../../utils/idGenerator";
import { downloadMultiSheetExcel, ExcelSheet } from "../../utils/excelExport";

type ReportTab =
  | "completed_bookings"
  | "date_wise"
  | "month_wise"
  | "year_wise"
  | "client_wise"
  | "vendor_wise"
  | "driver_wise"
  | "vehicle_wise";

interface LinkedDoc {
  id: string;
  reference_id: string;
  document_type: string;
  file_name: string;
  file_url: string;
  verification_status: string;
  created_at: string;
}

interface CompletedBookingRow {
  bookingId: string;
  bookingRef: string;
  tripId: string;
  tripRef: string;
  bookingDateIso: string;
  bookingDateDisplay: string;
  completedDateIso: string;
  completedDateDisplay: string;
  dateKey: string;
  monthKey: string;
  monthLabel: string;
  yearKey: string;
  origin: string;
  destination: string;
  material: string;
  capacityMt: number;
  clientId: string;
  clientName: string;
  clientCity: string;
  vendorId: string;
  vendorName: string;
  driverId: string;
  driverName: string;
  driverMobile: string;
  vehicleId: string;
  vehicleNumber: string;
  vehicleType: string;
  documents: LinkedDoc[];
  verifiedDocsCount: number;
  docsSummary: string;
  clientAmount: number;
  vendorAmount: number;
  amountReceived: number;
  balanceDue: number;
  paymentStatus: string;
  companyProfit: number;
  profitMarginPct: number;
  bookingStatus: string;
  tripStatus: string;
}

interface GroupedReportRow {
  groupKey: string;
  label: string;
  subLabel?: string;
  bookingsCount: number;
  totalClientAmount: number;
  totalVendorAmount: number;
  totalPaymentsReceived: number;
  totalBalanceDue: number;
  totalProfit: number;
  profitMarginPct: number;
  totalDocs: number;
}

const REPORT_TABS: Array<{ id: ReportTab; label: string; icon: React.ElementType }> = [
  { id: "completed_bookings", label: "Completed Bookings", icon: CheckCircle },
  { id: "date_wise", label: "Date-Wise", icon: Calendar },
  { id: "month_wise", label: "Month-Wise", icon: BarChart3 },
  { id: "year_wise", label: "Year-Wise", icon: TrendingUp },
  { id: "client_wise", label: "Client-Wise", icon: Users },
  { id: "vendor_wise", label: "Vendor-Wise", icon: Building2 },
  { id: "driver_wise", label: "Driver-Wise", icon: User },
  { id: "vehicle_wise", label: "Vehicle-Wise", icon: Truck },
];

const formatInr = (val: number) =>
  `₹${Number(val || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

const formatDateShort = (iso?: string | null) => {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
};

export const ReportsModule: React.FC = () => {
  const { adminProfile } = useAuth();
  const isSuperAdmin = adminProfile?.role === "SUPER_ADMIN";
  const [activeTab, setActiveTab] = useState<ReportTab>("completed_bookings");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [clientFilter, setClientFilter] = useState("ALL");
  const [vendorFilter, setVendorFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [rows, setRows] = useState<CompletedBookingRow[]>([]);
  const [detailRow, setDetailRow] = useState<CompletedBookingRow | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3200);
  };

  const loadCompletedAnalytics = useCallback(async () => {
    if (!isSuperAdmin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      await ensureAdminSession();

      const [bookingsRes, tripsRes] = await Promise.all([
        supabase
          .from("bookings")
          .select(`
            id,
            booking_code,
            requirement_id,
            client_id,
            accepted_quote_id,
            booking_status,
            payment_status,
            grand_total,
            amount_received,
            confirmed_at,
            client_companies(id, company_name, city),
            requirements(id, requirement_code, pickup_address, destination_address, material_type, required_capacity_mt)
          `)
          .order("confirmed_at", { ascending: false }),
        supabase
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
            created_at,
            vendor_companies(id, vendor_name),
            vehicles(id, registration_number, vehicle_type, rated_capacity_mt),
            drivers(id, full_name, mobile, licence_number)
          `)
          .order("created_at", { ascending: false }),
      ]);

      if (bookingsRes.error) throw bookingsRes.error;
      if (tripsRes.error) throw tripsRes.error;

      const allBookings = bookingsRes.data || [];
      const allTrips = tripsRes.data || [];

      const tripsByBooking = new Map<string, any[]>();
      allTrips.forEach((t: any) => {
        if (!t.booking_id) return;
        const arr = tripsByBooking.get(t.booking_id) || [];
        arr.push(t);
        tripsByBooking.set(t.booking_id, arr);
      });

      // Keep completed/delivered bookings (or bookings whose trip is completed/delivered)
      const completedBookings = allBookings.filter((b: any) => {
        const bStatus = String(b.booking_status || "").toUpperCase();
        const linkedTrips = tripsByBooking.get(b.id) || [];
        const hasCompletedTrip = linkedTrips.some((t: any) =>
          ["COMPLETED", "DELIVERED"].includes(String(t.trip_status || "").toUpperCase())
        );
        return bStatus === "COMPLETED" || bStatus === "DELIVERED" || hasCompletedTrip;
      });

      // Fetch accepted quotes & linked documents in parallel
      const quoteIds = Array.from(
        new Set(completedBookings.map((b: any) => b.accepted_quote_id).filter(Boolean))
      ) as string[];
      const reqIds = Array.from(
        new Set(completedBookings.map((b: any) => b.requirement_id).filter(Boolean))
      ) as string[];

      const refIdSet = new Set<string>();
      completedBookings.forEach((b: any) => {
        refIdSet.add(b.id);
        (tripsByBooking.get(b.id) || []).forEach((t: any) => {
          if (t.id) refIdSet.add(t.id);
          if (t.vehicle_id) refIdSet.add(t.vehicle_id);
          if (t.driver_id) refIdSet.add(t.driver_id);
        });
      });
      const refIds = Array.from(refIdSet);

      const [quotesRes, reqQuotesRes, docsRes] = await Promise.all([
        quoteIds.length > 0
          ? supabase
              .from("client_quotes")
              .select("id, requirement_id, status, total_client_amount, vendor_base_cost, admin_margin, gst_amount")
              .in("id", quoteIds)
          : Promise.resolve({ data: [], error: null }),
        reqIds.length > 0
          ? supabase
              .from("client_quotes")
              .select("id, requirement_id, status, total_client_amount, vendor_base_cost, admin_margin, gst_amount, created_at")
              .in("requirement_id", reqIds)
              .order("created_at", { ascending: false })
          : Promise.resolve({ data: [], error: null }),
        refIds.length > 0
          ? supabase
              .from("documents")
              .select("id, reference_id, document_type, file_name, file_url, verification_status, created_at")
              .in("reference_id", refIds)
          : Promise.resolve({ data: [], error: null }),
      ]);

      const quoteMap = new Map<string, any>((quotesRes.data || []).map((q: any) => [q.id, q]));
      const quoteByReqMap = new Map<string, any>();
      (reqQuotesRes.data || []).forEach((q: any) => {
        if (!q.requirement_id) return;
        const existing = quoteByReqMap.get(q.requirement_id);
        const isAccepted = String(q.status || "").toUpperCase() === "ACCEPTED";
        if (!existing || (isAccepted && String(existing.status || "").toUpperCase() !== "ACCEPTED")) {
          quoteByReqMap.set(q.requirement_id, q);
        }
      });
      const docsByRef = new Map<string, LinkedDoc[]>();
      (docsRes.data || []).forEach((d: any) => {
        const arr = docsByRef.get(d.reference_id) || [];
        arr.push(d);
        docsByRef.set(d.reference_id, arr);
      });

      const mapped: CompletedBookingRow[] = completedBookings.map((b: any) => {
        const linkedTrips = tripsByBooking.get(b.id) || [];
        const primaryTrip =
          linkedTrips.find((t: any) => ["COMPLETED", "DELIVERED"].includes(String(t.trip_status || "").toUpperCase())) ||
          linkedTrips[0] ||
          null;

        const quote =
          (b.accepted_quote_id ? quoteMap.get(b.accepted_quote_id) : null) ||
          (b.requirement_id ? quoteByReqMap.get(b.requirement_id) : null);
        const req = Array.isArray(b.requirements) ? b.requirements[0] : b.requirements;
        const client = Array.isArray(b.client_companies) ? b.client_companies[0] : b.client_companies;
        const vendor = primaryTrip?.vendor_companies;
        const driver = primaryTrip?.drivers;
        const vehicle = primaryTrip?.vehicles;

        const bookingDateIso = b.confirmed_at || primaryTrip?.created_at || new Date().toISOString();
        const completedDateIso = primaryTrip?.completed_at || primaryTrip?.created_at || b.confirmed_at || bookingDateIso;
        const bDate = new Date(bookingDateIso);
        const dateKey = !Number.isNaN(bDate.getTime()) ? bDate.toISOString().slice(0, 10) : "Unknown";
        const monthKey = dateKey !== "Unknown" ? dateKey.slice(0, 7) : "Unknown";
        const monthLabel =
          !Number.isNaN(bDate.getTime())
            ? bDate.toLocaleDateString("en-IN", { month: "short", year: "numeric" })
            : "Unknown";
        const yearKey = dateKey !== "Unknown" ? dateKey.slice(0, 4) : "Unknown";

        const tripDocs = [
          ...(docsByRef.get(b.id) || []),
          ...(primaryTrip?.id ? docsByRef.get(primaryTrip.id) || [] : []),
          ...(primaryTrip?.vehicle_id ? docsByRef.get(primaryTrip.vehicle_id) || [] : []),
          ...(primaryTrip?.driver_id ? docsByRef.get(primaryTrip.driver_id) || [] : []),
        ];
        const uniqueDocs = Array.from(new Map(tripDocs.map((d) => [d.id, d])).values());
        const verifiedDocsCount = uniqueDocs.filter((d) =>
          ["APPROVED", "VERIFIED"].includes(String(d.verification_status || "").toUpperCase())
        ).length;

        const rawGrandTotal = Number(b.grand_total || 0);
        const rawQuoteTotal = Number(quote?.total_client_amount || 0);
        const clientAmount = rawGrandTotal > 0 ? rawGrandTotal : rawQuoteTotal;
        const totalTripVendorRate = linkedTrips.reduce((sum: number, t: any) => sum + Number(t.vendor_rate || 0), 0);
        const vendorAmount = totalTripVendorRate > 0 ? totalTripVendorRate : Number(quote?.vendor_base_cost || 0);
        const amountReceived = Number(b.amount_received ?? 0);
        const balanceDue = Math.max(0, clientAmount - amountReceived);
        const companyProfit = clientAmount - vendorAmount;
        const profitMarginPct = clientAmount > 0 ? Math.round((companyProfit / clientAmount) * 1000) / 10 : 0;

        const origin = req?.pickup_address ? String(req.pickup_address).split(",")[0].trim() : "Origin";
        const destination = req?.destination_address ? String(req.destination_address).split(",")[0].trim() : "Destination";

        return {
          bookingId: b.id,
          bookingRef: b.booking_code || formatDisplayId("BK", b.id, b.confirmed_at),
          tripId: primaryTrip?.id || "",
          tripRef: primaryTrip?.id ? formatDisplayId("TR", primaryTrip.id, primaryTrip.created_at) : "—",
          bookingDateIso,
          bookingDateDisplay: formatDateShort(bookingDateIso),
          completedDateIso,
          completedDateDisplay: formatDateShort(completedDateIso),
          dateKey,
          monthKey,
          monthLabel,
          yearKey,
          origin,
          destination,
          material: req?.material_type || "General Cargo",
          capacityMt: Number(req?.required_capacity_mt || vehicle?.rated_capacity_mt || 0),
          clientId: client?.id || b.client_id || "unknown",
          clientName: client?.company_name || "Unknown Client",
          clientCity: client?.city || "",
          vendorId: vendor?.id || primaryTrip?.vendor_id || "unassigned",
          vendorName: vendor?.vendor_name || "Unassigned Vendor",
          driverId: driver?.id || primaryTrip?.driver_id || "unassigned",
          driverName: driver?.full_name || "Unassigned Driver",
          driverMobile: driver?.mobile || "",
          vehicleId: vehicle?.id || primaryTrip?.vehicle_id || "unassigned",
          vehicleNumber: vehicle?.registration_number || "Unassigned",
          vehicleType: vehicle?.vehicle_type || "",
          documents: uniqueDocs,
          verifiedDocsCount,
          docsSummary:
            uniqueDocs.length > 0
              ? `${uniqueDocs.length} (${verifiedDocsCount} verified): ${uniqueDocs.map((d) => d.document_type).join(", ")}`
              : "0 documents",
          clientAmount,
          vendorAmount,
          amountReceived,
          balanceDue,
          paymentStatus: b.payment_status || "PAYMENT_PENDING",
          companyProfit,
          profitMarginPct,
          bookingStatus: b.booking_status || "COMPLETED",
          tripStatus: primaryTrip?.trip_status || "COMPLETED",
        };
      });

      setRows(mapped);
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to load completed bookings analytics.");
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [isSuperAdmin]);

  useEffect(() => {
    loadCompletedAnalytics();
  }, [loadCompletedAnalytics]);

  const uniqueClients = useMemo(() => {
    const map = new Map<string, string>();
    rows.forEach((r) => map.set(r.clientId, r.clientName));
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [rows]);

  const uniqueVendors = useMemo(() => {
    const map = new Map<string, string>();
    rows.forEach((r) => map.set(r.vendorId, r.vendorName));
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [rows]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rows.filter((r) => {
      if (fromDate && r.dateKey !== "Unknown" && r.dateKey < fromDate) return false;
      if (toDate && r.dateKey !== "Unknown" && r.dateKey > toDate) return false;
      if (clientFilter !== "ALL" && r.clientId !== clientFilter) return false;
      if (vendorFilter !== "ALL" && r.vendorId !== vendorFilter) return false;
      if (q) {
        const hay = `${r.bookingRef} ${r.tripRef} ${r.clientName} ${r.vendorName} ${r.driverName} ${r.vehicleNumber} ${r.origin} ${r.destination} ${r.material}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rows, fromDate, toDate, clientFilter, vendorFilter, searchQuery]);

  const kpis = useMemo(() => {
    const totalBookings = filteredRows.length;
    const totalClientAmount = filteredRows.reduce((s, r) => s + r.clientAmount, 0);
    const totalVendorAmount = filteredRows.reduce((s, r) => s + r.vendorAmount, 0);
    const totalPaymentsReceived = filteredRows.reduce((s, r) => s + r.amountReceived, 0);
    const totalBalanceDue = filteredRows.reduce((s, r) => s + r.balanceDue, 0);
    const totalProfit = totalClientAmount - totalVendorAmount;
    const avgMarginPct = totalClientAmount > 0 ? Math.round((totalProfit / totalClientAmount) * 1000) / 10 : 0;
    return {
      totalBookings,
      totalClientAmount,
      totalVendorAmount,
      totalPaymentsReceived,
      totalBalanceDue,
      totalProfit,
      avgMarginPct,
    };
  }, [filteredRows]);

  const buildGroupedRows = useCallback(
    (dimension: Exclude<ReportTab, "completed_bookings">): GroupedReportRow[] => {
      const map = new Map<string, { label: string; subLabel?: string; items: CompletedBookingRow[] }>();
      filteredRows.forEach((r) => {
        let key = "";
        let label = "";
        let subLabel = "";
        switch (dimension) {
          case "date_wise":
            key = r.dateKey;
            label = r.bookingDateDisplay;
            subLabel = r.dateKey;
            break;
          case "month_wise":
            key = r.monthKey;
            label = r.monthLabel;
            subLabel = r.monthKey;
            break;
          case "year_wise":
            key = r.yearKey;
            label = r.yearKey;
            break;
          case "client_wise":
            key = r.clientId;
            label = r.clientName;
            subLabel = r.clientCity;
            break;
          case "vendor_wise":
            key = r.vendorId;
            label = r.vendorName;
            break;
          case "driver_wise":
            key = r.driverId;
            label = r.driverName;
            subLabel = r.driverMobile;
            break;
          case "vehicle_wise":
            key = r.vehicleId;
            label = r.vehicleNumber;
            subLabel = r.vehicleType;
            break;
        }
        const entry = map.get(key) || { label, subLabel, items: [] };
        entry.items.push(r);
        map.set(key, entry);
      });

      const list: GroupedReportRow[] = Array.from(map.entries()).map(([groupKey, entry]) => {
        const totalClientAmount = entry.items.reduce((s, i) => s + i.clientAmount, 0);
        const totalVendorAmount = entry.items.reduce((s, i) => s + i.vendorAmount, 0);
        const totalPaymentsReceived = entry.items.reduce((s, i) => s + i.amountReceived, 0);
        const totalBalanceDue = entry.items.reduce((s, i) => s + i.balanceDue, 0);
        const totalProfit = totalClientAmount - totalVendorAmount;
        const profitMarginPct = totalClientAmount > 0 ? Math.round((totalProfit / totalClientAmount) * 1000) / 10 : 0;
        const totalDocs = entry.items.reduce((s, i) => s + i.documents.length, 0);
        return {
          groupKey,
          label: entry.label,
          subLabel: entry.subLabel,
          bookingsCount: entry.items.length,
          totalClientAmount,
          totalVendorAmount,
          totalPaymentsReceived,
          totalBalanceDue,
          totalProfit,
          profitMarginPct,
          totalDocs,
        };
      });

      if (dimension === "date_wise" || dimension === "month_wise" || dimension === "year_wise") {
        list.sort((a, b) => b.groupKey.localeCompare(a.groupKey));
      } else {
        list.sort((a, b) => b.totalClientAmount - a.totalClientAmount);
      }
      return list;
    },
    [filteredRows]
  );

  const groupedRows = useMemo(() => {
    if (activeTab === "completed_bookings") return [];
    return buildGroupedRows(activeTab);
  }, [activeTab, buildGroupedRows]);

  const toGroupedSheet = (name: string, dimLabel: string, data: GroupedReportRow[]): ExcelSheet => ({
    name,
    headers: [
      dimLabel,
      "Details",
      "Completed Bookings",
      "Documents Count",
      "Client Amount (INR)",
      "Vendor Amount (INR)",
      "Payments Received (INR)",
      "Balance Due (INR)",
      "Company Profit (INR)",
      "Profit Margin (%)",
    ],
    rows: data.map((g) => [
      g.label,
      g.subLabel || "",
      g.bookingsCount,
      g.totalDocs,
      g.totalClientAmount,
      g.totalVendorAmount,
      g.totalPaymentsReceived,
      g.totalBalanceDue,
      g.totalProfit,
      g.profitMarginPct,
    ]),
  });

  const completedBookingsSheet: ExcelSheet = useMemo(
    () => ({
      name: "Completed Bookings",
      headers: [
        "Booking Date",
        "Completed Date",
        "Booking Ref",
        "Trip Ref",
        "Origin",
        "Destination",
        "Material",
        "Capacity (MT)",
        "Client",
        "Vendor",
        "Driver",
        "Driver Mobile",
        "Vehicle",
        "Vehicle Type",
        "Documents",
        "Client Amount (INR)",
        "Vendor Amount (INR)",
        "Payments Received (INR)",
        "Balance Due (INR)",
        "Payment Status",
        "Company Profit (INR)",
        "Profit Margin (%)",
      ],
      rows: filteredRows.map((r) => [
        r.bookingDateDisplay,
        r.completedDateDisplay,
        r.bookingRef,
        r.tripRef,
        r.origin,
        r.destination,
        r.material,
        r.capacityMt,
        r.clientName,
        r.vendorName,
        r.driverName,
        r.driverMobile,
        r.vehicleNumber,
        r.vehicleType,
        r.docsSummary,
        r.clientAmount,
        r.vendorAmount,
        r.amountReceived,
        r.balanceDue,
        r.paymentStatus,
        r.companyProfit,
        r.profitMarginPct,
      ]),
    }),
    [filteredRows]
  );

  const handleExportMultiSheetExcel = () => {
    if (filteredRows.length === 0) {
      showToast("No completed bookings match the current filters.");
      return;
    }

    const summarySheet: ExcelSheet = {
      name: "Executive Summary",
      headers: ["Metric", "Value"],
      rows: [
        ["Generated At", new Date().toLocaleString("en-IN")],
        ["Date Range", `${fromDate || "All"} to ${toDate || "Present"}`],
        ["Total Completed Bookings", kpis.totalBookings],
        ["Total Client Amount (INR)", kpis.totalClientAmount],
        ["Total Vendor Amount (INR)", kpis.totalVendorAmount],
        ["Total Payments Received (INR)", kpis.totalPaymentsReceived],
        ["Total Balance Due (INR)", kpis.totalBalanceDue],
        ["Total Company Profit (INR)", kpis.totalProfit],
        ["Average Profit Margin (%)", kpis.avgMarginPct],
      ],
    };

    const docsAndPaymentsSheet: ExcelSheet = {
      name: "Documents & Payments",
      headers: [
        "Booking Ref",
        "Trip Ref",
        "Booking Date",
        "Client",
        "Vendor",
        "Document Type",
        "File Name",
        "Verification Status",
        "Document URL",
        "Client Amount (INR)",
        "Amount Received (INR)",
        "Payment Status",
      ],
      rows: filteredRows.flatMap((r) =>
        r.documents.length > 0
          ? r.documents.map((d) => [
              r.bookingRef,
              r.tripRef,
              r.bookingDateDisplay,
              r.clientName,
              r.vendorName,
              d.document_type,
              d.file_name,
              d.verification_status,
              d.file_url,
              r.clientAmount,
              r.amountReceived,
              r.paymentStatus,
            ])
          : [
              [
                r.bookingRef,
                r.tripRef,
                r.bookingDateDisplay,
                r.clientName,
                r.vendorName,
                "NONE",
                "",
                "N/A",
                "",
                r.clientAmount,
                r.amountReceived,
                r.paymentStatus,
              ],
            ]
      ),
    };

    const sheets: ExcelSheet[] = [
      summarySheet,
      completedBookingsSheet,
      toGroupedSheet("Date-Wise Report", "Date", buildGroupedRows("date_wise")),
      toGroupedSheet("Month-Wise Report", "Month", buildGroupedRows("month_wise")),
      toGroupedSheet("Year-Wise Report", "Year", buildGroupedRows("year_wise")),
      toGroupedSheet("Client-Wise Report", "Client", buildGroupedRows("client_wise")),
      toGroupedSheet("Vendor-Wise Report", "Vendor", buildGroupedRows("vendor_wise")),
      toGroupedSheet("Driver-Wise Report", "Driver", buildGroupedRows("driver_wise")),
      toGroupedSheet("Vehicle-Wise Report", "Vehicle", buildGroupedRows("vehicle_wise")),
      docsAndPaymentsSheet,
    ];

    const dateTag = new Date().toISOString().slice(0, 10);
    downloadMultiSheetExcel(`THE_TRUCKX_Completed_Bookings_Report_${dateTag}.xls`, sheets);
    showToast(`Exported 10-sheet Excel workbook (${filteredRows.length} completed bookings).`);
  };

  const handleExportCurrentTab = () => {
    if (filteredRows.length === 0) {
      showToast("No records available to export.");
      return;
    }
    const dateTag = new Date().toISOString().slice(0, 10);
    if (activeTab === "completed_bookings") {
      downloadMultiSheetExcel(`THE_TRUCKX_Completed_Bookings_${dateTag}.xls`, [completedBookingsSheet]);
      showToast("Exported Completed Bookings Excel.");
      return;
    }
    const tabMeta = REPORT_TABS.find((t) => t.id === activeTab);
    downloadMultiSheetExcel(`THE_TRUCKX_${activeTab}_${dateTag}.xls`, [
      toGroupedSheet(tabMeta?.label || "Report", tabMeta?.label || "Group", groupedRows),
    ]);
    showToast(`Exported ${tabMeta?.label} Excel.`);
  };

  if (!isSuperAdmin) {
    return (
      <div className="directory-wrapper" style={{ padding: "48px 24px", maxWidth: 620, margin: "0 auto" }}>
        <div
          style={{
            background: "#FFFFFF",
            border: "1px solid #FECACA",
            borderRadius: 16,
            padding: "32px 28px",
            textAlign: "center",
            boxShadow: "0 10px 30px rgba(15, 23, 42, 0.06)",
          }}
        >
          <div
            style={{
              width: 52,
              height: 52,
              borderRadius: 14,
              background: "#FEF2F2",
              color: "#DC2626",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              marginBottom: 14,
            }}
          >
            <Lock size={24} />
          </div>
          <h2 style={{ margin: "0 0 8px", fontSize: 20, fontWeight: 800, color: "#0F172A" }}>
            Super Admin Access Required
          </h2>
          <p style={{ margin: 0, fontSize: 13.5, color: "#64748B", lineHeight: 1.5 }}>
            Completed Bookings &amp; Profit Reports contain confidential company profit margins and financial settlements, and are restricted strictly to Super Administrators.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="directory-wrapper" style={{ padding: "20px 24px 36px", maxWidth: "1600px", margin: "0 auto" }}>
      {toastMessage && (
        <div
          style={{
            position: "fixed",
            bottom: 24,
            right: 24,
            zIndex: 1200,
            background: "#0F172A",
            color: "#FFFFFF",
            padding: "12px 18px",
            borderRadius: 10,
            fontSize: 13,
            fontWeight: 600,
            boxShadow: "0 10px 30px rgba(15, 23, 42, 0.25)",
          }}
        >
          {toastMessage}
        </div>
      )}

      {/* Header Banner */}
      <div
        className="directory-hero-banner"
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 16,
          padding: "22px 26px",
          background: "linear-gradient(135deg, #0F172A 0%, #1E293B 100%)",
          borderRadius: 16,
          color: "#FFFFFF",
          marginBottom: 18,
        }}
      >
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
            <BarChart3 size={20} color="#F4510B" />
            <span style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: "0.06em", color: "#FDBA74" }}>
              LIVE DATABASE ANALYTICS
            </span>
          </div>
          <h1 className="directory-hero-title" style={{ margin: 0, fontSize: 23, fontWeight: 800 }}>
            Completed Bookings &amp; Profit Reports
          </h1>
          <p className="directory-hero-desc" style={{ margin: "4px 0 0", fontSize: 13, color: "#CBD5E1" }}>
            Single-page view of all completed bookings, client/vendor amounts, payments, documents &amp; company profit.
          </p>
        </div>

        <div className="directory-hero-actions" style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
          <button
            type="button"
            onClick={loadCompletedAnalytics}
            disabled={loading}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "10px 14px",
              borderRadius: 10,
              border: "1px solid rgba(255,255,255,0.2)",
              background: "rgba(255,255,255,0.08)",
              color: "#FFFFFF",
              fontSize: 13,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            <RefreshCw size={15} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={handleExportCurrentTab}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "10px 14px",
              borderRadius: 10,
              border: "1px solid #FDBA74",
              background: "#FFF7ED",
              color: "#C2410C",
              fontSize: 13,
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            <Download size={15} />
            <span>Export Current Tab</span>
          </button>

          <button
            type="button"
            onClick={handleExportMultiSheetExcel}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 7,
              padding: "10px 18px",
              borderRadius: 10,
              border: "none",
              background: "#F4510B",
              color: "#FFFFFF",
              fontSize: 13,
              fontWeight: 700,
              cursor: "pointer",
              boxShadow: "0 4px 14px rgba(244, 81, 11, 0.35)",
            }}
          >
            <FileSpreadsheet size={16} />
            <span>Download Multi-Sheet Excel</span>
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div
        className="kpi-grid"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(5, minmax(0, 1fr))",
          gap: 12,
          marginBottom: 16,
        }}
      >
        {[
          { label: "Completed Bookings", val: String(kpis.totalBookings), color: "#0F172A", icon: CheckCircle },
          { label: "Total Client Amount", val: formatInr(kpis.totalClientAmount), color: "#2563EB", icon: IndianRupee },
          { label: "Total Vendor Amount", val: formatInr(kpis.totalVendorAmount), color: "#D97706", icon: Truck },
          {
            label: "Payments Received",
            val: formatInr(kpis.totalPaymentsReceived),
            sub: `Due: ${formatInr(kpis.totalBalanceDue)}`,
            color: "#059669",
            icon: FileText,
          },
          {
            label: "Company Profit",
            val: formatInr(kpis.totalProfit),
            sub: `Margin: ${kpis.avgMarginPct}%`,
            color: kpis.totalProfit >= 0 ? "#16A34A" : "#DC2626",
            icon: TrendingUp,
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              style={{
                background: "#FFFFFF",
                border: "1px solid #E2E8F0",
                borderRadius: 12,
                padding: "14px 16px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
                <span style={{ fontSize: 11.5, fontWeight: 700, color: "#64748B", textTransform: "uppercase" }}>
                  {card.label}
                </span>
                <Icon size={16} color={card.color} />
              </div>
              <div style={{ fontSize: 20, fontWeight: 800, color: card.color }}>{card.val}</div>
              {card.sub && <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 2 }}>{card.sub}</div>}
            </div>
          );
        })}
      </div>

      {/* Filters Bar */}
      <div
        className="directory-filter-bar"
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 10,
          background: "#FFFFFF",
          border: "1px solid #E2E8F0",
          borderRadius: 12,
          padding: 14,
          marginBottom: 14,
          alignItems: "center",
        }}
      >
        <div
          style={{
            flex: "1 1 240px",
            display: "flex",
            alignItems: "center",
            gap: 8,
            border: "1px solid #CBD5E1",
            borderRadius: 8,
            padding: "0 10px",
            height: 38,
            background: "#F8FAFC",
          }}
        >
          <Search size={15} color="#64748B" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search booking, trip, client, vendor, driver, vehicle..."
            style={{ border: "none", outline: "none", background: "transparent", width: "100%", fontSize: 13 }}
          />
        </div>

        <input
          type="date"
          value={fromDate}
          onChange={(e) => setFromDate(e.target.value)}
          aria-label="From Date"
          style={{ height: 38, padding: "0 10px", borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 12.5 }}
        />
        <input
          type="date"
          value={toDate}
          onChange={(e) => setToDate(e.target.value)}
          aria-label="To Date"
          style={{ height: 38, padding: "0 10px", borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 12.5 }}
        />

        <select
          value={clientFilter}
          onChange={(e) => setClientFilter(e.target.value)}
          style={{ height: 38, padding: "0 10px", borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 12.5, background: "#FFFFFF" }}
        >
          <option value="ALL">All Clients</option>
          {uniqueClients.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>

        <select
          value={vendorFilter}
          onChange={(e) => setVendorFilter(e.target.value)}
          style={{ height: 38, padding: "0 10px", borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 12.5, background: "#FFFFFF" }}
        >
          <option value="ALL">All Vendors</option>
          {uniqueVendors.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>

        {(fromDate || toDate || clientFilter !== "ALL" || vendorFilter !== "ALL" || searchQuery) && (
          <button
            type="button"
            onClick={() => {
              setFromDate("");
              setToDate("");
              setClientFilter("ALL");
              setVendorFilter("ALL");
              setSearchQuery("");
            }}
            style={{
              height: 38,
              padding: "0 12px",
              borderRadius: 8,
              border: "1px solid #CBD5E1",
              background: "#FFFFFF",
              fontSize: 12.5,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Clear
          </button>
        )}
      </div>

      {/* Report Dimension Tabs */}
      <div
        className="directory-tabs"
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 8,
          marginBottom: 14,
        }}
      >
        {REPORT_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className="directory-tab-btn"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "8px 14px",
                borderRadius: 10,
                border: active ? "1px solid #F4510B" : "1px solid #E2E8F0",
                background: active ? "#F4510B" : "#FFFFFF",
                color: active ? "#FFFFFF" : "#334155",
                fontSize: 12.5,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              <Icon size={14} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Report Content Table */}
      <div
        className="table-responsive"
        style={{
          background: "#FFFFFF",
          border: "1px solid #E2E8F0",
          borderRadius: 14,
          overflowX: "auto",
        }}
      >
        {loading ? (
          <div style={{ padding: 48, textAlign: "center", color: "#64748B", fontSize: 13.5, fontWeight: 600 }}>
            Loading completed bookings &amp; financial analytics...
          </div>
        ) : errorMsg ? (
          <div style={{ padding: 36, textAlign: "center", color: "#DC2626", fontSize: 13.5, fontWeight: 600 }}>
            {errorMsg}
          </div>
        ) : filteredRows.length === 0 ? (
          <div style={{ padding: 48, textAlign: "center", color: "#64748B", fontSize: 13.5 }}>
            No completed bookings found for the selected filters.
          </div>
        ) : activeTab === "completed_bookings" ? (
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 1280 }}>
            <thead>
              <tr style={{ background: "#F8FAFC", borderBottom: "1px solid #E2E8F0", textAlign: "left" }}>
                {[
                  "Booking Date",
                  "Booking / Trip",
                  "Route & Cargo",
                  "Client",
                  "Vendor",
                  "Driver & Vehicle",
                  "Documents",
                  "Client Amt",
                  "Vendor Amt",
                  "Payments",
                  "Company Profit",
                  "Details",
                ].map((h) => (
                  <th key={h} style={{ padding: "12px 14px", fontSize: 11.5, fontWeight: 700, color: "#475569", whiteSpace: "nowrap" }}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filteredRows.map((r) => (
                <tr key={r.bookingId} style={{ borderBottom: "1px solid #F1F5F9" }}>
                  <td style={{ padding: "12px 14px", fontSize: 12.5, color: "#0F172A", whiteSpace: "nowrap" }}>
                    <div style={{ fontWeight: 700 }}>{r.bookingDateDisplay}</div>
                    <div style={{ fontSize: 11, color: "#64748B" }}>Done: {r.completedDateDisplay}</div>
                  </td>
                  <td style={{ padding: "12px 14px", fontSize: 12.5, whiteSpace: "nowrap" }}>
                    <div style={{ fontWeight: 700, color: "#0F172A" }}>{r.bookingRef}</div>
                    <div style={{ fontSize: 11, color: "#64748B" }}>{r.tripRef}</div>
                  </td>
                  <td style={{ padding: "12px 14px", fontSize: 12.5 }}>
                    <div style={{ fontWeight: 600, color: "#0F172A" }}>
                      {r.origin} → {r.destination}
                    </div>
                    <div style={{ fontSize: 11, color: "#64748B" }}>
                      {r.material} {r.capacityMt ? `• ${r.capacityMt} MT` : ""}
                    </div>
                  </td>
                  <td style={{ padding: "12px 14px", fontSize: 12.5, fontWeight: 600, color: "#0F172A" }}>
                    {r.clientName}
                  </td>
                  <td style={{ padding: "12px 14px", fontSize: 12.5, fontWeight: 600, color: "#334155" }}>
                    {r.vendorName}
                  </td>
                  <td style={{ padding: "12px 14px", fontSize: 12.5 }}>
                    <div style={{ fontWeight: 600, color: "#0F172A" }}>{r.driverName}</div>
                    <div style={{ fontSize: 11, color: "#64748B" }}>
                      {r.vehicleNumber} {r.vehicleType ? `• ${r.vehicleType}` : ""}
                    </div>
                  </td>
                  <td style={{ padding: "12px 14px", fontSize: 12, whiteSpace: "nowrap" }}>
                    <span
                      style={{
                        display: "inline-block",
                        padding: "3px 8px",
                        borderRadius: 6,
                        background: r.documents.length > 0 ? "#ECFDF5" : "#FEF3C7",
                        color: r.documents.length > 0 ? "#059669" : "#92400E",
                        fontWeight: 700,
                      }}
                    >
                      {r.documents.length} Docs ({r.verifiedDocsCount} Verified)
                    </span>
                  </td>
                  <td style={{ padding: "12px 14px", fontSize: 12.5, fontWeight: 700, color: "#2563EB", whiteSpace: "nowrap" }}>
                    {formatInr(r.clientAmount)}
                  </td>
                  <td style={{ padding: "12px 14px", fontSize: 12.5, fontWeight: 700, color: "#D97706", whiteSpace: "nowrap" }}>
                    {formatInr(r.vendorAmount)}
                  </td>
                  <td style={{ padding: "12px 14px", fontSize: 12, whiteSpace: "nowrap" }}>
                    <div style={{ fontWeight: 700, color: "#2563EB" }}>Client: {formatInr(r.clientAmount)}</div>
                    <div style={{ fontWeight: 700, color: "#059669" }}>Recv: {formatInr(r.amountReceived)}</div>
                    <div style={{ fontSize: 11, color: r.balanceDue > 0 ? "#DC2626" : "#64748B" }}>
                      {r.balanceDue > 0 ? `Due: ${formatInr(r.balanceDue)}` : r.paymentStatus}
                    </div>
                  </td>
                  <td style={{ padding: "12px 14px", fontSize: 12.5, whiteSpace: "nowrap" }}>
                    <div style={{ fontWeight: 800, color: r.companyProfit >= 0 ? "#16A34A" : "#DC2626" }}>
                      {formatInr(r.companyProfit)}
                    </div>
                    <div style={{ fontSize: 11, color: "#64748B" }}>{r.profitMarginPct}% margin</div>
                  </td>
                  <td style={{ padding: "12px 14px" }}>
                    <button
                      type="button"
                      onClick={() => setDetailRow(r)}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                        padding: "6px 10px",
                        borderRadius: 6,
                        border: "1px solid #CBD5E1",
                        background: "#F8FAFC",
                        color: "#0F172A",
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      <Eye size={13} />
                      <span>View</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 880 }}>
            <thead>
              <tr style={{ background: "#F8FAFC", borderBottom: "1px solid #E2E8F0", textAlign: "left" }}>
                {[
                  REPORT_TABS.find((t) => t.id === activeTab)?.label || "Group",
                  "Completed Bookings",
                  "Documents",
                  "Client Amount",
                  "Vendor Amount",
                  "Payments Received",
                  "Balance Due",
                  "Company Profit",
                  "Margin %",
                ].map((h) => (
                  <th key={h} style={{ padding: "12px 14px", fontSize: 11.5, fontWeight: 700, color: "#475569", whiteSpace: "nowrap" }}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {groupedRows.map((g) => (
                <tr key={g.groupKey} style={{ borderBottom: "1px solid #F1F5F9" }}>
                  <td style={{ padding: "12px 14px", fontSize: 13 }}>
                    <div style={{ fontWeight: 700, color: "#0F172A" }}>{g.label}</div>
                    {g.subLabel && <div style={{ fontSize: 11, color: "#64748B" }}>{g.subLabel}</div>}
                  </td>
                  <td style={{ padding: "12px 14px", fontSize: 13, fontWeight: 700, color: "#0F172A" }}>
                    {g.bookingsCount}
                  </td>
                  <td style={{ padding: "12px 14px", fontSize: 12.5, color: "#475569" }}>{g.totalDocs}</td>
                  <td style={{ padding: "12px 14px", fontSize: 13, fontWeight: 700, color: "#2563EB" }}>
                    {formatInr(g.totalClientAmount)}
                  </td>
                  <td style={{ padding: "12px 14px", fontSize: 13, fontWeight: 700, color: "#D97706" }}>
                    {formatInr(g.totalVendorAmount)}
                  </td>
                  <td style={{ padding: "12px 14px", fontSize: 13, fontWeight: 700, color: "#059669" }}>
                    {formatInr(g.totalPaymentsReceived)}
                  </td>
                  <td style={{ padding: "12px 14px", fontSize: 13, fontWeight: 600, color: g.totalBalanceDue > 0 ? "#DC2626" : "#64748B" }}>
                    {formatInr(g.totalBalanceDue)}
                  </td>
                  <td style={{ padding: "12px 14px", fontSize: 13, fontWeight: 800, color: g.totalProfit >= 0 ? "#16A34A" : "#DC2626" }}>
                    {formatInr(g.totalProfit)}
                  </td>
                  <td style={{ padding: "12px 14px", fontSize: 12.5, fontWeight: 700, color: "#334155" }}>
                    {g.profitMarginPct}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Booking Full Details & Documents Modal */}
      {detailRow && (
        <div className="modal-overlay" style={{ zIndex: 1100 }} onClick={() => setDetailRow(null)}>
          <div
            className="modal-card"
            style={{ maxWidth: 740, width: "calc(100vw - 24px)", maxHeight: "90vh", display: "flex", flexDirection: "column" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <h3 className="modal-title" style={{ margin: 0 }}>
                  {detailRow.bookingRef} • {detailRow.tripRef}
                </h3>
                <span style={{ fontSize: 12, color: "#64748B" }}>
                  Booked {detailRow.bookingDateDisplay} • Completed {detailRow.completedDateDisplay}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setDetailRow(null)}
                style={{ background: "none", border: "none", cursor: "pointer", color: "#64748B" }}
              >
                <X size={20} />
              </button>
            </div>

            <div className="modal-body" style={{ overflowY: "auto", padding: 18, display: "flex", flexDirection: "column", gap: 14 }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, background: "#F8FAFC", padding: 14, borderRadius: 10 }}>
                <div>
                  <div style={{ fontSize: 11, color: "#64748B", fontWeight: 700 }}>CLIENT</div>
                  <div style={{ fontSize: 13.5, fontWeight: 700, color: "#0F172A" }}>{detailRow.clientName}</div>
                </div>
                <div>
                  <div style={{ fontSize: 11, color: "#64748B", fontWeight: 700 }}>VENDOR</div>
                  <div style={{ fontSize: 13.5, fontWeight: 700, color: "#0F172A" }}>{detailRow.vendorName}</div>
                </div>
                <div>
                  <div style={{ fontSize: 11, color: "#64748B", fontWeight: 700 }}>DRIVER</div>
                  <div style={{ fontSize: 13.5, fontWeight: 700, color: "#0F172A" }}>
                    {detailRow.driverName} {detailRow.driverMobile ? `(${detailRow.driverMobile})` : ""}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: 11, color: "#64748B", fontWeight: 700 }}>VEHICLE</div>
                  <div style={{ fontSize: 13.5, fontWeight: 700, color: "#0F172A" }}>
                    {detailRow.vehicleNumber} {detailRow.vehicleType ? `• ${detailRow.vehicleType}` : ""}
                  </div>
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 10 }}>
                <div style={{ padding: 10, border: "1px solid #E2E8F0", borderRadius: 8 }}>
                  <div style={{ fontSize: 11, color: "#64748B" }}>Client Amount</div>
                  <div style={{ fontSize: 15, fontWeight: 800, color: "#2563EB" }}>{formatInr(detailRow.clientAmount)}</div>
                </div>
                <div style={{ padding: 10, border: "1px solid #E2E8F0", borderRadius: 8 }}>
                  <div style={{ fontSize: 11, color: "#64748B" }}>Vendor Amount</div>
                  <div style={{ fontSize: 15, fontWeight: 800, color: "#D97706" }}>{formatInr(detailRow.vendorAmount)}</div>
                </div>
                <div style={{ padding: 10, border: "1px solid #E2E8F0", borderRadius: 8 }}>
                  <div style={{ fontSize: 11, color: "#64748B" }}>Payments Received</div>
                  <div style={{ fontSize: 15, fontWeight: 800, color: "#059669" }}>{formatInr(detailRow.amountReceived)}</div>
                </div>
                <div style={{ padding: 10, border: "1px solid #E2E8F0", borderRadius: 8 }}>
                  <div style={{ fontSize: 11, color: "#64748B" }}>Company Profit</div>
                  <div style={{ fontSize: 15, fontWeight: 800, color: "#16A34A" }}>
                    {formatInr(detailRow.companyProfit)} ({detailRow.profitMarginPct}%)
                  </div>
                </div>
              </div>

              <div>
                <div style={{ fontSize: 12.5, fontWeight: 700, color: "#0F172A", marginBottom: 8 }}>
                  Linked Documents ({detailRow.documents.length})
                </div>
                {detailRow.documents.length === 0 ? (
                  <div style={{ padding: 14, background: "#F8FAFC", borderRadius: 8, fontSize: 12.5, color: "#64748B" }}>
                    No documents linked to this booking/trip.
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    {detailRow.documents.map((doc) => (
                      <div
                        key={doc.id}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          padding: "8px 12px",
                          border: "1px solid #E2E8F0",
                          borderRadius: 8,
                        }}
                      >
                        <div>
                          <span style={{ fontSize: 12.5, fontWeight: 700, color: "#0F172A" }}>{doc.document_type}</span>
                          <span style={{ fontSize: 11.5, color: "#64748B", marginLeft: 8 }}>{doc.file_name}</span>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <span
                            style={{
                              fontSize: 11,
                              fontWeight: 700,
                              padding: "2px 6px",
                              borderRadius: 4,
                              background: ["APPROVED", "VERIFIED"].includes(String(doc.verification_status).toUpperCase())
                                ? "#DCFCE7"
                                : "#FEF3C7",
                              color: ["APPROVED", "VERIFIED"].includes(String(doc.verification_status).toUpperCase())
                                ? "#166534"
                                : "#92400E",
                            }}
                          >
                            {doc.verification_status}
                          </span>
                          {doc.file_url && (
                            <a
                              href={doc.file_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{ fontSize: 12, fontWeight: 600, color: "#F4510B", display: "inline-flex", alignItems: "center", gap: 3, textDecoration: "none" }}
                            >
                              Open <ExternalLink size={12} />
                            </a>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
