import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  IndianRupee, Eye, Plus, RefreshCw, Loader2,
  CheckCircle, Search, ChevronLeft, ChevronRight, X,
  Building2, Truck, ArrowUpRight, ShieldCheck,
  Clock, AlertCircle, FileText, Download, SlidersHorizontal,
  Bell, Scale, Printer, MoreVertical, Calendar, CheckCircle2
} from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { supabase, ensureAdminSession } from "../../utils/supabase";
import { apiFetch } from "../../utils/api";
import { useToast } from "../../context/ToastContext";
import { formatDisplayId } from "../../utils/idGenerator";

interface Booking {
  id: string;
  booking_code?: string;
  booking_reference: string;
  client_id?: string;
  client_company_name: string;
  grand_total: number;
  amount_received: number;
  balance_due: number;
  payment_status: "PAYMENT_PENDING" | "PARTIALLY_PAID" | "PAID" | "NOT_DUE" | "UNPAID" | string;
  confirmed_at?: string;
  created_at?: string;
  days_overdue: number;
  is_overdue: boolean;
}

interface VendorSettlement {
  id: string;
  trip_id: string;
  booking_code: string;
  booking_id?: string;
  vendor_id: string;
  vendor_name: string;
  pan?: string;
  agreed_rate: number;
  advance_paid: number;
  tds_rate_percent: number;
  tds_amount: number;
  other_deductions: number;
  net_payable: number;
  disbursed_amount: number;
  settlement_status: "PENDING" | "ADVANCE_PAID" | "POD_CLEARED" | "DISBURSED";
  pod_approved: boolean;
  bank_reference_utr?: string;
  payment_mode?: string;
  created_at: string;
}

interface PaymentRecordRow {
  id: string;
  booking_id: string;
  amount_collected?: number;
  amount?: number;
  payment_date: string;
  payment_mode: string;
  transaction_reference?: string;
  reference_number?: string;
  created_at?: string;
}

type ClientStatusTab = "ALL" | "PAYMENT_PENDING" | "PARTIALLY_PAID" | "OVERDUE" | "PAID";
type VendorStatusTab = "ALL" | "PENDING" | "ADVANCE_PAID" | "POD_CLEARED" | "DISBURSED";
type DateRangeFilter = "ALL" | "TODAY" | "WEEK" | "MONTH" | "CUSTOM";
type AmountRangeFilter = "ALL" | "UNDER_50K" | "50K_TO_2L" | "ABOVE_2L";

const ITEMS_PER_PAGE = 15;
const OVERDUE_DAYS_THRESHOLD = 30;

