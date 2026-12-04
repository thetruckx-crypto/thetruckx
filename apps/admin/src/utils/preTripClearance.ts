import { supabase, ensureAdminSession } from './supabase';
import { formatDisplayId } from './idGenerator';

export type ClearanceStatus =
  | 'PENDING_DOC_CLEARANCE'
  | 'PARTIALLY_CLEARED'
  | 'BLOCKED'
  | 'CLEARED_FOR_DISPATCH';

export interface MandatoryDocCategoryResult {
  key:
    | 'VEHICLE_RC'
    | 'VEHICLE_INSURANCE'
    | 'VEHICLE_FITNESS_PERMIT'
    | 'DRIVER_DL'
    | 'EWAY_BILL'
    | 'DIGITAL_LR';
  label: string;
  status: 'APPROVED' | 'PENDING' | 'REJECTED' | 'EXPIRED' | 'MISSING';
  documentId?: string;
  fileUrl?: string;
  expiryDate?: string | null;
  rejectionReason?: string | null;
}

export interface EvaluatedPreTripItem {
  id: string;
  trip_reference: string;
  booking_id: string;
  booking_reference: string;
  booking_status: string;
  trip_status: string;
  vehicle_id: string | null;
  vehicle_registration: string;
  driver_id: string | null;
  driver_name: string;
  status: ClearanceStatus;
  planned_departure_date: string;
  created_at: string;
  updated_at: string;
  pre_trip_gate_completion: number;
  mandatoryDocs: MandatoryDocCategoryResult[];
  blockingReasons: string[];
  needsAction: boolean;
}

const PRE_TRIP_MANDATORY_DEFINITIONS: Array<{
  key: MandatoryDocCategoryResult['key'];
  label: string;
  matchTypes: string[];
}> = [
  {
    key: 'VEHICLE_RC',
    label: 'Vehicle Registration (RC)',
    matchTypes: ['RC', 'VEHICLE_RC', 'RC_FRONT', 'RC_BACK', 'REGISTRATION_CERTIFICATE'],
  },
  {
    key: 'VEHICLE_INSURANCE',
    label: 'Commercial Vehicle Insurance',
    matchTypes: ['INSURANCE', 'VEHICLE_INSURANCE', 'COMMERCIAL_INSURANCE'],
  },
  {
    key: 'VEHICLE_FITNESS_PERMIT',
    label: 'Vehicle Fitness & Permit',
    matchTypes: ['FITNESS', 'PERMIT', 'NATIONAL_PERMIT', 'FITNESS_CERTIFICATE', 'PUC'],
  },
  {
    key: 'DRIVER_DL',
    label: 'Driver Commercial DL',
    matchTypes: ['DL', 'DRIVING_LICENCE', 'DRIVER_DL', 'LICENSE', 'LICENCE'],
  },
];

const LOADING_TRANSIT_DEFINITIONS: Array<{
  key: MandatoryDocCategoryResult['key'];
  label: string;
  matchTypes: string[];
}> = [
  {
    key: 'EWAY_BILL',
    label: 'E-Waybill / Transit Permit',
    matchTypes: ['EWAY_BILL', 'E_WAY_BILL', 'EWAYBILL', 'TRANSIT_PERMIT', 'WAYBILL'],
  },
  {
    key: 'DIGITAL_LR',
    label: 'Digital LR / Cargo Invoice',
    matchTypes: ['DIGITAL_LR', 'LR', 'LORRY_RECEIPT', 'CARGO_INVOICE', 'INVOICE', 'CLIENT_INVOICE'],
  },
];

function formatTripRef(id: string, createdAt: string, tripCode?: string | null): string {
  if (tripCode && tripCode.startsWith('TRUCKX-TR-')) return tripCode;
  if (!id) return formatDisplayId('TR', null, createdAt);
  if (id.startsWith('TRUCKX-TR-')) return id;
  return formatDisplayId('TR', id, createdAt);
}

function formatBookingRef(id: string, bookingCode?: string | null): string {
  if (bookingCode && bookingCode.startsWith('TRUCKX-BK-')) return bookingCode;
  if (!id) return formatDisplayId('BK', null);
  if (id.startsWith('TRUCKX-BK-')) return id;
  return formatDisplayId('BK', id);
}

function isDateExpired(dateStr?: string | null): boolean {
  if (!dateStr) return false;
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return parsed < today;
}

