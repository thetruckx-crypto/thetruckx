export type TripStageActorRole = 'DRIVER' | 'VENDOR' | 'ADMIN' | 'SYSTEM';

export interface TripWorkflowStage {
  id: string;
  step: number;
  title: string;
  description: string;
  actionLabel: string;
  vendorPermitted: boolean;
  requiresConfirmation?: boolean;
}

/**
 * Canonical 13-Stage Transportation Workflow
 * 1. Booking Request Received -> 2. Request Accepted -> 3. Started Towards Pickup
 * -> 4. Reached Pickup Location -> 5. Loading Started -> 6. Loading Completed
 * -> 7. Trip Started -> 8. In Transit -> 9. Reached Destination
 * -> 10. Unloading Started -> 11. Unloading Completed -> 12. Upload POD -> 13. Delivery Completed
 */
export const TRIP_WORKFLOW_STAGES: TripWorkflowStage[] = [
  {
    id: 'LORRY_ASSIGNED',
    step: 1,
    title: 'Booking Request Received',
    description: 'Transport booking and vehicle assigned to you',
    actionLabel: 'Booking Received',
    vendorPermitted: false,
  },
  {
    id: 'DRIVER_ACCEPTED',
    step: 2,
    title: 'Request Accepted',
    description: 'Driver accepted the booking request',
    actionLabel: 'Accept Booking Request',
    vendorPermitted: true,
    requiresConfirmation: true,
  },
  {
    id: 'STARTED_TOWARDS_PICKUP',
    step: 3,
    title: 'Started Towards Pickup',
    description: 'Vehicle is en route to the pickup location',
    actionLabel: 'Start Towards Pickup',
    vendorPermitted: true,
  },
  {
    id: 'REACHED_PICKUP',
    step: 4,
    title: 'Reached Pickup Location',
    description: 'Vehicle arrived at the pickup terminal',
    actionLabel: 'Reached Pickup Location',
    vendorPermitted: true,
    requiresConfirmation: true,
  },
  {
    id: 'LOADING_STARTED',
    step: 5,
    title: 'Loading Started',
    description: 'Cargo loading has commenced at origin',
    actionLabel: 'Start Loading',
    vendorPermitted: true,
  },
  {
    id: 'LOADING_COMPLETED',
    step: 6,
    title: 'Loading Completed',
    description: 'Cargo loaded and secured for dispatch',
    actionLabel: 'Complete Loading',
    vendorPermitted: true,
    requiresConfirmation: true,
  },
  {
    id: 'TRIP_STARTED',
    step: 7,
    title: 'Trip Started',
    description: 'Vehicle departed pickup terminal for destination',
    actionLabel: 'Start Trip',
    vendorPermitted: true,
    requiresConfirmation: true,
  },
  {
    id: 'IN_TRANSIT',
    step: 8,
    title: 'In Transit',
    description: 'Freight moving along transit corridor',
    actionLabel: 'Mark In Transit',
    vendorPermitted: true,
  },
  {
    id: 'REACHED_DESTINATION',
    step: 9,
    title: 'Reached Destination',
    description: 'Vehicle arrived at destination unloading bay',
    actionLabel: 'Reached Destination',
    vendorPermitted: true,
    requiresConfirmation: true,
  },
  {
    id: 'UNLOADING_STARTED',
    step: 10,
    title: 'Unloading Started',
    description: 'Cargo unloading underway at consignee bay',
    actionLabel: 'Start Unloading',
    vendorPermitted: true,
  },
  {
    id: 'UNLOADING_COMPLETED',
    step: 11,
    title: 'Unloading Completed',
    description: 'Cargo unloaded; ready for Proof of Delivery',
    actionLabel: 'Complete Unloading',
    vendorPermitted: true,
    requiresConfirmation: true,
  },
  {
    id: 'DELIVERED',
    step: 12,
    title: 'Upload POD',
    description: 'Signed Proof of Delivery (POD) uploaded',
    actionLabel: 'Upload POD',
    vendorPermitted: true,
  },
  {
    id: 'COMPLETED',
    step: 13,
    title: 'Delivery Completed',
    description: 'POD verified and delivery completed',
    actionLabel: 'Submit Delivery Completion',
    vendorPermitted: true,
    requiresConfirmation: true,
  },
];

