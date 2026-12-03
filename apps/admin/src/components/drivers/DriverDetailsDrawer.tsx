import React, { useState, useEffect } from 'react';
import {
  X,
  User,
  Phone,
  Calendar,
  CreditCard,
  Building2,
  Truck,
  ShieldCheck,
  ShieldAlert,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  FileText,
  Clock,
  MapPin,
  ExternalLink,
  Edit2,
  Check,
  AlertCircle,
  Zap,
  SlidersHorizontal,
  Eye,
  FileCheck,
  ArrowRight,
  Shield,
  Activity,
  ChevronRight,
  RefreshCw,
} from 'lucide-react';
import { supabase } from '../../utils/supabase';
import { formatDisplayId } from '../../utils/idGenerator';
import { DocumentPreviewModal } from '../common/DocumentPreviewModal';
import { RegistrationStageTracker } from '../common/RegistrationStageTracker';

export interface DriverDetailsDrawerProps {
  isOpen: boolean;
  driver: any | null;
  vendorName: string;
  vendorDetails?: any | null;
  assignedVehicle?: any | null;
  activeTrip?: any | null;
  onClose: () => void;
  onEditDriver: (driver: any) => void;
  onAssignVehicle: (driver: any) => void;
  onUnassignVehicle?: (driver: any) => Promise<void> | void;
  onUpdateTransportStatus: (driver: any) => void;
  onApproveDriver: (driver: any) => Promise<void>;
  onRejectDriver: (driver: any, reason: string) => Promise<void>;
  onRefreshData: () => void;
  onNavigateToVendorProfile?: (vendorId: string) => void;
}