export function evaluateTripClearance(params: {
  trip: any;
  booking?: any;
  vehicle?: any;
  driver?: any;
  documents: any[];
}): EvaluatedPreTripItem {
  const { trip, booking, vehicle, driver, documents } = params;

  const tripStatus = String(trip.trip_status || 'LORRY_ASSIGNED').toUpperCase();
  const bookingStatus = String(booking?.booking_status || 'UNKNOWN').toUpperCase();
  const vehicleReg = vehicle?.registration_number ? String(vehicle.registration_number).trim() : '';
  const driverName = driver?.full_name ? String(driver.full_name).trim() : '';

  const refIds = new Set(
    [trip.id, trip.vehicle_id, trip.driver_id, trip.booking_id].filter(Boolean).map(String)
  );
  const relevantDocs = documents.filter((d) => refIds.has(String(d.reference_id)));

  const blockingReasons: string[] = [];
  if (!booking) blockingReasons.push('Missing valid booking');
  if (bookingStatus === 'CANCELLED') blockingReasons.push('Booking is cancelled');
  if (!trip.vehicle_id || !vehicleReg) blockingReasons.push('Assigned vehicle missing');
  if (!trip.driver_id || !driverName) blockingReasons.push('Assigned driver missing');
  if (driver?.licence_expiry_date && isDateExpired(driver.licence_expiry_date)) {
    blockingReasons.push('Driver DL expired');
  }

  const isLoadingOrLater = [
    'LOADING_STARTED',
    'LOADING_COMPLETED',
    'TRIP_STARTED',
    'IN_TRANSIT',
    'REACHED_DESTINATION',
    'AT_UNLOADING',
    'UNLOADING_STARTED',
    'UNLOADING_COMPLETED',
    'COMPLETED',
  ].includes(tripStatus);

  const activeDefinitions = isLoadingOrLater
    ? [...PRE_TRIP_MANDATORY_DEFINITIONS, ...LOADING_TRANSIT_DEFINITIONS]
    : PRE_TRIP_MANDATORY_DEFINITIONS;

  const mandatoryDocs: MandatoryDocCategoryResult[] = activeDefinitions.map((def) => {
    const matched = relevantDocs
      .filter((d) => {
        const dt = String(d.document_type || '').toUpperCase();
        return def.matchTypes.some((m) => dt === m || dt.includes(m));
      })
      .sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime())[0];

    if (!matched) {
      return {
        key: def.key,
        label: def.label,
        status: 'MISSING',
      };
    }

    const rawVerif = String(matched.verification_status || 'PENDING').toUpperCase();
    const expired = isDateExpired(matched.validity_expiry_date);

    let status: MandatoryDocCategoryResult['status'] = 'PENDING';
    if (expired) {
      status = 'EXPIRED';
    } else if (rawVerif === 'REJECTED' || rawVerif === 'REPLACEMENT_REQUESTED') {
      status = 'REJECTED';
    } else if (rawVerif === 'APPROVED' || rawVerif === 'VERIFIED') {
      status = 'APPROVED';
    } else {
      status = 'PENDING';
    }

    return {
      key: def.key,
      label: def.label,
      status,
      documentId: matched.id,
      fileUrl: matched.file_url,
      expiryDate: matched.validity_expiry_date,
      rejectionReason: matched.rejection_reason,
    };
  });

  const approvedCount = mandatoryDocs.filter((d) => d.status === 'APPROVED').length;
  const rejectedCount = mandatoryDocs.filter((d) => d.status === 'REJECTED').length;
  const expiredCount = mandatoryDocs.filter((d) => d.status === 'EXPIRED').length;
  const pendingCount = mandatoryDocs.filter((d) => d.status === 'PENDING').length;

  if (rejectedCount > 0) blockingReasons.push(`${rejectedCount} rejected mandatory document(s)`);
  if (expiredCount > 0) blockingReasons.push(`${expiredCount} expired mandatory document(s)`);

  const allDocsApproved =
    approvedCount === activeDefinitions.length &&
    pendingCount === 0 &&
    rejectedCount === 0 &&
    expiredCount === 0;

  const hasValidAssignments =
    Boolean(booking) &&
    bookingStatus !== 'CANCELLED' &&
    Boolean(trip.vehicle_id && vehicleReg) &&
    Boolean(trip.driver_id && driverName);

  const completion = Math.round((approvedCount / activeDefinitions.length) * 100);

  let status: ClearanceStatus;
  if (allDocsApproved && hasValidAssignments && blockingReasons.length === 0) {
    status = 'CLEARED_FOR_DISPATCH';
  } else if (blockingReasons.length > 0) {
    status = 'BLOCKED';
  } else if (approvedCount > 0) {
    status = 'PARTIALLY_CLEARED';
  } else {
    status = 'PENDING_DOC_CLEARANCE';
  }

  return {
    id: trip.id,
    trip_reference: formatTripRef(trip.id, trip.created_at, trip.trip_code),
    booking_id: trip.booking_id,
    booking_reference: formatBookingRef(trip.booking_id, booking?.booking_code),
    booking_status: bookingStatus,
    trip_status: tripStatus,
    vehicle_id: trip.vehicle_id || null,
    vehicle_registration: vehicleReg || '—',
    driver_id: trip.driver_id || null,
    driver_name: driverName || '—',
    status,
    planned_departure_date: trip.started_at || trip.created_at,
    created_at: trip.created_at,
    updated_at: trip.updated_at || trip.created_at,
    pre_trip_gate_completion: completion,
    mandatoryDocs,
    blockingReasons,
    needsAction: status !== 'CLEARED_FOR_DISPATCH',
  };
}

