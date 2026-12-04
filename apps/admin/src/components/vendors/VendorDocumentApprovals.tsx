import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  FileText,
  Clock,
  CheckCircle2,
  XCircle,
  Calendar,
  Search,
  RotateCcw,
  RotateCw,
  Download,
  Eye,
  X,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Check,
  ShieldCheck,
  AlertTriangle,
  Building2,
  Truck,
  User,
  ExternalLink,
  Phone,
  Mail,
  MapPin,
  CreditCard,
  ZoomIn,
  ZoomOut,
  Maximize2,
  ArrowRight,
  History,
} from 'lucide-react';
import { supabase, ensureAdminSession } from '../../utils/supabase';
import { apiFetch } from '../../utils/api';
import { useAuth } from '../../context/AuthContext';
import { formatDisplayId } from '../../utils/idGenerator';

interface DocumentApprovalsProps {
  initialVendorId?: string;
  onNavigateToVendorProfile: (vendorId: string) => void;
}

type DocCategory = 'Company' | 'KYC' | 'Bank' | 'Vehicle' | 'Driver';
type DocStatus = 'Verified' | 'Pending' | 'Rejected' | 'Expired';

interface EnrichedDoc {
  id: string;
  referenceId: string;
  vendorId: string;
  documentType: string;
  rawType: string;
  category: DocCategory;
  entityLabel?: string;
  fileName: string;
  fileUrl: string | null;
  uploadedOn: string;
  uploadedDateOnly: string;
  expiryDate: string | null;
  isExpired: boolean;
  status: DocStatus;
  verifiedBy: string | null;
  reviewedAt: string | null;
  rejectionReason: string;
}

interface VendorVerificationGroup {
  vendorId: string;
  vendorName: string;
  vendorCode: string;
  phone: string;
  email: string;
  address: string;
  gstin: string;
  pan: string;
  vendorStatus: string;
  documents: EnrichedDoc[];
  totalDocs: number;
  approvedDocs: number;
  pendingDocs: number;
  rejectedDocs: number;
  expiredDocs: number;
  progressPct: number;
  overallStatus: 'VERIFIED' | 'PARTIALLY_VERIFIED' | 'PENDING' | 'ACTION_REQUIRED';
}