export const DriverDetailsDrawer: React.FC<DriverDetailsDrawerProps> = ({
  isOpen,
  driver,
  vendorName,
  vendorDetails,
  assignedVehicle,
  activeTrip,
  onClose,
  onEditDriver,
  onAssignVehicle,
  onUnassignVehicle,
  onUpdateTransportStatus,
  onApproveDriver,
  onRejectDriver,
  onRefreshData,
  onNavigateToVendorProfile,
}) => {
  const [activeTab, setActiveTab] = useState<'overview' | 'documents' | 'fleet' | 'trips' | 'audit'>('overview');
  const [documents, setDocuments] = useState<any[]>([]);
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<any | null>(null);
  const [driverTrips, setDriverTrips] = useState<any[]>([]);
  const [loadingTrips, setLoadingTrips] = useState(false);
  const [tripStatusFilter, setTripStatusFilter] = useState<'ALL' | 'ACTIVE' | 'COMPLETED' | 'CANCELLED'>('ALL');
  const [tripPage, setTripPage] = useState(1);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [loadingAudit, setLoadingAudit] = useState(false);

  // Approval, Rejection & Document Reason State
  const [isApproving, setIsApproving] = useState(false);
  const [showApproveConfirm, setShowApproveConfirm] = useState(false);
  const [isRejecting, setIsRejecting] = useState(false);
  const [showRejectInput, setShowRejectInput] = useState(false);
  const [rejectionReason, setRejectionReason] = useState(driver?.rejection_reason || '');
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  // Document action state
  const [processingDocId, setProcessingDocId] = useState<string | null>(null);
  const [docActionTarget, setDocActionTarget] = useState<{ docId: string; mode: 'REJECTED' | 'CORRECTION_REQUIRED' } | null>(null);
  const [docActionReason, setDocActionReason] = useState('');

  // Load Driver Documents, Trips, and Audit Logs from DB
  useEffect(() => {
    if (!isOpen || !driver?.id) return;
    setActionError(null);
    setActionSuccess(null);
    setShowRejectInput(false);
    setShowApproveConfirm(false);
    setDocActionTarget(null);
    setDocActionReason('');
    setTripPage(1);
    setRejectionReason(driver.rejection_reason || '');

    const fetchDrawerData = async () => {
      setLoadingDocs(true);
      setLoadingTrips(true);
      setLoadingAudit(true);
      try {
        const [docsRes, tripsRes, auditRes] = await Promise.all([
          supabase
            .from('documents')
            .select('*')
            .eq('reference_id', driver.id)
            .order('created_at', { ascending: false }),
          supabase
            .from('trips')
            .select('*, booking:bookings(id, booking_code, requirement:requirements(pickup_address, destination_address, client:client_companies(company_name))), vehicle:vehicles(registration_number)')
            .eq('driver_id', driver.id)
            .order('created_at', { ascending: false }),
          supabase
            .from('auth_audit_log')
            .select('*')
            .eq('user_id', driver.id)
            .order('created_at', { ascending: false })
            .limit(30),
        ]);

        setDocuments(!docsRes.error && docsRes.data ? docsRes.data : []);
        setDriverTrips(!tripsRes.error && tripsRes.data ? tripsRes.data : []);
        setAuditLogs(!auditRes.error && auditRes.data ? auditRes.data : []);
      } catch (err: any) {
        console.warn('Error fetching driver drawer details:', err.message);
        setDocuments([]);
        setDriverTrips([]);
        setAuditLogs([]);
      } finally {
        setLoadingDocs(false);
        setLoadingTrips(false);
        setLoadingAudit(false);
      }
    };

    fetchDrawerData();
  }, [isOpen, driver?.id]);

  if (!isOpen || !driver) return null;

  // Licence calculations
  const calculateLicence = () => {
    if (!driver.licence_expiry_date) {
      return { status: 'MISSING', label: 'Missing Expiry Date', color: 'red', daysLeft: -999 };
    }
    const today = new Date();
    const expiry = new Date(driver.licence_expiry_date);
    const diffTime = expiry.getTime() - today.getTime();
    const daysLeft = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

    if (daysLeft < 0) {
      return { status: 'EXPIRED', label: 'Expired', color: 'red', daysLeft };
    }
    if (daysLeft <= 30) {
      return { status: 'EXPIRING_SOON', label: `Expiring Soon (${daysLeft}d left)`, color: 'amber', daysLeft };
    }
    return { status: 'VALID', label: 'Valid', color: 'green', daysLeft };
  };

  const licenceInfo = calculateLicence();

  // Age calculations
  const calculateAge = (dobString?: string) => {
    if (!dobString) return { age: null, text: 'Not Specified', eligible: false };
    try {
      const birth = new Date(dobString);
      if (isNaN(birth.getTime())) return { age: null, text: 'Invalid Date', eligible: false };
      const today = new Date();
      let age = today.getFullYear() - birth.getFullYear();
      const m = today.getMonth() - birth.getMonth();
      if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) {
        age--;
      }
      return {
        age,
        text: `${age} years old`,
        eligible: age >= 18,
      };
    } catch {
      return { age: null, text: 'Not Specified', eligible: false };
    }
  };

  const ageInfo = calculateAge(driver.date_of_birth || driver.dob);

  // Document status summary
  const dlDocs = documents.filter((d) => d.document_type === 'LICENCE');
  const aadhaarDocs = documents.filter((d) => d.document_type === 'AADHAAR');
  const dlFront = dlDocs.find((d) => d.doc_side === 'FRONT') || dlDocs[0];
  const dlBack = dlDocs.find((d) => d.doc_side === 'BACK') || dlDocs[1];
  const aadhaarFront = aadhaarDocs.find((d) => d.doc_side === 'FRONT') || aadhaarDocs[0];
  const aadhaarBack = aadhaarDocs.find((d) => d.doc_side === 'BACK') || aadhaarDocs[1];

  const totalMandatoryDocs = 4; // DL Front, DL Back, Aadhaar Front, Aadhaar Back
  const uploadedCount = [dlFront, dlBack, aadhaarFront, aadhaarBack].filter(Boolean).length;
  const verifiedCount = [dlFront, dlBack, aadhaarFront, aadhaarBack].filter(
    (d) => d && (d.verification_status === 'APPROVED' || d.verification_status === 'VERIFIED')
  ).length;

  const handleUpdateDocumentStatus = async (
    docId: string,
    newStatus: 'APPROVED' | 'REJECTED' | 'CORRECTION_REQUIRED',
    reason?: string
  ) => {
    setProcessingDocId(docId);
    try {
      const { error } = await supabase
        .from('documents')
        .update({
          verification_status: newStatus,
          rejection_reason: reason || null,
          verified_at: new Date().toISOString(),
          verified_by: 'Admin Desk',
        })
        .eq('id', docId);

      if (error) throw error;

      setDocuments((prev) =>
        prev.map((d) =>
          d.id === docId
            ? {
                ...d,
                verification_status: newStatus,
                rejection_reason: reason || null,
                verified_at: new Date().toISOString(),
              }
            : d
        )
      );
      onRefreshData();
    } catch (err: any) {
      alert(`Failed to update document status: ${err.message}`);
    } finally {
      setProcessingDocId(null);
    }
  };

  const handleApproveClick = async () => {
    setActionError(null);
    if (licenceInfo.status === 'EXPIRED') {
      setActionError('Cannot approve driver: Driving Licence has expired.');
      return;
    }
    if (!driver.primary_vendor_id) {
      setActionError('Cannot approve driver: Connected Vendor must be assigned before approval.');
      return;
    }

    setIsApproving(true);
    try {
      await onApproveDriver(driver);
      setShowApproveConfirm(false);
      setActionSuccess('Driver approved and activated successfully.');
    } catch (err: any) {
      setActionError(err.message || 'Failed to approve driver');
    } finally {
      setIsApproving(false);
    }
  };

  const handleRejectClick = async () => {
    if (!rejectionReason.trim()) {
      setActionError('Please provide a specific rejection reason.');
      return;
    }
    setIsRejecting(true);
    try {
      await onRejectDriver(driver, rejectionReason.trim());
      setShowRejectInput(false);
      setActionSuccess('Driver verification rejected.');
    } catch (err: any) {
      setActionError(err.message || 'Failed to reject driver');
    } finally {
      setIsRejecting(false);
    }
  };

  const isRejected = driver.status === 'REJECTED' || driver.verification_status === 'REJECTED';
  const isApproved = !isRejected && (driver.status === 'APPROVED' || driver.verification_status === 'APPROVED');
  const isPending = !isRejected && !isApproved;
  const effectiveStageStatus = isRejected ? 'REJECTED' : isApproved ? 'APPROVED' : (driver.verification_status || driver.status || 'PENDING');

  // Derived Transport Status
  const getTransportStatusBadge = () => {
    if (driver.is_active === false) {
      return { label: 'Inactive', bg: '#F1F5F9', color: '#64748B', border: '#CBD5E1' };
    }
    if (activeTrip) {
      if (['DISPATCHED', 'IN_TRANSIT', 'AT_LOADING'].includes(activeTrip.trip_status)) {
        return { label: 'On Trip', bg: '#EFF6FF', color: '#2563EB', border: '#BFDBFE' };
      }
      if (activeTrip.trip_status === 'LORRY_ASSIGNED') {
        return { label: 'Assigned to Trip', bg: '#F5F3FF', color: '#7C3AED', border: '#DDD6FE' };
      }
    }
    if (driver.rejection_reason?.startsWith('STATUS:')) {
      const custom = driver.rejection_reason.replace('STATUS:', '');
      if (custom === 'NOT_TAKING_TRANSPORT') {
        return { label: 'Not Taking Transport', bg: '#FFF7ED', color: '#C2410C', border: '#FFEDD5' };
      }
      if (custom === 'TEMP_UNAVAILABLE') {
        return { label: 'Temporarily Unavailable', bg: '#FEF3C7', color: '#B45309', border: '#FDE68A' };
      }
    }
    return { label: 'Available for Transport', bg: '#ECFDF5', color: '#16A34A', border: '#A7F3D0' };
  };

  const transportBadge = getTransportStatusBadge();
  const driverDisplayId = formatDisplayId('DR', driver.driver_code || driver.id, driver.created_at);

  return (
    <>
      <div className="vfv-backdrop" onClick={onClose}>
        <div className="vfv-drawer" onClick={(e) => e.stopPropagation()}>
          {/* Header */}
          <div className="vfv-header" style={{ padding: '18px 24px 16px' }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 19, fontWeight: 800, color: '#0F172A', letterSpacing: '-0.01em' }}>
                  Driver Details
                </h2>
                <p style={{ margin: '2px 0 0', fontSize: 12.5, color: '#64748B' }}>
                  Verify driver information, documents and vehicle assignment.
                </p>
              </div>
              <button
                className="vfv-close-btn"
                onClick={onClose}
                aria-label="Close driver drawer"
                id="btn-close-driver-drawer"
                style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', color: '#475569' }}
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14, marginTop: 14, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, flex: 1 }}>
                {driver.profile_photo_url ? (
                  <img
                    src={driver.profile_photo_url}
                    alt={driver.full_name}
                    style={{ width: 52, height: 52, borderRadius: '50%', objectFit: 'cover', border: '2px solid #FED7AA', flexShrink: 0 }}
                  />
                ) : (
                  <div
                    style={{
                      width: 52,
                      height: 52,
                      borderRadius: '50%',
                      background: '#FFF1E8',
                      border: '2px solid #FED7AA',
                      color: '#F05A22',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontWeight: 800,
                      fontSize: 17,
                      flexShrink: 0,
                    }}
                  >
                    {(driver.full_name || 'DR').split(/\s+/).slice(0, 2).map((p: string) => p[0]?.toUpperCase()).join('')}
                  </div>
                )}

                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 16, fontWeight: 800, color: '#0F172A' }}>{driver.full_name}</span>
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        padding: '2px 9px',
                        borderRadius: 999,
                        background: isApproved ? '#ECFDF5' : isRejected ? '#FEF2F2' : '#FFFBEB',
                        color: isApproved ? '#16A34A' : isRejected ? '#DC2626' : '#B45309',
                        border: `1px solid ${isApproved ? '#A7F3D0' : isRejected ? '#FECACA' : '#FDE68A'}`,
                      }}
                    >
                      • {isApproved ? 'Verified' : isRejected ? 'Rejected' : 'Pending Review'}
                    </span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 2 }}>
                    <span style={{ fontSize: 11.5, color: '#0F172A', background: '#F1F5F9', padding: '1px 7px', borderRadius: 5, fontFamily: 'monospace', fontWeight: 700 }}>
                      {driverDisplayId}
                    </span>
                    <span style={{ fontSize: 12, color: '#475569', fontFamily: 'monospace' }}>
                      DL: {driver.licence_number || driver.license_number || '—'}
                    </span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginTop: 4, fontSize: 12, color: '#64748B' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <Building2 size={12} color="#F05A22" />
                      <span>{vendorName}</span>
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <Phone size={12} color="#0F172A" />
                      <span>{driver.mobile || driver.phone || '—'}</span>
                    </span>
                  </div>
                </div>
              </div>

              {/* Header Quick Actions */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flexShrink: 0 }}>
                <button
                  type="button"
                  className="vfv-edit-btn"
                  onClick={() => onEditDriver(driver)}
                  title="Edit driver profile"
                  id="btn-drawer-edit-driver"
                  style={{ justifyContent: 'center', background: '#FFFFFF', border: '1px solid #E2E8F0', color: '#0F172A', padding: '6px 12px', borderRadius: 8 }}
                >
                  <Edit2 size={13} color="#F05A22" />
                  <span>Edit</span>
                </button>
                <button
                  type="button"
                  className="vfv-edit-btn"
                  onClick={() => onAssignVehicle(driver)}
                  title="Assign or change vehicle"
                  id="btn-drawer-assign-veh"
                  style={{ justifyContent: 'center', background: '#FFF7ED', border: '1px solid #FED7AA', color: '#C2410C', padding: '6px 12px', borderRadius: 8 }}
                >
                  <Truck size={13} color="#F05A22" />
                  <span>Assign Vehicle</span>
                </button>
              </div>
            </div>
          </div>

          {/* Tab Navigation */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              background: '#FFFFFF',
              borderBottom: '1px solid #E2E8F0',
              padding: '0 24px',
              gap: 18,
              flexShrink: 0,
              overflowX: 'auto',
              whiteSpace: 'nowrap',
            }}
          >
            {[
              { key: 'overview', label: 'Overview', icon: User },
              { key: 'documents', label: `Documents (${uploadedCount || documents.length})`, icon: FileText },
              { key: 'fleet', label: 'Vehicle Assignment', icon: Truck },
              { key: 'trips', label: 'Trip History', icon: Zap },
              { key: 'audit', label: 'Audit Trail', icon: Clock },
            ].map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key as any)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '12px 2px',
                    fontSize: 13,
                    fontWeight: isActive ? 700 : 500,
                    color: isActive ? '#F05A22' : '#64748B',
                    borderBottom: isActive ? '2px solid #F05A22' : '2px solid transparent',
                    background: 'none',
                    borderTop: 'none',
                    borderLeft: 'none',
                    borderRight: 'none',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease',
                  }}
                >
                  <Icon size={14} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Scrollable Body */}
          <div className="vfv-body">
            {actionSuccess && (
              <div
                style={{
                  background: '#ECFDF5',
                  border: '1px solid #A7F3D0',
                  borderRadius: 8,
                  padding: '10px 14px',
                  color: '#065F46',
                  fontSize: 13,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <CheckCircle2 size={16} />
                <span>{actionSuccess}</span>
              </div>
            )}

            {actionError && (
              <div
                style={{
                  background: '#FEF2F2',
                  border: '1px solid #FCA5A5',
                  borderRadius: 8,
                  padding: '10px 14px',
                  color: '#991B1B',
                  fontSize: 13,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <AlertCircle size={16} />
                <span>{actionError}</span>
              </div>
            )}

            {/* 4 Status Cards */}
            <div className="vfv-status-grid">
              {/* Card 1: Account Status */}
              <div className="vfv-status-card">
                <div
                  className={`vfv-status-icon-circle ${
                    isApproved ? 'green' : isPending ? 'amber' : 'red'
                  }`}
                >
                  {isApproved ? <CheckCircle2 size={16} /> : isPending ? <Clock size={16} /> : <XCircle size={16} />}
                </div>
                <div className="vfv-status-info">
                  <div className="vfv-status-label">Verification</div>
                  <div className="vfv-status-val">
                    {isApproved ? 'Approved' : isPending ? 'Pending Review' : 'Rejected'}
                  </div>
                </div>
              </div>

              {/* Card 2: Licence Status */}
              <div className="vfv-status-card">
                <div
                  className={`vfv-status-icon-circle ${
                    licenceInfo.status === 'VALID' ? 'green' : licenceInfo.status === 'EXPIRING_SOON' ? 'amber' : 'red'
                  }`}
                >
                  <CreditCard size={16} />
                </div>
                <div className="vfv-status-info">
                  <div className="vfv-status-label">Licence Validity</div>
                  <div className="vfv-status-val">{licenceInfo.label}</div>
                </div>
              </div>

              {/* Card 3: Assigned Vehicle */}
              <div className="vfv-status-card">
                <div className={`vfv-status-icon-circle ${assignedVehicle ? 'blue' : 'gray'}`}>
                  <Truck size={16} />
                </div>
                <div className="vfv-status-info">
                  <div className="vfv-status-label">Assigned Lorry</div>
                  <div className="vfv-status-val" style={{ fontFamily: 'monospace' }}>
                    {assignedVehicle?.registration_number || 'Not Assigned'}
                  </div>
                </div>
              </div>

              {/* Card 4: Transport Status */}
              <div className="vfv-status-card">
                <div className="vfv-status-icon-circle green">
                  <Activity size={16} />
                </div>
                <div className="vfv-status-info">
                  <div className="vfv-status-label">Availability</div>
                  <div className="vfv-status-val">{transportBadge.label}</div>
                </div>
              </div>
            </div>

            {/* Tab 1: Overview & Details */}
            {activeTab === 'overview' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {/* 5-Stage Onboarding & Approval Progress */}
                <RegistrationStageTracker
                  entityType="DRIVER"
                  status={effectiveStageStatus}
                  hasFullDetails={Boolean(driver.full_name && (driver.mobile || driver.phone) && (driver.licence_number || driver.license_number))}
                  docsSubmitted={uploadedCount > 0 || Boolean(driver.licence_number || driver.license_number)}
                  docsVerified={totalMandatoryDocs > 0 && verifiedCount >= totalMandatoryDocs}
                  onStepClick={(tab) => setActiveTab(tab)}
                />

                {/* Personal & Contact Details */}
                <div className="vfv-card">
                  <div className="vfv-card-header">
                    <div className="vfv-card-title">Personal & Identity Information</div>
                  </div>
                  <div className="vfv-info-grid">
                    <div className="vfv-info-row">
                      <div className="vfv-info-label">Full Legal Name</div>
                      <div className="vfv-info-value font-semibold">{driver.full_name}</div>
                    </div>
                    <div className="vfv-info-row">
                      <div className="vfv-info-label">Mobile Number</div>
                      <div className="vfv-info-value font-mono">{driver.mobile || driver.phone || '—'}</div>
                    </div>
                    <div className="vfv-info-row">
                      <div className="vfv-info-label">Date of Birth & Age</div>
                      <div className="vfv-info-value">
                        {driver.date_of_birth || driver.dob
                          ? `${new Date(driver.date_of_birth || driver.dob).toLocaleDateString('en-IN')} (${ageInfo.text})`
                          : '—'}
                      </div>
                    </div>
                    <div className="vfv-info-row">
                      <div className="vfv-info-label">Driving Licence (DL)</div>
                      <div className="vfv-info-value font-mono font-bold text-slate-800">
                        {driver.licence_number || '—'}
                      </div>
                    </div>
                    <div className="vfv-info-row">
                      <div className="vfv-info-label">DL Expiry Date</div>
                      <div
                        className="vfv-info-value font-mono font-semibold"
                        style={{
                          color:
                            licenceInfo.color === 'green'
                              ? '#16A34A'
                              : licenceInfo.color === 'amber'
                              ? '#D97706'
                              : '#DC2626',
                        }}
                      >
                        {driver.licence_expiry_date
                          ? `${new Date(driver.licence_expiry_date).toLocaleDateString('en-IN')} (${licenceInfo.label})`
                          : 'Not Specified'}
                      </div>
                    </div>
                    <div className="vfv-info-row">
                      <div className="vfv-info-label">Registration Date</div>
                      <div className="vfv-info-value">
                        {driver.created_at ? new Date(driver.created_at).toLocaleDateString('en-IN') : '—'}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Address & Emergency Contact */}
                <div className="vfv-card">
                  <div className="vfv-card-header">
                    <div className="vfv-card-title">Residential & Emergency Contact</div>
                  </div>
                  <div className="vfv-info-grid">
                    <div className="vfv-info-row" style={{ gridColumn: '1 / -1' }}>
                      <div className="vfv-info-label">Residential Address</div>
                      <div className="vfv-info-value">
                        {driver.address || 'Address not registered on file'}
                      </div>
                    </div>
                    <div className="vfv-info-row">
                      <div className="vfv-info-label">City</div>
                      <div className="vfv-info-value">{driver.city || '—'}</div>
                    </div>
                    <div className="vfv-info-row">
                      <div className="vfv-info-label">State</div>
                      <div className="vfv-info-value">{driver.state || '—'}</div>
                    </div>
                    <div className="vfv-info-row">
                      <div className="vfv-info-label">PIN Code</div>
                      <div className="vfv-info-value font-mono">{driver.pincode || '—'}</div>
                    </div>
                    <div className="vfv-info-row">
                      <div className="vfv-info-label">Emergency Contact Name</div>
                      <div className="vfv-info-value">{driver.emergency_contact_name || '—'}</div>
                    </div>
                    <div className="vfv-info-row">
                      <div className="vfv-info-label">Emergency Contact Number</div>
                      <div className="vfv-info-value font-mono">{driver.emergency_contact_phone || '—'}</div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Tab 2: Documents & KYC */}
            {activeTab === 'documents' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                  <div>
                    <h4 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#0F172A' }}>
                      Uploaded Driver & Compliance Documents
                    </h4>
                    <p style={{ margin: '2px 0 0', fontSize: 12, color: '#64748B' }}>
                      Inspect database uploads, download copies, and approve, reject, or request re-upload.
                    </p>
                  </div>
                  <span
                    style={{
                      fontSize: 12,
                      fontWeight: 700,
                      padding: '3px 10px',
                      borderRadius: 12,
                      background: documents.length > 0 && documents.every((d) => d.verification_status === 'APPROVED' || d.verification_status === 'VERIFIED') ? '#ECFDF5' : '#FFFBEB',
                      color: documents.length > 0 && documents.every((d) => d.verification_status === 'APPROVED' || d.verification_status === 'VERIFIED') ? '#16A34A' : '#D97706',
                      border: '1px solid #E2E8F0',
                    }}
                  >
                    {documents.filter((d) => d.verification_status === 'APPROVED' || d.verification_status === 'VERIFIED').length}/{documents.length} Verified
                  </span>
                </div>

                {loadingDocs ? (
                  <div style={{ padding: 30, textAlign: 'center', color: '#64748B' }}>
                    <RefreshCw size={20} className="animate-spin" style={{ margin: '0 auto 8px' }} />
                    <p style={{ margin: 0, fontSize: 13 }}>Loading uploaded documents...</p>
                  </div>
                ) : documents.length === 0 ? (
                  <div className="vfv-card" style={{ padding: 28, textAlign: 'center' }}>
                    <FileText size={28} color="#94A3B8" style={{ margin: '0 auto 8px' }} />
                    <div style={{ fontSize: 14, fontWeight: 700, color: '#0F172A' }}>No Uploaded Documents Found</div>
                    <p style={{ margin: '4px 0 0', fontSize: 12.5, color: '#64748B' }}>
                      Only documents uploaded to the database for this driver are displayed here.
                    </p>
                  </div>
                ) : (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 }}>
                    {documents.map((doc) => {
                      const docStatus = String(doc.verification_status || 'PENDING').toUpperCase();
                      const isDocApproved = docStatus === 'APPROVED' || docStatus === 'VERIFIED';
                      const isDocRejected = docStatus === 'REJECTED';
                      const isDocCorrection = docStatus === 'CORRECTION_REQUIRED';
                      const docLabel =
                        doc.document_type === 'LICENCE'
                          ? `Driving Licence${doc.doc_side ? ` (${doc.doc_side})` : ''}`
                          : doc.document_type === 'AADHAAR'
                            ? `Aadhaar / ID Proof${doc.doc_side ? ` (${doc.doc_side})` : ''}`
                            : String(doc.document_type || 'Compliance Document').replace(/_/g, ' ');
                      const docNumber =
                        doc.document_number ||
                        (doc.document_type === 'LICENCE' ? driver.licence_number || driver.license_number : null);
                      const docExpiry =
                        doc.expiry_date || (doc.document_type === 'LICENCE' ? driver.licence_expiry_date : null);
                      const docUrl = doc.file_url || doc.storage_path || '';

                      return (
                        <div
                          key={doc.id}
                          style={{
                            background: '#FFFFFF',
                            border: '1px solid #E2E8F0',
                            borderRadius: 10,
                            padding: 14,
                            display: 'flex',
                            flexDirection: 'column',
                            justifyContent: 'space-between',
                            gap: 10,
                          }}
                        >
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 6 }}>
                              <span style={{ fontSize: 13.5, fontWeight: 700, color: '#0F172A' }}>{docLabel}</span>
                              <span
                                style={{
                                  fontSize: 11,
                                  fontWeight: 700,
                                  padding: '2px 8px',
                                  borderRadius: 999,
                                  background: isDocApproved ? '#ECFDF5' : isDocRejected ? '#FEF2F2' : '#FEF3C7',
                                  color: isDocApproved ? '#16A34A' : isDocRejected ? '#DC2626' : '#B45309',
                                }}
                              >
                                {isDocApproved ? 'Verified' : isDocRejected ? 'Rejected' : isDocCorrection ? 'Re-upload Req.' : 'Pending'}
                              </span>
                            </div>

                            <div style={{ fontSize: 12, color: '#334155', fontWeight: 500, wordBreak: 'break-word', marginBottom: 6 }}>
                              {doc.file_name || 'Uploaded Document'}
                            </div>

                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, fontSize: 11.5, color: '#64748B' }}>
                              <div>
                                <span style={{ display: 'block', fontSize: 10.5, textTransform: 'uppercase', color: '#94A3B8', fontWeight: 700 }}>Doc Number</span>
                                <span style={{ fontFamily: 'monospace', color: '#0F172A', fontWeight: 600 }}>{docNumber || '—'}</span>
                              </div>
                              <div>
                                <span style={{ display: 'block', fontSize: 10.5, textTransform: 'uppercase', color: '#94A3B8', fontWeight: 700 }}>Uploaded</span>
                                <span>{doc.created_at ? new Date(doc.created_at).toLocaleDateString('en-IN') : '—'}</span>
                              </div>
                              {docExpiry && (
                                <div style={{ gridColumn: 'span 2' }}>
                                  <span style={{ display: 'block', fontSize: 10.5, textTransform: 'uppercase', color: '#94A3B8', fontWeight: 700 }}>Expiry Date</span>
                                  <span style={{ fontFamily: 'monospace', color: '#0F172A' }}>
                                    {new Date(docExpiry).toLocaleDateString('en-IN')}
                                  </span>
                                </div>
                              )}
                            </div>

                            {doc.rejection_reason && (
                              <div style={{ marginTop: 6, fontSize: 11.5, color: '#B91C1C', background: '#FEF2F2', padding: '4px 8px', borderRadius: 6 }}>
                                Note: {doc.rejection_reason}
                              </div>
                            )}
                          </div>

                          {docActionTarget?.docId === doc.id ? (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                              <input
                                type="text"
                                placeholder={docActionTarget.mode === 'CORRECTION_REQUIRED' ? 'Reason for re-upload...' : 'Reason for rejection...'}
                                value={docActionReason}
                                onChange={(e) => setDocActionReason(e.target.value)}
                                style={{ padding: '6px 10px', borderRadius: 6, border: '1px solid #CBD5E1', fontSize: 12 }}
                              />
                              <div style={{ display: 'flex', gap: 6 }}>
                                <button
                                  type="button"
                                  disabled={processingDocId === doc.id}
                                  onClick={async () => {
                                    if (!docActionReason.trim()) return;
                                    await handleUpdateDocumentStatus(doc.id, docActionTarget.mode, docActionReason.trim());
                                    setDocActionTarget(null);
                                    setDocActionReason('');
                                  }}
                                  style={{ flex: 1, padding: '6px 10px', borderRadius: 6, border: 'none', background: '#DC2626', color: '#FFF', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  onClick={() => { setDocActionTarget(null); setDocActionReason(''); }}
                                  style={{ padding: '6px 10px', borderRadius: 6, border: '1px solid #CBD5E1', background: '#FFF', fontSize: 12, cursor: 'pointer' }}
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewDoc({
                                    documentTitle: docLabel,
                                    fileName: doc.file_name || docLabel,
                                    fileUrlOrPath: docUrl,
                                    verificationStatus: doc.verification_status,
                                    rejectionReason: doc.rejection_reason,
                                    uploadedAt: doc.created_at,
                                    fileSize: doc.file_size,
                                    mimeType: doc.mime_type,
                                    onVerify: () => handleUpdateDocumentStatus(doc.id, 'APPROVED'),
                                    onReject: () => handleUpdateDocumentStatus(doc.id, 'REJECTED', 'Admin rejection'),
                                  })
                                }
                                style={{
                                  flex: 1,
                                  minWidth: 80,
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  gap: 4,
                                  padding: '6px 10px',
                                  borderRadius: 6,
                                  border: '1px solid #CBD5E1',
                                  background: '#F8FAFC',
                                  fontSize: 12,
                                  fontWeight: 600,
                                  color: '#334155',
                                  cursor: 'pointer',
                                }}
                              >
                                <Eye size={13} />
                                <span>Preview</span>
                              </button>

                              {docUrl && (
                                <a
                                  href={docUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  download={doc.file_name || true}
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    padding: '6px 9px',
                                    borderRadius: 6,
                                    border: '1px solid #CBD5E1',
                                    background: '#FFFFFF',
                                    color: '#334155',
                                    fontSize: 12,
                                    fontWeight: 600,
                                    textDecoration: 'none',
                                  }}
                                  title="Download document"
                                >
                                  <ExternalLink size={13} />
                                </a>
                              )}

                              {!isDocApproved && (
                                <button
                                  type="button"
                                  disabled={processingDocId === doc.id}
                                  onClick={() => handleUpdateDocumentStatus(doc.id, 'APPROVED')}
                                  style={{
                                    padding: '6px 10px',
                                    borderRadius: 6,
                                    border: 'none',
                                    background: '#16A34A',
                                    fontSize: 12,
                                    fontWeight: 700,
                                    color: '#FFFFFF',
                                    cursor: 'pointer',
                                  }}
                                  title="Approve document"
                                >
                                  <Check size={13} />
                                </button>
                              )}

                              {!isDocRejected && (
                                <button
                                  type="button"
                                  disabled={processingDocId === doc.id}
                                  onClick={() => { setDocActionTarget({ docId: doc.id, mode: 'REJECTED' }); setDocActionReason(''); }}
                                  style={{
                                    padding: '6px 10px',
                                    borderRadius: 6,
                                    border: 'none',
                                    background: '#EF4444',
                                    fontSize: 12,
                                    fontWeight: 700,
                                    color: '#FFFFFF',
                                    cursor: 'pointer',
                                  }}
                                  title="Reject document"
                                >
                                  <X size={13} />
                                </button>
                              )}

                              <button
                                type="button"
                                disabled={processingDocId === doc.id}
                                onClick={() => { setDocActionTarget({ docId: doc.id, mode: 'CORRECTION_REQUIRED' }); setDocActionReason(''); }}
                                style={{
                                  padding: '6px 9px',
                                  borderRadius: 6,
                                  border: '1px solid #FDBA74',
                                  background: '#FFF7ED',
                                  fontSize: 11.5,
                                  fontWeight: 600,
                                  color: '#C2410C',
                                  cursor: 'pointer',
                                }}
                                title="Request Re-upload"
                              >
                                Re-upload
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Tab 3: Vendor & Vehicle */}
            {activeTab === 'fleet' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {/* Vendor Card */}
                <div className="vfv-card">
                  <div className="vfv-card-header">
                    <div className="vfv-card-title">Connected Transporter / Vendor</div>
                    {onNavigateToVendorProfile && driver.primary_vendor_id && (
                      <button
                        type="button"
                        onClick={() => onNavigateToVendorProfile(driver.primary_vendor_id)}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: '#F05A22',
                          fontSize: 12,
                          fontWeight: 700,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 4,
                        }}
                      >
                        <span>View Vendor</span>
                        <ChevronRight size={13} />
                      </button>
                    )}
                  </div>
                  <div className="vfv-info-grid">
                    <div className="vfv-info-row">
                      <div className="vfv-info-label">Transporter Name</div>
                      <div className="vfv-info-value font-semibold text-slate-800">{vendorName}</div>
                    </div>
                    <div className="vfv-info-row">
                      <div className="vfv-info-label">Vendor Code</div>
                      <div className="vfv-info-value font-mono">
                        {vendorDetails?.vendor_code || (driver.primary_vendor_id ? `VD-${driver.primary_vendor_id.slice(0, 6).toUpperCase()}` : '—')}
                      </div>
                    </div>
                    <div className="vfv-info-row">
                      <div className="vfv-info-label">Hub / City</div>
                      <div className="vfv-info-value">{vendorDetails?.city || vendorDetails?.address || 'Guwahati Hub'}</div>
                    </div>
                    <div className="vfv-info-row">
                      <div className="vfv-info-label">Vendor Status</div>
                      <div className="vfv-info-value">
                        <span className="status-badge-pastel active">
                          {vendorDetails?.status || 'Active Transporter'}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Assigned Vehicle Card */}
                <div className="vfv-card">
                  <div className="vfv-card-header">
                    <div className="vfv-card-title">Vehicle Assignment</div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      {assignedVehicle && onUnassignVehicle && (
                        <button
                          type="button"
                          disabled={Boolean(activeTrip)}
                          onClick={() => onUnassignVehicle(driver)}
                          style={{
                            padding: '5px 10px',
                            borderRadius: 6,
                            border: '1px solid #FECACA',
                            background: activeTrip ? '#F8FAFC' : '#FEF2F2',
                            color: activeTrip ? '#94A3B8' : '#DC2626',
                            fontSize: 12,
                            fontWeight: 600,
                            cursor: activeTrip ? 'not-allowed' : 'pointer',
                          }}
                          title={activeTrip ? 'Cannot unassign while on active trip' : 'Unassign vehicle'}
                        >
                          Unassign
                        </button>
                      )}
                      <button
                        type="button"
                        className="vfv-edit-btn"
                        onClick={() => onAssignVehicle(driver)}
                      >
                        <Truck size={13} />
                        <span>{assignedVehicle ? 'Change Assignment' : 'Assign Vehicle'}</span>
                      </button>
                    </div>
                  </div>
                  {assignedVehicle ? (
                    <div className="vfv-info-grid">
                      <div className="vfv-info-row">
                        <div className="vfv-info-label">Registration Number</div>
                        <div className="vfv-info-value font-mono font-bold text-slate-900 text-sm">
                          {assignedVehicle.registration_number}
                        </div>
                      </div>
                      <div className="vfv-info-row">
                        <div className="vfv-info-label">Vehicle Type</div>
                        <div className="vfv-info-value">{assignedVehicle.vehicle_type || 'Standard Lorry'}</div>
                      </div>
                      <div className="vfv-info-row">
                        <div className="vfv-info-label">Body Type</div>
                        <div className="vfv-info-value">{assignedVehicle.body_type || 'Open Body'}</div>
                      </div>
                      <div className="vfv-info-row">
                        <div className="vfv-info-label">Rated Capacity</div>
                        <div className="vfv-info-value">
                          {assignedVehicle.rated_capacity_mt ? `${assignedVehicle.rated_capacity_mt} MT` : '—'}
                        </div>
                      </div>
                      <div className="vfv-info-row">
                        <div className="vfv-info-label">Vendor Name</div>
                        <div className="vfv-info-value">{vendorName}</div>
                      </div>
                      <div className="vfv-info-row">
                        <div className="vfv-info-label">Assignment Date</div>
                        <div className="vfv-info-value">
                          {activeTrip?.started_at || driver.updated_at
                            ? new Date(activeTrip?.started_at || driver.updated_at).toLocaleDateString('en-IN')
                            : '—'}
                        </div>
                      </div>
                      <div className="vfv-info-row">
                        <div className="vfv-info-label">Vehicle Availability</div>
                        <div className="vfv-info-value">
                          {activeTrip ? 'Allocated to Trip' : assignedVehicle.status || 'Available'}
                        </div>
                      </div>
                      <div className="vfv-info-row">
                        <div className="vfv-info-label">Assignment Status</div>
                        <div className="vfv-info-value">
                          <span className="status-badge-pastel active">
                            {activeTrip ? 'Active Dispatch' : 'Assigned'}
                          </span>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div style={{ padding: 16, textAlign: 'center', background: '#F8FAFC', borderRadius: 8 }}>
                      <p style={{ margin: '0 0 10px', fontSize: 13, color: '#64748B' }}>
                        No commercial vehicle currently assigned to this driver.
                      </p>
                      <button
                        type="button"
                        onClick={() => onAssignVehicle(driver)}
                        style={{
                          background: '#F05A22',
                          color: '#FFFFFF',
                          border: 'none',
                          borderRadius: 6,
                          padding: '6px 14px',
                          fontSize: 12,
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        + Assign Eligible Lorry
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Tab 4: Trip History */}
            {activeTab === 'trips' && (() => {
              const filteredTrips = driverTrips.filter((t) => {
                if (tripStatusFilter === 'ACTIVE') return !['COMPLETED', 'DELIVERED', 'CANCELLED'].includes(t.trip_status);
                if (tripStatusFilter === 'COMPLETED') return ['COMPLETED', 'DELIVERED'].includes(t.trip_status);
                if (tripStatusFilter === 'CANCELLED') return t.trip_status === 'CANCELLED';
                return true;
              });
              const tripsPerPage = 5;
              const totalTripPages = Math.max(1, Math.ceil(filteredTrips.length / tripsPerPage));
              const pagedTrips = filteredTrips.slice((tripPage - 1) * tripsPerPage, tripPage * tripsPerPage);

              return (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div className="vfv-card">
                    <div className="vfv-card-header">
                      <div className="vfv-card-title">Operational Availability Status</div>
                      <button
                        type="button"
                        className="vfv-edit-btn"
                        onClick={() => onUpdateTransportStatus(driver)}
                      >
                        <SlidersHorizontal size={13} />
                        <span>Update Status</span>
                      </button>
                    </div>
                    <div className="vfv-info-grid">
                      <div className="vfv-info-row">
                        <div className="vfv-info-label">Current Availability</div>
                        <div className="vfv-info-value">
                          <span
                            style={{
                              padding: '3px 10px',
                              borderRadius: 12,
                              fontSize: 12,
                              fontWeight: 700,
                              background: transportBadge.bg,
                              color: transportBadge.color,
                              border: `1px solid ${transportBadge.border}`,
                            }}
                          >
                            {transportBadge.label}
                          </span>
                        </div>
                      </div>
                      <div className="vfv-info-row">
                        <div className="vfv-info-label">Account Active</div>
                        <div className="vfv-info-value font-semibold">
                          {driver.is_active !== false ? 'Yes (Enabled for dispatch)' : 'No (Suspended)'}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Trip History Table */}
                  <div className="vfv-card">
                    <div className="vfv-card-header" style={{ flexWrap: 'wrap', gap: 8 }}>
                      <div className="vfv-card-title">Trip History ({filteredTrips.length})</div>
                      <select
                        value={tripStatusFilter}
                        onChange={(e) => { setTripStatusFilter(e.target.value as any); setTripPage(1); }}
                        style={{ padding: '4px 10px', borderRadius: 6, border: '1px solid #CBD5E1', fontSize: 12, color: '#334155' }}
                      >
                        <option value="ALL">All Trips</option>
                        <option value="ACTIVE">Active Trips</option>
                        <option value="COMPLETED">Completed</option>
                        <option value="CANCELLED">Cancelled</option>
                      </select>
                    </div>

                  {loadingTrips ? (
                    <div style={{ padding: 24, textAlign: 'center', color: '#64748B', fontSize: 13 }}>Loading trip history...</div>
                  ) : pagedTrips.length === 0 ? (
                    <div style={{ padding: 20, margin: '14px 18px', textAlign: 'center', background: '#F8FAFC', borderRadius: 8 }}>
                      <p style={{ margin: 0, fontSize: 13, color: '#64748B' }}>
                        No trips found for the selected filter.
                      </p>
                    </div>
                  ) : (
                    <div className="vfv-card-body">
                        <div style={{ overflowX: 'auto' }}>
                          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                            <thead>
                              <tr style={{ background: '#F8FAFC', borderBottom: '1px solid #E2E8F0', textAlign: 'left', color: '#64748B' }}>
                                <th style={{ padding: '8px 10px' }}>Booking ID</th>
                                <th style={{ padding: '8px 10px' }}>Client</th>
                                <th style={{ padding: '8px 10px' }}>Route</th>
                                <th style={{ padding: '8px 10px' }}>Vehicle</th>
                                <th style={{ padding: '8px 10px' }}>Trip Date</th>
                                <th style={{ padding: '8px 10px' }}>Status</th>
                                <th style={{ padding: '8px 10px' }}>Completed</th>
                              </tr>
                            </thead>
                            <tbody>
                              {pagedTrips.map((t) => {
                                const bookingObj = Array.isArray(t.booking) ? t.booking[0] : t.booking;
                                const reqObj = Array.isArray(bookingObj?.requirement) ? bookingObj.requirement[0] : bookingObj?.requirement;
                                const clientObj = Array.isArray(reqObj?.client) ? reqObj.client[0] : reqObj?.client;
                                const vehObj = Array.isArray(t.vehicle) ? t.vehicle[0] : t.vehicle;
                                return (
                                  <tr key={t.id} style={{ borderBottom: '1px solid #F1F5F9' }}>
                                    <td style={{ padding: '8px 10px', fontFamily: 'monospace', fontWeight: 600 }}>
                                      {bookingObj?.booking_code || (t.booking_id ? `#${String(t.booking_id).slice(0, 8).toUpperCase()}` : '—')}
                                    </td>
                                    <td style={{ padding: '8px 10px' }}>{clientObj?.company_name || 'Client Enterprise'}</td>
                                    <td style={{ padding: '8px 10px' }}>
                                      {reqObj?.pickup_address?.split(',')[0] || 'Origin'} → {reqObj?.destination_address?.split(',')[0] || 'Destination'}
                                    </td>
                                    <td style={{ padding: '8px 10px', fontFamily: 'monospace' }}>
                                      {vehObj?.registration_number || assignedVehicle?.registration_number || '—'}
                                    </td>
                                    <td style={{ padding: '8px 10px' }}>
                                      {t.started_at || t.created_at ? new Date(t.started_at || t.created_at).toLocaleDateString('en-IN') : '—'}
                                    </td>
                                    <td style={{ padding: '8px 10px' }}>
                                      <span className="status-badge-pastel active">{t.trip_status}</span>
                                    </td>
                                    <td style={{ padding: '8px 10px' }}>
                                      {t.completed_at ? new Date(t.completed_at).toLocaleDateString('en-IN') : '—'}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                        {totalTripPages > 1 && (
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10, fontSize: 12, color: '#64748B' }}>
                            <span>Page {tripPage} of {totalTripPages}</span>
                            <div style={{ display: 'flex', gap: 6 }}>
                              <button type="button" disabled={tripPage <= 1} onClick={() => setTripPage((p) => p - 1)} style={{ padding: '4px 10px', borderRadius: 6, border: '1px solid #CBD5E1', background: '#FFF', cursor: 'pointer' }}>Prev</button>
                              <button type="button" disabled={tripPage >= totalTripPages} onClick={() => setTripPage((p) => p + 1)} style={{ padding: '4px 10px', borderRadius: 6, border: '1px solid #CBD5E1', background: '#FFF', cursor: 'pointer' }}>Next</button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* Tab 5: Audit Trail */}
            {activeTab === 'audit' && (
              <div className="vfv-card">
                <div className="vfv-card-header">
                  <div className="vfv-card-title">Verification Audit Trail & Activity Timeline</div>
                </div>
                {loadingAudit ? (
                  <div style={{ padding: 24, textAlign: 'center', color: '#64748B', fontSize: 13 }}>Loading audit history...</div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: '12px 16px' }}>
                    {auditLogs.map((log) => (
                      <div key={log.id} style={{ display: 'flex', gap: 12 }}>
                        <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#F05A22', marginTop: 6, flexShrink: 0 }} />
                        <div>
                          <div style={{ fontSize: 13, fontWeight: 700, color: '#0F172A' }}>
                            {String(log.event_type || 'ACTIVITY').replace(/_/g, ' ')}
                          </div>
                          <div style={{ fontSize: 11.5, color: '#64748B' }}>
                            {log.created_at ? new Date(log.created_at).toLocaleString('en-IN') : '—'} • {log.user_type || 'SYSTEM'}
                          </div>
                        </div>
                      </div>
                    ))}

                    <div style={{ display: 'flex', gap: 12 }}>
                      <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#F05A22', marginTop: 6, flexShrink: 0 }} />
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 700, color: '#0F172A' }}>Driver Record Registered</div>
                        <div style={{ fontSize: 11.5, color: '#64748B' }}>
                          Created on {driver.created_at ? new Date(driver.created_at).toLocaleString('en-IN') : '—'}
                        </div>
                      </div>
                    </div>

                    {driver.verified_at && (
                      <div style={{ display: 'flex', gap: 12 }}>
                        <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#10B981', marginTop: 6, flexShrink: 0 }} />
                        <div>
                          <div style={{ fontSize: 13, fontWeight: 700, color: '#0F172A' }}>Driver Approval Decision</div>
                          <div style={{ fontSize: 11.5, color: '#64748B' }}>
                            Verified by {driver.verified_by || 'Admin Desk'} on {new Date(driver.verified_at).toLocaleString('en-IN')}
                          </div>
                        </div>
                      </div>
                    )}

                    {driver.rejection_reason && !driver.rejection_reason.startsWith('STATUS:') && (
                      <div style={{ display: 'flex', gap: 12 }}>
                        <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#EF4444', marginTop: 6, flexShrink: 0 }} />
                        <div>
                          <div style={{ fontSize: 13, fontWeight: 700, color: '#EF4444' }}>Rejection Recorded</div>
                          <div style={{ fontSize: 12, color: '#991B1B', marginTop: 2 }}>
                            Reason: {driver.rejection_reason}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Sticky Footer Actions */}
          <div
            style={{
              padding: '16px 24px',
              background: '#FFFFFF',
              borderTop: '1px solid #E2E8F0',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              flexShrink: 0,
            }}
          >
            {showApproveConfirm ? (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, width: '100%', flexWrap: 'wrap' }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: '#0F172A' }}>
                  Confirm approving <strong>{driver.full_name}</strong> for dispatch?
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <button
                    type="button"
                    disabled={isApproving}
                    onClick={() => setShowApproveConfirm(false)}
                    style={{ height: 38, padding: '0 14px', borderRadius: 8, border: '1px solid #CBD5E1', background: '#FFFFFF', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isApproving}
                    onClick={handleApproveClick}
                    style={{ height: 38, padding: '0 18px', borderRadius: 8, border: 'none', background: '#16A34A', color: '#FFFFFF', fontSize: 13, fontWeight: 700, cursor: isApproving ? 'not-allowed' : 'pointer', opacity: isApproving ? 0.7 : 1 }}
                  >
                    {isApproving ? 'Approving...' : 'Confirm Approval'}
                  </button>
                </div>
              </div>
            ) : showRejectInput ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%' }}>
                <input
                  type="text"
                  placeholder="Enter rejection reason..."
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                  style={{
                    flex: 1,
                    padding: '8px 12px',
                    borderRadius: 6,
                    border: '1px solid #CBD5E1',
                    fontSize: 13,
                  }}
                />
                <button
                  type="button"
                  disabled={isRejecting}
                  onClick={handleRejectClick}
                  style={{
                    padding: '8px 16px',
                    borderRadius: 6,
                    border: 'none',
                    background: '#DC2626',
                    color: '#fff',
                    fontSize: 13,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {isRejecting ? 'Rejecting...' : 'Confirm Rejection'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowRejectInput(false)}
                  style={{
                    padding: '8px 14px',
                    borderRadius: 6,
                    border: '1px solid #CBD5E1',
                    background: '#fff',
                    fontSize: 13,
                    cursor: 'pointer',
                  }}
                >
                  Cancel
                </button>
              </div>
            ) : (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <button
                    type="button"
                    onClick={() => setShowRejectInput(true)}
                    style={{
                      padding: '8px 16px',
                      borderRadius: 8,
                      border: '1px solid #FECACA',
                      background: '#FEF2F2',
                      color: '#DC2626',
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                    id="btn-drawer-reject-driver"
                  >
                    <XCircle size={15} />
                    <span>Reject Driver</span>
                  </button>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <button
                    type="button"
                    onClick={onClose}
                    style={{
                      padding: '8px 16px',
                      borderRadius: 8,
                      border: '1px solid #CBD5E1',
                      background: '#FFFFFF',
                      color: '#475569',
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Close
                  </button>

                  {!isApproved && (
                    <button
                      type="button"
                      disabled={isApproving || isRejecting}
                      onClick={() => setShowApproveConfirm(true)}
                      style={{
                        height: 38,
                        padding: '0 20px',
                        borderRadius: 8,
                        border: 'none',
                        background: '#16A34A',
                        color: '#FFFFFF',
                        fontSize: 13,
                        fontWeight: 700,
                        cursor: isApproving ? 'not-allowed' : 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        opacity: isApproving ? 0.7 : 1,
                      }}
                      id="btn-drawer-approve-driver"
                    >
                      <CheckCircle2 size={16} />
                      <span>{isApproving ? 'Approving...' : 'Approve Driver'}</span>
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Document Full Preview Modal */}
      {previewDoc && (
        <DocumentPreviewModal
          isOpen={Boolean(previewDoc)}
          onClose={() => setPreviewDoc(null)}
          documentTitle={previewDoc.documentTitle}
          fileName={previewDoc.fileName}
          fileUrlOrPath={previewDoc.fileUrlOrPath}
          verificationStatus={previewDoc.verificationStatus}
          rejectionReason={previewDoc.rejectionReason}
          uploadedAt={previewDoc.uploadedAt}
          fileSize={previewDoc.fileSize}
          mimeType={previewDoc.mimeType}
          onVerify={previewDoc.onVerify}
          onReject={previewDoc.onReject}
        />
      )}
    </>
  );
};