export async function fetchEvaluatedPreTripQueue(): Promise<EvaluatedPreTripItem[]> {
  await ensureAdminSession();

  const { data: rawTrips, error: tErr } = await supabase
    .from('trips')
    .select('id, trip_code, booking_id, vehicle_id, driver_id, trip_status, started_at, completed_at, created_at')
    .order('created_at', { ascending: false });

  if (tErr) throw tErr;
  if (!rawTrips || rawTrips.length === 0) return [];

  // Exclude cancelled trips from pre-trip clearance queue
  const activeTrips = rawTrips.filter(
    (t: any) => String(t.trip_status || '').toUpperCase() !== 'CANCELLED'
  );
  if (activeTrips.length === 0) return [];

  const tIds = [...new Set(activeTrips.map((t: any) => t.id).filter(Boolean))];
  const bIds = [...new Set(activeTrips.map((t: any) => t.booking_id).filter(Boolean))];
  const vIds = [...new Set(activeTrips.map((t: any) => t.vehicle_id).filter(Boolean))];
  const dIds = [...new Set(activeTrips.map((t: any) => t.driver_id).filter(Boolean))];
  const docRefIds = [...new Set([...tIds, ...vIds, ...dIds, ...bIds])];

  const [bRes, vRes, dRes, docRes] = await Promise.all([
    bIds.length > 0
      ? supabase.from('bookings').select('id, booking_code, booking_status').in('id', bIds)
      : Promise.resolve({ data: [], error: null }),
    vIds.length > 0
      ? supabase.from('vehicles').select('id, registration_number, vehicle_type, status').in('id', vIds)
      : Promise.resolve({ data: [], error: null }),
    dIds.length > 0
      ? supabase.from('drivers').select('id, full_name, licence_number, licence_expiry_date, verification_status, status').in('id', dIds)
      : Promise.resolve({ data: [], error: null }),
    docRefIds.length > 0
      ? supabase
          .from('documents')
          .select('id, category, document_type, reference_id, file_url, validity_expiry_date, verification_status, rejection_reason, created_at')
          .in('reference_id', docRefIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (bRes.error) throw bRes.error;
  if (vRes.error) throw vRes.error;
  if (dRes.error) throw dRes.error;
  if (docRes.error) throw docRes.error;

  const bMap = new Map((bRes.data || []).map((b: any) => [b.id, b]));
  const vMap = new Map((vRes.data || []).map((v: any) => [v.id, v]));
  const dMap = new Map((dRes.data || []).map((d: any) => [d.id, d]));
  const docs = docRes.data || [];

  return activeTrips
    .filter((t: any) => {
      const b = bMap.get(t.booking_id);
      return !b || String(b.booking_status || '').toUpperCase() !== 'CANCELLED';
    })
    .map((t: any) =>
      evaluateTripClearance({
        trip: t,
        booking: bMap.get(t.booking_id),
        vehicle: vMap.get(t.vehicle_id),
        driver: dMap.get(t.driver_id),
        documents: docs,
      })
    );
}

export async function getPreTripClearanceActionCount(): Promise<number> {
  const queue = await fetchEvaluatedPreTripQueue();
  return queue.filter((item) => item.needsAction).length;
}