const STAGE_INDEX_ALIAS: Record<string, number> = {
  CREATED: -1,
  DRIVER_REJECTED: -2,
  REJECTED: -2,
  CANCELLED: -2,
  LORRY_ASSIGNED: 0,
  DRIVER_ACCEPTED: 1,
  VEHICLE_READY: 1,
  DISPATCHED: 2,
  STARTED_TOWARDS_PICKUP: 2,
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
  POD_UPLOADED: 11,
  DELIVERED: 11,
  COMPLETED: 12,
};

export function getTripStageIndex(status?: string | null): number {
  if (!status) return 0;
  const key = status.toUpperCase();
  return key in STAGE_INDEX_ALIAS ? STAGE_INDEX_ALIAS[key] : 0;
}

export function getTripStageLabel(status?: string | null): string {
  if (!status) return 'Booking Request Received';
  const key = status.toUpperCase();
  if (key === 'CREATED') return 'Booking Created';
  if (key === 'DRIVER_REJECTED' || key === 'REJECTED') return 'Request Rejected';
  if (key === 'CANCELLED') return 'Cancelled';
  if (key === 'DISPATCHED') return 'Dispatched';
  if (key === 'AT_LOADING') return 'Reached Pickup Location';
  if (key === 'AT_UNLOADING') return 'Reached Destination';
  if (key === 'POD_UPLOADED' || key === 'DELIVERED') return 'Upload POD';
  const idx = getTripStageIndex(key);
  return TRIP_WORKFLOW_STAGES[idx]?.title || key.replace(/_/g, ' ');
}

export function getNextTripStage(status?: string | null): TripWorkflowStage | null {
  const idx = getTripStageIndex(status);
  if (idx < 0) return TRIP_WORKFLOW_STAGES[0];
  if (idx >= TRIP_WORKFLOW_STAGES.length - 1) return null;
  return TRIP_WORKFLOW_STAGES[idx + 1];
}

export function parseWaypointActor(notes?: string | null): { role?: string; name?: string } {
  if (!notes) return {};
  const match = notes.match(/\[(DRIVER|VENDOR|ADMIN|SYSTEM)(?::\s*([^\]]+))?\]/i);
  if (!match) return {};
  return {
    role: match[1].toUpperCase(),
    name: match[2]?.trim(),
  };
}

export function maskPhoneNumber(phone?: string | null, isAuthorized = false): string {
  if (!phone) return 'Not available';
  if (isAuthorized) return phone;
  const digits = phone.replace(/\s+/g, '');
  if (digits.length <= 4) return '****';
  return `${'*'.repeat(Math.max(digits.length - 4, 4))}${digits.slice(-4)}`;
}

/**
 * Maps any 13-stage status to the core DB enum values in case Postgres
 * enforces a legacy CHECK constraint on trips.trip_status.
 */
export function mapToLegacyDbTripStatus(status: string): string {
  const s = String(status || '').toUpperCase();
  if (['DRIVER_ACCEPTED', 'VEHICLE_READY', 'STARTED_TOWARDS_PICKUP', 'DISPATCHED'].includes(s)) {
    return 'DISPATCHED';
  }
  if (['REACHED_PICKUP', 'AT_LOADING', 'LOADING_STARTED', 'LOADING_COMPLETED'].includes(s)) {
    return 'AT_LOADING';
  }
  if (['TRIP_STARTED', 'IN_TRANSIT'].includes(s)) {
    return 'IN_TRANSIT';
  }
  if (['REACHED_DESTINATION', 'AT_UNLOADING', 'UNLOADING_STARTED', 'UNLOADING_COMPLETED'].includes(s)) {
    return 'AT_UNLOADING';
  }
  if (['POD_UPLOADED', 'DELIVERED'].includes(s)) {
    return 'DELIVERED';
  }
  if (s === 'COMPLETED') {
    return 'COMPLETED';
  }
  return 'LORRY_ASSIGNED';
}