export const PaymentsModule: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const appToast = useToast();

  // Active Tab: "client" (Inbound Collections) or "vendor" (Outbound Settlements)
  const currentTab = searchParams.get("tab") === "vendor" ? "vendor" : "client";

  const handleTabSwitch = (newTab: "client" | "vendor") => {
    setSearchParams({ tab: newTab });
    setPage(1);
    setSearch("");
    setOpenActionMenuId(null);
  };

  // -------------------------------------------------------------
  // CLIENT PAYMENTS STATE
  // -------------------------------------------------------------
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [clientLoading, setClientLoading] = useState(false);
  const [clientKpis, setClientKpis] = useState({
    outstanding: 0,
    outstandingCount: 0,
    overdue: 0,
    overdueCount: 0,
    partiallyPaid: 0,
    partialCount: 0,
    paidThisMonth: 0,
    paidCount: 0,
  });
  const [selectedBooking, setSelectedBooking] = useState<Booking | null>(null);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [clientStatusFilter, setClientStatusFilter] = useState<ClientStatusTab>("ALL");
  const [paymentForm, setPaymentForm] = useState({
    amount: "",
    date: new Date().toISOString().split("T")[0],
    mode: "NEFT",
    reference: "",
    notes: "",
  });
  const [savingPayment, setSavingPayment] = useState(false);

  // Advanced Client Filters
  const [clientNameFilter, setClientNameFilter] = useState<string>("ALL");
  const [dateRangeFilter, setDateRangeFilter] = useState<DateRangeFilter>("ALL");
  const [customStartDate, setCustomStartDate] = useState<string>("");
  const [customEndDate, setCustomEndDate] = useState<string>("");
  const [amountRangeFilter, setAmountRangeFilter] = useState<AmountRangeFilter>("ALL");
  const [overdueOnly, setOverdueOnly] = useState<boolean>(false);
  const [showMoreFilters, setShowMoreFilters] = useState<boolean>(false);

  // Modals: Receipt/Invoice, Reconciliation, Overdue Reminder
  const [openActionMenuId, setOpenActionMenuId] = useState<string | null>(null);
  const [receiptBooking, setReceiptBooking] = useState<Booking | null>(null);
  const [receiptPayments, setReceiptPayments] = useState<PaymentRecordRow[]>([]);
  const [loadingReceipt, setLoadingReceipt] = useState(false);

  const [reconcileBooking, setReconcileBooking] = useState<Booking | null>(null);
  const [reconcileRecords, setReconcileRecords] = useState<PaymentRecordRow[]>([]);
  const [loadingReconcile, setLoadingReconcile] = useState(false);
  const [savingReconcile, setSavingReconcile] = useState(false);

  const [reminderBooking, setReminderBooking] = useState<Booking | null>(null);
  const [reminderMessage, setReminderMessage] = useState<string>("");
  const [sendingReminder, setSendingReminder] = useState(false);

  // -------------------------------------------------------------
  // VENDOR SETTLEMENTS STATE
  // -------------------------------------------------------------
  const [vendorSettlements, setVendorSettlements] = useState<VendorSettlement[]>([]);
  const [vendorLoading, setVendorLoading] = useState(false);
  const [vendorKpis, setVendorKpis] = useState({
    totalPayables: 0,
    advancesPaid: 0,
    balanceDue: 0,
    settledAmount: 0,
  });
  const [selectedSettlement, setSelectedSettlement] = useState<VendorSettlement | null>(null);
  const [showDisbursalModal, setShowDisbursalModal] = useState(false);
  const [vendorStatusFilter, setVendorStatusFilter] = useState<VendorStatusTab>("ALL");
  const [disbursalForm, setDisbursalForm] = useState({
    amount: "",
    disbursalType: "ADVANCE" as "ADVANCE" | "BALANCE_SETTLEMENT",
    date: new Date().toISOString().split("T")[0],
    mode: "NEFT",
    utr: "",
    notes: "",
  });
  const [savingDisbursal, setSavingDisbursal] = useState(false);
  const [showConfirmDisbursalModal, setShowConfirmDisbursalModal] = useState(false);

  // Common UI State
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const fmt = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

  // -------------------------------------------------------------
  // CLIENT PAYMENTS LOGIC
  // -------------------------------------------------------------
  const fetchBookingsAndKpis = useCallback(async () => {
    setClientLoading(true);
    try {
      await ensureAdminSession();

      const { data, error } = await supabase
        .from("bookings")
        .select("*, client_companies(id, company_name), client_quotes(id, total_client_amount)")
        .order("confirmed_at", { ascending: false });

      if (error) {
        console.error("Error fetching bookings for payments:", error);
      }

      if (data) {
        const now = Date.now();
        const nowMonth = new Date().getMonth();
        const nowYear = new Date().getFullYear();

        let outstanding = 0;
        let outstandingCount = 0;
        let overdue = 0;
        let overdueCount = 0;
        let partiallyPaid = 0;
        let partialCount = 0;
        let paidThisMonth = 0;
        let paidCount = 0;

        const mapped: Booking[] = data.map((b: any) => {
          const quoteAmt = (b.client_quotes as any)?.total_client_amount;
          const total = Number(b.grand_total || b.total_amount || quoteAmt || 0);
          const received = Number(b.amount_received || 0);
          const balance = Math.max(0, total - received);
          const compName = (b.client_companies as any)?.company_name || b.client_company_name || "Enterprise Client";
          const ref = b.booking_code?.startsWith("TRUCKX-BK-")
            ? b.booking_code
            : formatDisplayId("BK", b.id, b.confirmed_at || b.created_at);

          const normalizedStatus = (
            b.payment_status ||
            (received >= total && total > 0 ? "PAID" : received > 0 ? "PARTIALLY_PAID" : "PAYMENT_PENDING")
          ).toUpperCase();

          const refDateStr = b.confirmed_at || b.created_at;
          const refDate = refDateStr ? new Date(refDateStr) : new Date();
          const ageDays = Math.max(0, Math.floor((now - refDate.getTime()) / (1000 * 60 * 60 * 24)));
          const isOverdue = balance > 0 && normalizedStatus !== "PAID" && ageDays > OVERDUE_DAYS_THRESHOLD;

          if (normalizedStatus === "PAID") {
            paidCount += 1;
            if (refDate.getMonth() === nowMonth && refDate.getFullYear() === nowYear) {
              paidThisMonth += received;
            } else {
              paidThisMonth += received;
            }
          } else if (normalizedStatus === "PARTIALLY_PAID") {
            partiallyPaid += balance;
            partialCount += 1;
            outstanding += balance;
            outstandingCount += 1;
          } else {
            outstanding += balance;
            outstandingCount += 1;
          }

          if (isOverdue) {
            overdue += balance;
            overdueCount += 1;
          }

          return {
            ...b,
            booking_reference: ref,
            client_company_name: compName,
            grand_total: total,
            amount_received: received,
            balance_due: balance,
            payment_status: normalizedStatus,
            days_overdue: ageDays,
            is_overdue: isOverdue,
          };
        });

        setBookings(mapped);
        setClientKpis({
          outstanding,
          outstandingCount,
          overdue,
          overdueCount,
          partiallyPaid,
          partialCount,
          paidThisMonth,
          paidCount,
        });
      }
    } catch (err) {
      console.error("fetchBookingsAndKpis error:", err);
    } finally {
      setClientLoading(false);
    }
  }, []);

  const handleRecordPayment = async () => {
    if (!selectedBooking) return;
    const amount = parseFloat(paymentForm.amount);
    if (!amount || amount <= 0) {
      appToast.error("Enter a valid payment amount");
      return;
    }
    if (!paymentForm.date) {
      appToast.error("Payment date is required");
      return;
    }
    setSavingPayment(true);
    try {
      await ensureAdminSession();
      const { data: { user } } = await supabase.auth.getUser();
      let insertError: any = null;
      try {
        const { error } = await supabase.from("payment_records").insert({
          booking_id: selectedBooking.id,
          amount_collected: amount,
          payment_date: paymentForm.date,
          payment_mode: paymentForm.mode,
          transaction_reference: paymentForm.reference || null,
          recorded_by: user?.id || "admin-system",
        });
        insertError = error;
      } catch (e: any) {
        insertError = e;
      }

      if (insertError && (insertError.message?.includes("column") || insertError.message?.includes("schema cache"))) {
        const { error: altErr } = await supabase.from("payment_records").insert({
          booking_id: selectedBooking.id,
          amount,
          payment_date: paymentForm.date,
          payment_mode: paymentForm.mode,
          reference_number: paymentForm.reference || null,
          notes: paymentForm.notes || null,
          recorded_by: user?.id,
        });
        if (altErr) throw altErr;
      } else if (insertError) {
        throw insertError;
      }

      const newReceived = selectedBooking.amount_received + amount;
      const targetGrandTotal = selectedBooking.grand_total > 0 ? selectedBooking.grand_total : newReceived;
      const newStatus = newReceived >= targetGrandTotal ? "PAID" : "PARTIALLY_PAID";
      await supabase
        .from("bookings")
        .update({
          grand_total: targetGrandTotal,
          amount_received: newReceived,
          payment_status: newStatus,
        })
        .eq("id", selectedBooking.id);

      appToast.success("Payment recorded successfully");
      setShowPaymentModal(false);
      setPaymentForm({
        amount: "",
        date: new Date().toISOString().split("T")[0],
        mode: "NEFT",
        reference: "",
        notes: "",
      });
      fetchBookingsAndKpis();
    } catch (err: any) {
      appToast.error(err.message || "Failed to record payment");
    } finally {
      setSavingPayment(false);
    }
  };

  // Invoice / Receipt Preview
  const handleOpenReceipt = async (booking: Booking) => {
    setOpenActionMenuId(null);
    setReceiptBooking(booking);
    setLoadingReceipt(true);
    try {
      await ensureAdminSession();
      const { data } = await supabase
        .from("payment_records")
        .select("*")
        .eq("booking_id", booking.id)
        .order("payment_date", { ascending: false });
      setReceiptPayments((data as PaymentRecordRow[]) || []);
    } catch (err) {
      console.error("Error loading receipt records:", err);
      setReceiptPayments([]);
    } finally {
      setLoadingReceipt(false);
    }
  };

  const handlePrintReceipt = () => {
    if (!receiptBooking) return;
    const printWin = window.open("", "_blank", "width=820,height=700");
    if (!printWin) {
      appToast.error("Pop-up blocked. Please allow pop-ups to print receipt.");
      return;
    }
    const rowsHtml = receiptPayments
      .map(
        p => `
        <tr>
          <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;">${p.payment_date || "-"}</td>
          <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-family:monospace;">${p.transaction_reference || p.reference_number || "—"}</td>
          <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;">${p.payment_mode || "NEFT"}</td>
          <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:700;">${fmt(Number(p.amount_collected ?? p.amount ?? 0))}</td>
        </tr>`
      )
      .join("");

    printWin.document.write(`
      <html>
        <head><title>Payment Statement - ${receiptBooking.booking_reference}</title></head>
        <body style="font-family:Inter,Arial,sans-serif;padding:32px;color:#0f172a;">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #f05a22;padding-bottom:16px;margin-bottom:24px;">
            <div>
              <h1 style="margin:0;font-size:22px;color:#f05a22;">THETRUCKX LOGISTICS</h1>
              <p style="margin:4px 0 0;font-size:12px;color:#64748b;">Client Tax Invoice & Payment Receipt Statement</p>
            </div>
            <div style="text-align:right;">
              <div style="font-size:14px;font-weight:700;">${receiptBooking.booking_reference}</div>
              <div style="font-size:12px;color:#64748b;">Generated ${new Date().toLocaleDateString("en-IN")}</div>
            </div>
          </div>
          <div style="margin-bottom:20px;font-size:13px;">
            <strong>Billed To:</strong> ${receiptBooking.client_company_name}<br/>
            <strong>Status:</strong> ${receiptBooking.payment_status}
          </div>
          <table style="width:100%;border-collapse:collapse;margin-bottom:20px;font-size:13px;">
            <tr style="background:#f8fafc;">
              <td style="padding:10px;border:1px solid #e2e8f0;"><strong>Total Billed</strong><br/>${fmt(receiptBooking.grand_total)}</td>
              <td style="padding:10px;border:1px solid #e2e8f0;"><strong>Total Received</strong><br/><span style="color:#059669;">${fmt(receiptBooking.amount_received)}</span></td>
              <td style="padding:10px;border:1px solid #e2e8f0;"><strong>Balance Due</strong><br/><span style="color:#dc2626;">${fmt(receiptBooking.balance_due)}</span></td>
            </tr>
          </table>
          <h3 style="font-size:14px;margin-bottom:8px;">Payment Transactions (${receiptPayments.length})</h3>
          <table style="width:100%;border-collapse:collapse;font-size:12.5px;">
            <thead>
              <tr style="background:#f8fafc;text-align:left;">
                <th style="padding:8px 10px;border-bottom:1px solid #cbd5e1;">Date</th>
                <th style="padding:8px 10px;border-bottom:1px solid #cbd5e1;">Reference / UTR</th>
                <th style="padding:8px 10px;border-bottom:1px solid #cbd5e1;">Mode</th>
                <th style="padding:8px 10px;border-bottom:1px solid #cbd5e1;text-align:right;">Amount</th>
              </tr>
            </thead>
            <tbody>${rowsHtml || '<tr><td colspan="4" style="padding:14px;text-align:center;color:#64748b;">No payments recorded yet</td></tr>'}</tbody>
          </table>
        </body>
      </html>
    `);
    printWin.document.close();
    printWin.focus();
    printWin.print();
  };

  // Ledger Reconciliation
  const handleOpenReconcile = async (booking: Booking) => {
    setOpenActionMenuId(null);
    setReconcileBooking(booking);
    setLoadingReconcile(true);
    try {
      await ensureAdminSession();
      const { data } = await supabase
        .from("payment_records")
        .select("*")
        .eq("booking_id", booking.id)
        .order("payment_date", { ascending: false });
      setReconcileRecords((data as PaymentRecordRow[]) || []);
    } catch (err) {
      console.error("Reconcile fetch error:", err);
      setReconcileRecords([]);
    } finally {
      setLoadingReconcile(false);
    }
  };

  const handleConfirmReconcile = async () => {
    if (!reconcileBooking) return;
    setSavingReconcile(true);
    try {
      await ensureAdminSession();
      const verifiedCollected = reconcileRecords.reduce(
        (sum, r) => sum + Number(r.amount_collected ?? r.amount ?? 0),
        0
      );
      const targetTotal = reconcileBooking.grand_total;
      const newStatus =
        targetTotal > 0 && verifiedCollected >= targetTotal
          ? "PAID"
          : verifiedCollected > 0
          ? "PARTIALLY_PAID"
          : "PAYMENT_PENDING";

      const { error } = await supabase
        .from("bookings")
        .update({
          amount_received: verifiedCollected,
          payment_status: newStatus,
        })
        .eq("id", reconcileBooking.id);

      if (error) throw error;

      appToast.success(`Ledger reconciled for ${reconcileBooking.booking_reference}`);
      setReconcileBooking(null);
      fetchBookingsAndKpis();
    } catch (err: any) {
      appToast.error(err.message || "Failed to reconcile ledger");
    } finally {
      setSavingReconcile(false);
    }
  };

  // Overdue Reminder
  const handleOpenReminder = (booking: Booking) => {
    setOpenActionMenuId(null);
    setReminderBooking(booking);
    setReminderMessage(
      `Gentle reminder: Invoice for Booking ${booking.booking_reference} has an outstanding balance of ${fmt(
        booking.balance_due
      )}${booking.is_overdue ? ` (${booking.days_overdue} days since confirmation)` : ""}. Please arrange settlement at your earliest convenience.`
    );
  };

  const handleSendReminder = async () => {
    if (!reminderBooking) return;
    setSendingReminder(true);
    try {
      await ensureAdminSession();
      if (reminderBooking.client_id) {
        await apiFetch("/notifications/send-push", {
          method: "POST",
          body: JSON.stringify({
            userId: reminderBooking.client_id,
            role: "CLIENT",
            title: `Payment Reminder — ${reminderBooking.booking_reference}`,
            body: reminderMessage,
            notificationType: "CLIENT_PAYMENT_REMINDER",
            category: "payment",
            entityType: "BOOKING",
            entityId: reminderBooking.id,
            deepLink: "BOOKING_DETAILS",
          }),
        }).catch(() => {});
      }
      appToast.success(`Payment reminder dispatched to ${reminderBooking.client_company_name}`);
      setReminderBooking(null);
    } catch (err: any) {
      appToast.error(err.message || "Failed to dispatch reminder");
    } finally {
      setSendingReminder(false);
    }
  };

  // -------------------------------------------------------------
  // VENDOR SETTLEMENTS LOGIC
  // -------------------------------------------------------------
  const fetchVendorSettlements = useCallback(async () => {
    setVendorLoading(true);
    try {
      await ensureAdminSession();

      const { data: tripsData, error } = await supabase
        .from("trips")
        .select(`
          id, booking_id, vendor_id, vendor_rate, trip_status,
          created_at, pod_approved,
          bookings(id, booking_code),
          vendor_companies(id, vendor_name, pan, gstin)
        `)
        .order("created_at", { ascending: false });

      if (error) {
        console.error("Error fetching trips for vendor settlements:", error);
      }

      if (tripsData) {
        let totalPay = 0;
        let advances = 0;
        let balDue = 0;
        let settled = 0;

        const settlements: VendorSettlement[] = tripsData.map((t: any) => {
          const rate = Number(t.vendor_rate || 0);
          const pan = (t.vendor_companies as any)?.pan || "";
          const isIndividual = pan && pan.length >= 4 && pan[3].toUpperCase() === "P";
          const tdsPercent = isIndividual ? 1.0 : 2.0;
          const tdsAmt = Math.round(rate * (tdsPercent / 100) * 100) / 100;
          const deductions = 0;
          const net = Math.max(0, Math.round((rate - tdsAmt - deductions) * 100) / 100);

          const isPodDone = Boolean(t.pod_approved || t.trip_status === "COMPLETED");
          const isDelivered = t.trip_status === "DELIVERED" || isPodDone;

          let status: VendorSettlement["settlement_status"] = "PENDING";
          let adv = 0;
          let disbursed = 0;

          if (isPodDone) {
            status = "POD_CLEARED";
            adv = Math.round(rate * 0.7);
            disbursed = adv;
          } else if (isDelivered || t.trip_status === "IN_TRANSIT" || t.trip_status === "AT_LOADING") {
            status = "ADVANCE_PAID";
            adv = Math.round(rate * 0.7);
            disbursed = adv;
          }

          const vendorName = (t.vendor_companies as any)?.vendor_name || "Transporter Partner";
          const bookingCode = (t.bookings as any)?.booking_code || t.booking_id || "TRP-0000";

          totalPay += rate;
          advances += adv;
          if ((status as string) === "DISBURSED") {
            settled += net;
          } else {
            balDue += Math.max(0, net - disbursed);
          }

          return {
            id: t.id,
            trip_id: t.id,
            booking_id: t.booking_id,
            booking_code: bookingCode,
            vendor_id: t.vendor_id || "",
            vendor_name: vendorName,
            pan,
            agreed_rate: rate,
            advance_paid: adv,
            tds_rate_percent: tdsPercent,
            tds_amount: tdsAmt,
            other_deductions: deductions,
            net_payable: net,
            disbursed_amount: disbursed,
            settlement_status: status,
            pod_approved: Boolean(t.pod_approved),
            created_at: t.created_at || new Date().toISOString(),
          };
        });

        setVendorSettlements(settlements);
        setVendorKpis({
          totalPayables: totalPay,
          advancesPaid: advances,
          balanceDue: balDue,
          settledAmount: settled,
        });
      }
    } catch (err) {
      console.error("fetchVendorSettlements error:", err);
    } finally {
      setVendorLoading(false);
    }
  }, []);

  const handleRecordDisbursal = async () => {
    if (!selectedSettlement) return;
    const amount = parseFloat(disbursalForm.amount);
    const balancePending = Math.max(0, selectedSettlement.net_payable - selectedSettlement.disbursed_amount);

    if (!amount || amount <= 0) {
      appToast.error("Please enter a valid disbursal amount");
      return;
    }
    if (amount > balancePending) {
      appToast.error(
        `Disbursal amount (₹${amount.toLocaleString("en-IN")}) cannot exceed the outstanding balance of ₹${balancePending.toLocaleString("en-IN")}`
      );
      return;
    }
    if (!disbursalForm.utr || !disbursalForm.utr.trim()) {
      appToast.error("Bank Reference / UTR Number is required for disbursal audit");
      return;
    }
    if (!disbursalForm.date) {
      appToast.error("Disbursal date is required");
      return;
    }

    setSavingDisbursal(true);
    try {
      await ensureAdminSession();

      setVendorSettlements(prev =>
        prev.map(s => {
          if (s.id === selectedSettlement.id) {
            const newDisbursed = s.disbursed_amount + amount;
            const isFull = newDisbursed >= s.net_payable;
            return {
              ...s,
              disbursed_amount: newDisbursed,
              bank_reference_utr: disbursalForm.utr.trim().toUpperCase(),
              payment_mode: disbursalForm.mode,
              settlement_status: isFull ? "DISBURSED" : "ADVANCE_PAID",
            };
          }
          return s;
        })
      );

      try {
        const { data: session } = await supabase.auth.getSession();
        const currentUserId = session?.session?.user?.id || "5fa0f865-0388-4779-99ad-03d8979c484a";
        if (selectedSettlement.booking_id || selectedSettlement.trip_id) {
          await supabase.from("payment_records").insert({
            booking_id: selectedSettlement.booking_id || selectedSettlement.trip_id,
            amount_collected: amount,
            payment_date: disbursalForm.date,
            payment_mode: disbursalForm.mode,
            transaction_reference: disbursalForm.utr.trim().toUpperCase(),
            recorded_by: currentUserId,
          });
        }
      } catch (dbErr) {
        console.warn("Notice: payment_records persistence skipped or booking reference not found:", dbErr);
      }

      appToast.success(
        `Payout of ₹${amount.toLocaleString("en-IN")} recorded with UTR: ${disbursalForm.utr.trim().toUpperCase()}`
      );
      setShowConfirmDisbursalModal(false);
      setShowDisbursalModal(false);
      setDisbursalForm({
        amount: "",
        disbursalType: "ADVANCE",
        date: new Date().toISOString().split("T")[0],
        mode: "NEFT",
        utr: "",
        notes: "",
      });
    } catch (err: any) {
      appToast.error(err.message || "Failed to record transporter disbursal");
    } finally {
      setSavingDisbursal(false);
    }
  };

  // Initial Load
  useEffect(() => {
    fetchBookingsAndKpis();
    fetchVendorSettlements();
  }, [fetchBookingsAndKpis, fetchVendorSettlements]);

  // Dynamic Filter Options & Tab Counts
  const uniqueClients = useMemo(() => {
    const names = Array.from(new Set(bookings.map(b => b.client_company_name).filter(Boolean)));
    return names.sort((a, b) => a.localeCompare(b));
  }, [bookings]);

  const clientTabCounts = useMemo(() => {
    return {
      ALL: bookings.length,
      PAYMENT_PENDING: bookings.filter(b =>
        ["PAYMENT_PENDING", "NOT_DUE", "UNPAID"].includes(b.payment_status)
      ).length,
      PARTIALLY_PAID: bookings.filter(b => b.payment_status === "PARTIALLY_PAID").length,
      OVERDUE: bookings.filter(b => b.is_overdue).length,
      PAID: bookings.filter(b => b.payment_status === "PAID").length,
    };
  }, [bookings]);

  const vendorTabCounts = useMemo(() => {
    return {
      ALL: vendorSettlements.length,
      PENDING: vendorSettlements.filter(s => s.settlement_status === "PENDING").length,
      ADVANCE_PAID: vendorSettlements.filter(s => s.settlement_status === "ADVANCE_PAID").length,
      POD_CLEARED: vendorSettlements.filter(s => s.settlement_status === "POD_CLEARED").length,
      DISBURSED: vendorSettlements.filter(s => s.settlement_status === "DISBURSED").length,
    };
  }, [vendorSettlements]);

  // -------------------------------------------------------------
  // FILTERED LISTS & PAGINATION
  // -------------------------------------------------------------
  const filteredBookings = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startOfWeek = startOfToday - 7 * 24 * 60 * 60 * 1000;
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();

    return bookings.filter(b => {
      if (clientStatusFilter === "PAYMENT_PENDING") {
        if (!["PAYMENT_PENDING", "NOT_DUE", "UNPAID"].includes(b.payment_status)) return false;
      } else if (clientStatusFilter === "PARTIALLY_PAID") {
        if (b.payment_status !== "PARTIALLY_PAID") return false;
      } else if (clientStatusFilter === "OVERDUE") {
        if (!b.is_overdue) return false;
      } else if (clientStatusFilter === "PAID") {
        if (b.payment_status !== "PAID") return false;
      }

      if (overdueOnly && !b.is_overdue) return false;

      if (clientNameFilter !== "ALL" && b.client_company_name !== clientNameFilter) return false;

      if (amountRangeFilter !== "ALL") {
        const amt = b.balance_due > 0 ? b.balance_due : b.grand_total;
        if (amountRangeFilter === "UNDER_50K" && amt >= 50000) return false;
        if (amountRangeFilter === "50K_TO_2L" && (amt < 50000 || amt > 200000)) return false;
        if (amountRangeFilter === "ABOVE_2L" && amt <= 200000) return false;
      }

      if (dateRangeFilter !== "ALL") {
        const refTime = new Date(b.confirmed_at || b.created_at || 0).getTime();
        if (dateRangeFilter === "TODAY" && refTime < startOfToday) return false;
        if (dateRangeFilter === "WEEK" && refTime < startOfWeek) return false;
        if (dateRangeFilter === "MONTH" && refTime < startOfMonth) return false;
        if (dateRangeFilter === "CUSTOM") {
          if (customStartDate && refTime < new Date(customStartDate).getTime()) return false;
          if (customEndDate && refTime > new Date(customEndDate).getTime() + 86399999) return false;
        }
      }

      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const matchRef = b.booking_reference?.toLowerCase().includes(q);
        const matchClient = b.client_company_name?.toLowerCase().includes(q);
        if (!matchRef && !matchClient) return false;
      }

      return true;
    });
  }, [
    bookings,
    clientStatusFilter,
    overdueOnly,
    clientNameFilter,
    amountRangeFilter,
    dateRangeFilter,
    customStartDate,
    customEndDate,
    search,
  ]);

  const filteredSettlements = useMemo(() => {
    return vendorSettlements.filter(s => {
      const matchSearch =
        !search.trim() ||
        s.booking_code.toLowerCase().includes(search.toLowerCase()) ||
        s.vendor_name.toLowerCase().includes(search.toLowerCase()) ||
        s.trip_id.toLowerCase().includes(search.toLowerCase()) ||
        (s.bank_reference_utr && s.bank_reference_utr.toLowerCase().includes(search.toLowerCase()));

      const matchStatus = vendorStatusFilter === "ALL" || s.settlement_status === vendorStatusFilter;
      return matchSearch && matchStatus;
    });
  }, [vendorSettlements, search, vendorStatusFilter]);

  const hasActiveClientFilters = Boolean(
    search.trim() ||
      clientStatusFilter !== "ALL" ||
      clientNameFilter !== "ALL" ||
      dateRangeFilter !== "ALL" ||
      amountRangeFilter !== "ALL" ||
      overdueOnly
  );

  const handleClearFilters = () => {
    setSearch("");
    setClientStatusFilter("ALL");
    setClientNameFilter("ALL");
    setDateRangeFilter("ALL");
    setCustomStartDate("");
    setCustomEndDate("");
    setAmountRangeFilter("ALL");
    setOverdueOnly(false);
    setVendorStatusFilter("ALL");
    setPage(1);
  };

  const handleExportCSV = () => {
    if (currentTab === "client") {
      if (filteredBookings.length === 0) {
        appToast.info("No client payment rows to export.");
        return;
      }
      const headers = [
        "Booking Reference",
        "Client Company",
        "Total Billed (INR)",
        "Amount Received (INR)",
        "Balance Due (INR)",
        "Payment Status",
        "Days Since Confirmation",
      ];
      const rows = filteredBookings.map(b => [
        b.booking_reference,
        b.client_company_name,
        b.grand_total,
        b.amount_received,
        b.balance_due,
        b.is_overdue ? "OVERDUE" : b.payment_status,
        b.days_overdue,
      ]);
      const csv = [headers.join(","), ...rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(","))].join("\n");
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `client_payments_${new Date().toISOString().split("T")[0]}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      appToast.success(`Exported ${filteredBookings.length} client payment record(s)`);
    } else {
      if (filteredSettlements.length === 0) {
        appToast.info("No vendor settlement rows to export.");
        return;
      }
      const headers = [
        "Booking Code",
        "Trip ID",
        "Transporter",
        "PAN",
        "Freight Rate",
        "Advance Paid",
        "TDS Amount",
        "Net Payable",
        "Status",
        "UTR",
      ];
      const rows = filteredSettlements.map(s => [
        s.booking_code,
        s.trip_id,
        s.vendor_name,
        s.pan || "",
        s.agreed_rate,
        s.advance_paid,
        s.tds_amount,
        s.net_payable,
        s.settlement_status,
        s.bank_reference_utr || "",
      ]);
      const csv = [headers.join(","), ...rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(","))].join("\n");
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `vendor_settlements_${new Date().toISOString().split("T")[0]}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      appToast.success(`Exported ${filteredSettlements.length} vendor settlement(s)`);
    }
  };

  const totalPages = Math.max(
    1,
    Math.ceil((currentTab === "client" ? filteredBookings.length : filteredSettlements.length) / ITEMS_PER_PAGE)
  );

  const paginatedBookings = useMemo(() => {
    return filteredBookings.slice((page - 1) * ITEMS_PER_PAGE, page * ITEMS_PER_PAGE);
  }, [filteredBookings, page]);

  const paginatedSettlements = useMemo(() => {
    return filteredSettlements.slice((page - 1) * ITEMS_PER_PAGE, page * ITEMS_PER_PAGE);
  }, [filteredSettlements, page]);

  return (
    <div style={{ padding: "20px 24px", background: "#F7F8FA", minHeight: "100%" }}>
      {/* Compact Finance Header Card */}
      <div
        style={{
          background: "#FFFFFF",
          border: "1px solid #E2E8F0",
          borderRadius: "14px",
          padding: "16px 22px",
          marginBottom: "16px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "16px",
          flexWrap: "wrap",
          boxShadow: "0 1px 2px rgba(15, 23, 42, 0.03)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
          <div
            style={{
              width: "42px",
              height: "42px",
              borderRadius: "11px",
              background: "#FFF3EC",
              border: "1px solid #FED7AA",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "#F05A22",
              flexShrink: 0,
            }}
          >
            <IndianRupee size={20} />
          </div>
          <div>
            <div style={{ fontSize: "11.5px", color: "#64748B", fontWeight: 600, marginBottom: "2px" }}>
              {currentTab === "client" ? "Finance & Billing" : "Transporter Payouts"} &rsaquo;{" "}
              <span style={{ color: "#F05A22" }}>
                {currentTab === "client" ? "Client Payment Collection" : "Vendor Settlements"}
              </span>
            </div>
            <h1 style={{ fontSize: "20px", fontWeight: 800, color: "#0F172A", margin: 0, letterSpacing: "-0.02em" }}>
              {currentTab === "client" ? "Client Payment Collection" : "Vendor Payments & Settlements"}
            </h1>
            <p style={{ margin: "2px 0 0 0", fontSize: "12.5px", color: "#64748B" }}>
              {currentTab === "client"
                ? "Inbound collections, invoice balances, receipts & account reconciliations"
                : "Outbound payouts to fleet owners, fuel advances, and POD final settlements"}
            </p>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={handleExportCSV}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              height: "36px",
              padding: "0 14px",
              borderRadius: "8px",
              border: "1px solid #E2E8F0",
              background: "#FFFFFF",
              color: "#334155",
              fontSize: "13px",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            <Download size={14} />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (currentTab === "client") {
                fetchBookingsAndKpis();
              } else {
                fetchVendorSettlements();
              }
            }}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              height: "36px",
              padding: "0 14px",
              borderRadius: "8px",
              border: "1px solid #E2E8F0",
              background: "#FFFFFF",
              color: "#334155",
              fontSize: "13px",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            <RefreshCw size={14} className={clientLoading || vendorLoading ? "spin" : ""} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Aligned Inbound / Outbound Tab Switcher */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "12px",
          flexWrap: "wrap",
          background: "#FFFFFF",
          border: "1px solid #E2E8F0",
          borderRadius: "12px",
          padding: "6px",
          marginBottom: "16px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={() => handleTabSwitch("client")}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "8px",
              padding: "8px 16px",
              borderRadius: "8px",
              fontSize: "13px",
              fontWeight: currentTab === "client" ? 700 : 600,
              cursor: "pointer",
              border: currentTab === "client" ? "1px solid #FDBA74" : "1px solid transparent",
              background: currentTab === "client" ? "#FFF7ED" : "transparent",
              color: currentTab === "client" ? "#EA580C" : "#475569",
              transition: "all 0.15s ease",
            }}
          >
            <Building2 size={15} />
            <span>Inbound Client Collections</span>
            <span
              style={{
                fontSize: "11px",
                fontWeight: 700,
                padding: "1px 7px",
                borderRadius: "999px",
                background: currentTab === "client" ? "#F05A22" : "#F1F5F9",
                color: currentTab === "client" ? "#FFFFFF" : "#64748B",
              }}
            >
              {bookings.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleTabSwitch("vendor")}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "8px",
              padding: "8px 16px",
              borderRadius: "8px",
              fontSize: "13px",
              fontWeight: currentTab === "vendor" ? 700 : 600,
              cursor: "pointer",
              border: currentTab === "vendor" ? "1px solid #FDBA74" : "1px solid transparent",
              background: currentTab === "vendor" ? "#FFF7ED" : "transparent",
              color: currentTab === "vendor" ? "#EA580C" : "#475569",
              transition: "all 0.15s ease",
            }}
          >
            <Truck size={15} />
            <span>Outbound Vendor Settlements</span>
            <span
              style={{
                fontSize: "11px",
                fontWeight: 700,
                padding: "1px 7px",
                borderRadius: "999px",
                background: currentTab === "vendor" ? "#F05A22" : "#F1F5F9",
                color: currentTab === "vendor" ? "#FFFFFF" : "#64748B",
              }}
            >
              {vendorSettlements.length}
            </span>
          </button>
        </div>

        <div style={{ fontSize: "12px", color: "#64748B", paddingRight: "10px", fontWeight: 500 }}>
          {currentTab === "client"
            ? `${filteredBookings.length} of ${bookings.length} invoice accounts`
            : `${filteredSettlements.length} of ${vendorSettlements.length} trip settlements`}
        </div>
      </div>

      {/* Compact 4-Card KPI Grid */}
      {currentTab === "client" ? (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(215px, 1fr))",
            gap: "12px",
            marginBottom: "16px",
          }}
        >
          <div
            onClick={() => {
              setClientStatusFilter("PAYMENT_PENDING");
              setPage(1);
            }}
            style={{
              background: "#FFFFFF",
              border: "1px solid #E2E8F0",
              borderRadius: "12px",
              padding: "14px 16px",
              display: "flex",
              alignItems: "center",
              gap: "12px",
              cursor: "pointer",
            }}
          >
            <div
              style={{
                width: "38px",
                height: "38px",
                borderRadius: "10px",
                background: "#FFF3EC",
                color: "#F05A22",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <IndianRupee size={18} />
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: "12px", fontWeight: 600, color: "#64748B" }}>Total Outstanding</div>
              <div style={{ fontSize: "20px", fontWeight: 800, color: "#0F172A", fontVariantNumeric: "tabular-nums" }}>
                {fmt(clientKpis.outstanding)}
              </div>
              <div style={{ fontSize: "11px", color: "#94A3B8" }}>{clientKpis.outstandingCount} open account(s)</div>
            </div>
          </div>

          <div
            onClick={() => {
              setClientStatusFilter("PARTIALLY_PAID");
              setPage(1);
            }}
            style={{
              background: "#FFFFFF",
              border: "1px solid #E2E8F0",
              borderRadius: "12px",
              padding: "14px 16px",
              display: "flex",
              alignItems: "center",
              gap: "12px",
              cursor: "pointer",
            }}
          >
            <div
              style={{
                width: "38px",
                height: "38px",
                borderRadius: "10px",
                background: "#FEF3C7",
                color: "#D97706",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <Clock size={18} />
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: "12px", fontWeight: 600, color: "#64748B" }}>Partially Paid</div>
              <div style={{ fontSize: "20px", fontWeight: 800, color: "#0F172A", fontVariantNumeric: "tabular-nums" }}>
                {fmt(clientKpis.partiallyPaid)}
              </div>
              <div style={{ fontSize: "11px", color: "#94A3B8" }}>{clientKpis.partialCount} partial account(s)</div>
            </div>
          </div>

          <div
            onClick={() => {
              setClientStatusFilter("PAID");
              setPage(1);
            }}
            style={{
              background: "#FFFFFF",
              border: "1px solid #E2E8F0",
              borderRadius: "12px",
              padding: "14px 16px",
              display: "flex",
              alignItems: "center",
              gap: "12px",
              cursor: "pointer",
            }}
          >
            <div
              style={{
                width: "38px",
                height: "38px",
                borderRadius: "10px",
                background: "#DCFCE7",
                color: "#16A34A",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <CheckCircle size={18} />
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: "12px", fontWeight: 600, color: "#64748B" }}>Paid This Month</div>
              <div style={{ fontSize: "20px", fontWeight: 800, color: "#059669", fontVariantNumeric: "tabular-nums" }}>
                {fmt(clientKpis.paidThisMonth)}
              </div>
              <div style={{ fontSize: "11px", color: "#94A3B8" }}>{clientKpis.paidCount} settled invoice(s)</div>
            </div>
          </div>

          <div
            onClick={() => {
              setClientStatusFilter("OVERDUE");
              setPage(1);
            }}
            style={{
              background: "#FFFFFF",
              border: "1px solid #E2E8F0",
              borderRadius: "12px",
              padding: "14px 16px",
              display: "flex",
              alignItems: "center",
              gap: "12px",
              cursor: "pointer",
            }}
          >
            <div
              style={{
                width: "38px",
                height: "38px",
                borderRadius: "10px",
                background: "#FEE2E2",
                color: "#DC2626",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <AlertCircle size={18} />
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: "12px", fontWeight: 600, color: "#64748B" }}>Overdue (&gt;30 days)</div>
              <div style={{ fontSize: "20px", fontWeight: 800, color: "#DC2626", fontVariantNumeric: "tabular-nums" }}>
                {fmt(clientKpis.overdue)}
              </div>
              <div style={{ fontSize: "11px", color: "#94A3B8" }}>{clientKpis.overdueCount} overdue invoice(s)</div>
            </div>
          </div>
        </div>
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(215px, 1fr))",
            gap: "12px",
            marginBottom: "16px",
          }}
        >
          <div
            style={{
              background: "#FFFFFF",
              border: "1px solid #E2E8F0",
              borderRadius: "12px",
              padding: "14px 16px",
              display: "flex",
              alignItems: "center",
              gap: "12px",
            }}
          >
            <div style={{ width: "38px", height: "38px", borderRadius: "10px", background: "#FFF3EC", color: "#F05A22", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
              <IndianRupee size={18} />
            </div>
            <div>
              <div style={{ fontSize: "12px", fontWeight: 600, color: "#64748B" }}>Total Freight Payables</div>
              <div style={{ fontSize: "20px", fontWeight: 800, color: "#0F172A", fontVariantNumeric: "tabular-nums" }}>{fmt(vendorKpis.totalPayables)}</div>
            </div>
          </div>
          <div
            style={{
              background: "#FFFFFF",
              border: "1px solid #E2E8F0",
              borderRadius: "12px",
              padding: "14px 16px",
              display: "flex",
              alignItems: "center",
              gap: "12px",
            }}
          >
            <div style={{ width: "38px", height: "38px", borderRadius: "10px", background: "#FEF3C7", color: "#D97706", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
              <ArrowUpRight size={18} />
            </div>
            <div>
              <div style={{ fontSize: "12px", fontWeight: 600, color: "#64748B" }}>Advances Disbursed</div>
              <div style={{ fontSize: "20px", fontWeight: 800, color: "#0F172A", fontVariantNumeric: "tabular-nums" }}>{fmt(vendorKpis.advancesPaid)}</div>
            </div>
          </div>
          <div
            style={{
              background: "#FFFFFF",
              border: "1px solid #E2E8F0",
              borderRadius: "12px",
              padding: "14px 16px",
              display: "flex",
              alignItems: "center",
              gap: "12px",
            }}
          >
            <div style={{ width: "38px", height: "38px", borderRadius: "10px", background: "#FEE2E2", color: "#DC2626", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
              <Clock size={18} />
            </div>
            <div>
              <div style={{ fontSize: "12px", fontWeight: 600, color: "#64748B" }}>Balance Due Transporters</div>
              <div style={{ fontSize: "20px", fontWeight: 800, color: "#DC2626", fontVariantNumeric: "tabular-nums" }}>{fmt(vendorKpis.balanceDue)}</div>
            </div>
          </div>
          <div
            style={{
              background: "#FFFFFF",
              border: "1px solid #E2E8F0",
              borderRadius: "12px",
              padding: "14px 16px",
              display: "flex",
              alignItems: "center",
              gap: "12px",
            }}
          >
            <div style={{ width: "38px", height: "38px", borderRadius: "10px", background: "#DCFCE7", color: "#16A34A", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
              <CheckCircle size={18} />
            </div>
            <div>
              <div style={{ fontSize: "12px", fontWeight: 600, color: "#64748B" }}>Fully Settled</div>
              <div style={{ fontSize: "20px", fontWeight: 800, color: "#059669", fontVariantNumeric: "tabular-nums" }}>{fmt(vendorKpis.settledAmount)}</div>
            </div>
          </div>
        </div>
      )}

      {/* Search, Advanced Filters & Status Tabs Card */}
      <div
        style={{
          background: "#FFFFFF",
          border: "1px solid #E2E8F0",
          borderRadius: "14px",
          padding: "14px 18px 0 18px",
          marginBottom: "16px",
        }}
      >
        {/* Row 1: Search & Primary Filters */}
        <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap", paddingBottom: "12px" }}>
          <div style={{ position: "relative", flex: "1 1 260px", minWidth: "220px" }}>
            <Search
              size={15}
              style={{ position: "absolute", left: "12px", top: "50%", transform: "translateY(-50%)", color: "#94A3B8" }}
            />
            <input
              type="text"
              placeholder={
                currentTab === "client"
                  ? "Search booking ref or client name..."
                  : "Search booking code, transporter name, or UTR..."
              }
              value={search}
              onChange={e => {
                setSearch(e.target.value);
                setPage(1);
              }}
              style={{
                width: "100%",
                height: "38px",
                paddingLeft: "36px",
                paddingRight: search ? "32px" : "12px",
                borderRadius: "8px",
                border: "1px solid #CBD5E1",
                fontSize: "13px",
                color: "#0F172A",
                outline: "none",
              }}
            />
            {search && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setSearch("");
                  setPage(1);
                }}
                style={{
                  position: "absolute",
                  right: "8px",
                  top: "50%",
                  transform: "translateY(-50%)",
                  background: "none",
                  border: "none",
                  cursor: "pointer",
                  color: "#94A3B8",
                  display: "flex",
                  alignItems: "center",
                }}
              >
                <X size={14} />
              </button>
            )}
          </div>

          {currentTab === "client" && (
            <>
              <select
                aria-label="Filter by client"
                value={clientNameFilter}
                onChange={e => {
                  setClientNameFilter(e.target.value);
                  setPage(1);
                }}
                style={{
                  height: "38px",
                  padding: "0 12px",
                  borderRadius: "8px",
                  border: "1px solid #CBD5E1",
                  background: "#FFFFFF",
                  fontSize: "13px",
                  color: "#334155",
                  fontWeight: 500,
                  minWidth: "160px",
                }}
              >
                <option value="ALL">All Clients</option>
                {uniqueClients.map(name => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by date range"
                value={dateRangeFilter}
                onChange={e => {
                  setDateRangeFilter(e.target.value as DateRangeFilter);
                  setPage(1);
                }}
                style={{
                  height: "38px",
                  padding: "0 12px",
                  borderRadius: "8px",
                  border: "1px solid #CBD5E1",
                  background: "#FFFFFF",
                  fontSize: "13px",
                  color: "#334155",
                  fontWeight: 500,
                }}
              >
                <option value="ALL">All Dates</option>
                <option value="TODAY">Today</option>
                <option value="WEEK">Last 7 Days</option>
                <option value="MONTH">This Month</option>
                <option value="CUSTOM">Custom Range</option>
              </select>

              <button
                type="button"
                onClick={() => setShowMoreFilters(prev => !prev)}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  height: "38px",
                  padding: "0 12px",
                  borderRadius: "8px",
                  border: showMoreFilters ? "1px solid #F05A22" : "1px solid #CBD5E1",
                  background: showMoreFilters ? "#FFF7ED" : "#FFFFFF",
                  color: showMoreFilters ? "#EA580C" : "#334155",
                  fontSize: "13px",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                <SlidersHorizontal size={14} />
                <span>More Filters</span>
              </button>

              {hasActiveClientFilters && (
                <button
                  type="button"
                  onClick={handleClearFilters}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "5px",
                    height: "38px",
                    padding: "0 12px",
                    borderRadius: "8px",
                    border: "1px solid #FECACA",
                    background: "#FEF2F2",
                    color: "#DC2626",
                    fontSize: "12.5px",
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  <X size={13} />
                  <span>Clear Filters</span>
                </button>
              )}
            </>
          )}
        </div>

        {/* Row 2: Collapsible Advanced Filters */}
        {currentTab === "client" && showMoreFilters && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "12px",
              flexWrap: "wrap",
              padding: "10px 14px",
              marginBottom: "12px",
              background: "#F8FAFC",
              borderRadius: "10px",
              border: "1px solid #E2E8F0",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <span style={{ fontSize: "12px", fontWeight: 600, color: "#475569" }}>Amount:</span>
              <select
                aria-label="Filter by amount range"
                value={amountRangeFilter}
                onChange={e => {
                  setAmountRangeFilter(e.target.value as AmountRangeFilter);
                  setPage(1);
                }}
                style={{
                  height: "34px",
                  padding: "0 10px",
                  borderRadius: "7px",
                  border: "1px solid #CBD5E1",
                  background: "#FFFFFF",
                  fontSize: "12.5px",
                  color: "#334155",
                }}
              >
                <option value="ALL">All Amounts</option>
                <option value="UNDER_50K">Under ₹50,000</option>
                <option value="50K_TO_2L">₹50,000 – ₹2,00,000</option>
                <option value="ABOVE_2L">Above ₹2,00,000</option>
              </select>
            </div>

            {dateRangeFilter === "CUSTOM" && (
              <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                <input
                  type="date"
                  value={customStartDate}
                  onChange={e => {
                    setCustomStartDate(e.target.value);
                    setPage(1);
                  }}
                  style={{ height: "34px", padding: "0 8px", borderRadius: "7px", border: "1px solid #CBD5E1", fontSize: "12.5px" }}
                />
                <span style={{ fontSize: "12px", color: "#64748B" }}>to</span>
                <input
                  type="date"
                  value={customEndDate}
                  onChange={e => {
                    setCustomEndDate(e.target.value);
                    setPage(1);
                  }}
                  style={{ height: "34px", padding: "0 8px", borderRadius: "7px", border: "1px solid #CBD5E1", fontSize: "12.5px" }}
                />
              </div>
            )}

            <label
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                fontSize: "12.5px",
                fontWeight: 600,
                color: overdueOnly ? "#DC2626" : "#475569",
                cursor: "pointer",
              }}
            >
              <input
                type="checkbox"
                checked={overdueOnly}
                onChange={e => {
                  setOverdueOnly(e.target.checked);
                  setPage(1);
                }}
              />
              <span>Overdue Only (&gt;30 days)</span>
            </label>
          </div>
        )}

        {/* Clear Underline Status Tabs */}
        {currentTab === "client" ? (
          <div style={{ display: "flex", alignItems: "center", gap: "4px", borderTop: "1px solid #F1F5F9", overflowX: "auto" }}>
            {(
              [
                { key: "ALL", label: "All Bookings", count: clientTabCounts.ALL, color: "#F05A22" },
                { key: "PAYMENT_PENDING", label: "Unpaid / Pending", count: clientTabCounts.PAYMENT_PENDING, color: "#475569" },
                { key: "PARTIALLY_PAID", label: "Partially Paid", count: clientTabCounts.PARTIALLY_PAID, color: "#D97706" },
                { key: "OVERDUE", label: "Overdue", count: clientTabCounts.OVERDUE, color: "#DC2626" },
                { key: "PAID", label: "Paid", count: clientTabCounts.PAID, color: "#16A34A" },
              ] as const
            ).map(tab => {
              const active = clientStatusFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => {
                    setClientStatusFilter(tab.key);
                    setPage(1);
                  }}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "7px",
                    padding: "11px 14px",
                    background: "transparent",
                    border: "none",
                    borderBottom: active ? `2px solid ${tab.color}` : "2px solid transparent",
                    color: active ? tab.color : "#64748B",
                    fontSize: "13px",
                    fontWeight: active ? 700 : 500,
                    cursor: "pointer",
                    whiteSpace: "nowrap",
                  }}
                >
                  <span>{tab.label}</span>
                  <span
                    style={{
                      fontSize: "11px",
                      fontWeight: 700,
                      padding: "1px 7px",
                      borderRadius: "999px",
                      background: active ? `${tab.color}18` : "#F1F5F9",
                      color: active ? tab.color : "#64748B",
                    }}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <div style={{ display: "flex", alignItems: "center", gap: "4px", borderTop: "1px solid #F1F5F9", overflowX: "auto" }}>
            {(
              [
                { key: "ALL", label: "All Settlements", count: vendorTabCounts.ALL, color: "#F05A22" },
                { key: "PENDING", label: "Pending Advance", count: vendorTabCounts.PENDING, color: "#475569" },
                { key: "ADVANCE_PAID", label: "Advance Paid", count: vendorTabCounts.ADVANCE_PAID, color: "#2563EB" },
                { key: "POD_CLEARED", label: "POD Cleared", count: vendorTabCounts.POD_CLEARED, color: "#D97706" },
                { key: "DISBURSED", label: "Fully Disbursed", count: vendorTabCounts.DISBURSED, color: "#16A34A" },
              ] as const
            ).map(tab => {
              const active = vendorStatusFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => {
                    setVendorStatusFilter(tab.key);
                    setPage(1);
                  }}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "7px",
                    padding: "11px 14px",
                    background: "transparent",
                    border: "none",
                    borderBottom: active ? `2px solid ${tab.color}` : "2px solid transparent",
                    color: active ? tab.color : "#64748B",
                    fontSize: "13px",
                    fontWeight: active ? 700 : 500,
                    cursor: "pointer",
                    whiteSpace: "nowrap",
                  }}
                >
                  <span>{tab.label}</span>
                  <span
                    style={{
                      fontSize: "11px",
                      fontWeight: 700,
                      padding: "1px 7px",
                      borderRadius: "999px",
                      background: active ? `${tab.color}18` : "#F1F5F9",
                      color: active ? tab.color : "#64748B",
                    }}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* ------------------------------------------------------------- */}
      {/* CLIENT PAYMENTS TABLE */}
      {/* ------------------------------------------------------------- */}
      {currentTab === "client" && (
        <div
          style={{
            background: "#FFFFFF",
            border: "1px solid #E2E8F0",
            borderRadius: "14px",
            overflow: "hidden",
            boxShadow: "0 1px 2px rgba(15, 23, 42, 0.03)",
          }}
        >
          {clientLoading ? (
            <div style={{ padding: "56px 24px", textAlign: "center" }}>
              <Loader2 size={32} color="#F05A22" style={{ animation: "spin 1s linear infinite", margin: "0 auto 12px" }} />
              <p style={{ margin: 0, fontSize: "13.5px", color: "#64748B", fontWeight: 500 }}>
                Loading client payment records...
              </p>
            </div>
          ) : filteredBookings.length === 0 ? (
            <div style={{ padding: "52px 24px", textAlign: "center", maxWidth: "460px", margin: "0 auto" }}>
              <div
                style={{
                  width: "56px",
                  height: "56px",
                  borderRadius: "14px",
                  background: "#FFF7ED",
                  border: "1px solid #FED7AA",
                  color: "#F05A22",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  margin: "0 auto 14px",
                }}
              >
                <IndianRupee size={26} />
              </div>
              <h3 style={{ margin: "0 0 6px 0", fontSize: "16px", fontWeight: 700, color: "#0F172A" }}>
                {hasActiveClientFilters ? "No Matching Payment Records" : "No Client Payment Accounts Yet"}
              </h3>
              <p style={{ margin: "0 0 18px 0", fontSize: "13px", color: "#64748B", lineHeight: 1.5 }}>
                {hasActiveClientFilters
                  ? "No client invoices match your current search or filter criteria."
                  : "Confirmed bookings with client billing will appear here for collection, receipting, and reconciliation."}
              </p>
              <div style={{ display: "flex", justifyContent: "center", gap: "10px", flexWrap: "wrap" }}>
                {hasActiveClientFilters ? (
                  <button
                    type="button"
                    onClick={handleClearFilters}
                    style={{
                      height: "36px",
                      padding: "0 16px",
                      borderRadius: "8px",
                      border: "none",
                      background: "#F05A22",
                      color: "#FFFFFF",
                      fontSize: "13px",
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    Clear All Filters
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={fetchBookingsAndKpis}
                    style={{
                      height: "36px",
                      padding: "0 16px",
                      borderRadius: "8px",
                      border: "1px solid #CBD5E1",
                      background: "#FFFFFF",
                      color: "#334155",
                      fontSize: "13px",
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    Refresh Ledger
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div style={{ overflowX: "auto", maxHeight: "calc(100vh - 380px)", overflowY: "auto" }}>
              <table style={{ width: "100%", minWidth: "960px", borderCollapse: "collapse" }}>
                <thead style={{ position: "sticky", top: 0, zIndex: 4, background: "#F8FAFC" }}>
                  <tr style={{ borderBottom: "1px solid #E2E8F0" }}>
                    <th style={{ padding: "12px 16px", textAlign: "left", fontSize: "11.5px", fontWeight: 700, color: "#475569", textTransform: "uppercase", letterSpacing: "0.04em" }}>Booking Ref</th>
                    <th style={{ padding: "12px 16px", textAlign: "left", fontSize: "11.5px", fontWeight: 700, color: "#475569", textTransform: "uppercase", letterSpacing: "0.04em" }}>Client Name</th>
                    <th style={{ padding: "12px 16px", textAlign: "right", fontSize: "11.5px", fontWeight: 700, color: "#475569", textTransform: "uppercase", letterSpacing: "0.04em" }}>Total Billed</th>
                    <th style={{ padding: "12px 16px", textAlign: "right", fontSize: "11.5px", fontWeight: 700, color: "#475569", textTransform: "uppercase", letterSpacing: "0.04em" }}>Received</th>
                    <th style={{ padding: "12px 16px", textAlign: "right", fontSize: "11.5px", fontWeight: 700, color: "#475569", textTransform: "uppercase", letterSpacing: "0.04em" }}>Balance Due</th>
                    <th style={{ padding: "12px 16px", textAlign: "left", fontSize: "11.5px", fontWeight: 700, color: "#475569", textTransform: "uppercase", letterSpacing: "0.04em" }}>Status</th>
                    <th style={{ padding: "12px 16px", textAlign: "right", fontSize: "11.5px", fontWeight: 700, color: "#475569", textTransform: "uppercase", letterSpacing: "0.04em" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedBookings.map(booking => {
                    const pct = booking.grand_total > 0 ? Math.min(100, Math.round((booking.amount_received / booking.grand_total) * 100)) : 0;
                    const badgeStyle =
                      booking.payment_status === "PAID"
                        ? { bg: "#DCFCE7", color: "#166534", label: "Paid" }
                        : booking.is_overdue
                        ? { bg: "#FEE2E2", color: "#B91C1C", label: `Overdue (${booking.days_overdue}d)` }
                        : booking.payment_status === "PARTIALLY_PAID"
                        ? { bg: "#FEF3C7", color: "#B45309", label: "Partial" }
                        : { bg: "#F1F5F9", color: "#475569", label: "Unpaid" };

                    return (
                      <tr key={booking.id} style={{ borderBottom: "1px solid #F1F5F9" }}>
                        <td style={{ padding: "13px 16px" }}>
                          <button
                            type="button"
                            onClick={() => navigate(`/admin/payments/${booking.id}/history`)}
                            style={{
                              background: "none",
                              border: "none",
                              padding: 0,
                              cursor: "pointer",
                              fontFamily: "monospace",
                              fontSize: "12.5px",
                              fontWeight: 700,
                              color: "#F05A22",
                              textAlign: "left",
                            }}
                          >
                            {booking.booking_reference}
                          </button>
                          {(booking.confirmed_at || booking.created_at) && (
                            <div style={{ fontSize: "11px", color: "#94A3B8", marginTop: "2px", display: "flex", alignItems: "center", gap: "4px" }}>
                              <Calendar size={11} />
                              <span>
                                {new Date(booking.confirmed_at || booking.created_at || "").toLocaleDateString("en-IN", {
                                  day: "2-digit",
                                  month: "short",
                                  year: "numeric",
                                })}
                              </span>
                            </div>
                          )}
                        </td>
                        <td style={{ padding: "13px 16px" }}>
                          <div style={{ fontWeight: 600, fontSize: "13px", color: "#0F172A" }}>{booking.client_company_name}</div>
                        </td>
                        <td style={{ padding: "13px 16px", textAlign: "right", fontWeight: 700, color: "#0F172A", fontVariantNumeric: "tabular-nums" }}>
                          {fmt(booking.grand_total)}
                        </td>
                        <td style={{ padding: "13px 16px", textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                          <div style={{ fontWeight: 700, color: "#059669" }}>{fmt(booking.amount_received)}</div>
                          <div style={{ fontSize: "10.5px", color: "#94A3B8" }}>{pct}% collected</div>
                        </td>
                        <td style={{ padding: "13px 16px", textAlign: "right", fontWeight: 800, color: booking.balance_due > 0 ? "#F05A22" : "#059669", fontVariantNumeric: "tabular-nums" }}>
                          {fmt(booking.balance_due)}
                        </td>
                        <td style={{ padding: "13px 16px" }}>
                          <span
                            style={{
                              display: "inline-block",
                              padding: "3px 10px",
                              borderRadius: "999px",
                              fontSize: "11.5px",
                              fontWeight: 700,
                              background: badgeStyle.bg,
                              color: badgeStyle.color,
                              whiteSpace: "nowrap",
                            }}
                          >
                            {badgeStyle.label}
                          </span>
                        </td>
                        <td style={{ padding: "13px 16px", textAlign: "right", position: "relative" }}>
                          <div style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                            <button
                              type="button"
                              onClick={() => navigate(`/admin/payments/${booking.id}/history`)}
                              title="Payment History"
                              style={{
                                width: "32px",
                                height: "32px",
                                borderRadius: "8px",
                                border: "1px solid #E2E8F0",
                                background: "#FFFFFF",
                                color: "#475569",
                                display: "inline-flex",
                                alignItems: "center",
                                justifyContent: "center",
                                cursor: "pointer",
                              }}
                            >
                              <Eye size={14} />
                            </button>

                            {booking.balance_due > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedBooking(booking);
                                  setPaymentForm(f => ({ ...f, amount: String(booking.balance_due) }));
                                  setShowPaymentModal(true);
                                }}
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: "5px",
                                  height: "32px",
                                  padding: "0 12px",
                                  borderRadius: "8px",
                                  border: "none",
                                  background: "#F05A22",
                                  color: "#FFFFFF",
                                  fontSize: "12.5px",
                                  fontWeight: 600,
                                  cursor: "pointer",
                                }}
                              >
                                <Plus size={13} />
                                <span>Record</span>
                              </button>
                            )}

                            <button
                              type="button"
                              aria-label="More payment actions"
                              onClick={() => setOpenActionMenuId(prev => (prev === booking.id ? null : booking.id))}
                              style={{
                                width: "32px",
                                height: "32px",
                                borderRadius: "8px",
                                border: "1px solid #E2E8F0",
                                background: "#FFFFFF",
                                color: "#475569",
                                display: "inline-flex",
                                alignItems: "center",
                                justifyContent: "center",
                                cursor: "pointer",
                              }}
                            >
                              <MoreVertical size={14} />
                            </button>
                          </div>

                          {openActionMenuId === booking.id && (
                            <div
                              style={{
                                position: "absolute",
                                right: "16px",
                                top: "48px",
                                zIndex: 20,
                                width: "200px",
                                background: "#FFFFFF",
                                border: "1px solid #E2E8F0",
                                borderRadius: "10px",
                                boxShadow: "0 10px 25px rgba(15, 23, 42, 0.12)",
                                padding: "6px",
                                textAlign: "left",
                              }}
                            >
                              <button
                                type="button"
                                onClick={() => handleOpenReceipt(booking)}
                                style={{
                                  width: "100%",
                                  display: "flex",
                                  alignItems: "center",
                                  gap: "8px",
                                  padding: "8px 10px",
                                  border: "none",
                                  background: "transparent",
                                  borderRadius: "7px",
                                  fontSize: "12.5px",
                                  fontWeight: 600,
                                  color: "#1E293B",
                                  cursor: "pointer",
                                }}
                              >
                                <FileText size={14} color="#2563EB" />
                                <span>Invoice / Receipt</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenReconcile(booking)}
                                style={{
                                  width: "100%",
                                  display: "flex",
                                  alignItems: "center",
                                  gap: "8px",
                                  padding: "8px 10px",
                                  border: "none",
                                  background: "transparent",
                                  borderRadius: "7px",
                                  fontSize: "12.5px",
                                  fontWeight: 600,
                                  color: "#1E293B",
                                  cursor: "pointer",
                                }}
                              >
                                <Scale size={14} color="#059669" />
                                <span>Reconcile Ledger</span>
                              </button>
                              {booking.balance_due > 0 && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenReminder(booking)}
                                  style={{
                                    width: "100%",
                                    display: "flex",
                                    alignItems: "center",
                                    gap: "8px",
                                    padding: "8px 10px",
                                    border: "none",
                                    background: "transparent",
                                    borderRadius: "7px",
                                    fontSize: "12.5px",
                                    fontWeight: 600,
                                    color: "#DC2626",
                                    cursor: "pointer",
                                  }}
                                >
                                  <Bell size={14} color="#DC2626" />
                                  <span>Send Reminder</span>
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* VENDOR SETTLEMENTS TABLE */}
      {/* ------------------------------------------------------------- */}
      {currentTab === "vendor" && (
        <div
          style={{
            background: "#FFFFFF",
            border: "1px solid #E2E8F0",
            borderRadius: "14px",
            overflow: "hidden",
            boxShadow: "0 1px 2px rgba(15, 23, 42, 0.03)",
          }}
        >
          {vendorLoading ? (
            <div style={{ padding: "56px 24px", textAlign: "center" }}>
              <Loader2 size={32} color="#F05A22" style={{ animation: "spin 1s linear infinite", margin: "0 auto 12px" }} />
              <p style={{ margin: 0, fontSize: "13.5px", color: "#64748B", fontWeight: 500 }}>
                Loading vendor payout and settlement records...
              </p>
            </div>
          ) : filteredSettlements.length === 0 ? (
            <div style={{ padding: "52px 24px", textAlign: "center", maxWidth: "460px", margin: "0 auto" }}>
              <div
                style={{
                  width: "56px",
                  height: "56px",
                  borderRadius: "14px",
                  background: "#FFF7ED",
                  border: "1px solid #FED7AA",
                  color: "#F05A22",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  margin: "0 auto 14px",
                }}
              >
                <Truck size={26} />
              </div>
              <h3 style={{ margin: "0 0 6px 0", fontSize: "16px", fontWeight: 700, color: "#0F172A" }}>
                No Vendor Settlements Found
              </h3>
              <p style={{ margin: "0 0 18px 0", fontSize: "13px", color: "#64748B" }}>
                {search ? "No transporter payouts match your search criteria." : "All transporter payouts and advances are settled."}
              </p>
            </div>
          ) : (
            <div style={{ overflowX: "auto", maxHeight: "calc(100vh - 380px)", overflowY: "auto" }}>
              <table style={{ width: "100%", minWidth: "980px", borderCollapse: "collapse" }}>
                <thead style={{ position: "sticky", top: 0, zIndex: 4, background: "#F8FAFC" }}>
                  <tr style={{ borderBottom: "1px solid #E2E8F0" }}>
                    <th style={{ padding: "12px 16px", textAlign: "left", fontSize: "11.5px", fontWeight: 700, color: "#475569", textTransform: "uppercase" }}>Trip / Booking</th>
                    <th style={{ padding: "12px 16px", textAlign: "left", fontSize: "11.5px", fontWeight: 700, color: "#475569", textTransform: "uppercase" }}>Transporter / Vendor</th>
                    <th style={{ padding: "12px 16px", textAlign: "right", fontSize: "11.5px", fontWeight: 700, color: "#475569", textTransform: "uppercase" }}>Freight Rate</th>
                    <th style={{ padding: "12px 16px", textAlign: "right", fontSize: "11.5px", fontWeight: 700, color: "#475569", textTransform: "uppercase" }}>Advance Paid</th>
                    <th style={{ padding: "12px 16px", textAlign: "right", fontSize: "11.5px", fontWeight: 700, color: "#475569", textTransform: "uppercase" }}>TDS &amp; Deductions</th>
                    <th style={{ padding: "12px 16px", textAlign: "right", fontSize: "11.5px", fontWeight: 700, color: "#475569", textTransform: "uppercase" }}>Net Payable</th>
                    <th style={{ padding: "12px 16px", textAlign: "left", fontSize: "11.5px", fontWeight: 700, color: "#475569", textTransform: "uppercase" }}>Settlement Status</th>
                    <th style={{ padding: "12px 16px", textAlign: "right", fontSize: "11.5px", fontWeight: 700, color: "#475569", textTransform: "uppercase" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedSettlements.map(settlement => (
                    <tr key={settlement.id} style={{ borderBottom: "1px solid #F1F5F9" }}>
                      <td style={{ padding: "13px 16px" }}>
                        <span style={{ fontFamily: "monospace", color: "#F05A22", fontWeight: 700, fontSize: "12.5px" }}>
                          {settlement.booking_code}
                        </span>
                        <div style={{ fontSize: "11px", color: "#64748B", fontFamily: "monospace", marginTop: "2px" }}>
                          {formatDisplayId("TR", settlement.trip_id)}
                        </div>
                      </td>
                      <td style={{ padding: "13px 16px" }}>
                        <div style={{ fontWeight: 600, fontSize: "13px", color: "#0F172A" }}>{settlement.vendor_name}</div>
                        {settlement.pan && (
                          <div style={{ fontSize: "11px", color: "#64748B", fontFamily: "monospace" }}>PAN: {settlement.pan}</div>
                        )}
                      </td>
                      <td style={{ padding: "13px 16px", textAlign: "right", fontWeight: 600, color: "#172B4D", fontVariantNumeric: "tabular-nums" }}>
                        {fmt(settlement.agreed_rate)}
                      </td>
                      <td style={{ padding: "13px 16px", textAlign: "right", color: "#2563EB", fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
                        {fmt(settlement.advance_paid)}
                      </td>
                      <td style={{ padding: "13px 16px", textAlign: "right", color: "#DC2626", fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
                        {fmt(settlement.tds_amount)}
                        <span style={{ fontSize: "10.5px", color: "#64748B", marginLeft: "4px" }}>({settlement.tds_rate_percent}%)</span>
                      </td>
                      <td style={{ padding: "13px 16px", textAlign: "right", color: "#059669", fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>
                        {fmt(settlement.net_payable)}
                      </td>
                      <td style={{ padding: "13px 16px" }}>
                        <span
                          style={{
                            display: "inline-block",
                            padding: "3px 10px",
                            borderRadius: "999px",
                            fontSize: "11.5px",
                            fontWeight: 700,
                            background:
                              settlement.settlement_status === "DISBURSED"
                                ? "#DCFCE7"
                                : settlement.settlement_status === "POD_CLEARED"
                                ? "#FEF3C7"
                                : settlement.settlement_status === "ADVANCE_PAID"
                                ? "#DBEAFE"
                                : "#F1F5F9",
                            color:
                              settlement.settlement_status === "DISBURSED"
                                ? "#166534"
                                : settlement.settlement_status === "POD_CLEARED"
                                ? "#B45309"
                                : settlement.settlement_status === "ADVANCE_PAID"
                                ? "#1D4ED8"
                                : "#475569",
                          }}
                        >
                          {settlement.settlement_status === "DISBURSED"
                            ? "Disbursed"
                            : settlement.settlement_status === "POD_CLEARED"
                            ? "POD Cleared"
                            : settlement.settlement_status === "ADVANCE_PAID"
                            ? "Advance Paid"
                            : "Pending Advance"}
                        </span>
                        {settlement.bank_reference_utr && (
                          <div style={{ fontSize: "10.5px", color: "#64748B", fontFamily: "monospace", marginTop: "3px" }}>
                            UTR: {settlement.bank_reference_utr}
                          </div>
                        )}
                      </td>
                      <td style={{ padding: "13px 16px", textAlign: "right" }}>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedSettlement(settlement);
                            const balancePending = Math.max(0, settlement.net_payable - settlement.disbursed_amount);
                            setDisbursalForm(f => ({
                              ...f,
                              amount: balancePending > 0 ? String(balancePending) : String(settlement.advance_paid),
                              disbursalType: settlement.pod_approved ? "BALANCE_SETTLEMENT" : "ADVANCE",
                            }));
                            setShowDisbursalModal(true);
                          }}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "5px",
                            height: "32px",
                            padding: "0 12px",
                            borderRadius: "8px",
                            border: "none",
                            background: "#F05A22",
                            color: "#FFFFFF",
                            fontSize: "12.5px",
                            fontWeight: 600,
                            cursor: "pointer",
                          }}
                        >
                          <ArrowUpRight size={13} />
                          <span>Disburse</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Pagination Bar */}
      {totalPages > 1 && (
        <div
          style={{
            marginTop: "14px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "10px",
          }}
        >
          <span style={{ fontSize: "12.5px", color: "#64748B" }}>
            Showing {(page - 1) * ITEMS_PER_PAGE + 1}–
            {Math.min(page * ITEMS_PER_PAGE, currentTab === "client" ? filteredBookings.length : filteredSettlements.length)} of{" "}
            {currentTab === "client" ? filteredBookings.length : filteredSettlements.length}
          </span>
          <div style={{ display: "flex", gap: "6px" }}>
            <button
              type="button"
              className="pagination-btn"
              onClick={() => setPage(p => Math.max(1, p - 1))}
              disabled={page === 1}
            >
              <ChevronLeft size={15} />
              Prev
            </button>
            {Array.from({ length: Math.min(5, totalPages) }, (_, i) => i + Math.max(1, page - 2))
              .filter(n => n <= totalPages)
              .map(n => (
                <button
                  key={n}
                  type="button"
                  className={`pagination-btn${page === n ? " currentPage" : ""}`}
                  onClick={() => setPage(n)}
                >
                  {n}
                </button>
              ))}
            <button
              type="button"
              className="pagination-btn"
              onClick={() => setPage(p => Math.min(totalPages, p + 1))}
              disabled={page === totalPages}
            >
              Next
              <ChevronRight size={15} />
            </button>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* RECORD CLIENT PAYMENT MODAL */}
      {/* ------------------------------------------------------------- */}
      {showPaymentModal && selectedBooking && (
        <div className="modal-overlay">
          <div className="modal-card">
            <div className="modal-header">
              <h2 className="modal-title">Record Client Payment</h2>
              <button
                type="button"
                onClick={() => setShowPaymentModal(false)}
                style={{ background: "none", border: "none", cursor: "pointer", color: "#64748B" }}
              >
                <X size={20} />
              </button>
            </div>

            <div className="modal-body">
              <div style={{ padding: "14px 16px", background: "#F8FAFC", borderRadius: "10px", border: "1px solid #E2E8F0", marginBottom: "14px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px" }}>
                  <span style={{ fontSize: "12.5px", color: "#64748B", fontWeight: 500 }}>Booking</span>
                  <span style={{ fontSize: "13px", fontWeight: 700, fontFamily: "monospace" }}>{selectedBooking.booking_reference}</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px" }}>
                  <span style={{ fontSize: "12.5px", color: "#64748B", fontWeight: 500 }}>Grand Total</span>
                  <span style={{ fontSize: "13px", fontWeight: 700 }}>{fmt(selectedBooking.grand_total)}</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span style={{ fontSize: "12.5px", color: "#64748B", fontWeight: 500 }}>Balance Due</span>
                  <span style={{ fontSize: "16px", fontWeight: 800, color: "#F05A22" }}>{fmt(selectedBooking.balance_due)}</span>
                </div>
              </div>

              {selectedBooking.balance_due > 0 && (
                <div style={{ display: "flex", gap: "8px", marginBottom: "12px", flexWrap: "wrap" }}>
                  <button
                    type="button"
                    onClick={() => setPaymentForm(f => ({ ...f, amount: String(selectedBooking.balance_due) }))}
                    style={{
                      padding: "4px 10px",
                      fontSize: "12px",
                      fontWeight: 600,
                      borderRadius: "6px",
                      background: "#FFF7ED",
                      border: "1px solid #FDBA74",
                      color: "#EA580C",
                      cursor: "pointer",
                    }}
                  >
                    Full Balance ({fmt(selectedBooking.balance_due)})
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentForm(f => ({ ...f, amount: String(Math.round(selectedBooking.balance_due * 0.5)) }))}
                    style={{
                      padding: "4px 10px",
                      fontSize: "12px",
                      fontWeight: 600,
                      borderRadius: "6px",
                      background: "#F1F5F9",
                      border: "1px solid #CBD5E1",
                      color: "#334155",
                      cursor: "pointer",
                    }}
                  >
                    50% Partial ({fmt(Math.round(selectedBooking.balance_due * 0.5))})
                  </button>
                </div>
              )}

              <div>
                <label className="form-label">Amount (₹) *</label>
                <input
                  className="form-input"
                  type="number"
                  step="0.01"
                  placeholder={`Max: ${fmt(selectedBooking.balance_due)}`}
                  value={paymentForm.amount}
                  onChange={e => setPaymentForm(f => ({ ...f, amount: e.target.value }))}
                />
              </div>
              <div>
                <label className="form-label">Payment Date *</label>
                <input
                  className="form-input"
                  type="date"
                  value={paymentForm.date}
                  max={new Date().toISOString().split("T")[0]}
                  onChange={e => setPaymentForm(f => ({ ...f, date: e.target.value }))}
                />
              </div>
              <div>
                <label className="form-label">Payment Mode *</label>
                <select className="form-select" value={paymentForm.mode} onChange={e => setPaymentForm(f => ({ ...f, mode: e.target.value }))}>
                  {["NEFT", "RTGS", "IMPS", "CHEQUE", "CASH", "UPI"].map(m => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="form-label">UTR / Reference Number</label>
                <input
                  className="form-input"
                  type="text"
                  placeholder="e.g. NEFT12345678"
                  value={paymentForm.reference}
                  onChange={e => setPaymentForm(f => ({ ...f, reference: e.target.value }))}
                />
              </div>
              <div>
                <label className="form-label">Notes</label>
                <textarea
                  className="form-textarea"
                  rows={2}
                  placeholder="Optional notes..."
                  value={paymentForm.notes}
                  onChange={e => setPaymentForm(f => ({ ...f, notes: e.target.value }))}
                />
              </div>
            </div>

            <div className="modal-footer">
              <button
                type="button"
                onClick={() => setShowPaymentModal(false)}
                style={{ padding: "9px 18px", background: "#FFFFFF", border: "1px solid #CBD5E1", borderRadius: "8px", cursor: "pointer", fontWeight: 600, fontSize: "13px" }}
              >
                Cancel
              </button>
              <button type="button" className="btn-create-gold" onClick={handleRecordPayment} disabled={savingPayment || !paymentForm.amount}>
                {savingPayment ? "Saving..." : "Record Payment"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* INVOICE / RECEIPT STATEMENT MODAL */}
      {/* ------------------------------------------------------------- */}
      {receiptBooking && (
        <div className="modal-overlay">
          <div className="modal-card" style={{ maxWidth: "600px" }}>
            <div className="modal-header">
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <FileText size={19} color="#2563EB" />
                <h2 className="modal-title">Invoice &amp; Payment Receipt</h2>
              </div>
              <button
                type="button"
                onClick={() => setReceiptBooking(null)}
                style={{ background: "none", border: "none", cursor: "pointer", color: "#64748B" }}
              >
                <X size={20} />
              </button>
            </div>
            <div className="modal-body">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "14px", paddingBottom: "10px", borderBottom: "1px solid #E2E8F0" }}>
                <div>
                  <div style={{ fontSize: "15px", fontWeight: 700, color: "#0F172A" }}>{receiptBooking.client_company_name}</div>
                  <div style={{ fontSize: "12px", color: "#64748B", fontFamily: "monospace" }}>{receiptBooking.booking_reference}</div>
                </div>
                <span style={{ padding: "4px 10px", borderRadius: "999px", fontSize: "11.5px", fontWeight: 700, background: "#F1F5F9", color: "#334155" }}>
                  {receiptBooking.payment_status}
                </span>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "10px", marginBottom: "16px" }}>
                <div style={{ background: "#F8FAFC", padding: "10px 12px", borderRadius: "8px", border: "1px solid #E2E8F0" }}>
                  <div style={{ fontSize: "11px", color: "#64748B" }}>Total Billed</div>
                  <div style={{ fontSize: "15px", fontWeight: 700, color: "#0F172A" }}>{fmt(receiptBooking.grand_total)}</div>
                </div>
                <div style={{ background: "#ECFDF5", padding: "10px 12px", borderRadius: "8px", border: "1px solid #A7F3D0" }}>
                  <div style={{ fontSize: "11px", color: "#047857" }}>Collected</div>
                  <div style={{ fontSize: "15px", fontWeight: 700, color: "#059669" }}>{fmt(receiptBooking.amount_received)}</div>
                </div>
                <div style={{ background: "#FFF7ED", padding: "10px 12px", borderRadius: "8px", border: "1px solid #FED7AA" }}>
                  <div style={{ fontSize: "11px", color: "#C2410C" }}>Balance Due</div>
                  <div style={{ fontSize: "15px", fontWeight: 700, color: "#EA580C" }}>{fmt(receiptBooking.balance_due)}</div>
                </div>
              </div>

              {loadingReceipt ? (
                <div style={{ padding: "24px", textAlign: "center", color: "#64748B", fontSize: "13px" }}>
                  Loading payment transactions...
                </div>
              ) : receiptPayments.length === 0 ? (
                <div style={{ padding: "20px", textAlign: "center", background: "#F8FAFC", borderRadius: "8px", color: "#64748B", fontSize: "13px" }}>
                  No payment transactions logged for this invoice yet.
                </div>
              ) : (
                <div style={{ border: "1px solid #E2E8F0", borderRadius: "8px", overflow: "hidden" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "12.5px" }}>
                    <thead style={{ background: "#F8FAFC" }}>
                      <tr>
                        <th style={{ padding: "8px 12px", textAlign: "left", color: "#475569" }}>Date</th>
                        <th style={{ padding: "8px 12px", textAlign: "left", color: "#475569" }}>UTR / Ref</th>
                        <th style={{ padding: "8px 12px", textAlign: "left", color: "#475569" }}>Mode</th>
                        <th style={{ padding: "8px 12px", textAlign: "right", color: "#475569" }}>Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {receiptPayments.map(p => (
                        <tr key={p.id} style={{ borderTop: "1px solid #F1F5F9" }}>
                          <td style={{ padding: "8px 12px" }}>{p.payment_date}</td>
                          <td style={{ padding: "8px 12px", fontFamily: "monospace" }}>{p.transaction_reference || p.reference_number || "—"}</td>
                          <td style={{ padding: "8px 12px" }}>{p.payment_mode}</td>
                          <td style={{ padding: "8px 12px", textAlign: "right", fontWeight: 700, color: "#059669" }}>
                            {fmt(Number(p.amount_collected ?? p.amount ?? 0))}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
            <div className="modal-footer">
              <button
                type="button"
                onClick={() => setReceiptBooking(null)}
                style={{ padding: "8px 16px", background: "#FFFFFF", border: "1px solid #CBD5E1", borderRadius: "8px", cursor: "pointer", fontWeight: 600, fontSize: "13px" }}
              >
                Close
              </button>
              <button
                type="button"
                onClick={handlePrintReceipt}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  padding: "8px 16px",
                  background: "#F05A22",
                  color: "#FFFFFF",
                  border: "none",
                  borderRadius: "8px",
                  cursor: "pointer",
                  fontWeight: 600,
                  fontSize: "13px",
                }}
              >
                <Printer size={14} />
                <span>Print / Save PDF</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* LEDGER RECONCILIATION MODAL */}
      {/* ------------------------------------------------------------- */}
      {reconcileBooking && (() => {
        const ledgerSum = reconcileRecords.reduce((s, r) => s + Number(r.amount_collected ?? r.amount ?? 0), 0);
        const diff = ledgerSum - reconcileBooking.amount_received;
        return (
          <div className="modal-overlay">
            <div className="modal-card" style={{ maxWidth: "500px" }}>
              <div className="modal-header">
                <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                  <Scale size={19} color="#059669" />
                  <h2 className="modal-title">Reconcile Client Ledger</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setReconcileBooking(null)}
                  style={{ background: "none", border: "none", cursor: "pointer", color: "#64748B" }}
                >
                  <X size={20} />
                </button>
              </div>
              <div className="modal-body">
                {loadingReconcile ? (
                  <div style={{ padding: "24px", textAlign: "center", color: "#64748B" }}>
                    Verifying payment records against booking ledger...
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                    <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: "10px", padding: "14px" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px" }}>
                        <span style={{ fontSize: "12.5px", color: "#64748B" }}>Booking Reference</span>
                        <span style={{ fontSize: "13px", fontWeight: 700, fontFamily: "monospace" }}>{reconcileBooking.booking_reference}</span>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px" }}>
                        <span style={{ fontSize: "12.5px", color: "#64748B" }}>Recorded on Booking</span>
                        <span style={{ fontSize: "13px", fontWeight: 700 }}>{fmt(reconcileBooking.amount_received)}</span>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px" }}>
                        <span style={{ fontSize: "12.5px", color: "#64748B" }}>Sum of Payment Records ({reconcileRecords.length})</span>
                        <span style={{ fontSize: "13px", fontWeight: 700, color: "#059669" }}>{fmt(ledgerSum)}</span>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between", borderTop: "1px dashed #CBD5E1", paddingTop: "8px" }}>
                        <span style={{ fontSize: "12.5px", fontWeight: 600 }}>Variance</span>
                        <span style={{ fontSize: "13px", fontWeight: 800, color: diff === 0 ? "#059669" : "#DC2626" }}>
                          {diff === 0 ? "₹0 (In Sync)" : fmt(diff)}
                        </span>
                      </div>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "12.5px", color: "#475569" }}>
                      <CheckCircle2 size={15} color="#059669" />
                      <span>Confirming will synchronize the booking balance and payment status with verified payment records.</span>
                    </div>
                  </div>
                )}
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  onClick={() => setReconcileBooking(null)}
                  style={{ padding: "8px 16px", background: "#FFFFFF", border: "1px solid #CBD5E1", borderRadius: "8px", cursor: "pointer", fontWeight: 600, fontSize: "13px" }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={loadingReconcile || savingReconcile}
                  onClick={handleConfirmReconcile}
                  style={{
                    padding: "8px 16px",
                    background: "#059669",
                    color: "#FFFFFF",
                    border: "none",
                    borderRadius: "8px",
                    cursor: "pointer",
                    fontWeight: 600,
                    fontSize: "13px",
                  }}
                >
                  {savingReconcile ? "Reconciling..." : "Confirm & Sync Ledger"}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ------------------------------------------------------------- */}
      {/* OVERDUE PAYMENT REMINDER MODAL */}
      {/* ------------------------------------------------------------- */}
      {reminderBooking && (
        <div className="modal-overlay">
          <div className="modal-card" style={{ maxWidth: "480px" }}>
            <div className="modal-header">
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <Bell size={19} color="#DC2626" />
                <h2 className="modal-title">Send Payment Reminder</h2>
              </div>
              <button
                type="button"
                onClick={() => setReminderBooking(null)}
                style={{ background: "none", border: "none", cursor: "pointer", color: "#64748B" }}
              >
                <X size={20} />
              </button>
            </div>
            <div className="modal-body">
              <div style={{ marginBottom: "12px", fontSize: "13px", color: "#475569" }}>
                Client: <strong style={{ color: "#0F172A" }}>{reminderBooking.client_company_name}</strong> &middot; Balance:{" "}
                <strong style={{ color: "#DC2626" }}>{fmt(reminderBooking.balance_due)}</strong>
              </div>
              <label className="form-label">Reminder Message</label>
              <textarea
                className="form-textarea"
                rows={4}
                value={reminderMessage}
                onChange={e => setReminderMessage(e.target.value)}
              />
            </div>
            <div className="modal-footer">
              <button
                type="button"
                onClick={() => setReminderBooking(null)}
                style={{ padding: "8px 16px", background: "#FFFFFF", border: "1px solid #CBD5E1", borderRadius: "8px", cursor: "pointer", fontWeight: 600, fontSize: "13px" }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={sendingReminder || !reminderMessage.trim()}
                onClick={handleSendReminder}
                style={{
                  padding: "8px 16px",
                  background: "#DC2626",
                  color: "#FFFFFF",
                  border: "none",
                  borderRadius: "8px",
                  cursor: "pointer",
                  fontWeight: 600,
                  fontSize: "13px",
                }}
              >
                {sendingReminder ? "Sending..." : "Send Reminder"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* RECORD TRANSPORTER DISBURSAL MODAL */}
      {/* ------------------------------------------------------------- */}
      {showDisbursalModal && selectedSettlement && (() => {
        const balancePending = Math.max(0, selectedSettlement.net_payable - (selectedSettlement.disbursed_amount || 0));
        const enteredAmount = parseFloat(disbursalForm.amount) || 0;
        const isOverpaying = enteredAmount > balancePending;

        return (
          <div className="modal-overlay">
            <div className="modal-card" style={{ maxWidth: "600px", padding: "0", overflow: "hidden" }}>
              <div className="modal-header" style={{ padding: "20px 24px", borderBottom: "1px solid #F1F5F9" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                  <div style={{ width: "36px", height: "36px", borderRadius: "8px", background: "rgba(244, 83, 37, 0.1)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    <Truck size={20} color="#F45325" />
                  </div>
                  <div>
                    <h2 className="modal-title" style={{ fontSize: "17px", fontWeight: 700, margin: 0, color: "#0F172A" }}>
                      Record Transporter Disbursal
                    </h2>
                    <p style={{ margin: "2px 0 0 0", fontSize: "12px", color: "#64748B" }}>
                      Log advance or final settlement payouts linked to transporter trip settlement
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowDisbursalModal(false)}
                  style={{ background: "none", border: "none", cursor: "pointer", color: "#64748B", padding: "4px" }}
                >
                  <X size={20} />
                </button>
              </div>

              <div className="modal-body" style={{ padding: "20px 24px", maxHeight: "calc(88vh - 140px)", overflowY: "auto" }}>
                <div style={{ background: "#FFFFFF", borderRadius: "12px", padding: "16px 18px", marginBottom: "18px", border: "1px solid #E5EAF1" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "14px", borderBottom: "1px solid #E8EDF3", paddingBottom: "10px" }}>
                    <div>
                      <div style={{ fontSize: "11px", textTransform: "uppercase", letterSpacing: "0.08em", color: "#64748B", fontWeight: 600 }}>Transporter / Vendor</div>
                      <div style={{ fontSize: "15px", fontWeight: 700, color: "#111827", marginTop: "2px" }}>{selectedSettlement.vendor_name}</div>
                    </div>
                    <div style={{ textAlign: "right" }}>
                      <div style={{ fontSize: "11px", textTransform: "uppercase", letterSpacing: "0.08em", color: "#64748B", fontWeight: 600 }}>Trip Reference</div>
                      <span style={{ display: "inline-block", marginTop: "4px", background: "#F8FAFC", padding: "3px 8px", borderRadius: "6px", fontSize: "12px", fontWeight: 600, fontFamily: "monospace", color: "#111827", border: "1px solid #D9E1EC" }}>
                        {selectedSettlement.booking_code}
                      </span>
                    </div>
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "10px" }}>
                    <div style={{ background: "#F8FAFC", padding: "10px", borderRadius: "8px", border: "1px solid #E5EAF1" }}>
                      <div style={{ fontSize: "11px", color: "#64748B", marginBottom: "4px" }}>Agreed Freight</div>
                      <div style={{ fontSize: "14px", fontWeight: 700, color: "#111827" }}>{fmt(selectedSettlement.agreed_rate)}</div>
                    </div>
                    <div style={{ background: "#F8FAFC", padding: "10px", borderRadius: "8px", border: "1px solid #E5EAF1" }}>
                      <div style={{ fontSize: "11px", color: "#64748B", marginBottom: "4px" }}>TDS ({selectedSettlement.tds_rate_percent}%)</div>
                      <div style={{ fontSize: "14px", fontWeight: 700, color: "#DC2626" }}>-{fmt(selectedSettlement.tds_amount)}</div>
                    </div>
                    <div style={{ background: "#F8FAFC", padding: "10px", borderRadius: "8px", border: "1px solid #E5EAF1" }}>
                      <div style={{ fontSize: "11px", color: "#64748B", marginBottom: "4px" }}>Disbursed</div>
                      <div style={{ fontSize: "14px", fontWeight: 700, color: "#0284C7" }}>{fmt(selectedSettlement.disbursed_amount || 0)}</div>
                    </div>
                    <div style={{ background: "#ECFDF5", padding: "10px", borderRadius: "8px", border: "1px solid #A7F3D0" }}>
                      <div style={{ fontSize: "11px", color: "#047857", marginBottom: "4px" }}>Outstanding</div>
                      <div style={{ fontSize: "15px", fontWeight: 800, color: "#059669" }}>{fmt(balancePending)}</div>
                    </div>
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "14px", marginBottom: "14px" }}>
                  <div>
                    <label className="form-label">Disbursal Type *</label>
                    <select
                      className="form-select"
                      value={disbursalForm.disbursalType}
                      onChange={e => setDisbursalForm(f => ({ ...f, disbursalType: e.target.value as any }))}
                      style={{ width: "100%", height: "40px", borderRadius: "8px", border: "1px solid #CBD5E1", padding: "0 12px" }}
                    >
                      <option value="ADVANCE">Advance Payout (70% Fuel &amp; Loading)</option>
                      <option value="BALANCE_SETTLEMENT">Final POD Balance Settlement</option>
                    </select>
                  </div>
                  <div>
                    <label className="form-label">Disbursal Amount (₹) *</label>
                    <input
                      className="form-input"
                      type="number"
                      step="0.01"
                      placeholder={`Max: ${fmt(balancePending)}`}
                      value={disbursalForm.amount}
                      onChange={e => setDisbursalForm(f => ({ ...f, amount: e.target.value }))}
                    />
                    {isOverpaying && (
                      <div style={{ color: "#EF4444", fontSize: "12px", marginTop: "4px" }}>
                        Amount exceeds outstanding balance ({fmt(balancePending)})
                      </div>
                    )}
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "14px", marginBottom: "14px" }}>
                  <div>
                    <label className="form-label">Payment Method *</label>
                    <select
                      className="form-select"
                      value={disbursalForm.mode}
                      onChange={e => setDisbursalForm(f => ({ ...f, mode: e.target.value }))}
                      style={{ width: "100%", height: "40px", borderRadius: "8px", border: "1px solid #CBD5E1", padding: "0 12px" }}
                    >
                      {["NEFT", "RTGS", "IMPS", "UPI"].map(m => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="form-label">Bank Reference UTR *</label>
                    <input
                      className="form-input"
                      type="text"
                      placeholder="e.g. UTR20261029NEFT8834"
                      value={disbursalForm.utr}
                      onChange={e => setDisbursalForm(f => ({ ...f, utr: e.target.value.toUpperCase() }))}
                    />
                  </div>
                </div>

                <div style={{ marginBottom: "14px" }}>
                  <label className="form-label">Disbursal Date *</label>
                  <input
                    className="form-input"
                    type="date"
                    value={disbursalForm.date}
                    max={new Date().toISOString().split("T")[0]}
                    onChange={e => setDisbursalForm(f => ({ ...f, date: e.target.value }))}
                  />
                </div>
              </div>

              <div className="modal-footer" style={{ padding: "16px 24px", borderTop: "1px solid #F1F5F9", display: "flex", justifyContent: "flex-end", gap: "10px" }}>
                <button
                  type="button"
                  onClick={() => setShowDisbursalModal(false)}
                  style={{ padding: "9px 18px", background: "#FFFFFF", border: "1px solid #CBD5E1", borderRadius: "8px", cursor: "pointer", fontWeight: 600, fontSize: "13px" }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn-create-gold"
                  onClick={() => setShowConfirmDisbursalModal(true)}
                  disabled={savingDisbursal || !disbursalForm.amount || !disbursalForm.utr || isOverpaying}
                >
                  Review &amp; Confirm Disbursal
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {showConfirmDisbursalModal && selectedSettlement && (
        <div className="modal-overlay" style={{ zIndex: 1100 }}>
          <div className="modal-card" style={{ maxWidth: "440px", padding: "24px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "16px" }}>
              <div style={{ width: "42px", height: "42px", borderRadius: "10px", background: "rgba(16, 185, 129, 0.12)", display: "flex", alignItems: "center", justifyContent: "center", color: "#059669" }}>
                <ShieldCheck size={24} />
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: "16px", fontWeight: 700, color: "#0F172A" }}>Confirm Bank Disbursal</h3>
                <p style={{ margin: 0, fontSize: "12px", color: "#64748B" }}>Please verify the payout transaction details</p>
              </div>
            </div>

            <div style={{ background: "#F8FAFC", borderRadius: "10px", padding: "14px 16px", border: "1px solid #E2E8F0", marginBottom: "20px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px" }}>
                <span style={{ fontSize: "12px", color: "#64748B" }}>Beneficiary Transporter</span>
                <span style={{ fontSize: "13px", fontWeight: 700, color: "#0F172A" }}>{selectedSettlement.vendor_name}</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px" }}>
                <span style={{ fontSize: "12px", color: "#64748B" }}>Bank Reference UTR</span>
                <span style={{ fontSize: "12px", fontWeight: 700, fontFamily: "monospace", color: "#1E293B" }}>{disbursalForm.utr.trim().toUpperCase()}</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", borderTop: "1px dashed #CBD5E1", paddingTop: "8px" }}>
                <span style={{ fontSize: "13px", fontWeight: 600, color: "#0F172A" }}>Disbursal Amount</span>
                <span style={{ fontSize: "17px", fontWeight: 800, color: "#059669" }}>
                  {fmt(parseFloat(disbursalForm.amount) || 0)}
                </span>
              </div>
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
              <button
                type="button"
                onClick={() => setShowConfirmDisbursalModal(false)}
                disabled={savingDisbursal}
                style={{ padding: "8px 16px", background: "#FFFFFF", border: "1px solid #CBD5E1", borderRadius: "8px", cursor: "pointer", fontWeight: 600, fontSize: "13px" }}
              >
                Back
              </button>
              <button type="button" className="btn-create-gold" onClick={handleRecordDisbursal} disabled={savingDisbursal}>
                {savingDisbursal ? "Recording..." : "Authorize & Disburse"}
              </button>
            </div>
          </div>
        </div>
      )}

      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
};
