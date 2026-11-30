import fs from 'fs';
import path from 'path';

export interface ServerUserRecord {
  mobile: string;
  role: 'CLIENT' | 'VENDOR' | 'DRIVER';
  fullName: string;
  email?: string;
  companyName?: string;
  status: string;
  registeredAt: string;
  operatingHubs?: any[];
  manualOperatingLocations?: any[];
  totalFleetCount?: number;
  fleetStrength?: string;
  vehicleConfigs?: any[];
  servicesOffered?: any[];
}

const REGISTRY_FILE = path.join(__dirname, '..', '..', 'data', 'server_user_registry.json');
let cachedServerRegistry: ServerUserRecord[] | null = null;

export function getServerUserRegistry(): ServerUserRecord[] {
  if (cachedServerRegistry !== null) {
    return cachedServerRegistry;
  }
  try {
    if (!fs.existsSync(REGISTRY_FILE)) {
      cachedServerRegistry = [];
      return cachedServerRegistry;
    }
    const data = fs.readFileSync(REGISTRY_FILE, 'utf-8');
    const parsed = JSON.parse(data);
    cachedServerRegistry = Array.isArray(parsed) ? parsed : [];
    return cachedServerRegistry;
  } catch {
    cachedServerRegistry = [];
    return cachedServerRegistry;
  }
}

export function saveServerUserRegistry(records: ServerUserRecord[]): void {
  cachedServerRegistry = records;
  try {
    const dir = path.dirname(REGISTRY_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(REGISTRY_FILE, JSON.stringify(records, null, 2), 'utf-8');
  } catch (e) {
    console.warn('Failed to save server user registry:', e);
  }
}

export interface AdminRegistrationDraftRecord {
  id: string;
  entityType: 'CLIENT' | 'VENDOR';
  title: string;
  status: 'DRAFT' | 'IN_PROGRESS' | 'COMPLETED';
  stepProgress: number;
  completionPercentage: number;
  formData: any;
  documentRefs: any[];
  vehicleDetails: any[];
  operatingLanes?: any[];
  selectedServices?: any[];
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

const DRAFTS_FILE = path.join(__dirname, '..', '..', 'data', 'admin_drafts.json');

export function getFileDrafts(): AdminRegistrationDraftRecord[] {
  try {
    if (!fs.existsSync(DRAFTS_FILE)) return [];
    const data = fs.readFileSync(DRAFTS_FILE, 'utf-8');
    const parsed = JSON.parse(data);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveFileDrafts(drafts: AdminRegistrationDraftRecord[]): void {
  try {
    const dir = path.dirname(DRAFTS_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(DRAFTS_FILE, JSON.stringify(drafts, null, 2), 'utf-8');
  } catch (e) {
    console.warn('Failed to save drafts file:', e);
  }
}