function getInitials(name: string): string {
  const parts = (name || 'VN').replace(/[^a-zA-Z0-9 ]/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'VN';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

function classifyDocument(
  rawTypeInput: string,
  vehInfo?: { vendorId: string; regNo: string },
  drvInfo?: { vendorId: string; driverName: string }
): { category: DocCategory; friendlyType: string; entityLabel?: string } {
  const rawType = (rawTypeInput || '').toUpperCase();

  if (vehInfo || rawType.includes('RC') || rawType.includes('INSURANCE') || rawType.includes('FITNESS') || rawType.includes('C_BOOK') || rawType.includes('PERMIT') || rawType.includes('PUC') || rawType.includes('POLLUTION')) {
    let label = 'Vehicle Document';
    if (rawType.includes('RC')) label = 'Vehicle RC';
    else if (rawType.includes('INSURANCE')) label = 'Insurance Certificate';
    else if (rawType.includes('FITNESS') || rawType.includes('C_BOOK')) label = 'Fitness Certificate';
    else if (rawType.includes('PERMIT')) label = 'Route Permit';
    else if (rawType.includes('PUC') || rawType.includes('POLLUTION')) label = 'Pollution Certificate (PUC)';
    return {
      category: 'Vehicle',
      friendlyType: label,
      entityLabel: vehInfo?.regNo ? `Vehicle ${vehInfo.regNo}` : 'Fleet Vehicle',
    };
  }

  if (drvInfo || rawType.includes('DL') || rawType.includes('DRIVER') || rawType.includes('LICENCE') || rawType.includes('LICENSE')) {
    return {
      category: 'Driver',
      friendlyType: rawType.includes('AADHAAR') ? 'Driver Aadhaar KYC' : 'Driver Licence (DL)',
      entityLabel: drvInfo?.driverName ? `Driver ${drvInfo.driverName}` : 'Fleet Driver',
    };
  }

  if (rawType.includes('CHEQUE') || rawType.includes('PASSBOOK') || rawType.includes('BANK') || rawType.includes('IFSC')) {
    return {
      category: 'Bank',
      friendlyType: rawType.includes('CHEQUE') ? 'Cancelled Cheque' : 'Bank Account Proof',
      entityLabel: 'Vendor Banking',
    };
  }

  if (rawType.includes('PAN') || rawType.includes('AADHAAR') || rawType.includes('KYC') || rawType.includes('PASSPORT') || rawType.includes('VOTER')) {
    let label = 'Owner KYC Document';
    if (rawType.includes('PAN')) label = 'PAN Card';
    else if (rawType.includes('AADHAAR')) label = 'Aadhaar Card';
    return {
      category: 'KYC',
      friendlyType: label,
      entityLabel: 'Identity KYC',
    };
  }

  let companyLabel = 'Business Registration';
  if (rawType.includes('GST')) companyLabel = 'GST Registration Certificate';
  else if (rawType.includes('MSME') || rawType.includes('UDYAM')) companyLabel = 'MSME / Udyam Certificate';
  else if (rawType.includes('INCORP') || rawType.includes('CIN') || rawType.includes('DEED')) companyLabel = 'Incorporation / Deed';

  return {
    category: 'Company',
    friendlyType: companyLabel,
    entityLabel: 'Company Profile',
  };
}

export const VendorDocumentApprovals: React.FC<DocumentApprovalsProps> = ({
  initialVendorId,
  onNavigateToVendorProfile,
}) => {
  const { adminProfile } = useAuth();
  const currentAdminName = adminProfile?.name ? `${adminProfile.name} (Admin)` : 'Admin';

  const [vendorGroups, setVendorGroups] = useState<VendorVerificationGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Selected vendor workspace & selected document for preview
  const [activeVendorId, setActiveVendorId] = useState<string | null>(initialVendorId || null);
  const [selectedCategory, setSelectedCategory] = useState<'ALL' | DocCategory>('ALL');
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);

  // Preview controls
  const [previewZoom, setPreviewZoom] = useState<number>(1);
  const [previewRotation, setPreviewRotation] = useState<number>(0);

  // Review action state
  const [remarks, setRemarks] = useState('');
  const [remarkError, setRemarkError] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState(false);

  // Directory filters
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'PARTIALLY_VERIFIED' | 'VERIFIED' | 'ACTION_REQUIRED'>('ALL');

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  const loadVendorDocuments = useCallback(async () => {
    setLoading(true);
    try {
      await ensureAdminSession();

      const [{ data: vendors, error: vErr }, { data: vLinks }, { data: drivers }, { data: docData, error: docErr }] =
        await Promise.all([
          supabase.from('vendor_companies').select('*').order('created_at', { ascending: false }),
          supabase.from('vendor_vehicle_links').select('vendor_id, vehicle_id, vehicles(registration_number, rc_expiry_date, insurance_expiry_date, fitness_expiry_date, permit_expiry_date)'),
          supabase.from('drivers').select('id, primary_vendor_id, full_name, name, licence_expiry_date'),
          supabase.from('documents').select('*').order('created_at', { ascending: false }),
        ]);

      if (vErr) throw vErr;
      if (docErr) throw docErr;

      const vendorMap = new Map<string, any>();
      (vendors || []).forEach((v: any) => vendorMap.set(v.id, v));

      const vehicleToVendorMap = new Map<string, { vendorId: string; regNo: string; vehicleObj?: any }>();
      (vLinks || []).forEach((l: any) => {
        if (l.vehicle_id) {
          const veh = Array.isArray(l.vehicles) ? l.vehicles[0] : l.vehicles;
          vehicleToVendorMap.set(l.vehicle_id, {
            vendorId: l.vendor_id,
            regNo: veh?.registration_number || '',
            vehicleObj: veh,
          });
        }
      });

      const driverToVendorMap = new Map<string, { vendorId: string; driverName: string; licenceExpiry?: string }>();
      (drivers || []).forEach((drv: any) => {
        if (drv.id && drv.primary_vendor_id) {
          driverToVendorMap.set(drv.id, {
            vendorId: drv.primary_vendor_id,
            driverName: drv.full_name || drv.name || '',
            licenceExpiry: drv.licence_expiry_date,
          });
        }
      });

      // Group documents by resolved vendorId
      const groupedDocsMap = new Map<string, EnrichedDoc[]>();

      (docData || []).forEach((d: any) => {
        let v = vendorMap.get(d.reference_id);
        const vehInfo = vehicleToVendorMap.get(d.reference_id);
        const drvInfo = driverToVendorMap.get(d.reference_id);

        if (!v && vehInfo?.vendorId) v = vendorMap.get(vehInfo.vendorId);
        else if (!v && drvInfo?.vendorId) v = vendorMap.get(drvInfo.vendorId);

        const resolvedVendorId = v?.id || vehInfo?.vendorId || drvInfo?.vendorId;
        if (!resolvedVendorId) return; // Skip non-vendor documents

        const { category, friendlyType, entityLabel } = classifyDocument(d.document_type, vehInfo, drvInfo);

        const uploadedDate = new Date(d.created_at || Date.now());
        const uploadedDateOnly = uploadedDate.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
        const uploadedTimeOnly = uploadedDate.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });

        // Resolve real expiry date if present on document, vehicle, or driver
        let rawExpiry: string | null = d.expiry_date || null;
        if (!rawExpiry && vehInfo?.vehicleObj) {
          const rt = (d.document_type || '').toUpperCase();
          if (rt.includes('RC')) rawExpiry = vehInfo.vehicleObj.rc_expiry_date || null;
          else if (rt.includes('INSURANCE')) rawExpiry = vehInfo.vehicleObj.insurance_expiry_date || null;
          else if (rt.includes('FITNESS')) rawExpiry = vehInfo.vehicleObj.fitness_expiry_date || null;
          else if (rt.includes('PERMIT')) rawExpiry = vehInfo.vehicleObj.permit_expiry_date || null;
        } else if (!rawExpiry && drvInfo?.licenceExpiry) {
          rawExpiry = drvInfo.licenceExpiry;
        }

        const nowIso = new Date().toISOString().split('T')[0];
        const isExpired = Boolean(rawExpiry && rawExpiry < nowIso);
        const expiryFormatted = rawExpiry
          ? new Date(rawExpiry).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
          : null;

        let normStatus: DocStatus = 'Pending';
        if (d.verification_status === 'VERIFIED' || d.verification_status === 'APPROVED') normStatus = 'Verified';
        else if (d.verification_status === 'REJECTED') normStatus = 'Rejected';
        else if (d.verification_status === 'EXPIRED' || isExpired) normStatus = 'Expired';

        const reviewedDateStr = d.updated_at && d.verified_by
          ? new Date(d.updated_at).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
          : null;

        const enriched: EnrichedDoc = {
          id: d.id,
          referenceId: d.reference_id,
          vendorId: resolvedVendorId,
          documentType: friendlyType,
          rawType: d.document_type || '',
          category,
          entityLabel,
          fileName: d.file_name || `${friendlyType.toLowerCase().replace(/\s+/g, '_')}.pdf`,
          fileUrl: d.file_url || null,
          uploadedOn: `${uploadedDateOnly}, ${uploadedTimeOnly}`,
          uploadedDateOnly,
          expiryDate: expiryFormatted,
          isExpired,
          status: normStatus,
          verifiedBy: d.verified_by || null,
          reviewedAt: reviewedDateStr,
          rejectionReason: d.rejection_reason || '',
        };

        const existing = groupedDocsMap.get(resolvedVendorId) || [];
        existing.push(enriched);
        groupedDocsMap.set(resolvedVendorId, existing);
      });

      // Build vendor groups from all vendors that have documents (or all vendors if initialVendorId is set)
      const groups: VendorVerificationGroup[] = [];
      vendorMap.forEach((v: any, vId: string) => {
        const docs = groupedDocsMap.get(vId) || [];
        if (docs.length === 0 && initialVendorId !== vId) return;

        const totalDocs = docs.length;
        const approvedDocs = docs.filter((d) => d.status === 'Verified').length;
        const rejectedDocs = docs.filter((d) => d.status === 'Rejected').length;
        const expiredDocs = docs.filter((d) => d.status === 'Expired').length;
        const pendingDocs = docs.filter((d) => d.status === 'Pending').length;
        const progressPct = totalDocs > 0 ? Math.round((approvedDocs / totalDocs) * 100) : 0;

        let overallStatus: VendorVerificationGroup['overallStatus'] = 'PENDING';
        if (rejectedDocs > 0 || expiredDocs > 0) overallStatus = 'ACTION_REQUIRED';
        else if (totalDocs > 0 && approvedDocs === totalDocs) overallStatus = 'VERIFIED';
        else if (approvedDocs > 0) overallStatus = 'PARTIALLY_VERIFIED';

        const addressParts = [
          v.registered_address || v.address || v.street_address,
          v.city,
          v.state,
          v.pincode,
        ]
          .map((p) => (p ? String(p).trim() : ''))
          .filter(Boolean);

        groups.push({
          vendorId: vId,
          vendorName: v.vendor_name || v.company_name || 'Vendor Partner',
          vendorCode: v.vendor_code || formatDisplayId('VD', vId),
          phone: v.contact_phone || v.phone || v.mobile || 'Not Provided',
          email: v.contact_email || v.email || 'Not Provided',
          address: addressParts.length > 0 ? addressParts.join(', ') : 'Address Not Provided',
          gstin: v.gstin || '—',
          pan: v.pan || '—',
          vendorStatus: v.status || 'PENDING',
          documents: docs,
          totalDocs,
          approvedDocs,
          pendingDocs,
          rejectedDocs,
          expiredDocs,
          progressPct,
          overallStatus,
        });
      });

      // Sort: Action Required & Pending first, then Partially Verified, then Verified
      const priority = { ACTION_REQUIRED: 0, PENDING: 1, PARTIALLY_VERIFIED: 2, VERIFIED: 3 };
      groups.sort((a, b) => priority[a.overallStatus] - priority[b.overallStatus] || b.pendingDocs - a.pendingDocs);

      setVendorGroups(groups);
    } catch (err: any) {
      console.error('Failed to load vendor documents:', err);
      showToast(`Error loading vendor documents: ${err?.message || 'Database error'}`);
    } finally {
      setLoading(false);
    }
  }, [initialVendorId]);

  useEffect(() => {
    loadVendorDocuments();
  }, [loadVendorDocuments]);

  const activeVendor = useMemo(
    () => vendorGroups.find((vg) => vg.vendorId === activeVendorId) || null,
    [vendorGroups, activeVendorId]
  );

  const categoryFilteredDocs = useMemo(() => {
    if (!activeVendor) return [];
    if (selectedCategory === 'ALL') return activeVendor.documents;
    return activeVendor.documents.filter((d) => d.category === selectedCategory);
  }, [activeVendor, selectedCategory]);

  const selectedDoc = useMemo(() => {
    if (categoryFilteredDocs.length === 0) return null;
    return categoryFilteredDocs.find((d) => d.id === selectedDocId) || categoryFilteredDocs[0];
  }, [categoryFilteredDocs, selectedDocId]);

  // Reset preview zoom/rotation & remarks when switching selected document
  useEffect(() => {
    setPreviewZoom(1);
    setPreviewRotation(0);
    setRemarkError(null);
    setRemarks(selectedDoc?.rejectionReason || '');
  }, [selectedDoc?.id]);

  // Directory KPI counts
  const kpis = useMemo(() => {
    const totalVendors = vendorGroups.length;
    const pendingVendors = vendorGroups.filter((v) => v.overallStatus === 'PENDING' || v.overallStatus === 'PARTIALLY_VERIFIED').length;
    const verifiedVendors = vendorGroups.filter((v) => v.overallStatus === 'VERIFIED').length;
    const actionRequiredVendors = vendorGroups.filter((v) => v.overallStatus === 'ACTION_REQUIRED').length;
    return { totalVendors, pendingVendors, verifiedVendors, actionRequiredVendors };
  }, [vendorGroups]);

  const filteredVendors = useMemo(() => {
    return vendorGroups.filter((vg) => {
      if (statusFilter !== 'ALL' && vg.overallStatus !== statusFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const match =
          vg.vendorName.toLowerCase().includes(q) ||
          vg.vendorCode.toLowerCase().includes(q) ||
          vg.gstin.toLowerCase().includes(q) ||
          vg.pan.toLowerCase().includes(q) ||
          vg.phone.toLowerCase().includes(q) ||
          vg.email.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [vendorGroups, statusFilter, searchQuery]);

  const handleApproveDocument = async () => {
    if (!selectedDoc) return;
    setActionLoading(true);
    setRemarkError(null);
    try {
      await ensureAdminSession();
      const nowIso = new Date().toISOString();
      const { error: updErr } = await supabase
        .from('documents')
        .update({
          verification_status: 'VERIFIED',
          verified_by: currentAdminName,
          rejection_reason: remarks.trim() || null,
          updated_at: nowIso,
        })
        .eq('id', selectedDoc.id);

      if (updErr) throw updErr;

      showToast(`Approved ${selectedDoc.documentType}.`);
      await loadVendorDocuments();
    } catch (err: any) {
      showToast(`Approval failed: ${err?.message || 'Database error'}`);
    } finally {
      setActionLoading(false);
    }
  };

  const handleRejectDocument = async (overrideReason?: string) => {
    if (!selectedDoc) return;
    const effectiveReason = (typeof overrideReason === 'string' ? overrideReason : remarks).trim();
    if (!effectiveReason) {
      setRemarkError('Rejection remarks are mandatory. Please explain why this document is rejected.');
      return;
    }
    setActionLoading(true);
    setRemarkError(null);
    try {
      await ensureAdminSession();
      const nowIso = new Date().toISOString();
      const { error: updErr } = await supabase
        .from('documents')
        .update({
          verification_status: 'REJECTED',
          verified_by: currentAdminName,
          rejection_reason: effectiveReason,
          updated_at: nowIso,
        })
        .eq('id', selectedDoc.id);

      if (updErr) throw updErr;

      if (activeVendor?.vendorId) {
        apiFetch('/notifications/send-push', {
          method: 'POST',
          body: JSON.stringify({
            userId: activeVendor.vendorId,
            role: 'VENDOR',
            title: `Re-upload Required: ${selectedDoc.documentType}`,
            body: `${selectedDoc.documentType} was flagged: ${effectiveReason}`,
            notificationType: 'DOCUMENT_REJECTED',
            category: 'document_correction',
            entityType: 'DOCUMENT_REJECTED',
            entityId: selectedDoc.id,
            deepLink: 'VENDOR_DOC_CORRECTION',
          }),
        }).catch(() => {});
      }

      showToast(`Re-upload requested for ${selectedDoc.documentType} & Vendor notified.`);
      await loadVendorDocuments();
    } catch (err: any) {
      showToast(`Rejection failed: ${err?.message || 'Database error'}`);
    } finally {
      setActionLoading(false);
    }
  };

  const getStatusBadgeStyle = (status: DocStatus) => {
    switch (status) {
      case 'Verified':
        return { bg: '#DCFCE7', color: '#15803D', label: 'Approved' };
      case 'Rejected':
        return { bg: '#FEE2E2', color: '#B91C1C', label: 'Rejected' };
      case 'Expired':
        return { bg: '#FFEDD5', color: '#C2410C', label: 'Expired' };
      default:
        return { bg: '#FEF3C7', color: '#B45309', label: 'Pending Review' };
    }
  };

  const getVendorStatusBadge = (status: VendorVerificationGroup['overallStatus']) => {
    switch (status) {
      case 'VERIFIED':
        return { bg: '#DCFCE7', color: '#15803D', label: 'All Docs Verified' };
      case 'PARTIALLY_VERIFIED':
        return { bg: '#FEF3C7', color: '#B45309', label: 'Partially Verified' };
      case 'ACTION_REQUIRED':
        return { bg: '#FEE2E2', color: '#B91C1C', label: 'Action Required' };
      default:
        return { bg: '#F1F5F9', color: '#475569', label: 'Pending Review' };
    }
  };

  const isImageUrl = (url?: string | null, fileName?: string) => {
    const target = (url || fileName || '').toLowerCase();
    return /\.(jpg|jpeg|png|webp|gif|bmp)(\?|$)/i.test(target);
  };

  const isPdfUrl = (url?: string | null, fileName?: string) => {
    const target = (url || fileName || '').toLowerCase();
    return /\.pdf(\?|$)/i.test(target);
  };

  return (
    <div className="bookings-wrapper">
      {toastMessage && (
        <div className="toast-success">
          <CheckCircle2 size={16} />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════════════════
          VIEW 2: DEDICATED VENDOR VERIFICATION WORKSPACE
         ════════════════════════════════════════════════════════════════════════ */}
      {activeVendor ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Breadcrumb & Back Navigation */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => {
                  setActiveVendorId(null);
                  setSelectedCategory('ALL');
                  setSelectedDocId(null);
                }}
                className="directory-btn-outline"
                style={{ height: 36, padding: '0 14px', display: 'inline-flex', alignItems: 'center', gap: 6 }}
              >
                <ChevronLeft size={15} />
                <span>Back to Vendors</span>
              </button>
              <div style={{ fontSize: 13, color: '#64748B', display: 'flex', alignItems: 'center', gap: 6 }}>
                <span>Vendor Verification</span>
                <span>›</span>
                <strong style={{ color: '#0F172A' }}>{activeVendor.vendorName}</strong>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button
                type="button"
                onClick={loadVendorDocuments}
                className="directory-btn-outline"
                style={{ height: 36, padding: '0 14px', display: 'inline-flex', alignItems: 'center', gap: 6 }}
              >
                <RefreshCw size={14} />
                <span>Refresh</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigateToVendorProfile(activeVendor.vendorId)}
                className="directory-btn-orange"
                style={{ height: 36, padding: '0 16px', fontSize: 13 }}
              >
                <ExternalLink size={14} />
                <span>Full Vendor Profile</span>
              </button>
            </div>
          </div>

          {/* Vendor Profile & Verification Progress Card */}
          <div
            style={{
              background: 'linear-gradient(135deg, #FFF7ED 0%, #FFFFFF 55%, #FFFBF5 100%)',
              border: '1px solid #FED7AA',
              borderRadius: 16,
              padding: 20,
              boxShadow: '0 4px 16px rgba(240, 90, 34, 0.06)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: 16 }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14, minWidth: 0 }}>
                <div
                  style={{
                    width: 52,
                    height: 52,
                    borderRadius: 14,
                    background: '#F05A22',
                    color: '#FFFFFF',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 800,
                    fontSize: 18,
                    flexShrink: 0,
                  }}
                >
                  {getInitials(activeVendor.vendorName)}
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: '#0F172A' }}>{activeVendor.vendorName}</h2>
                    <span
                      style={{
                        fontFamily: 'monospace',
                        fontSize: 12,
                        fontWeight: 700,
                        padding: '3px 10px',
                        borderRadius: 999,
                        background: '#FFFFFF',
                        border: '1px solid #FED7AA',
                        color: '#C2410C',
                      }}
                    >
                      {activeVendor.vendorCode}
                    </span>
                    {(() => {
                      const badge = getVendorStatusBadge(activeVendor.overallStatus);
                      return (
                        <span
                          style={{
                            fontSize: 12,
                            fontWeight: 700,
                            padding: '3px 10px',
                            borderRadius: 999,
                            background: badge.bg,
                            color: badge.color,
                          }}
                        >
                          {badge.label}
                        </span>
                      );
                    })()}
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 20px', marginTop: 10, fontSize: 12.5, color: '#475569' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <Phone size={13} color="#F05A22" /> {activeVendor.phone}
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <Mail size={13} color="#F05A22" /> {activeVendor.email}
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <Building2 size={13} color="#F05A22" /> GSTIN: <strong style={{ color: '#0F172A', fontFamily: 'monospace' }}>{activeVendor.gstin}</strong>
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <CreditCard size={13} color="#F05A22" /> PAN: <strong style={{ color: '#0F172A', fontFamily: 'monospace' }}>{activeVendor.pan}</strong>
                    </span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 5, marginTop: 6, fontSize: 12.5, color: '#64748B' }}>
                    <MapPin size={13} color="#64748B" style={{ flexShrink: 0, marginTop: 2 }} />
                    <span>{activeVendor.address}</span>
                  </div>
                </div>
              </div>

              {/* Vendor-level verification progress */}
              <div
                style={{
                  minWidth: 250,
                  background: '#FFFFFF',
                  border: '1px solid #E2E8F0',
                  borderRadius: 12,
                  padding: '12px 16px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <span style={{ fontSize: 12, fontWeight: 700, color: '#334155' }}>Verification Progress</span>
                  <span style={{ fontSize: 13, fontWeight: 800, color: '#F05A22' }}>{activeVendor.progressPct}%</span>
                </div>
                <div style={{ width: '100%', height: 8, borderRadius: 999, background: '#F1F5F9', overflow: 'hidden', marginBottom: 8 }}>
                  <div
                    style={{
                      width: `${activeVendor.progressPct}%`,
                      height: '100%',
                      borderRadius: 999,
                      background: activeVendor.progressPct === 100 ? '#16A34A' : '#F05A22',
                      transition: 'width 250ms ease',
                    }}
                  />
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, fontWeight: 600, color: '#64748B' }}>
                  <span style={{ color: '#15803D' }}>{activeVendor.approvedDocs} Approved</span>
                  <span style={{ color: '#B45309' }}>{activeVendor.pendingDocs} Pending</span>
                  <span style={{ color: '#B91C1C' }}>{activeVendor.rejectedDocs + activeVendor.expiredDocs} Issues</span>
                </div>
              </div>
            </div>
          </div>

          {/* Category Tabs */}
          <div className="directory-tabs" style={{ flexWrap: 'wrap' }}>
            {(['ALL', 'Company', 'KYC', 'Bank', 'Vehicle', 'Driver'] as const).map((cat) => {
              const docsInCat = cat === 'ALL'
                ? activeVendor.documents
                : activeVendor.documents.filter((d) => d.category === cat);
              const pendingInCat = docsInCat.filter((d) => d.status === 'Pending').length;
              const isActive = selectedCategory === cat;

              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    setSelectedCategory(cat);
                    setSelectedDocId(null);
                  }}
                  className={`directory-tab-btn ${isActive ? 'active' : ''}`}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    ...(isActive ? { background: '#F05A22', color: '#FFFFFF', borderColor: '#F05A22' } : {}),
                  }}
                >
                  <span>{cat === 'ALL' ? 'All Documents' : cat}</span>
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      padding: '1px 7px',
                      borderRadius: 999,
                      background: isActive ? 'rgba(255,255,255,0.22)' : '#F1F5F9',
                      color: isActive ? '#FFFFFF' : '#334155',
                    }}
                  >
                    {docsInCat.length}
                  </span>
                  {pendingInCat > 0 && (
                    <span
                      style={{
                        fontSize: 10.5,
                        fontWeight: 800,
                        padding: '1px 6px',
                        borderRadius: 999,
                        background: isActive ? '#FFFFFF' : '#FEF3C7',
                        color: '#B45309',
                      }}
                      title={`${pendingInCat} pending review`}
                    >
                      {pendingInCat} pending
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Split Verification Workspace: Left Document List + Right Large Preview & Actions */}
          {categoryFilteredDocs.length === 0 ? (
            <div className="directory-table-card" style={{ padding: 48, textAlign: 'center' }}>
              <FileText size={36} color="#94A3B8" style={{ margin: '0 auto 12px' }} />
              <div style={{ fontSize: 16, fontWeight: 700, color: '#0F172A' }}>No documents in this category</div>
              <div style={{ fontSize: 13, color: '#64748B', marginTop: 4 }}>
                Select another category tab above to inspect other submitted documents for {activeVendor.vendorName}.
              </div>
            </div>
          ) : (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))',
                gap: 16,
                alignItems: 'start',
              }}
            >
              {/* Left Pane: Categorized Document List */}
              <div className="directory-table-card" style={{ overflow: 'hidden' }}>
                <div style={{ padding: '14px 18px', borderBottom: '1px solid #E2E8F0', background: '#F8FAFC', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 13, fontWeight: 800, color: '#0F172A' }}>
                    Submitted Documents ({categoryFilteredDocs.length})
                  </span>
                  <span style={{ fontSize: 11.5, color: '#64748B', fontWeight: 600 }}>Click to preview &amp; review</span>
                </div>

                <div style={{ maxHeight: 680, overflowY: 'auto' }}>
                  {categoryFilteredDocs.map((doc) => {
                    const isSelected = selectedDoc?.id === doc.id;
                    const badge = getStatusBadgeStyle(doc.status);
                    return (
                      <div
                        key={doc.id}
                        onClick={() => setSelectedDocId(doc.id)}
                        style={{
                          padding: '14px 18px',
                          borderBottom: '1px solid #F1F5F9',
                          background: isSelected ? '#FFF7ED' : '#FFFFFF',
                          borderLeft: isSelected ? '4px solid #F05A22' : '4px solid transparent',
                          cursor: 'pointer',
                          transition: 'background-color 150ms ease',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: 13.5, fontWeight: 700, color: '#0F172A' }}>{doc.documentType}</div>
                            <div style={{ fontSize: 11.5, color: '#64748B', fontFamily: 'monospace', marginTop: 2, wordBreak: 'break-all' }}>
                              {doc.fileName}
                            </div>
                          </div>
                          <span
                            style={{
                              fontSize: 11,
                              fontWeight: 700,
                              padding: '3px 9px',
                              borderRadius: 999,
                              background: badge.bg,
                              color: badge.color,
                              whiteSpace: 'nowrap',
                              flexShrink: 0,
                            }}
                          >
                            {badge.label}
                          </span>
                        </div>

                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 14px', marginTop: 8, fontSize: 11.5, color: '#64748B' }}>
                          <span style={{ padding: '1px 7px', borderRadius: 6, background: '#F1F5F9', color: '#334155', fontWeight: 600 }}>
                            {doc.category} {doc.entityLabel ? `· ${doc.entityLabel}` : ''}
                          </span>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <Calendar size={11} /> Uploaded: {doc.uploadedDateOnly}
                          </span>
                          {doc.expiryDate && (
                            <span style={{ color: doc.isExpired ? '#DC2626' : '#64748B', fontWeight: doc.isExpired ? 700 : 500 }}>
                              Exp: {doc.expiryDate}
                            </span>
                          )}
                        </div>

                        {doc.rejectionReason && (
                          <div style={{ marginTop: 6, fontSize: 11.5, color: '#B91C1C', background: '#FEF2F2', padding: '4px 8px', borderRadius: 6 }}>
                            Remark: {doc.rejectionReason}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Right Pane: Large Document Preview + Zoom/Rotate/Download + Approve/Reject */}
              {selectedDoc && (
                <div className="directory-table-card" style={{ overflow: 'hidden' }}>
                  {/* Preview Header */}
                  <div style={{ padding: '14px 18px', borderBottom: '1px solid #E2E8F0', background: '#F8FAFC', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                    <div>
                      <div style={{ fontSize: 15, fontWeight: 800, color: '#0F172A' }}>{selectedDoc.documentType}</div>
                      <div style={{ fontSize: 12, color: '#64748B', marginTop: 2 }}>
                        Uploaded {selectedDoc.uploadedOn}
                        {selectedDoc.expiryDate ? ` · Expires ${selectedDoc.expiryDate}` : ''}
                      </div>
                    </div>

                    {/* Zoom / Rotate / Download Controls */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        onClick={() => setPreviewZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                        className="bk-icon-btn"
                        title="Zoom Out"
                      >
                        <ZoomOut size={15} />
                      </button>
                      <span style={{ fontSize: 12, fontWeight: 700, color: '#334155', minWidth: 44, textAlign: 'center' }}>
                        {Math.round(previewZoom * 100)}%
                      </span>
                      <button
                        type="button"
                        onClick={() => setPreviewZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
                        className="bk-icon-btn"
                        title="Zoom In"
                      >
                        <ZoomIn size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewRotation((r) => (r + 90) % 360)}
                        className="bk-icon-btn"
                        title="Rotate 90°"
                      >
                        <RotateCw size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPreviewZoom(1);
                          setPreviewRotation(0);
                        }}
                        className="bk-icon-btn"
                        title="Reset View"
                      >
                        <RotateCcw size={14} />
                      </button>
                      {selectedDoc.fileUrl && (
                        <>
                          <a
                            href={selectedDoc.fileUrl}
                            download={selectedDoc.fileName}
                            className="bk-icon-btn"
                            title="Download Document"
                          >
                            <Download size={15} />
                          </a>
                          <a
                            href={selectedDoc.fileUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="bk-icon-btn"
                            title="Open in New Tab"
                          >
                            <Maximize2 size={14} />
                          </a>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Large Interactive Document Canvas */}
                  <div
                    style={{
                      background: '#0F172A',
                      minHeight: 360,
                      maxHeight: 460,
                      overflow: 'auto',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: 16,
                    }}
                  >
                    {selectedDoc.fileUrl ? (
                      isPdfUrl(selectedDoc.fileUrl, selectedDoc.fileName) ? (
                        <iframe
                          src={selectedDoc.fileUrl}
                          title={selectedDoc.documentType}
                          style={{
                            width: '100%',
                            height: 420,
                            border: 'none',
                            borderRadius: 8,
                            background: '#FFFFFF',
                            transform: `scale(${previewZoom}) rotate(${previewRotation}deg)`,
                            transformOrigin: 'center center',
                            transition: 'transform 180ms ease',
                          }}
                        />
                      ) : isImageUrl(selectedDoc.fileUrl, selectedDoc.fileName) ? (
                        <img
                          src={selectedDoc.fileUrl}
                          alt={selectedDoc.documentType}
                          style={{
                            maxWidth: '100%',
                            maxHeight: 410,
                            objectFit: 'contain',
                            borderRadius: 8,
                            transform: `scale(${previewZoom}) rotate(${previewRotation}deg)`,
                            transition: 'transform 180ms ease',
                          }}
                        />
                      ) : (
                        <div style={{ textAlign: 'center', color: '#E2E8F0', padding: 24 }}>
                          <FileText size={44} color="#F05A22" style={{ margin: '0 auto 10px' }} />
                          <div style={{ fontSize: 14, fontWeight: 700 }}>{selectedDoc.fileName}</div>
                          <a
                            href={selectedDoc.fileUrl}
                            target="_blank"
                            rel="noreferrer"
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 6,
                              marginTop: 12,
                              padding: '8px 16px',
                              borderRadius: 8,
                              background: '#F05A22',
                              color: '#FFFFFF',
                              fontSize: 12.5,
                              fontWeight: 700,
                              textDecoration: 'none',
                            }}
                          >
                            <Download size={14} />
                            <span>Open / Download File</span>
                          </a>
                        </div>
                      )
                    ) : (
                      <div style={{ textAlign: 'center', color: '#94A3B8', padding: 24 }}>
                        <FileText size={44} color="#64748B" style={{ margin: '0 auto 10px' }} />
                        <div style={{ fontSize: 14, fontWeight: 700, color: '#E2E8F0' }}>No preview file URL attached</div>
                        <div style={{ fontSize: 12, marginTop: 4 }}>{selectedDoc.fileName}</div>
                      </div>
                    )}
                  </div>

                  {/* Review History + Approve / Reject Panel */}
                  <div style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
                    {/* Review History */}
                    <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: 10, padding: '10px 14px', display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, color: '#334155' }}>
                        <History size={13} color="#64748B" />
                        <span>Review History</span>
                      </div>
                      <div style={{ fontSize: 12, color: '#64748B' }}>
                        {selectedDoc.verifiedBy
                          ? `Last reviewed by ${selectedDoc.verifiedBy}${selectedDoc.reviewedAt ? ` on ${selectedDoc.reviewedAt}` : ''}`
                          : 'Awaiting initial administrative review.'}
                      </div>
                      {selectedDoc.rejectionReason && (
                        <div style={{ fontSize: 12, color: '#B91C1C', fontWeight: 600 }}>
                          Previous Remarks: {selectedDoc.rejectionReason}
                        </div>
                      )}
                    </div>

                    {/* Remarks Input */}
                    <div>
                      <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, color: '#0F172A', marginBottom: 6 }}>
                        Review Remarks <span style={{ color: '#DC2626', fontWeight: 600 }}>(Mandatory for Rejection)</span>
                      </label>
                      <textarea
                        rows={3}
                        value={remarks}
                        onChange={(e) => {
                          setRemarks(e.target.value);
                          if (remarkError) setRemarkError(null);
                        }}
                        placeholder="Enter verification notes or specific rejection reason (e.g. blurry scan, expired certificate, mismatched GSTIN)..."
                        style={{
                          width: '100%',
                          borderRadius: 10,
                          border: remarkError ? '1.5px solid #DC2626' : '1px solid #CBD5E1',
                          padding: '10px 12px',
                          fontSize: 13,
                          color: '#0F172A',
                          outline: 'none',
                          resize: 'vertical',
                        }}
                      />
                      {remarkError && (
                        <div style={{ fontSize: 12, color: '#DC2626', fontWeight: 600, marginTop: 6, display: 'flex', alignItems: 'center', gap: 5 }}>
                          <AlertTriangle size={13} />
                          <span>{remarkError}</span>
                        </div>
                      )}
                    </div>

                    {/* Approve / Reject Action Buttons */}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 10, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        disabled={actionLoading}
                        onClick={() => handleRejectDocument('Document is unclear or blurry. Please re-upload a clear, legible copy.')}
                        style={{
                          height: 40,
                          padding: '0 16px',
                          borderRadius: 9,
                          border: '1px solid #FDE68A',
                          background: '#FFFBEB',
                          color: '#B45309',
                          fontSize: 13,
                          fontWeight: 700,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          cursor: actionLoading ? 'not-allowed' : 'pointer',
                        }}
                      >
                        <AlertTriangle size={15} />
                        <span>Blurry / Request Re-upload</span>
                      </button>

                      <button
                        type="button"
                        disabled={actionLoading}
                        onClick={() => handleRejectDocument()}
                        style={{
                          height: 40,
                          padding: '0 18px',
                          borderRadius: 9,
                          border: '1px solid #FECACA',
                          background: '#FEF2F2',
                          color: '#B91C1C',
                          fontSize: 13,
                          fontWeight: 700,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          cursor: actionLoading ? 'not-allowed' : 'pointer',
                        }}
                      >
                        <XCircle size={15} />
                        <span>Reject Document</span>
                      </button>

                      <button
                        type="button"
                        disabled={actionLoading}
                        onClick={handleApproveDocument}
                        style={{
                          height: 40,
                          padding: '0 20px',
                          borderRadius: 9,
                          border: 'none',
                          background: '#16A34A',
                          color: '#FFFFFF',
                          fontSize: 13,
                          fontWeight: 700,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          cursor: actionLoading ? 'not-allowed' : 'pointer',
                          boxShadow: '0 2px 8px rgba(22, 163, 74, 0.25)',
                        }}
                      >
                        <CheckCircle2 size={15} />
                        <span>{actionLoading ? 'Saving...' : 'Approve Document'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        /* ════════════════════════════════════════════════════════════════════════
           VIEW 1: VENDOR-CENTRIC DOCUMENT VERIFICATION DASHBOARD
           ════════════════════════════════════════════════════════════════════════ */
        <div>
          {/* 1. Hero Banner */}
          <div className="directory-hero-banner" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
            <div className="directory-hero-info">
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: '#94A3B8', marginBottom: 6, fontWeight: 500 }}>
                <span>Vendors &amp; Fleet</span>
                <span>›</span>
                <span style={{ color: '#0F172A', fontWeight: 600 }}>Vendor Document Approvals</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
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
                  <ShieldCheck size={22} />
                </div>
                <div>
                  <h1 className="directory-hero-title">Vendor-Centric Document Verification</h1>
                  <p className="directory-hero-desc">
                    Review vendor profiles alongside all grouped Company, KYC, Bank, Vehicle, and Driver documents in one dedicated workspace.
                  </p>
                </div>
              </div>
            </div>

            <div className="directory-hero-actions">
              <button
                type="button"
                onClick={loadVendorDocuments}
                className="directory-btn-outline"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6, height: 40, padding: '0 16px', borderRadius: 8, background: '#FFFFFF', border: '1px solid #E2E8F0', fontWeight: 600, fontSize: 13, cursor: 'pointer' }}
              >
                <RefreshCw size={15} />
                <span>Refresh</span>
              </button>
            </div>
          </div>

          {/* 2. 4 Vendor Verification KPI Cards */}
          <div className="directory-kpi-grid-4">
            <div
              className={`directory-kpi-card ${statusFilter === 'ALL' ? 'active-kpi' : ''}`}
              onClick={() => setStatusFilter('ALL')}
            >
              <div className="kpi-icon-squircle" style={{ background: '#FFF7ED', color: '#F05A22', border: '1px solid #FFEDD5' }}>
                <Building2 size={22} />
              </div>
              <div className="directory-kpi-content">
                <div className="directory-kpi-title">Total Vendors</div>
                <div className="directory-kpi-value">{loading ? '...' : kpis.totalVendors}</div>
              </div>
            </div>

            <div
              className={`directory-kpi-card ${statusFilter === 'PENDING' ? 'active-kpi' : ''}`}
              onClick={() => setStatusFilter('PENDING')}
            >
              <div className="kpi-icon-squircle amber">
                <Clock size={22} />
              </div>
              <div className="directory-kpi-content">
                <div className="directory-kpi-title">Pending Review</div>
                <div className="directory-kpi-value">{loading ? '...' : kpis.pendingVendors}</div>
              </div>
            </div>

            <div
              className={`directory-kpi-card ${statusFilter === 'VERIFIED' ? 'active-kpi' : ''}`}
              onClick={() => setStatusFilter('VERIFIED')}
            >
              <div className="kpi-icon-squircle green">
                <CheckCircle2 size={22} />
              </div>
              <div className="directory-kpi-content">
                <div className="directory-kpi-title">All Docs Verified</div>
                <div className="directory-kpi-value">{loading ? '...' : kpis.verifiedVendors}</div>
              </div>
            </div>

            <div
              className={`directory-kpi-card ${statusFilter === 'ACTION_REQUIRED' ? 'active-kpi' : ''}`}
              onClick={() => setStatusFilter('ACTION_REQUIRED')}
            >
              <div className="kpi-icon-squircle" style={{ background: '#FEE2E2', color: '#DC2626', border: '1px solid #FECACA' }}>
                <AlertTriangle size={22} />
              </div>
              <div className="directory-kpi-content">
                <div className="directory-kpi-title">Action Required</div>
                <div className="directory-kpi-value">{loading ? '...' : kpis.actionRequiredVendors}</div>
              </div>
            </div>
          </div>

          {/* 3. Filter Toolbar */}
          <div className="directory-filter-bar" style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 18 }}>
            <div style={{ flex: 1, minWidth: 240, position: 'relative' }}>
              <Search size={15} color="#94A3B8" style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)' }} />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by Vendor Name, Vendor ID, GSTIN, PAN, Phone, or Email..."
                className="directory-search-input"
                style={{ width: '100%', paddingLeft: 36 }}
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="directory-select"
            >
              <option value="ALL">All Verification States</option>
              <option value="PENDING">Pending Review</option>
              <option value="PARTIALLY_VERIFIED">Partially Verified</option>
              <option value="VERIFIED">All Docs Verified</option>
              <option value="ACTION_REQUIRED">Action Required</option>
            </select>

            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setStatusFilter('ALL');
              }}
              className="directory-btn-reset"
            >
              <RotateCcw size={14} />
              <span>Reset</span>
            </button>
          </div>

          {/* 4. Vendor-Grouped Cards Grid */}
          {loading ? (
            <div className="directory-table-card" style={{ padding: 56, textAlign: 'center' }}>
              <RefreshCw size={32} color="#F05A22" className="animate-spin" style={{ margin: '0 auto 12px' }} />
              <div style={{ fontSize: 14, fontWeight: 700, color: '#475569' }}>Loading vendor verification queues from database...</div>
            </div>
          ) : filteredVendors.length === 0 ? (
            <div className="directory-table-card" style={{ padding: 56, textAlign: 'center' }}>
              <ShieldCheck size={38} color="#94A3B8" style={{ margin: '0 auto 12px' }} />
              <div style={{ fontSize: 17, fontWeight: 700, color: '#0F172A' }}>No vendors match your filters</div>
              <div style={{ fontSize: 13, color: '#64748B', marginTop: 4 }}>
                Try resetting the search or status filter to view all vendor document submissions.
              </div>
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))', gap: 16 }}>
              {filteredVendors.map((vg) => {
                const badge = getVendorStatusBadge(vg.overallStatus);
                return (
                  <div
                    key={vg.vendorId}
                    onClick={() => {
                      setActiveVendorId(vg.vendorId);
                      setSelectedCategory('ALL');
                      setSelectedDocId(vg.documents[0]?.id || null);
                    }}
                    style={{
                      background: '#FFFFFF',
                      border: '1px solid #E2E8F0',
                      borderRadius: 16,
                      padding: 20,
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      gap: 14,
                      boxShadow: '0 2px 10px rgba(15, 23, 42, 0.04)',
                      transition: 'transform 150ms ease, box-shadow 150ms ease, border-color 150ms ease',
                    }}
                  >
                    {/* Top: Avatar + Name + Vendor ID + Status */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                        <div
                          style={{
                            width: 44,
                            height: 44,
                            borderRadius: 12,
                            background: '#FFF7ED',
                            border: '1px solid #FED7AA',
                            color: '#C2410C',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontWeight: 800,
                            fontSize: 14,
                            flexShrink: 0,
                          }}
                        >
                          {getInitials(vg.vendorName)}
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 15, fontWeight: 800, color: '#0F172A', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {vg.vendorName}
                          </div>
                          <div style={{ fontSize: 11.5, fontFamily: 'monospace', color: '#64748B', marginTop: 2 }}>
                            {vg.vendorCode}
                          </div>
                        </div>
                      </div>

                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          padding: '4px 10px',
                          borderRadius: 999,
                          background: badge.bg,
                          color: badge.color,
                          whiteSpace: 'nowrap',
                          flexShrink: 0,
                        }}
                      >
                        {badge.label}
                      </span>
                    </div>

                    {/* Profile Details: Contact, Address, GST/PAN */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12.5, color: '#475569', background: '#F8FAFC', borderRadius: 10, padding: '10px 12px', border: '1px solid #F1F5F9' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                          <Phone size={12} color="#64748B" /> {vg.phone}
                        </span>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                          <Mail size={12} color="#64748B" /> {vg.email}
                        </span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 5 }}>
                        <MapPin size={12} color="#64748B" style={{ flexShrink: 0, marginTop: 3 }} />
                        <span style={{ lineHeight: 1.35 }}>{vg.address}</span>
                      </div>
                      <div style={{ display: 'flex', gap: 14, fontFamily: 'monospace', fontSize: 11.5, color: '#334155', paddingTop: 4, borderTop: '1px dashed #E2E8F0' }}>
                        <span>GSTIN: <strong>{vg.gstin}</strong></span>
                        <span>PAN: <strong>{vg.pan}</strong></span>
                      </div>
                    </div>

                    {/* Progress Bar & Document Counts */}
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, marginBottom: 6 }}>
                        <span style={{ fontWeight: 700, color: '#334155' }}>
                          {vg.totalDocs} Submitted Document{vg.totalDocs === 1 ? '' : 's'}
                        </span>
                        <span style={{ fontWeight: 800, color: '#F05A22' }}>{vg.progressPct}% Verified</span>
                      </div>
                      <div style={{ width: '100%', height: 7, borderRadius: 999, background: '#F1F5F9', overflow: 'hidden', marginBottom: 8 }}>
                        <div
                          style={{
                            width: `${vg.progressPct}%`,
                            height: '100%',
                            borderRadius: 999,
                            background: vg.progressPct === 100 ? '#16A34A' : '#F05A22',
                          }}
                        />
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11.5, fontWeight: 700 }}>
                        <div style={{ display: 'flex', gap: 10 }}>
                          <span style={{ color: '#15803D' }}>{vg.approvedDocs} Approved</span>
                          <span style={{ color: '#B45309' }}>{vg.pendingDocs} Pending</span>
                          {(vg.rejectedDocs + vg.expiredDocs) > 0 && (
                            <span style={{ color: '#DC2626' }}>{vg.rejectedDocs + vg.expiredDocs} Issues</span>
                          )}
                        </div>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: '#F05A22' }}>
                          <span>Verify Docs</span>
                          <ArrowRight size={13} />
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
