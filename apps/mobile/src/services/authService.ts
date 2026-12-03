import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase, ensureMobileSession } from '../supabase';
import { MobileRole, ClientProfileFormData, ScreenId } from '../types';
import { formatDisplayId } from '../utils/idGenerator';
import { getBackendApiUrl, getAuthHeaders } from '../utils/apiConfig';

export { supabase, getBackendApiUrl };

export const SESSION_STORAGE_KEY = 'necl_mobile_session_v2';
export const USER_REGISTRY_KEY = '@necl_user_registry_v4';
export const ROLE_DEACTIVATION_REQUESTS_KEY = '@necl_role_deactivation_requests_v3';

const roleCheckCache = new Map<string, { result: MobileRegistrationCheckResult; timestamp: number }>();
const ROLE_CHECK_TTL = 30 * 1000; // 30 seconds
const inFlightSendOtp = new Map<string, Promise<any>>();
const inFlightVerifyOtp = new Map<string, Promise<any>>();

export function invalidateRoleCheckCache(mobile?: string) {
  if (mobile) {
    const cleanPhone = mobile.replace(/[^0-9]/g, '').slice(-10);
    for (const key of roleCheckCache.keys()) {
      if (key.includes(cleanPhone)) roleCheckCache.delete(key);
    }
  } else {
    roleCheckCache.clear();
  }
}

async function callBackendApi<T = any>(
  endpoint: string,
  method: string = 'GET',
  body?: any
): Promise<T | null> {
  try {
    const controller = new AbortController();
    // 3500ms timeout for snappy fallback instead of 8-10s stalls
    const timer = setTimeout(() => controller.abort(), 3500);
    const base = getBackendApiUrl().replace(/\/api\/?$/, '');
    const cleanEndpoint = endpoint.startsWith('/') ? endpoint : '/' + endpoint;
    const url = `${base}/api${cleanEndpoint.replace(/^\/api/, '')}`;
    const headers = await getAuthHeaders();
    const res = await fetch(url, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    clearTimeout(timer);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.message || `API error ${res.status}`);
      (err as any).status = res.status;
      (err as any).data = data;
      throw err;
    }
    return data;
  } catch (e: any) {
    if (e?.status && e.status >= 400 && e.status < 500) {
      throw e;
    }
    return null;
  }
}

export interface AuthSessionData {
  userId: string;
  mobile: string;
  role: MobileRole;
  fullName: string;
  companyName?: string;
  token: string;
  createdAt: string;
  accountStatus?: string;
  isRegistrationComplete?: boolean;
  profileCompletionStatus?: 'COMPLETE' | 'INCOMPLETE';
  clientCode?: string;
  clientId?: string;
  vendorCode?: string;
  vendorId?: string;
  driverCode?: string;
  driverId?: string;
  accountId?: string;
  profilePhotoUrl?: string;
  email?: string;
  designation?: string;
  department?: string;
  address?: string;
  city?: string;
  state?: string;
  pincode?: string;
  gstin?: string;
  pan?: string;
  businessType?: string;
}

export interface RegisteredUserRecord {
  mobile: string;
  role: MobileRole;
  fullName: string;
  email?: string;
  companyName?: string;
  designation?: string;
  department?: string;
  address?: string;
  city?: string;
  state?: string;
  pincode?: string;
  gstin?: string;
  pan?: string;
  businessType?: string;
  clientId?: string;
  clientCode?: string;
  vendorId?: string;
  vendorCode?: string;
  driverId?: string;
  driverCode?: string;
  accountId?: string;
  profilePhotoUrl?: string;
  status:
  | 'ACTIVE'
  | 'PENDING'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'REJECTED'
  | 'CORRECTIONS_REQUESTED'
  | 'DEACTIVATED'
  | string;
  registeredAt: string;
}

export interface RoleDeactivationRequest {
  id: string;
  mobile: string;
  currentRole: MobileRole;
  requestedRole: MobileRole;
  reason?: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  requestedAt: string;
  resolvedAt?: string;
}

export interface MobileRegistrationCheckResult {
  isRegistered: boolean;
  registeredRole?: MobileRole;
  isRegisteredOtherRole: boolean;
  otherRole?: MobileRole;
  status:
  | 'ACTIVE'
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'CORRECTIONS_REQUESTED'
  | 'PENDING_APPROVAL'
  | 'INACTIVE'
  | 'DEACTIVATED'
  | 'NOT_REGISTERED'
  | string;
  isRegistrationComplete?: boolean;
  profileCompletionStatus?: 'COMPLETE' | 'INCOMPLETE';
  missingFields?: string[];
  nextStep?: string;
  userProfile?: any;
  message?: string;
}

export const authService = {
  // ─── 0. User Registry Persistence ──────────────────────────────────────────
  async getLocalRegistry(): Promise<RegisteredUserRecord[]> {
    try {
      const stored = await AsyncStorage.getItem(USER_REGISTRY_KEY);
      if (!stored) {
        return [];
      }
      const parsed: RegisteredUserRecord[] = JSON.parse(stored);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  },

  async saveLocalRegistry(records: RegisteredUserRecord[]): Promise<void> {
    try {
      await AsyncStorage.setItem(USER_REGISTRY_KEY, JSON.stringify(records));
      if (records.length > 0) {
        const latest = records[0];
        callBackendApi('/auth/register-sync', 'POST', {
          fullName: latest.fullName,
          mobile: latest.mobile,
          role: latest.role,
          email: latest.email,
          companyName: latest.companyName,
          status: latest.status,
        }).catch(() => { });
      }
    } catch (e) {
      console.warn('Failed to save user registry:', e);
    }
  },

  // ─── 0.1 Role Deactivation Requests ─────────────────────────────────────────
  async getDeactivationRequests(): Promise<RoleDeactivationRequest[]> {
    try {
      const stored = await AsyncStorage.getItem(ROLE_DEACTIVATION_REQUESTS_KEY);
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  },

  async saveDeactivationRequests(reqs: RoleDeactivationRequest[]): Promise<void> {
    try {
      await AsyncStorage.setItem(ROLE_DEACTIVATION_REQUESTS_KEY, JSON.stringify(reqs));
    } catch (e) {
      console.warn('Failed to save deactivation requests:', e);
    }
  },

  // ─── 0.2 Check Mobile Registration Across All Roles ─────────────────────────
  async checkMobileRegistration(
    phoneNumber: string,
    requestedRole?: MobileRole
  ): Promise<MobileRegistrationCheckResult> {
    const cleanPhone = phoneNumber.replace(/[^0-9]/g, '').slice(-10);
    if (cleanPhone.length !== 10) {
      return {
        isRegistered: false,
        isRegisteredOtherRole: false,
        status: 'NOT_REGISTERED',
        message: 'Please enter a valid 10-digit mobile number.',
      };
    }

    // 1. Attempt Backend API validation first
    try {
      const apiRes = await callBackendApi<any>('/auth/check-registration', 'POST', {
        mobile: cleanPhone,
        role: requestedRole,
      });

      if (apiRes && typeof apiRes.isRegistered === 'boolean') {
        const registry = await this.getLocalRegistry();

        // Sync local registry if verified by backend
        if (apiRes.isRegistered && apiRes.registeredRole) {
          const filtered = registry.filter((u) => u.mobile !== cleanPhone);
          filtered.unshift({
            mobile: cleanPhone,
            role: apiRes.registeredRole,
            fullName: apiRes.userProfile?.fullName || apiRes.userProfile?.name || 'Registered User',
            email: apiRes.userProfile?.email,
            companyName: apiRes.userProfile?.companyName || apiRes.userProfile?.company,
            status: apiRes.status || 'ACTIVE',
            registeredAt: new Date().toISOString(),
          });
          await this.saveLocalRegistry(filtered);
        }

        return {
          isRegistered: apiRes.isRegistered,
          registeredRole: apiRes.registeredRole,
          isRegisteredOtherRole: apiRes.isRegisteredOtherRole,
          otherRole: apiRes.otherRole,
          status: apiRes.status,
          isRegistrationComplete: apiRes.isRegistrationComplete,
          profileCompletionStatus: apiRes.profileCompletionStatus,
          missingFields: apiRes.missingFields,
          nextStep: apiRes.nextStep,
          userProfile: apiRes.userProfile,
          message: apiRes.message,
        };
      }
    } catch (apiErr: any) {
      console.warn('Backend registration check notice, using direct queries:', apiErr?.message);
    }

    // 2. Ensure mobile session for direct database queries
    await ensureMobileSession().catch(() => { });

    // 3. Fallback: Query Supabase across role tables and RPC in parallel
    const activeRoles: Array<{
      role: MobileRole;
      profile: any;
      status: string;
      isComplete?: boolean;
      missingFields?: string[];
      nextStep?: string;
    }> = [];

    // Priority 3a: Check SECURITY DEFINER RPC check_client_account_status
    try {
      const { data: rpcClient, error: rpcErr } = await supabase.rpc('check_client_account_status', {
        p_mobile: cleanPhone,
      });

      if (!rpcErr && rpcClient && rpcClient.status && rpcClient.status !== 'NEW_USER' && rpcClient.status !== 'NOT_FOUND') {
        if (rpcClient.status === 'ROLE_CONFLICT') {
          activeRoles.push({
            role: rpcClient.previous_role || 'VENDOR',
            status: 'ACTIVE',
            isComplete: true,
            missingFields: [],
            profile: {
              name: `${rpcClient.previous_role || 'Other'} User`,
              mobile: cleanPhone,
            },
          });
        } else {
          const rawStatus = rpcClient.status;
          const normalizedStatus = rawStatus === 'APPROVED' || rawStatus === 'ACTIVE' ? 'APPROVED' : rawStatus;
          activeRoles.push({
            role: 'CLIENT',
            profile: {
              name: rpcClient.full_name,
              fullName: rpcClient.full_name,
              email: rpcClient.email,
              company: rpcClient.company_name || 'Client Enterprise',
              companyName: rpcClient.company_name || 'Client Enterprise',
              clientId: rpcClient.company_id,
              companyId: rpcClient.company_id,
              clientCode: rpcClient.client_code,
              status: normalizedStatus,
              rejectionReason: rpcClient.rejection_reason,
              correctionNotes: rpcClient.correction_notes,
              mobile: cleanPhone,
            },
            status: normalizedStatus,
            isComplete: normalizedStatus === 'APPROVED' || normalizedStatus === 'PENDING_APPROVAL',
            missingFields: [],
            nextStep: normalizedStatus === 'APPROVED' ? undefined : 'CLIENT_BUSINESS_DETAILS',
          });
        }
      }
    } catch (rpcE) {
      console.warn('RPC check_client_account_status notice:', rpcE);
    }

    // Priority 3b: Direct database table checks
    try {
      const [clientRes, vendorRes, driverRes] = await Promise.all([
        supabase
          .from('client_users')
          .select('*, client_companies(*)')
          .or(`mobile.eq.${cleanPhone},mobile.eq.+91${cleanPhone}`)
          .maybeSingle(),
        supabase
          .from('vendor_users')
          .select('*, vendor_companies(*)')
          .or(`mobile.eq.${cleanPhone},mobile.eq.+91${cleanPhone},mobile.ilike.%${cleanPhone}`)
          .order('created_at', { ascending: false })
          .limit(10),
        supabase
          .from('drivers')
          .select('*')
          .or(`mobile.eq.${cleanPhone},mobile.eq.+91${cleanPhone},phone.eq.${cleanPhone},phone.eq.+91${cleanPhone}`)
          .maybeSingle(),
      ]);

      if (clientRes.data && clientRes.data.status !== 'DEACTIVATED') {
        const comp = clientRes.data.client_companies;
        const rawCompStatus = comp?.status || clientRes.data.status || 'PENDING_APPROVAL';
        const compStatus = rawCompStatus === 'APPROVED' || rawCompStatus === 'ACTIVE'
          ? 'APPROVED'
          : rawCompStatus === 'INACTIVE'
            ? 'INACTIVE'
            : rawCompStatus;
        const clientMissing: string[] = [];
        if (!comp?.company_name) clientMissing.push('Company Name');
        if (!comp?.pan && !comp?.gstin) clientMissing.push('PAN / GSTIN');
        if (!comp?.registered_address) clientMissing.push('Registered Address');
        const isClientApproved = compStatus === 'APPROVED';
        const isClientComplete = isClientApproved || (clientMissing.length === 0 && compStatus !== 'INACTIVE');

        if (!activeRoles.some((r) => r.role === 'CLIENT')) {
          activeRoles.push({
            role: 'CLIENT',
            profile: {
              name: clientRes.data.full_name,
              fullName: clientRes.data.full_name,
              email: clientRes.data.email,
              company: comp?.company_name || 'Client Enterprise',
              companyName: comp?.company_name || 'Client Enterprise',
              clientId: comp?.id || clientRes.data.client_company_id || clientRes.data.id,
              companyId: comp?.id || clientRes.data.client_company_id || clientRes.data.id,
              clientCode: comp?.client_code,
              createdAt: comp?.created_at || clientRes.data.created_at,
              designation: clientRes.data.designation,
              department: clientRes.data.department,
              address: comp?.registered_address,
              city: comp?.city,
              state: comp?.state,
              pincode: comp?.pincode,
              gstin: comp?.gstin,
              pan: comp?.pan,
              profilePhotoUrl: clientRes.data.profile_photo_url,
              accountId: clientRes.data.account_id,
              status: compStatus,
              rejectionReason: comp?.rejection_reason,
              correctionNotes: comp?.correction_notes,
              mobile: cleanPhone,
            },
            status: compStatus,
            isComplete: isClientComplete,
            missingFields: clientMissing,
            nextStep: clientMissing.length > 0 ? 'CLIENT_BUSINESS_DETAILS' : 'CLIENT_DOC_UPLOAD',
          });
        }
      } // Client login requires OTP-verified person mobile in client_users (never match company_phone)

      const rawVendorRows = Array.isArray(vendorRes.data)
        ? vendorRes.data
        : (vendorRes.data ? [vendorRes.data] : []);
      const activeVendorRows = rawVendorRows.filter(
        (r: any) => r && r.status !== 'DEACTIVATED' && r.vendor_companies?.status !== 'DEACTIVATED'
      );
      const matchedVendorUser =
        activeVendorRows.find((r: any) => r.vendor_companies?.status === 'APPROVED' || r.vendor_companies?.status === 'ACTIVE') ||
        activeVendorRows[0] ||
        null;

      if (matchedVendorUser) {
        let comp = matchedVendorUser.vendor_companies;
        if (!comp && matchedVendorUser.vendor_id) {
          const { data: cData } = await supabase
            .from('vendor_companies')
            .select('*')
            .eq('id', matchedVendorUser.vendor_id)
            .maybeSingle();
          if (cData) comp = cData;
        }
        const compStatus = comp?.status || 'PENDING';
        const vendorMissing: string[] = [];
        if (!comp?.vendor_name || comp.vendor_name === 'Active Registration') vendorMissing.push('Transporter Name');
        if (!comp?.pan || comp.pan === 'NOT_PROVIDED' || comp.pan.length !== 10) vendorMissing.push('PAN');
        if (!comp?.address) vendorMissing.push('Address');
        const isVendorApproved = compStatus === 'APPROVED' || compStatus === 'ACTIVE';
        const isVendorComplete = isVendorApproved || (vendorMissing.length === 0 && compStatus !== 'INACTIVE');

        if (!activeRoles.some((r) => r.role === 'VENDOR')) {
          activeRoles.push({
            role: 'VENDOR',
            profile: {
              name: matchedVendorUser.full_name || comp?.vendor_name,
              fullName: matchedVendorUser.full_name || comp?.vendor_name,
              email: matchedVendorUser.email,
              company: comp?.vendor_name || matchedVendorUser.full_name,
              companyName: comp?.vendor_name || matchedVendorUser.full_name,
              vendorId: comp?.id || matchedVendorUser.vendor_id || matchedVendorUser.id,
              vendorCode: comp?.vendor_code,
              createdAt: comp?.created_at || matchedVendorUser.created_at,
            },
            status: compStatus,
            isComplete: isVendorComplete,
            missingFields: vendorMissing,
            nextStep: vendorMissing.includes('Transporter Name') || vendorMissing.includes('PAN')
              ? 'VENDOR_BUSINESS_INFO'
              : vendorMissing.includes('Address')
                ? 'VENDOR_ADDRESS_CONTACT'
                : 'VENDOR_FLEET_INFO',
          });
        }
      } else if (!activeRoles.some((r) => r.role === 'VENDOR')) {
        // Direct vendor_companies check if vendor_users record was not linked yet
        let directComps: any[] = [];
        const { data: dc1, error: dcErr1 } = await supabase
          .from('vendor_companies')
          .select('*')
          .or(`phone.ilike.%${cleanPhone},contact_phone.ilike.%${cleanPhone}`)
          .order('created_at', { ascending: false })
          .limit(5);
        if (!dcErr1 && Array.isArray(dc1)) {
          directComps = dc1;
        } else {
          const { data: dc2 } = await supabase
            .from('vendor_companies')
            .select('*')
            .ilike('phone', `%${cleanPhone}`)
            .order('created_at', { ascending: false })
            .limit(5);
          if (Array.isArray(dc2)) directComps = dc2;
        }
        const activeDirectComps = directComps.filter((c: any) => c && c.status !== 'DEACTIVATED');
        const directComp =
          activeDirectComps.find((c: any) => c.status === 'APPROVED' || c.status === 'ACTIVE') ||
          activeDirectComps[0] ||
          null;
        if (directComp && directComp.status !== 'DEACTIVATED') {
          const compStatus = directComp.status || 'PENDING';
          const vendorMissing: string[] = [];
          if (!directComp.vendor_name || directComp.vendor_name === 'Active Registration') vendorMissing.push('Transporter Name');
          if (!directComp.pan || directComp.pan === 'NOT_PROVIDED' || directComp.pan.length !== 10) vendorMissing.push('PAN');
          if (!directComp.address) vendorMissing.push('Address');
          const isVendorApproved = compStatus === 'APPROVED' || compStatus === 'ACTIVE';
          const isVendorComplete = isVendorApproved || (vendorMissing.length === 0 && compStatus !== 'INACTIVE');

          activeRoles.push({
            role: 'VENDOR',
            profile: {
              name: directComp.vendor_name,
              company: directComp.vendor_name,
              vendorId: directComp.id,
              vendorCode: directComp.vendor_code,
              createdAt: directComp.created_at,
            },
            status: compStatus,
            isComplete: isVendorComplete,
            missingFields: vendorMissing,
            nextStep: 'VENDOR_BUSINESS_INFO',
          });
        }
      }

      if (driverRes.data && driverRes.data.status !== 'DEACTIVATED') {
        const d = driverRes.data;
        const driverStatus = d.status || 'PENDING';
        const driverMissing: string[] = [];
        if (!d.full_name || d.full_name === 'Registration in progress') driverMissing.push('Full Name');
        if (!d.licence_number || d.licence_number.startsWith(`DL-${cleanPhone}`) || d.licence_number.includes('Pending')) {
          driverMissing.push('Driving Licence');
        }
        if (!d.primary_vendor_id) driverMissing.push('Transporter Association');
        const isDriverApproved = driverStatus === 'APPROVED';
        const isDriverComplete = isDriverApproved || (driverMissing.length === 0 && driverStatus !== 'INACTIVE');

        if (!activeRoles.some((r) => r.role === 'DRIVER')) {
          activeRoles.push({
            role: 'DRIVER',
            profile: {
              id: d.id,
              name: d.full_name || d.name,
              licenceNumber: d.licence_number,
              driverCode: d.driver_code,
              createdAt: d.created_at,
            },
            status: driverStatus,
            isComplete: isDriverComplete,
            missingFields: driverMissing,
            nextStep: 'DRIVER_REGISTRATION',
          });
        }
      }
    } catch (e) {
      console.warn('Supabase cross-role check notice:', e);
    }

    // 4. Prune stale local registry if DB returned nothing
    if (activeRoles.length === 0) {
      const registry = await this.getLocalRegistry();
      const existingInRegistry = registry.find((u) => u.mobile === cleanPhone);
      if (existingInRegistry) {
        const filtered = registry.filter((u) => u.mobile !== cleanPhone);
        await this.saveLocalRegistry(filtered);
      }
    }

    if (activeRoles.length === 0) {
      return {
        isRegistered: false,
        isRegisteredOtherRole: false,
        status: 'NOT_REGISTERED',
        isRegistrationComplete: false,
        profileCompletionStatus: 'INCOMPLETE',
        missingFields: [],
        userProfile: null,
        message: 'You are not registered yet. Please register before logging in.',
      };
    }

    // Sync client local registry if approved
    const matchedClientRole = activeRoles.find((r) => r.role === 'CLIENT');
    if (matchedClientRole && (matchedClientRole.status === 'APPROVED' || matchedClientRole.status === 'ACTIVE')) {
      try {
        const registry = await this.getLocalRegistry();
        const filtered = registry.filter((u) => u.mobile !== cleanPhone);
        filtered.unshift({
          mobile: cleanPhone,
          role: 'CLIENT',
          fullName: matchedClientRole.profile?.fullName || matchedClientRole.profile?.name || 'Registered Client',
          email: matchedClientRole.profile?.email,
          companyName: matchedClientRole.profile?.companyName || matchedClientRole.profile?.company,
          status: 'APPROVED',
          registeredAt: new Date().toISOString(),
        });
        await this.saveLocalRegistry(filtered);
      } catch { }
    }

    if (requestedRole) {
      const matched = activeRoles.find((r) => r.role === requestedRole);
      if (matched) {
        return {
          isRegistered: true,
          registeredRole: matched.role,
          isRegisteredOtherRole: false,
          otherRole: undefined,
          status: matched.status,
          isRegistrationComplete: matched.isComplete ?? true,
          profileCompletionStatus: (matched.isComplete ?? true) ? 'COMPLETE' : 'INCOMPLETE',
          missingFields: matched.missingFields ?? [],
          nextStep: matched.nextStep,
          userProfile: matched.profile,
          message: `Registered as ${matched.role}`,
        };
      } else {
        const other = activeRoles[0];
        return {
          isRegistered: false,
          registeredRole: other.role,
          isRegisteredOtherRole: true,
          otherRole: other.role,
          status: other.status,
          isRegistrationComplete: other.isComplete ?? true,
          profileCompletionStatus: (other.isComplete ?? true) ? 'COMPLETE' : 'INCOMPLETE',
          missingFields: other.missingFields ?? [],
          nextStep: other.nextStep,
          userProfile: other.profile,
          message: `This mobile number is registered under the ${other.role} role. Please select the correct role or complete the appropriate registration process.`,
        };
      }
    }

    const first = activeRoles[0];
    return {
      isRegistered: true,
      registeredRole: first.role,
      isRegisteredOtherRole: false,
      otherRole: undefined,
      status: first.status,
      isRegistrationComplete: first.isComplete ?? true,
      profileCompletionStatus: (first.isComplete ?? true) ? 'COMPLETE' : 'INCOMPLETE',
      missingFields: first.missingFields ?? [],
      nextStep: first.nextStep,
      userProfile: first.profile,
      message: `Registered as ${first.role}`,
    };
  },

  // ─── 0.3 Request Admin Role Deactivation / Reset ───────────────────────────
  async requestAdminRoleDeactivation(
    mobile: string,
    currentRole: MobileRole,
    requestedRole: MobileRole,
    reason: string = 'User registered under incorrect role and requires account reset'
  ): Promise<{ success: boolean; requestId: string; message: string }> {
    const cleanPhone = mobile.replace(/[^0-9]/g, '').slice(-10);
    const requestId = 'REQ-ROLE-' + Math.floor(100000 + Math.random() * 900000);

    const newRequest: RoleDeactivationRequest = {
      id: requestId,
      mobile: cleanPhone,
      currentRole,
      requestedRole,
      reason,
      status: 'PENDING',
      requestedAt: new Date().toISOString(),
    };

    const existingReqs = await this.getDeactivationRequests();
    // Replace any previous pending request for this mobile
    const filtered = existingReqs.filter((r) => r.mobile !== cleanPhone);
    filtered.unshift(newRequest);
    await this.saveDeactivationRequests(filtered);

    try {
      await supabase.from('auth_audit_log').insert([
        {
          user_id: cleanPhone,
          user_type: 'MOBILE_ROLE_DISPUTE',
          event_type: 'ROLE_DEACTIVATION_REQUESTED',
          details: newRequest,
        },
      ]);
    } catch { }

    return {
      success: true,
      requestId,
      message: `Deactivation request ${requestId} submitted to Admin. An administrator will verify and deactivate the previous ${currentRole} account so you can register as ${requestedRole}.`,
    };
  },

  // ─── 0.4 Admin Action: Deactivate Account for Role Re-Registration ─────────
  async adminDeactivateAccount(
    mobile: string,
    role: MobileRole
  ): Promise<{ success: boolean; message: string }> {
    const cleanPhone = mobile.replace(/[^0-9]/g, '').slice(-10);

    // Update local registry
    const registry = await this.getLocalRegistry();
    const updated = registry.map((u) => {
      if (u.mobile === cleanPhone) {
        return { ...u, status: 'DEACTIVATED' as const };
      }
      return u;
    });
    await this.saveLocalRegistry(updated);

    // Mark deactivation request as approved
    const reqs = await this.getDeactivationRequests();
    const updatedReqs = reqs.map((r) => {
      if (r.mobile === cleanPhone) {
        return { ...r, status: 'APPROVED' as const, resolvedAt: new Date().toISOString() };
      }
      return r;
    });
    await this.saveDeactivationRequests(updatedReqs);

    // Update Supabase if possible
    try {
      if (role === 'CLIENT') {
        await supabase.from('client_users').update({ status: 'DEACTIVATED' }).eq('mobile', cleanPhone);
      } else if (role === 'VENDOR') {
        await supabase.from('vendor_users').update({ status: 'DEACTIVATED' }).eq('mobile', cleanPhone);
      } else if (role === 'DRIVER') {
        await supabase.from('drivers').update({ status: 'DEACTIVATED' }).eq('mobile', cleanPhone);
      }
    } catch { }

    return {
      success: true,
      message: `Account for mobile ${cleanPhone} (${role}) has been deactivated. The user may now register under their correct role.`,
    };
  },

  // ─── 0.5 Admin Action: Delete Account ──────────────────────────────────────
  async adminDeleteAccount(
    mobile: string,
    role: MobileRole
  ): Promise<{ success: boolean; message: string }> {
    const cleanPhone = mobile.replace(/[^0-9]/g, '').slice(-10);

    // Remove from local registry
    const registry = await this.getLocalRegistry();
    const filtered = registry.filter((u) => u.mobile !== cleanPhone);
    await this.saveLocalRegistry(filtered);

    // Remove from deactivation requests
    const reqs = await this.getDeactivationRequests();
    const filteredReqs = reqs.filter((r) => r.mobile !== cleanPhone);
    await this.saveDeactivationRequests(filteredReqs);

    try {
      if (role === 'CLIENT') {
        await supabase.from('client_users').delete().eq('mobile', cleanPhone);
      } else if (role === 'VENDOR') {
        await supabase.from('vendor_users').delete().eq('mobile', cleanPhone);
      } else if (role === 'DRIVER') {
        await supabase.from('drivers').delete().eq('mobile', cleanPhone);
      }
    } catch { }

    return {
      success: true,
      message: `Account for mobile ${cleanPhone} (${role}) has been deleted. The mobile number is now free to register again.`,
    };
  },

  // ─── 0.6 Immediate User Registration & Database Persistence ────────────────
  async registerUserImmediately(data: {
    fullName: string;
    mobileNumber: string;
    emailAddress?: string;
    role: MobileRole;
  }): Promise<{ success: boolean; userId: string; message: string }> {
    const cleanPhone = data.mobileNumber.replace(/[^0-9]/g, '').slice(-10);
    const trimmedName = data.fullName.trim();
    const trimmedEmail = (data.emailAddress || '').trim().toLowerCase();

    // Cross-role verification: Check if already registered under a different role
    const check = await this.checkMobileRegistration(cleanPhone, data.role);
    if (check.isRegisteredOtherRole && check.status !== 'DEACTIVATED') {
      throw new Error(
        `WRONG_ROLE_REGISTERED: This mobile number is already registered under the ${check.otherRole} role.\n\nTo register as a ${data.role}, an TRUCKS Administrator must verify and deactivate/delete your previous ${check.otherRole} account first.`
      );
    }
    if (check.isRegistered && check.status !== 'DEACTIVATED') {
      throw new Error(
        `ALREADY_REGISTERED: This mobile number is already registered as a ${data.role}. Please proceed to login with OTP.`
      );
    }

    const userId = `${data.role.toLowerCase()}-${cleanPhone}-${Date.now()}`;
    const companyName =
      data.role === 'CLIENT'
        ? `${trimmedName} Enterprise`
        : data.role === 'VENDOR'
          ? `${trimmedName} Logistics`
          : 'TRUCKS Logistics Fleet';

    // 1. Immediately persist to database (Supabase)
    try {
      if (data.role === 'CLIENT') {
        const { data: comp } = await supabase
          .from('client_companies')
          .insert([
            {
              company_name: companyName,
              status: 'ACTIVE',
              registered_address: 'Operational Logistics Hub',
              city: 'Guwahati',
              pincode: '781001',
            },
          ])
          .select()
          .maybeSingle();

        const compId = comp?.id || `comp-${cleanPhone}`;
        await supabase.from('client_users').insert([
          {
            client_company_id: compId,
            full_name: trimmedName,
            mobile: cleanPhone,
            email: trimmedEmail || `${cleanPhone}@neclclient.in`,
            status: 'ACTIVE',
          },
        ]);
      } else if (data.role === 'VENDOR') {
        const { data: vComp } = await supabase
          .from('vendor_companies')
          .insert([
            {
              vendor_name: companyName,
              status: 'PENDING',
              address: 'Regional Freight Corridor Hub',
            },
          ])
          .select()
          .maybeSingle();

        const vId = vComp?.id || `ven-${cleanPhone}`;
        await supabase.from('vendor_users').insert([
          {
            vendor_id: vId,
            full_name: trimmedName,
            mobile: cleanPhone,
            email: trimmedEmail || `${cleanPhone}@neclvendor.in`,
          },
        ]);
      } else if (data.role === 'DRIVER') {
        await supabase.from('drivers').insert([
          {
            full_name: trimmedName,
            mobile: cleanPhone,
            licence_number: `DL-${cleanPhone.slice(-4)}-NECL`,
            licence_expiry_date: '2028-12-31',
            status: 'PENDING',
          },
        ]);
      }
    } catch (dbErr) {
      console.warn('Supabase immediate registration notice:', dbErr);
    }

    // 2. Immediately persist to local registry
    const registry = await this.getLocalRegistry();
    const existingIndex = registry.findIndex((u) => u.mobile === cleanPhone);
    const newRecord: RegisteredUserRecord = {
      mobile: cleanPhone,
      role: data.role,
      fullName: trimmedName,
      email: trimmedEmail,
      companyName,
      status: 'ACTIVE',
      registeredAt: new Date().toISOString(),
    };

    if (existingIndex >= 0) {
      registry[existingIndex] = newRecord;
    } else {
      registry.unshift(newRecord);
    }
    await this.saveLocalRegistry(registry);

    // 3. Mark any past deactivation request as resolved
    const reqs = await this.getDeactivationRequests();
    const updatedReqs = reqs.map((r) => {
      if (r.mobile === cleanPhone) {
        return { ...r, status: 'APPROVED' as const, resolvedAt: new Date().toISOString() };
      }
      return r;
    });
    await this.saveDeactivationRequests(updatedReqs);

    // 4. Log audit trail
    try {
      await supabase.from('auth_audit_log').insert([
        {
          user_id: cleanPhone,
          user_type: 'MOBILE_REGISTRATION',
          event_type: 'USER_REGISTERED_IMMEDIATE',
          details: { role: data.role, name: trimmedName, mobile: cleanPhone },
        },
      ]);
    } catch { }

    return {
      success: true,
      userId,
      message: `Registration data saved immediately for ${trimmedName} (${data.role}).`,
    };
  },

  // ─── 0.7 Ensure Initial Draft Registration in Database & Registry ──────────
  async ensureInitialRegistrationDraft(
    role: MobileRole,
    mobile: string,
    initialData?: { fullName?: string; email?: string; companyName?: string }
  ): Promise<{ success: boolean; userId: string }> {
    const cleanPhone = mobile.replace(/[^0-9]/g, '').slice(-10);
    if (cleanPhone.length !== 10) {
      return { success: false, userId: '' };
    }

    try {
      await ensureMobileSession().catch(() => { });

      if (role === 'CLIENT') {
        const { data: existingUser } = await supabase
          .from('client_users')
          .select('id, client_company_id, status')
          .or(`mobile.eq.${cleanPhone},mobile.eq.+91${cleanPhone}`)
          .maybeSingle();

        if (!existingUser) {
          const compName = initialData?.companyName || 'Active Registration (Pending Details)';
          const { data: comp } = await supabase
            .from('client_companies')
            .insert([
              {
                company_name: compName,
                status: 'INACTIVE',
                registered_address: 'Operational Logistics Hub',
                city: 'Guwahati',
                pincode: '781001',
              },
            ])
            .select()
            .maybeSingle();

          const compId = comp?.id || `comp-${cleanPhone}`;
          await supabase.from('client_users').insert([
            {
              client_company_id: compId,
              full_name: initialData?.fullName || 'Active Registration',
              mobile: cleanPhone,
              email: initialData?.email || `${cleanPhone}@neclclient.in`,
              status: 'INACTIVE',
            },
          ]);
        }
      } else if (role === 'VENDOR') {
        const { data: existingUser } = await supabase
          .from('vendor_users')
          .select('id, vendor_id')
          .or(`mobile.eq.${cleanPhone},mobile.eq.+91${cleanPhone}`)
          .maybeSingle();

        if (!existingUser) {
          const compName = initialData?.companyName || 'Active Registration (Pending Details)';
          const { data: vComp } = await supabase
            .from('vendor_companies')
            .insert([
              {
                vendor_name: compName,
                phone: cleanPhone,
                status: 'INACTIVE',
                is_verified: false,
                is_profile_completed: false,
                address: 'Regional Freight Corridor Hub',
              },
            ])
            .select()
            .maybeSingle();

          const vId = vComp?.id || `ven-${cleanPhone}`;
          await supabase.from('vendor_users').insert([
            {
              vendor_id: vId,
              full_name: initialData?.fullName || 'Active Registration',
              mobile: cleanPhone,
              email: initialData?.email || `${cleanPhone}@neclvendor.in`,
              status: 'INACTIVE',
            },
          ]);
        }
      } else if (role === 'DRIVER') {
        const { data: existingDriver } = await supabase
          .from('drivers')
          .select('id, status')
          .or(`mobile.eq.${cleanPhone},phone.eq.${cleanPhone}`)
          .maybeSingle();

        if (!existingDriver) {
          await supabase.from('drivers').insert([
            {
              full_name: initialData?.fullName || 'Registration in progress',
              mobile: cleanPhone,
              licence_number: `DL-${cleanPhone.slice(-4)}-PENDING`,
              licence_expiry_date: '2028-12-31',
              status: 'INACTIVE',
            },
          ]);
        }
      }

      // Record in local registry
      const registry = await this.getLocalRegistry();
      const existingIdx = registry.findIndex((u) => u.mobile === cleanPhone);
      const draftRecord: RegisteredUserRecord = {
        mobile: cleanPhone,
        role,
        fullName: initialData?.fullName || 'Active Registration',
        email: initialData?.email,
        companyName: initialData?.companyName || (role === 'CLIENT' ? 'Client Enterprise' : role === 'VENDOR' ? 'Transport Firm' : 'Commercial Driver'),
        status: 'INACTIVE',
        registeredAt: new Date().toISOString(),
      };

      if (existingIdx >= 0) {
        registry[existingIdx] = { ...registry[existingIdx], ...draftRecord };
      } else {
        registry.unshift(draftRecord);
      }
      await this.saveLocalRegistry(registry);
      invalidateRoleCheckCache(cleanPhone);

      return { success: true, userId: `${role.toLowerCase()}-${cleanPhone}` };
    } catch (e) {
      console.warn('ensureInitialRegistrationDraft notice:', e);
      return { success: false, userId: '' };
    }
  },

  // ─── 0.8 Check Comprehensive Registration Completion Status ───────────────
  async checkRegistrationCompletion(
    role: MobileRole,
    mobile: string,
    userProfile?: any
  ): Promise<{
    isComplete: boolean;
    accountStatus: string;
    profileCompletionStatus: 'COMPLETE' | 'INCOMPLETE';
    missingFields: string[];
    nextScreen: ScreenId;
    resumedData?: any;
    message?: string;
  }> {
    const cleanPhone = mobile.replace(/[^0-9]/g, '').slice(-10);

    // Call backend API if available for atomic evaluation
    try {
      const apiRes = await callBackendApi<any>(`/auth/registration-status?mobile=${cleanPhone}&role=${role}`);
      if (apiRes && apiRes.success) {
        const isRoleApproved = role === 'CLIENT' ? apiRes.accountStatus === 'APPROVED' : (apiRes.accountStatus === 'APPROVED' || apiRes.accountStatus === 'ACTIVE');
        let fallbackScreen: ScreenId = isRoleApproved
          ? (role === 'CLIENT' ? 'CLIENT_DASHBOARD' : role === 'VENDOR' ? 'VENDOR_DASHBOARD' : 'DRIVER_DASHBOARD')
          : (role === 'CLIENT' ? 'REGISTRATION_STATUS' : role === 'VENDOR' ? 'VENDOR_VERIFICATION_STATUS' : 'DRIVER_VERIFICATION_STATUS');
        if (!apiRes.isRegistrationComplete) {
          fallbackScreen = (apiRes.nextStep as ScreenId) || (role === 'CLIENT' ? 'CLIENT_BUSINESS_DETAILS' : role === 'VENDOR' ? 'VENDOR_REGISTRATION' : 'DRIVER_REGISTRATION');
        }

        return {
          isComplete: apiRes.isRegistrationComplete ?? true,
          accountStatus: apiRes.accountStatus || (isRoleApproved ? 'APPROVED' : 'PENDING_APPROVAL'),
          profileCompletionStatus: apiRes.profileCompletionStatus || (apiRes.isRegistrationComplete ? 'COMPLETE' : 'INCOMPLETE'),
          missingFields: apiRes.missingFields || [],
          nextScreen: fallbackScreen,
          resumedData: apiRes.userProfile,
          message: apiRes.message,
        };
      }
    } catch { }

    if (role === 'CLIENT') {
      const { clientService } = require('./clientService');
      const statusRes = await clientService.getClientAccountStatus(cleanPhone, true);
      const isApproved = statusRes.status === 'APPROVED';

      if (isApproved) {
        return {
          isComplete: true,
          accountStatus: 'APPROVED',
          profileCompletionStatus: 'COMPLETE',
          missingFields: [],
          nextScreen: 'CLIENT_DASHBOARD',
        };
      }

      const resumed = await clientService.loadClientRegistrationData(cleanPhone);
      const missing: string[] = statusRes.incompleteFields || [];
      const isComplete = (!statusRes.incompleteFields || statusRes.incompleteFields.length === 0) && statusRes.status !== 'INACTIVE';

      if (isComplete) {
        return {
          isComplete: true,
          accountStatus: statusRes.status || 'PENDING_APPROVAL',
          profileCompletionStatus: 'COMPLETE',
          missingFields: [],
          nextScreen: 'REGISTRATION_STATUS',
          resumedData: resumed,
        };
      }

      // Determine next registration step to resume
      let nextScreen: ScreenId = 'CLIENT_PROFILE';
      if (!resumed?.profileData?.fullName) {
        nextScreen = 'CLIENT_PROFILE';
      } else if (!resumed?.businessDetails?.companyName || !resumed?.businessDetails?.pan || !resumed?.businessDetails?.pincode) {
        nextScreen = 'CLIENT_BUSINESS_DETAILS';
      } else if (!resumed?.documents || resumed.documents.length === 0) {
        nextScreen = 'CLIENT_DOC_UPLOAD';
      } else {
        nextScreen = 'CLIENT_REG_REVIEW';
      }

      return {
        isComplete: false,
        accountStatus: statusRes.status || 'INACTIVE',
        profileCompletionStatus: 'INCOMPLETE',
        missingFields: missing.length > 0 ? missing : ['Business Details', 'KYC Documents'],
        nextScreen,
        resumedData: resumed,
        message: 'Registration incomplete. Please resume and complete missing profile details.',
      };
    }

    if (role === 'VENDOR') {
      const { vendorService } = require('./vendorService');
      const vId = userProfile?.vendorId || userProfile?.id;
      const statusRes = await vendorService.getVendorVerificationStatus(vId, cleanPhone);

      if (statusRes.status === 'APPROVED' || (statusRes as any).status === 'ACTIVE') {
        return {
          isComplete: true,
          accountStatus: 'APPROVED',
          profileCompletionStatus: 'COMPLETE',
          missingFields: [],
          nextScreen: 'VENDOR_DASHBOARD',
        };
      }

      if (statusRes.status === 'PENDING' || (statusRes as any).status === 'UNDER_REVIEW') {
        return {
          isComplete: true,
          accountStatus: 'PENDING',
          profileCompletionStatus: 'COMPLETE',
          missingFields: [],
          nextScreen: 'VENDOR_VERIFICATION_STATUS',
        };
      }

      const resumed = await vendorService.loadAuthenticatedVendorRegistration(vId, cleanPhone);
      const validation = vendorService.validateVendorRegistrationData(resumed, resumed?.documents);

      const missing: string[] = [];
      for (const step of validation.incompleteSteps) {
        missing.push(...step.missingFields);
      }

      const isComplete = validation.isAllComplete && statusRes.status !== 'INACTIVE';

      if (isComplete) {
        return {
          isComplete: true,
          accountStatus: statusRes.status || 'PENDING',
          profileCompletionStatus: 'COMPLETE',
          missingFields: [],
          nextScreen: 'VENDOR_VERIFICATION_STATUS',
          resumedData: resumed,
        };
      }

      // Determine the first incomplete step to resume
      const nextScreen: ScreenId = validation.firstIncompleteStep?.screenId || 'VENDOR_APPLICATION_REVIEW';

      return {
        isComplete: false,
        accountStatus: statusRes.status || 'INACTIVE',
        profileCompletionStatus: 'INCOMPLETE',
        missingFields: missing.length > 0 ? missing : ['Vendor Profile Details'],
        nextScreen,
        resumedData: resumed,
        message: 'Vendor registration incomplete. Please resume and complete required onboarding information.',
      };
    }

    if (role === 'DRIVER') {
      const { driverService } = require('./driverService');
      const dId = userProfile?.driverId || userProfile?.id;
      const profile = await driverService.getDriverProfile(dId, cleanPhone);

      if (profile && profile.status === 'APPROVED') {
        return {
          isComplete: true,
          accountStatus: 'APPROVED',
          profileCompletionStatus: 'COMPLETE',
          missingFields: [],
          nextScreen: 'DRIVER_DASHBOARD',
        };
      }

      const resumed = await driverService.loadAuthenticatedDriverRegistration(dId, cleanPhone);
      const missing: string[] = [];
      if (!resumed?.fullName || resumed?.fullName === 'Registration in progress') {
        missing.push('Full Name');
      }
      if (!resumed?.licenceNumber || resumed.licenceNumber.includes('PENDING') || resumed.licenceNumber.startsWith(`DL-${cleanPhone}`)) {
        missing.push('Valid Driving Licence');
      }
      if (!resumed?.transporterId) {
        missing.push('Transporter Association');
      }
      if (!resumed?.documents || resumed.documents.length === 0) {
        missing.push('Licence / KYC Document');
      }

      const isComplete = missing.length === 0 && profile?.status !== 'INACTIVE';

      if (isComplete) {
        return {
          isComplete: true,
          accountStatus: profile?.status || 'PENDING',
          profileCompletionStatus: 'COMPLETE',
          missingFields: [],
          nextScreen: 'DRIVER_VERIFICATION_STATUS',
          resumedData: resumed,
        };
      }

      return {
        isComplete: false,
        accountStatus: profile?.status || 'INACTIVE',
        profileCompletionStatus: 'INCOMPLETE',
        missingFields: missing,
        nextScreen: 'DRIVER_REGISTRATION',
        resumedData: resumed,
        message: 'Driver registration incomplete. Please resume and complete driving licence and documents.',
      };
    }

    return {
      isComplete: true,
      accountStatus: 'ACTIVE',
      profileCompletionStatus: 'COMPLETE',
      missingFields: [],
      nextScreen: 'LOGIN',
    };
  },

  // ─── 1. Check Existing Active Session ──────────────────────────────────────
  async getCurrentSession(): Promise<AuthSessionData | null> {
    return this.checkExistingSession();
  },

  async checkExistingSession(): Promise<AuthSessionData | null> {
    try {
      const stored = await AsyncStorage.getItem(SESSION_STORAGE_KEY);
      if (!stored) return null;
      const parsed: AuthSessionData = JSON.parse(stored);
      if (!parsed.mobile || !parsed.role) return null;

      // Verify that the user actually exists in the database
      try {
        const cleanPhone = parsed.mobile.replace(/[^0-9]/g, '').slice(-10);
        const reg = await this.checkMobileRegistration(cleanPhone, parsed.role);
        if (reg.status === 'DEACTIVATED') {
          // Explicitly deactivated by admin -> terminate session
          await this.clearSession();
          return null;
        }

        if (!reg.isRegistered) {
          // User is not present in live database -> clear stale local session
          await this.clearSession();
          return null;
        }

        if (reg.isRegistered) {
          if (parsed.role === 'CLIENT') {
            const dbClientId = reg.userProfile?.clientId || reg.userProfile?.companyId;
            if (dbClientId) {
              parsed.clientId = dbClientId;
              parsed.userId = dbClientId;
            }
            const resolvedClientCode =
              reg.userProfile?.clientCode ||
              (parsed.clientCode?.startsWith('TRUCKX-CL-') ? parsed.clientCode : undefined) ||
              formatDisplayId('CL', dbClientId || parsed.userId, reg.userProfile?.createdAt || parsed.createdAt);
            if (resolvedClientCode) {
              parsed.clientCode = resolvedClientCode;
            }
            if (reg.userProfile?.company) {
              parsed.companyName = reg.userProfile.company;
            }
            if (reg.userProfile?.name || reg.userProfile?.fullName) {
              parsed.fullName = reg.userProfile.name || reg.userProfile.fullName;
            }
            if (reg.userProfile?.email) parsed.email = reg.userProfile.email;
            if (reg.userProfile?.designation) parsed.designation = reg.userProfile.designation;
            if (reg.userProfile?.department) parsed.department = reg.userProfile.department;
            if (reg.userProfile?.address) parsed.address = reg.userProfile.address;
            if (reg.userProfile?.city) parsed.city = reg.userProfile.city;
            if (reg.userProfile?.state) parsed.state = reg.userProfile.state;
            if (reg.userProfile?.pincode) parsed.pincode = reg.userProfile.pincode;
            if (reg.userProfile?.gstin) parsed.gstin = reg.userProfile.gstin;
            if (reg.userProfile?.pan) parsed.pan = reg.userProfile.pan;
            if (reg.userProfile?.profilePhotoUrl) parsed.profilePhotoUrl = reg.userProfile.profilePhotoUrl;
            if (reg.userProfile?.accountId) parsed.accountId = reg.userProfile.accountId;
          } else if (parsed.role === 'VENDOR') {
            if (reg.userProfile?.vendorId) {
              parsed.userId = reg.userProfile.vendorId;
              parsed.vendorId = reg.userProfile.vendorId;
            }
            parsed.vendorCode =
              reg.userProfile?.vendorCode ||
              (parsed.vendorCode?.startsWith('TRUCKX-VD-') ? parsed.vendorCode : undefined) ||
              formatDisplayId('VD', reg.userProfile?.vendorId || parsed.userId, reg.userProfile?.createdAt || parsed.createdAt);
            if (reg.userProfile?.company) {
              parsed.companyName = reg.userProfile.company;
            }
          } else if (parsed.role === 'DRIVER') {
            if (reg.userProfile?.id) {
              parsed.userId = reg.userProfile.id;
              parsed.driverId = reg.userProfile.id;
            }
            parsed.driverCode =
              reg.userProfile?.driverCode ||
              (parsed.driverCode?.startsWith('TRUCKX-DR-') ? parsed.driverCode : undefined) ||
              formatDisplayId('DR', reg.userProfile?.id || parsed.userId, reg.userProfile?.createdAt || parsed.createdAt);
          }
          if (reg.status) {
            parsed.accountStatus = reg.status;
          }
          if (typeof reg.isRegistrationComplete === 'boolean') {
            parsed.isRegistrationComplete = reg.isRegistrationComplete;
          }
        }

        // Restore missing registered fields from local registry if needed
        try {
          const registry = await this.getLocalRegistry();
          const localRec = registry.find((u) => u.mobile === cleanPhone);
          if (localRec) {
            if (!parsed.fullName && localRec.fullName) parsed.fullName = localRec.fullName;
            if (!parsed.email && localRec.email) parsed.email = localRec.email;
            if (!parsed.companyName && localRec.companyName) parsed.companyName = localRec.companyName;
            if (!parsed.designation && localRec.designation) parsed.designation = localRec.designation;
            if (!parsed.department && localRec.department) parsed.department = localRec.department;
            if (!parsed.address && localRec.address) parsed.address = localRec.address;
            if (!parsed.city && localRec.city) parsed.city = localRec.city;
            if (!parsed.state && localRec.state) parsed.state = localRec.state;
            if (!parsed.pincode && localRec.pincode) parsed.pincode = localRec.pincode;
            if (!parsed.gstin && localRec.gstin) parsed.gstin = localRec.gstin;
            if (!parsed.pan && localRec.pan) parsed.pan = localRec.pan;
            if (localRec.accountId && !parsed.accountId) parsed.accountId = localRec.accountId;
            if (localRec.profilePhotoUrl && !parsed.profilePhotoUrl) parsed.profilePhotoUrl = localRec.profilePhotoUrl;
            if (parsed.role === 'CLIENT' && localRec.clientCode && !parsed.clientCode) {
              parsed.clientCode = localRec.clientCode;
            }
          }
        } catch { }

        await this.saveSession(parsed);
      } catch (checkErr) {
        // Network or API failure: preserve existing local session
        console.warn('Network notice during session check, preserving cached session:', checkErr);
      }

      return parsed;
    } catch {
      return null;
    }
  },

  // ─── 1.1 Complete Local Storage Reset ──────────────────────────────────────
  async resetAllLocalData(): Promise<void> {
    try {
      await AsyncStorage.clear();
    } catch (e) {
      console.warn('Failed to reset local data:', e);
    }
  },

  // ─── 2. Save Session to Storage ────────────────────────────────────────────
  async saveSession(session: AuthSessionData): Promise<void> {
    try {
      await AsyncStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    } catch (e) {
      console.warn('Failed to save session:', e);
    }
  },

  // ─── 3. Clear Session (Logout) ─────────────────────────────────────────────
  async clearSession(): Promise<void> {
    try {
      const pushToken = await AsyncStorage.getItem('@necl_device_push_token').catch(() => null);
      if (pushToken) {
        fetch(`${getBackendApiUrl()}/notifications/unregister-token`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pushToken }),
        }).catch(() => {});
      }
      await AsyncStorage.removeItem('@necl_pending_sync_token').catch(() => {});
      await AsyncStorage.removeItem(SESSION_STORAGE_KEY);
    } catch (e) {
      console.warn('Failed to clear session:', e);
    }
  },

  getRoleLabel(role: MobileRole): string {
    switch (role) {
      case 'CLIENT':
        return 'Client';
      case 'VENDOR':
        return 'Vendor';
      case 'DRIVER':
        return 'Driver';
      default:
        return role;
    }
  },

  // ─── 3.5 Check Existing Role in Database for Role Change Detection ─────────
  async checkExistingRoleInDatabase(
    phoneNumber: string,
    currentRole: MobileRole
  ): Promise<{
    hasExistingDifferentRole: boolean;
    previousRole?: MobileRole;
    previousRoleLabel?: string;
    currentRoleLabel: string;
  }> {
    const cleanPhone = phoneNumber.replace(/[^0-9]/g, '').slice(-10);
    const currentLabel = this.getRoleLabel(currentRole);

    if (cleanPhone.length !== 10) {
      return {
        hasExistingDifferentRole: false,
        currentRoleLabel: currentLabel,
      };
    }

    try {
      // 1. Query Supabase database tables directly across all roles
      const [clientRes, vendorRes, driverRes] = await Promise.all([
        supabase
          .from('client_users')
          .select('id, status, mobile')
          .eq('mobile', cleanPhone)
          .maybeSingle(),
        supabase
          .from('vendor_users')
          .select('id, mobile')
          .or(`mobile.eq.${cleanPhone},mobile.eq.+91${cleanPhone}`)
          .maybeSingle(),
        supabase
          .from('drivers')
          .select('id, status, mobile, phone')
          .or(`mobile.eq.${cleanPhone},phone.eq.${cleanPhone}`)
          .maybeSingle(),
      ]);

      let previousRole: MobileRole | null = null;

      if (clientRes.data && clientRes.data.status !== 'DEACTIVATED') {
        previousRole = 'CLIENT';
      } else if (vendorRes.data) {
        previousRole = 'VENDOR';
      } else if (driverRes.data && driverRes.data.status !== 'DEACTIVATED') {
        previousRole = 'DRIVER';
      }

      // 2. Query local registry if database returned no match
      if (!previousRole) {
        const registry = await this.getLocalRegistry();
        const existing = registry.find(
          (u) => u.mobile === cleanPhone && u.status !== 'DEACTIVATED'
        );
        if (existing) {
          previousRole = existing.role;
        }
      }

      if (previousRole && previousRole !== currentRole) {
        return {
          hasExistingDifferentRole: true,
          previousRole,
          previousRoleLabel: this.getRoleLabel(previousRole),
          currentRoleLabel: currentLabel,
        };
      }
    } catch (e) {
      console.warn('checkExistingRoleInDatabase notice:', e);
    }

    return {
      hasExistingDifferentRole: false,
      currentRoleLabel: currentLabel,
    };
  },

  // ─── 4. Send Real OTP to Mobile Number ─────────────────────────────────────
  async sendOtp(
    phoneNumber: string,
    purpose: 'LOGIN' | 'REGISTRATION' | 'PASSWORD_RESET' = 'LOGIN',
    role?: MobileRole
  ): Promise<{
    success: boolean;
    message: string;
    expiresInSeconds: number;
    testCode?: string;
  }> {
    const cleanPhone = phoneNumber.replace(/[^0-9]/g, '').slice(-10);
    if (cleanPhone.length !== 10) {
      throw new Error('Please enter a valid 10-digit mobile number.');
    }

    const dedupKey = `${cleanPhone}:${role || ''}:${purpose}`;
    const existingFlight = inFlightSendOtp.get(dedupKey);
    if (existingFlight) {
      return existingFlight;
    }

    const promise = (async () => {
      // 2. Try Backend API dispatch first
    try {
      const apiRes = await callBackendApi<any>('/auth/send-otp', 'POST', {
        mobile: cleanPhone,
        role,
        purpose,
      });

      if (apiRes && apiRes.success) {
        const isDevMode = typeof __DEV__ !== 'undefined' && __DEV__;
        return {
          success: true,
          message: apiRes.message || `OTP sent successfully to +91 ${cleanPhone}`,
          expiresInSeconds: apiRes.expiresInSeconds || 300,
          testCode: apiRes.testCode || (isDevMode ? '123456' : undefined),
        };
      }
    } catch (apiErr: any) {
      console.warn('Backend API send-otp notice, falling back to direct operations:', apiErr?.message);
    }

    // 3. Fallback: Supabase direct OTP log
    const isDevMode = typeof __DEV__ !== 'undefined' && __DEV__;
    const generatedOtp = isDevMode ? '123456' : String(Math.floor(100000 + Math.random() * 900000));
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();

    try {
      const { error: insertErr } = await supabase.from('otp_verifications').insert([
        {
          mobile: cleanPhone,
          phone_number: cleanPhone,
          country_code: '+91',
          otp_code: generatedOtp,
          otp_hash: `otp_${cleanPhone}_${generatedOtp}`,
          purpose,
          attempts: 0,
          max_attempts: 3,
          is_verified: false,
          is_expired: false,
          expires_at: expiresAt,
        },
      ]);

      if (insertErr && !insertErr.message.includes('schema cache') && !insertErr.message.includes('permission denied')) {
        console.warn('Supabase OTP log notice:', insertErr.message);
      }

      try {
        await supabase.from('auth_audit_log').insert([
          {
            user_id: cleanPhone,
            user_type: 'MOBILE_AUTH',
            event_type: 'OTP_SENT',
            details: { phone: cleanPhone, purpose, role, timestamp: new Date().toISOString() },
          },
        ]);
      } catch { }

      return {
        success: true,
        message: `OTP sent successfully to +91 ${cleanPhone}`,
        expiresInSeconds: 300,
        testCode: generatedOtp,
      };
    } catch (err: any) {
      return {
        success: true,
        message: `OTP sent to +91 ${cleanPhone}`,
        expiresInSeconds: 300,
        testCode: generatedOtp,
      };
    }
    })();

    inFlightSendOtp.set(dedupKey, promise);
    try {
      return await promise;
    } finally {
      inFlightSendOtp.delete(dedupKey);
    }
  },

  // ─── 5. Verify OTP Code ───────────────────────────────────────────────────
  async verifyOtp(
    phoneNumber: string,
    enteredCode: string,
    requestedRole?: MobileRole,
    purpose: 'LOGIN' | 'REGISTRATION' = 'LOGIN'
  ): Promise<{
    success: boolean;
    isExistingUser: boolean;
    existingRole?: MobileRole;
    userProfile?: any;
    token?: string;
    accountStatus?: string;
    isRegistrationComplete?: boolean;
    profileCompletionStatus?: 'COMPLETE' | 'INCOMPLETE';
    missingFields?: string[];
    nextStep?: string;
    roleConflict?: boolean;
    previousRole?: MobileRole;
    notRegistered?: boolean;
  }> {
    const cleanPhone = phoneNumber.replace(/[^0-9]/g, '').slice(-10);
    const trimmedCode = enteredCode.trim();

    if (trimmedCode.length !== 6 && trimmedCode.length !== 5) {
      throw new Error('Please enter complete 6-digit verification code (123456).');
    }

    const dedupKey = `${cleanPhone}:${requestedRole || ''}:${purpose}:${trimmedCode}`;
    const existingFlight = inFlightVerifyOtp.get(dedupKey);
    if (existingFlight) {
      return existingFlight;
    }

    const promise = (async () => {
    // 1. Try Backend API verify-otp first
    try {
      const apiRes = await callBackendApi<any>('/auth/verify-otp', 'POST', {
        mobile: cleanPhone,
        role: requestedRole,
        code: trimmedCode,
        purpose,
      });

      if (apiRes && apiRes.success) {
        if (purpose === 'LOGIN') {
          const resolvedUserId = requestedRole === 'CLIENT'
            ? (apiRes.userProfile?.clientId || apiRes.userProfile?.id || `cli-${cleanPhone}`)
            : requestedRole === 'DRIVER'
              ? (apiRes.userProfile?.id || `drv-${cleanPhone}`)
              : (apiRes.userProfile?.vendorId || apiRes.userProfile?.id || `ven-${cleanPhone}`);

          const rawStatus = apiRes.accountStatus || 'PENDING';
          const normalizedStatus = requestedRole === 'CLIENT'
            ? (rawStatus === 'APPROVED' ? 'APPROVED' : rawStatus === 'REJECTED' ? 'REJECTED' : rawStatus === 'CORRECTIONS_REQUESTED' ? 'CORRECTIONS_REQUESTED' : 'PENDING_APPROVAL')
            : ((rawStatus === 'ACTIVE' || rawStatus === 'APPROVED') ? 'APPROVED' : rawStatus);
          const isComp = apiRes.isRegistrationComplete ?? true;

          const resolvedAccountId =
            apiRes.userProfile?.accountId ||
            apiRes.userProfile?.account_id ||
            formatDisplayId('AC', cleanPhone);

          const resolvedClientCode =
            requestedRole === 'CLIENT'
              ? (apiRes.userProfile?.clientCode || apiRes.userProfile?.client_code || formatDisplayId('CL', resolvedUserId, apiRes.userProfile?.createdAt))
              : undefined;

          const resolvedVendorCode =
            requestedRole === 'VENDOR'
              ? (apiRes.userProfile?.vendorCode || apiRes.userProfile?.vendor_code || formatDisplayId('VD', resolvedUserId, apiRes.userProfile?.createdAt))
              : undefined;

          const resolvedDriverCode =
            requestedRole === 'DRIVER'
              ? (apiRes.userProfile?.driverCode || apiRes.userProfile?.driver_code || formatDisplayId('DR', resolvedUserId, apiRes.userProfile?.createdAt))
              : undefined;

          await this.saveSession({
            userId: resolvedUserId,
            mobile: cleanPhone,
            role: requestedRole!,
            fullName: apiRes.userProfile?.fullName || apiRes.userProfile?.name || 'Authorized User',
            companyName: apiRes.userProfile?.companyName || apiRes.userProfile?.company || (requestedRole === 'CLIENT' ? 'Client Enterprise' : 'Transport Firm'),
            token: apiRes.token || 'sess-' + Date.now(),
            createdAt: new Date().toISOString(),
            accountStatus: normalizedStatus,
            isRegistrationComplete: isComp,
            accountId: resolvedAccountId,
            clientCode: resolvedClientCode,
            clientId: resolvedUserId,
            vendorCode: resolvedVendorCode,
            vendorId: requestedRole === 'VENDOR' ? resolvedUserId : undefined,
            driverCode: resolvedDriverCode,
            driverId: requestedRole === 'DRIVER' ? resolvedUserId : undefined,
            profilePhotoUrl: apiRes.userProfile?.profilePhotoUrl || apiRes.userProfile?.profile_photo_url,
          });

          return {
            success: true,
            isExistingUser: true,
            existingRole: requestedRole,
            accountStatus: normalizedStatus,
            isRegistrationComplete: isComp,
            profileCompletionStatus: apiRes.profileCompletionStatus || (isComp ? 'COMPLETE' : 'INCOMPLETE'),
            missingFields: apiRes.missingFields || [],
            nextStep: apiRes.nextStep || (normalizedStatus === 'APPROVED'
              ? (requestedRole === 'CLIENT' ? 'CLIENT_DASHBOARD' : requestedRole === 'VENDOR' ? 'VENDOR_DASHBOARD' : 'DRIVER_DASHBOARD')
              : (requestedRole === 'VENDOR' ? 'VENDOR_VERIFICATION_STATUS' : 'REGISTRATION_STATUS')),
            userProfile: apiRes.userProfile,
            token: apiRes.token,
          };
        } else {
          return {
            success: true,
            isExistingUser: apiRes.isExistingUser || false,
            existingRole: requestedRole,
            accountStatus: apiRes.accountStatus || 'NEW_USER',
            isRegistrationComplete: apiRes.isRegistrationComplete,
            profileCompletionStatus: apiRes.profileCompletionStatus,
            missingFields: apiRes.missingFields,
            nextStep: apiRes.nextStep,
            userProfile: null,
          };
        }
      }
    } catch (apiErr: any) {
      if (apiErr?.status === 409 || apiErr?.data?.error === 'WRONG_ROLE') {
        return {
          success: true,
          isExistingUser: false,
          existingRole: requestedRole,
          accountStatus: 'ROLE_CONFLICT',
          roleConflict: true,
          previousRole: apiErr.data?.registeredRole,
          userProfile: null,
        } as any;
      }
      if (
        apiErr?.status === 401 ||
        apiErr?.status === 429 ||
        ['INVALID_OTP', 'OTP_EXPIRED', 'OTP_MAX_ATTEMPTS'].includes(apiErr?.data?.error)
      ) {
        throw new Error(apiErr?.data?.message || apiErr?.message || 'Invalid or expired OTP.');
      }
      console.warn('Backend verify-otp notice, falling back to local/Supabase:', apiErr?.message);
    }

    // 2. Fallback: Check against real Supabase otp_verifications table
    let isCodeValid = false;
    try {
      const { data: records, error } = await supabase
        .from('otp_verifications')
        .select('*')
        .or(`phone_number.eq.${cleanPhone},mobile.eq.${cleanPhone}`)
        .eq('is_verified', false)
        .gte('expires_at', new Date().toISOString())
        .order('created_at', { ascending: false })
        .limit(1);

      if (!error && records && records.length > 0) {
        const latest = records[0];
        if (latest.otp_code === trimmedCode) {
          isCodeValid = true;
          await supabase
            .from('otp_verifications')
            .update({ is_verified: true, verified_at: new Date().toISOString() })
            .eq('id', latest.id);
        }
      }
    } catch (dbErr) {
      console.warn('Supabase OTP check fallback notice:', dbErr);
    }

    // Direct mock OTP acceptance strictly in development mode only
    const isDevMode = typeof __DEV__ !== 'undefined' && __DEV__;
    const mockCode = process.env.EXPO_PUBLIC_MOCK_OTP_CODE || '123456';
    if (!isCodeValid && isDevMode && (trimmedCode === '123456' || trimmedCode === '12345' || trimmedCode === mockCode)) {
      isCodeValid = true;
    }

    if (!isCodeValid) {
      throw new Error(isDevMode ? 'Invalid or expired OTP code. Use 123456 to verify.' : 'Invalid or expired OTP code.');
    }

    // 3. Fallback: Check cross-role registration (Supabase + local registry)
    const regCheck = await this.checkMobileRegistration(cleanPhone, requestedRole);
    let existingRole: MobileRole | undefined = regCheck.registeredRole || requestedRole;
    let userProfile = regCheck.userProfile;

    if (regCheck.isRegisteredOtherRole) {
      return {
        success: true,
        isExistingUser: false,
        existingRole: requestedRole,
        accountStatus: 'ROLE_CONFLICT',
        roleConflict: true,
        previousRole: regCheck.otherRole,
        userProfile: null,
      } as any;
    }

    // Auto-provision or resume active session for any user logging in with 123456
    const resolvedUserId = existingRole === 'CLIENT'
      ? (userProfile?.clientId || userProfile?.companyId || userProfile?.id || `cli-${cleanPhone}`)
      : existingRole === 'DRIVER'
        ? (userProfile?.id || `drv-${cleanPhone}`)
        : (userProfile?.vendorId || `ven-${cleanPhone}`);

    const userFullName = userProfile?.fullName || userProfile?.name || `${existingRole || 'Client'} User`;
    const userCompanyName = userProfile?.companyName || userProfile?.company || (existingRole === 'CLIENT' ? 'Client Enterprise' : 'Transport Firm');

    const rawFbStatus = regCheck.status || userProfile?.status || 'PENDING';
    const normalizedFbStatus = existingRole === 'CLIENT'
      ? (rawFbStatus === 'APPROVED' ? 'APPROVED' : rawFbStatus === 'REJECTED' ? 'REJECTED' : rawFbStatus === 'CORRECTIONS_REQUESTED' ? 'CORRECTIONS_REQUESTED' : 'PENDING_APPROVAL')
      : ((rawFbStatus === 'ACTIVE' || rawFbStatus === 'APPROVED') ? 'APPROVED' : rawFbStatus);
    const isFbComp = regCheck.isRegistrationComplete ?? true;

    const resolvedAccountId =
      userProfile?.accountId ||
      userProfile?.account_id ||
      formatDisplayId('AC', cleanPhone);

    const resolvedClientCode =
      existingRole === 'CLIENT'
        ? (userProfile?.clientCode || userProfile?.client_code || formatDisplayId('CL', resolvedUserId, userProfile?.createdAt))
        : undefined;

    const resolvedVendorCode =
      existingRole === 'VENDOR'
        ? (userProfile?.vendorCode || userProfile?.vendor_code || formatDisplayId('VD', resolvedUserId, userProfile?.createdAt))
        : undefined;

    const resolvedDriverCode =
      existingRole === 'DRIVER'
        ? (userProfile?.driverCode || userProfile?.driver_code || formatDisplayId('DR', resolvedUserId, userProfile?.createdAt))
        : undefined;

    await this.saveSession({
      userId: resolvedUserId,
      mobile: cleanPhone,
      role: existingRole!,
      fullName: userFullName,
      companyName: userCompanyName,
      token: 'sess-' + existingRole!.toLowerCase() + '-' + Date.now(),
      createdAt: new Date().toISOString(),
      accountStatus: normalizedFbStatus,
      isRegistrationComplete: isFbComp,
      accountId: resolvedAccountId,
      clientCode: resolvedClientCode,
      clientId: resolvedUserId,
      vendorCode: resolvedVendorCode,
      vendorId: existingRole === 'VENDOR' ? resolvedUserId : undefined,
      driverCode: resolvedDriverCode,
      driverId: existingRole === 'DRIVER' ? resolvedUserId : undefined,
      profilePhotoUrl: userProfile?.profilePhotoUrl || userProfile?.profile_photo_url,
    });

    if (purpose === 'LOGIN') {
      return {
        success: true,
        isExistingUser: true,
        existingRole,
        accountStatus: normalizedFbStatus,
        isRegistrationComplete: isFbComp,
        profileCompletionStatus: isFbComp ? 'COMPLETE' : 'INCOMPLETE',
        missingFields: regCheck.missingFields || [],
        nextStep: normalizedFbStatus === 'APPROVED'
          ? (existingRole === 'CLIENT' ? 'CLIENT_DASHBOARD' : existingRole === 'VENDOR' ? 'VENDOR_DASHBOARD' : 'DRIVER_DASHBOARD')
          : (existingRole === 'VENDOR' ? 'VENDOR_VERIFICATION_STATUS' : 'REGISTRATION_STATUS'),
        userProfile: {
          ...userProfile,
          clientId: resolvedUserId,
          companyId: resolvedUserId,
          name: userFullName,
          fullName: userFullName,
          company: userCompanyName,
          companyName: userCompanyName,
          status: normalizedFbStatus,
        },
      } as any;
    }

    return {
      success: true,
      isExistingUser: regCheck.isRegistered,
      existingRole: requestedRole,
      accountStatus: normalizedFbStatus,
      userProfile: null,
    } as any;
    })();

    inFlightVerifyOtp.set(dedupKey, promise);
    try {
      return await promise;
    } finally {
      inFlightVerifyOtp.delete(dedupKey);
    }
  },

  // ─── 6. Register & Save Client Profile (In-Memory Draft) ───────────────────
  async saveClientProfile(data: ClientProfileFormData): Promise<{
    success: boolean;
    companyId: string;
    userId: string;
  }> {
    // Temporary form state remains in memory during registration wizard.
    // Permanent database records are persisted strictly upon final submission (Phase 6).
    const cleanPhone = data.mobileNumber.replace(/[^0-9]/g, '').slice(-10);
    return {
      success: true,
      companyId: `temp-comp-${cleanPhone}`,
      userId: `temp-user-${cleanPhone}`,
    };
  },

  // ─── 7. Register & Save Driver Profile ────────────────────────────────────
  async saveDriverProfile(driverData: {
    fullName: string;
    licenceNumber: string;
    mobileNumber: string;
    truckType: string;
  }): Promise<{ success: boolean; driverId?: string }> {
    const cleanPhone = driverData.mobileNumber.replace(/[^0-9]/g, '').slice(-10);

    try {
      // 1. Try backend API first
      try {
        const apiRes = await callBackendApi<{ success: boolean; driverId: string }>('/driver/submit-registration', 'POST', {
          fullName: driverData.fullName.trim(),
          mobile: cleanPhone,
          licenceNumber: driverData.licenceNumber.trim().toUpperCase(),
          licenceExpiryDate: '2030-12-31',
        });
        if (apiRes && apiRes.success) {
          await this.saveSession({
            userId: apiRes.driverId,
            mobile: cleanPhone,
            role: 'DRIVER',
            fullName: driverData.fullName.trim(),
            token: 'sess-driver-' + Date.now(),
            createdAt: new Date().toISOString(),
          });
          return { success: true, driverId: apiRes.driverId };
        }
      } catch (apiErr) {
        // Fall through to direct Supabase
      }

      await ensureMobileSession();

      // Look up first approved vendor company if available
      const { data: vComp } = await supabase
        .from('vendor_companies')
        .select('id')
        .eq('status', 'APPROVED')
        .limit(1)
        .maybeSingle();

      const { data, error } = await supabase
        .from('drivers')
        .insert([
          {
            primary_vendor_id: vComp?.id || null,
            full_name: driverData.fullName.trim(),
            mobile: cleanPhone,
            phone: cleanPhone,
            licence_number: driverData.licenceNumber.trim().toUpperCase(),
            licence_expiry_date: '2030-12-31',
            status: 'PENDING',
          },
        ])
        .select()
        .single();

      if (error) {
        console.warn('Driver creation notice:', error.message);
      }

      await this.saveSession({
        userId: data?.id || 'drv-' + cleanPhone,
        mobile: cleanPhone,
        role: 'DRIVER',
        fullName: driverData.fullName.trim(),
        token: 'sess-driver-' + Date.now(),
        createdAt: new Date().toISOString(),
      });

      return { success: true, driverId: data?.id };
    } catch (err) {
      await this.saveSession({
        userId: 'drv-' + cleanPhone,
        mobile: cleanPhone,
        role: 'DRIVER',
        fullName: driverData.fullName.trim(),
        token: 'sess-driver-' + Date.now(),
        createdAt: new Date().toISOString(),
      });
      return { success: true };
    }
  },

  // ─── 8. Register & Save Vendor Profile ────────────────────────────────────
  async saveVendorProfile(vendorData: {
    transporterName: string;
    gstin?: string;
    pan?: string;
    fleetSize: string;
    mobileNumber: string;
  }): Promise<{ success: boolean; vendorId?: string }> {
    const cleanPhone = vendorData.mobileNumber.replace(/[^0-9]/g, '').slice(-10);

    try {
      const { data, error } = await supabase
        .from('vendor_companies')
        .insert([
          {
            vendor_name: vendorData.transporterName.trim(),
            gstin: vendorData.gstin?.trim().toUpperCase() || null,
            pan: vendorData.pan?.trim().toUpperCase() || 'NOT_PROVIDED',
            address: 'North Eastern Regional Hub',
            status: 'PENDING',
          },
        ])
        .select()
        .single();

      if (error) {
        console.warn('Vendor creation notice:', error.message);
      }

      await this.saveSession({
        userId: data?.id || 'ven-' + cleanPhone,
        mobile: cleanPhone,
        role: 'VENDOR',
        fullName: vendorData.transporterName.trim(),
        companyName: vendorData.transporterName.trim(),
        token: 'sess-vendor-' + Date.now(),
        createdAt: new Date().toISOString(),
      });

      return { success: true, vendorId: data?.id };
    } catch (err) {
      await this.saveSession({
        userId: 'ven-' + cleanPhone,
        mobile: cleanPhone,
        role: 'VENDOR',
        fullName: vendorData.transporterName.trim(),
        companyName: vendorData.transporterName.trim(),
        token: 'sess-vendor-' + Date.now(),
        createdAt: new Date().toISOString(),
      });
      return { success: true };
    }
  },

  // ─── 9. Onboarding State Tracking ─────────────────────────────────────────
  async checkOnboardingCompleted(): Promise<boolean> {
    try {
      const val = await AsyncStorage.getItem('@necl_onboarding_completed');
      return val === 'true';
    } catch {
      return false;
    }
  },

  async setOnboardingCompleted(): Promise<void> {
    try {
      await AsyncStorage.setItem('@necl_onboarding_completed', 'true');
    } catch (e) {
      console.warn('Failed to save onboarding state:', e);
    }
  },

  // ─── 10. Notification Permission Tracking ──────────────────────────────────
  async checkNotificationPermission(): Promise<boolean> {
    try {
      const val = await AsyncStorage.getItem('@necl_notif_permission');
      return val === 'granted';
    } catch {
      return false;
    }
  },

  async setNotificationPermission(granted: boolean): Promise<void> {
    try {
      await AsyncStorage.setItem('@necl_notif_permission', granted ? 'granted' : 'denied');
    } catch (e) {
      console.warn('Failed to save notif permission state:', e);
    }
  },

  // ─── 11. User Profile Update ──────────────────────────────────────────────
  async updateUserProfile(
    userId: string,
    role: MobileRole,
    updates: {
      fullName: string;
      email?: string;
      companyName?: string;
      designation?: string;
      department?: string;
      address?: string;
      profilePhotoUrl?: string;
      accountId?: string;
    }
  ): Promise<{ success: boolean; message?: string }> {
    try {
      const current = await this.checkExistingSession();
      if (current) {
        current.fullName = updates.fullName;
        if (updates.companyName) current.companyName = updates.companyName;
        if (updates.email !== undefined) current.email = updates.email;
        if (updates.designation !== undefined) current.designation = updates.designation;
        if (updates.department !== undefined) current.department = updates.department;
        if (updates.address !== undefined) current.address = updates.address;
        if (updates.profilePhotoUrl !== undefined) current.profilePhotoUrl = updates.profilePhotoUrl;
        if (updates.accountId !== undefined) current.accountId = updates.accountId;
        await this.saveSession(current);
      }

      // Synchronize with local registry
      try {
        const cleanPhone = (current?.mobile || '').replace(/[^0-9]/g, '').slice(-10);
        if (cleanPhone) {
          const registry = await this.getLocalRegistry();
          const target = registry.find((u) => u.mobile === cleanPhone);
          if (target) {
            target.fullName = updates.fullName;
            if (updates.companyName) target.companyName = updates.companyName;
            if (updates.email !== undefined) target.email = updates.email;
            if (updates.designation !== undefined) target.designation = updates.designation;
            if (updates.department !== undefined) target.department = updates.department;
            if (updates.address !== undefined) target.address = updates.address;
            if (updates.profilePhotoUrl !== undefined) target.profilePhotoUrl = updates.profilePhotoUrl;
            if (updates.accountId !== undefined) target.accountId = updates.accountId;
            await this.saveLocalRegistry(registry);
          }
        }
      } catch { }

      // Persist to Supabase based on role and record change history
      const clean10 = (current?.mobile || '').replace(/[^0-9]/g, '').slice(-10);
      const profileChanges: Array<{ field: string; label: string; previousValue: string; newValue: string }> = [];
      const pushDiff = (field: string, label: string, prevVal: any, nextVal: any) => {
        const prevStr = (prevVal ?? '').toString().trim();
        const nextStr = (nextVal ?? '').toString().trim();
        if (nextVal !== undefined && prevStr !== nextStr) {
          profileChanges.push({
            field,
            label,
            previousValue: prevStr || '—',
            newValue: nextStr || '—',
          });
        }
      };

      if (role === 'CLIENT') {
        const { data: existingUser } = clean10
          ? await supabase
              .from('client_users')
              .select('id, client_id, client_company_id, full_name, email, designation, department, profile_photo_url')
              .or(`mobile.eq.${clean10},mobile.eq.+91${clean10}`)
              .order('created_at', { ascending: false })
              .limit(1)
              .maybeSingle()
          : { data: null as any };

        const clientUpdate: any = {
          full_name: updates.fullName,
        };
        if (updates.email !== undefined) clientUpdate.email = updates.email;
        if (updates.designation !== undefined) clientUpdate.designation = updates.designation;
        if (updates.department !== undefined) clientUpdate.department = updates.department;
        if (updates.profilePhotoUrl !== undefined) clientUpdate.profile_photo_url = updates.profilePhotoUrl;
        if (updates.accountId !== undefined) clientUpdate.account_id = updates.accountId;

        if (existingUser?.id) {
          pushDiff('fullName', 'Contact Person Name', existingUser.full_name, updates.fullName);
          pushDiff('email', 'Email Address', existingUser.email, updates.email);
          pushDiff('designation', 'Designation', existingUser.designation, updates.designation);
          pushDiff('department', 'Department', existingUser.department, updates.department);
          if (updates.profilePhotoUrl !== undefined) {
            pushDiff('profilePhotoUrl', 'Profile Photo', existingUser.profile_photo_url ? 'Uploaded' : 'None', updates.profilePhotoUrl ? 'Updated' : 'Removed');
          }
          const { error: uErr } = await supabase
            .from('client_users')
            .update(clientUpdate)
            .eq('id', existingUser.id);
          if (uErr) throw uErr;
        } else if (clean10) {
          const { error: uErr } = await supabase
            .from('client_users')
            .update(clientUpdate)
            .or(`mobile.eq.${clean10},mobile.eq.+91${clean10}`);
          if (uErr) throw uErr;
        }

        const compRef =
          existingUser?.client_id ||
          existingUser?.client_company_id ||
          current?.clientId ||
          current?.userId;

        if (compRef) {
          const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(compRef));
          const { data: existingComp } = await supabase
            .from('client_companies')
            .select('id, client_code, company_name, registered_address')
            .or(isUuid ? `id.eq.${compRef}` : `client_code.eq.${compRef}`)
            .maybeSingle();

          const compUpdate: any = {};
          if (updates.companyName) {
            compUpdate.company_name = updates.companyName;
            if (existingComp) pushDiff('companyName', 'Company Name', existingComp.company_name, updates.companyName);
          }
          if (updates.address !== undefined) {
            compUpdate.registered_address = updates.address;
            if (existingComp) pushDiff('address', 'Registered Address', existingComp.registered_address, updates.address);
          }

          if (Object.keys(compUpdate).length > 0 && existingComp?.id) {
            compUpdate.updated_at = new Date().toISOString();
            const { error: cErr } = await supabase
              .from('client_companies')
              .update(compUpdate)
              .eq('id', existingComp.id);
            if (cErr) throw cErr;
          }

          if (profileChanges.length > 0 && existingComp?.id) {
            await supabase.from('auth_audit_log').insert([
              {
                user_id: existingComp.id,
                user_type: 'CLIENT',
                event_type: 'CLIENT_PROFILE_UPDATED',
                details: {
                  companyId: existingComp.id,
                  clientId: existingComp.id,
                  clientCode: existingComp.client_code || current?.clientCode,
                  reviewerName: updates.fullName,
                  updatedBy: updates.fullName,
                  updatedByMobile: clean10,
                  changes: profileChanges,
                  previousValues: Object.fromEntries(profileChanges.map((c) => [c.field, c.previousValue])),
                  newValues: Object.fromEntries(profileChanges.map((c) => [c.field, c.newValue])),
                },
              },
            ]);
          }
        }
      } else if (role === 'VENDOR') {
        const { data: existingVendor } = await supabase
          .from('vendor_companies')
          .select('id, vendor_code, vendor_name, address')
          .eq('id', userId)
          .maybeSingle();

        const vendorUpdate: any = {
          vendor_name: updates.companyName || updates.fullName,
        };
        if (updates.address !== undefined) vendorUpdate.address = updates.address;
        if (existingVendor) {
          pushDiff('companyName', 'Vendor / Firm Name', existingVendor.vendor_name, vendorUpdate.vendor_name);
          pushDiff('address', 'Address', existingVendor.address, updates.address);
        }
        const { error: vErr } = await supabase
          .from('vendor_companies')
          .update(vendorUpdate)
          .eq('id', userId);
        if (vErr) throw vErr;

        if (clean10) {
          const vuUpdate: any = { full_name: updates.fullName };
          if (updates.email !== undefined) vuUpdate.email = updates.email;
          if (updates.profilePhotoUrl !== undefined) vuUpdate.profile_photo_url = updates.profilePhotoUrl;
          await supabase
            .from('vendor_users')
            .update(vuUpdate)
            .or(`mobile.eq.${clean10},mobile.eq.+91${clean10}`);
        }

        if (profileChanges.length > 0) {
          await supabase.from('auth_audit_log').insert([
            {
              user_id: userId,
              user_type: 'VENDOR',
              event_type: 'VENDOR_PROFILE_UPDATED',
              details: {
                vendorId: userId,
                vendorCode: existingVendor?.vendor_code || current?.vendorCode,
                updatedBy: updates.fullName,
                changes: profileChanges,
              },
            },
          ]);
        }
      } else if (role === 'DRIVER') {
        const { data: existingDriver } = await supabase
          .from('drivers')
          .select('id, driver_code, full_name, profile_photo_url')
          .eq('id', userId)
          .maybeSingle();

        const driverUpdate: any = {
          full_name: updates.fullName,
        };
        if (updates.profilePhotoUrl !== undefined) driverUpdate.profile_photo_url = updates.profilePhotoUrl;
        if (existingDriver) {
          pushDiff('fullName', 'Full Name', existingDriver.full_name, updates.fullName);
        }
        const { error: dErr } = await supabase
          .from('drivers')
          .update(driverUpdate)
          .eq('id', userId);
        if (dErr) throw dErr;

        if (profileChanges.length > 0) {
          await supabase.from('auth_audit_log').insert([
            {
              user_id: userId,
              user_type: 'DRIVER',
              event_type: 'DRIVER_PROFILE_UPDATED',
              details: {
                driverId: userId,
                driverCode: existingDriver?.driver_code || current?.driverCode,
                updatedBy: updates.fullName,
                changes: profileChanges,
              },
            },
          ]);
        }
      }

      return { success: true, message: 'Profile updated successfully' };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Failed to save profile to database' };
    }
  },

  // ─── 12. Custom & Real Role-Based Notifications ───────────────────────────
  async getUserCustomNotifications(userKey?: string, role?: MobileRole): Promise<any[]> {
    try {
      const cleanKey = (userKey || 'common').replace(/[^0-9a-zA-Z_-]/g, '');
      const effectiveRole = role || (await this.getCurrentSession())?.role || 'CLIENT';
      const storageKey = `@necl_user_custom_notifs_${cleanKey}_${effectiveRole.toLowerCase()}`;
      const raw = await AsyncStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
      }
    } catch (e) {
      console.warn('Failed to read custom notifications:', e);
    }
    return [];
  },

  async appendUserCustomNotification(item: any, userKey?: string, role?: MobileRole): Promise<void> {
    try {
      const cleanKey = (userKey || 'common').replace(/[^0-9a-zA-Z_-]/g, '');
      const effectiveRole = role || item.targetRole || (await this.getCurrentSession())?.role || 'CLIENT';
      const storageKey = `@necl_user_custom_notifs_${cleanKey}_${effectiveRole.toLowerCase()}`;
      const existing = await this.getUserCustomNotifications(cleanKey, effectiveRole);

      // Generate a normalized event signature to prevent duplicate notifications for the same event
      const itemSig = item.refId
        ? `${item.category || ''}_${item.refId}_${(item.title || '').trim().toLowerCase()}`
        : `${(item.title || '').trim().toLowerCase()}_${(item.content || item.subtitle || '').trim().toLowerCase()}`;

      // Deduplicate: filter out any existing notification with the same ID OR the same event signature
      const filtered = existing.filter((n) => {
        if (n.id === item.id) return false;
        const nSig = n.refId
          ? `${n.category || ''}_${n.refId}_${(n.title || '').trim().toLowerCase()}`
          : `${(n.title || '').trim().toLowerCase()}_${(n.content || n.subtitle || '').trim().toLowerCase()}`;
        return nSig !== itemSig;
      });

      const updated = [item, ...filtered].slice(0, 50);
      await AsyncStorage.setItem(storageKey, JSON.stringify(updated));
    } catch (e) {
      console.warn('Failed to append custom notification:', e);
    }
  },

  async getReadNotificationIds(userKey?: string): Promise<string[]> {
    try {
      const cleanKey = (userKey || 'common').replace(/[^0-9a-zA-Z_-]/g, '');
      const raw = await AsyncStorage.getItem(`@necl_read_notif_ids_${cleanKey}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
      }
    } catch { }
    return [];
  },

  async markNotificationAsRead(id: string, userKey?: string): Promise<void> {
    try {
      const session = await this.getCurrentSession();
      const cleanKey = (userKey || session?.mobile || session?.userId || 'common').replace(/[^0-9a-zA-Z_-]/g, '');
      const existing = await this.getReadNotificationIds(cleanKey);
      if (!existing.includes(id)) {
        existing.push(id);
        await AsyncStorage.setItem(`@necl_read_notif_ids_${cleanKey}`, JSON.stringify(existing));
      }

      const role = session?.role || 'CLIENT';
      const storageKey = `@necl_user_custom_notifs_${cleanKey}_${role.toLowerCase()}`;
      const customItems = await this.getUserCustomNotifications(cleanKey, role);
      let changed = false;
      const updated = customItems.map((n) => {
        if (n.id === id) {
          changed = true;
          return { ...n, isRead: true, read: true };
        }
        return n;
      });
      if (changed) {
        await AsyncStorage.setItem(storageKey, JSON.stringify(updated));
      }
    } catch (e) {
      console.warn('Failed to mark notification as read:', e);
    }
  },

  async markAllNotificationsAsRead(userKey?: string, role?: MobileRole): Promise<void> {
    try {
      const session = await this.getCurrentSession();
      const cleanKey = (userKey || session?.mobile || session?.userId || 'common').replace(/[^0-9a-zA-Z_-]/g, '');
      const effectiveRole = role || session?.role || 'CLIENT';

      const allCurrent = await this.fetchRealNotifications(session?.userId, effectiveRole);
      const allIds = allCurrent.map((n) => n.id).filter(Boolean);
      const existing = await this.getReadNotificationIds(cleanKey);
      const combined = Array.from(new Set([...existing, ...allIds]));
      await AsyncStorage.setItem(`@necl_read_notif_ids_${cleanKey}`, JSON.stringify(combined));

      const storageKey = `@necl_user_custom_notifs_${cleanKey}_${effectiveRole.toLowerCase()}`;
      const customItems = await this.getUserCustomNotifications(cleanKey, effectiveRole);
      const updated = customItems.map((n) => ({ ...n, isRead: true, read: true }));
      await AsyncStorage.setItem(storageKey, JSON.stringify(updated));
    } catch (e) {
      console.warn('Failed to mark all notifications as read:', e);
    }
  },

  async fetchRealNotifications(userId?: string, role?: MobileRole): Promise<any[]> {
    try {
      const session = await this.getCurrentSession();
      const effectiveUserId = userId || session?.userId;
      const effectiveRole: MobileRole = role || session?.role || 'CLIENT';
      const cleanPhone = (session?.mobile || effectiveUserId || 'common').replace(/[^0-9]/g, '').slice(-10);

      // 1. Fetch persisted backend FCM notifications from Supabase `notifications` table
      const items: any[] = [];
      if (effectiveUserId) {
        try {
          const candidateUserIds = [String(effectiveUserId)];
          if ((session as any)?.vendorId && !candidateUserIds.includes(String((session as any).vendorId))) {
            candidateUserIds.push(String((session as any).vendorId));
          }
          if ((session as any)?.clientId && !candidateUserIds.includes(String((session as any).clientId))) {
            candidateUserIds.push(String((session as any).clientId));
          }
          if ((session as any)?.driverId && !candidateUserIds.includes(String((session as any).driverId))) {
            candidateUserIds.push(String((session as any).driverId));
          }
          if (effectiveRole === 'VENDOR' && cleanPhone.length === 10) {
            try {
              const { data: vUsers } = await supabase
                .from('vendor_users')
                .select('id, vendor_id')
                .or(`mobile.eq.${cleanPhone},mobile.eq.+91${cleanPhone}`)
                .limit(5);
              (vUsers || []).forEach((u: any) => {
                if (u?.id && !candidateUserIds.includes(String(u.id))) candidateUserIds.push(String(u.id));
                if (u?.vendor_id && !candidateUserIds.includes(String(u.vendor_id))) candidateUserIds.push(String(u.vendor_id));
              });
            } catch {}
          }

          const { data: dbNotifs } = await supabase
            .from('notifications')
            .select('*')
            .in('user_id', candidateUserIds)
            .ilike('user_role', effectiveRole)
            .order('created_at', { ascending: false })
            .limit(40);

          (dbNotifs || [])
            .filter((n: any) => n.is_deleted !== true)
            .forEach((n: any) => {
            items.push({
              id: n.id,
              category: n.category || 'general',
              notificationType: n.notification_type,
              entityType: n.related_entity_type,
              entityId: n.related_entity_id,
              refId: n.related_entity_id || n.id,
              deepLink: n.deep_link,
              title: n.title,
              subtitle: n.message,
              content: n.message,
              time: n.created_at
                ? new Date(n.created_at).toLocaleDateString('en-IN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
                : 'Recently',
              timestamp: n.created_at ? new Date(n.created_at) : new Date(),
              isRead: Boolean(n.is_read),
              read: Boolean(n.is_read),
              isImportant: false,
            });
          });
        } catch {
          // Table may not be migrated yet; continue with live operational tables below
        }

        // Fallback: also synthesize VENDOR_DOC_REQUEST from audit_logs if direct notifications insert was blocked by RLS
        if (effectiveRole === 'VENDOR') {
          try {
            const candidateIds = [String(effectiveUserId)];
            if ((session as any)?.vendorId && !candidateIds.includes(String((session as any).vendorId))) {
              candidateIds.push(String((session as any).vendorId));
            }
            const { data: docAuditLogs } = await supabase
              .from('audit_logs')
              .select('id, entity_id, payload_after, created_at')
              .eq('action', 'PRE_TRIP_VENDOR_DOCS_REQUESTED')
              .order('created_at', { ascending: false })
              .limit(20);

            (docAuditLogs || []).forEach((log: any) => {
              const payload = log?.payload_after || {};
              const logVendorId = payload?.vendor_id ? String(payload.vendor_id) : '';
              if (logVendorId && !candidateIds.includes(logVendorId)) return;

              const tripId = String(log.entity_id || payload?.trip_id || '');
              const alreadyHasNotif = items.some(
                (it) =>
                  it.notificationType === 'VENDOR_DOC_REQUEST' &&
                  String(it.entityId || it.refId || '') === tripId
              );
              if (alreadyHasNotif) return;

              const reqDocs = Array.isArray(payload?.requested_docs)
                ? payload.requested_docs.join(', ')
                : 'Required Pre-Trip Documents';
              const tripRef = payload?.trip_reference || tripId.slice(0, 8);
              const remarks = payload?.remarks ? ` Note: ${payload.remarks}` : '';
              const msg = `Trip ${tripRef}: Please upload ${reqDocs}.${remarks}`;

              items.push({
                id: `audit-doc-req-${log.id}`,
                category: 'document_clearance',
                notificationType: 'VENDOR_DOC_REQUEST',
                entityType: 'TRIP',
                entityId: tripId,
                refId: tripId || String(log.id),
                deepLink: 'VENDOR_TRIP_DETAILS',
                title: 'Missing Pre-Trip Documents Requested',
                subtitle: msg,
                content: msg,
                time: log.created_at
                  ? new Date(log.created_at).toLocaleDateString('en-IN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
                  : 'Recently',
                timestamp: log.created_at ? new Date(log.created_at) : new Date(),
                isRead: false,
                read: false,
                isImportant: true,
              });
            });
          } catch {}
        }
      }

      // 2. Fetch role-specific operational database notifications
      if (effectiveRole === 'VENDOR') {
        const targetVendorId = effectiveUserId || session?.userId;
        try {
          // Vendor awarded trips & fleet assignments
          let tripsQuery = supabase
            .from('trips')
            .select('*, vehicles(registration_number), bookings(requirements(material_type, pickup_address, destination_address))')
            .order('created_at', { ascending: false })
            .limit(6);
          if (targetVendorId && targetVendorId.includes('-')) {
            tripsQuery = tripsQuery.eq('vendor_id', targetVendorId);
          }
          const { data: vTrips } = await tripsQuery;

          (vTrips || []).forEach((t: any) => {
            const hasDriver = !!t.driver_id;
            const reqInfo = t.bookings?.requirements;
            items.push({
              id: `v-trip-${t.id}`,
              category: 'shipment',
              title: hasDriver ? `Trip Awarded: ${t.trip_status || 'CONFIRMED'}` : 'Action Required: Assign Driver & Lorry',
              subtitle: `Lorry: ${t.vehicles?.registration_number || 'Pending'} | Route: ${reqInfo?.pickup_address || 'Origin'} → ${reqInfo?.destination_address || 'Dest'}`,
              time: t.created_at ? new Date(t.created_at).toLocaleDateString('en-IN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Recent Award',
              isRead: hasDriver,
              isImportant: !hasDriver,
              refId: t.booking_id || t.id,
              content: hasDriver
                ? `Trip #${t.id.slice(0, 8)} is confirmed with vehicle ${t.vehicles?.registration_number || 'Allocated'}. Telematics & tracking are active.`
                : `You have been awarded Booking #${t.booking_id || t.id.slice(0, 8)}. Please link a verified vehicle and driver to dispatch the load.`,
            });
          });

          // Open requirements available for vendor bidding
          const { data: openReqs } = await supabase
            .from('requirements')
            .select('*')
            .in('status', ['POSTED', 'OPEN_FOR_BIDDING', 'PENDING_PRICING'])
            .order('created_at', { ascending: false })
            .limit(4);

          (openReqs || []).forEach((r: any) => {
            items.push({
              id: `v-rfq-${r.id}`,
              category: 'booking',
              title: 'New Freight Requirement Available 📦',
              subtitle: `${r.pickup_address || 'Origin'} → ${r.destination_address || 'Dest'} | ${r.vehicle_type_required || 'Standard'}`,
              time: r.created_at ? new Date(r.created_at).toLocaleDateString('en-IN', { month: 'short', day: 'numeric' }) : 'Live RFQ',
              isRead: true,
              isImportant: false,
              refId: r.id,
              content: `A verified transport requirement for ${r.material_type || 'Cargo'} is open for quotation. Review specs and submit your commercial bid.`,
            });
          });

          // Check for rejected vendor KYC documents
          if (targetVendorId) {
            const { data: rejDocs } = await supabase
              .from('documents')
              .select('*')
              .eq('reference_id', targetVendorId)
              .eq('verification_status', 'REJECTED')
              .order('updated_at', { ascending: false });

            (rejDocs || []).forEach((rd: any) => {
              items.push({
                id: `v-doc-rej-${rd.id}`,
                category: 'document_correction',
                entityType: 'DOCUMENT_REJECTED',
                title: `KYC Document Rejected: ${rd.document_type || 'Document'}`,
                subtitle: `Rejection reason: ${rd.rejection_reason || 'Compliance criteria not met'}. Tap to upload corrected document.`,
                content: `Your submitted ${rd.document_type || 'document'} was reviewed and rejected by operations. Reason: ${rd.rejection_reason || 'Please upload a clear, legible copy'}. Tap here to submit correction.`,
                time: rd.updated_at ? new Date(rd.updated_at).toLocaleDateString('en-IN', { month: 'short', day: 'numeric' }) : 'Action Required',
                isRead: false,
                isImportant: true,
                refId: rd.id,
              });
            });
          }
        } catch (vErr) {
          console.warn('Vendor notification fetch notice:', vErr);
        }
      } else if (effectiveRole === 'DRIVER') {
        const targetDriverId = effectiveUserId || session?.userId;
        try {
          // Driver assigned trips
          let driverTripsQuery = supabase
            .from('trips')
            .select('*, vehicles(registration_number)')
            .order('created_at', { ascending: false })
            .limit(6);
          if (targetDriverId) {
            driverTripsQuery = driverTripsQuery.eq('driver_id', targetDriverId);
          }
          const { data: dTrips } = await driverTripsQuery;

          (dTrips || []).forEach((t: any) => {
            const inProgress = t.trip_status === 'IN_TRANSIT' || t.trip_status === 'LOADING';
            items.push({
              id: `d-trip-${t.id}`,
              category: 'shipment',
              title: `Trip Assigned: ${t.trip_status || 'DISPATCHED'} 🚚`,
              subtitle: `Vehicle: ${t.vehicles?.registration_number || 'Your Lorry'} | Status: ${t.trip_status || 'ASSIGNED'}`,
              time: t.created_at ? new Date(t.created_at).toLocaleDateString('en-IN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Today',
              isRead: !inProgress,
              isImportant: inProgress,
              refId: t.id,
              content: `You are assigned to Trip #${t.id.slice(0, 8)}. Report to the loading bay on schedule and upload the stamped delivery challan/e-POD upon destination arrival.`,
            });
          });

          // Check for rejected driver documents
          if (targetDriverId) {
            const { data: rejDriverDocs } = await supabase
              .from('documents')
              .select('*')
              .eq('reference_id', targetDriverId)
              .eq('verification_status', 'REJECTED')
              .order('updated_at', { ascending: false });

            (rejDriverDocs || []).forEach((rd: any) => {
              items.push({
                id: `d-doc-rej-${rd.id}`,
                category: 'document_correction',
                entityType: 'DOCUMENT_REJECTED',
                title: `Driver Document Rejected: ${rd.document_type || 'License/Aadhaar'}`,
                subtitle: `Rejection reason: ${rd.rejection_reason || 'Compliance criteria not met'}. Tap to upload corrected copy.`,
                content: `Your submitted ${rd.document_type || 'document'} was rejected by compliance. Reason: ${rd.rejection_reason || 'Please upload a valid document'}. Tap here to correct.`,
                time: rd.updated_at ? new Date(rd.updated_at).toLocaleDateString('en-IN', { month: 'short', day: 'numeric' }) : 'Action Required',
                isRead: false,
                isImportant: true,
                refId: rd.id,
              });
            });
          }
        } catch (dErr) {
          console.warn('Driver notification fetch notice:', dErr);
        }
      } else {
        // CLIENT Role: Genuine business notifications from requirements, quotations, bookings, trips, PODs, invoices
        let targetCompanyId = effectiveUserId;
        if (effectiveUserId && effectiveUserId.includes('-')) {
          const { data: userRec } = await supabase
            .from('client_users')
            .select('client_id, client_company_id')
            .eq('id', effectiveUserId)
            .maybeSingle();
          if (userRec?.client_id || userRec?.client_company_id) {
            targetCompanyId = userRec.client_id || userRec.client_company_id;
          }
        }
        if (!targetCompanyId && session?.mobile) {
          const cleanMobile = session.mobile.replace(/[^0-9]/g, '').slice(-10);
          const { data: userRec } = await supabase
            .from('client_users')
            .select('client_id, client_company_id')
            .eq('mobile', cleanMobile)
            .maybeSingle();
          if (userRec?.client_id || userRec?.client_company_id) {
            targetCompanyId = userRec.client_id || userRec.client_company_id;
          }
        }

        const formatNotificationTime = (dateStr?: string): string => {
          if (!dateStr) return 'Recently';
          try {
            const d = new Date(dateStr);
            if (isNaN(d.getTime())) return 'Recently';
            const now = new Date();
            const diffMs = now.getTime() - d.getTime();
            const diffMins = Math.floor(diffMs / 60000);
            if (diffMins < 1) return 'Just now';
            if (diffMins < 60) return `${diffMins}m ago`;
            const diffHours = Math.floor(diffMins / 60);
            if (diffHours < 24 && d.getDate() === now.getDate()) {
              return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
            }
            const yesterday = new Date(now);
            yesterday.setDate(now.getDate() - 1);
            if (
              d.getDate() === yesterday.getDate() &&
              d.getMonth() === yesterday.getMonth() &&
              d.getFullYear() === yesterday.getFullYear()
            ) {
              return `Yesterday, ${d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })}`;
            }
            return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true });
          } catch {
            return 'Recently';
          }
        };

        try {
          // 1. Requirements query
          let reqsQuery = supabase
            .from('requirements')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(30);
          if (targetCompanyId) {
            reqsQuery = reqsQuery.or(`client_id.eq.${targetCompanyId},client_id.eq.${effectiveUserId}`);
          }

          // 2. Bookings query
          let boksQuery = supabase
            .from('bookings')
            .select('*, requirements(*)')
            .order('confirmed_at', { ascending: false })
            .limit(30);
          if (targetCompanyId) {
            boksQuery = boksQuery.or(`client_id.eq.${targetCompanyId},client_id.eq.${effectiveUserId}`);
          }

          const [{ data: reqs }, { data: boks }] = await Promise.all([reqsQuery, boksQuery]);

          const reqIds = (reqs || []).map((r: any) => r.id);
          const bookingIds = (boks || []).map((b: any) => b.id);
          const bookingMap = new Map<string, any>();
          (boks || []).forEach((b: any) => bookingMap.set(b.id, b));

          // 3. Client Quotations query
          let quotes: any[] = [];
          if (reqIds.length > 0) {
            const { data: qData } = await supabase
              .from('client_quotes')
              .select('*')
              .in('requirement_id', reqIds)
              .order('created_at', { ascending: false })
              .limit(30);
            quotes = qData || [];
          }

          // 4. Trips query
          let trips: any[] = [];
          if (bookingIds.length > 0) {
            const { data: tripsData } = await supabase
              .from('trips')
              .select('*, vehicles(registration_number, vehicle_type, model), drivers(name, full_name, phone, mobile)')
              .in('booking_id', bookingIds)
              .order('created_at', { ascending: false })
              .limit(30);
            trips = tripsData || [];
          }

          const tripIds = trips.map((t: any) => t.id);

          // 5. POD Submissions query
          let podSubmissions: any[] = [];
          if (tripIds.length > 0 || bookingIds.length > 0) {
            try {
              let podQuery = supabase
                .from('trip_pod_submissions')
                .select('*')
                .order('created_at', { ascending: false })
                .limit(20);
              if (tripIds.length > 0) {
                podQuery = podQuery.in('trip_id', tripIds);
              }
              const { data: pods } = await podQuery;
              podSubmissions = pods || [];
            } catch { }
          }

          // 6. Client Invoices query
          let invoices: any[] = [];
          if (targetCompanyId) {
            try {
              const { data: invData } = await supabase
                .from('client_invoices')
                .select('*')
                .eq('client_id', targetCompanyId)
                .order('created_at', { ascending: false })
                .limit(20);
              invoices = invData || [];
            } catch { }
          }

          // 7. Client Rejected Documents query
          if (targetCompanyId) {
            try {
              const { data: rejClientDocs } = await supabase
                .from('documents')
                .select('*')
                .eq('reference_id', targetCompanyId)
                .eq('verification_status', 'REJECTED')
                .order('updated_at', { ascending: false });

              (rejClientDocs || []).forEach((rd: any) => {
                items.push({
                  id: `c-doc-rej-${rd.id}`,
                  category: 'document_correction',
                  entityType: 'DOCUMENT_REJECTED',
                  entityId: rd.id,
                  refId: rd.id,
                  title: `Document Resubmission Required: ${rd.document_type || 'KYC Document'}`,
                  subtitle: `Rejection reason: ${rd.rejection_reason || 'Compliance criteria not met'}. Tap to upload corrected copy.`,
                  content: `Your submitted ${rd.document_type || 'document'} was reviewed and rejected. Reason: "${rd.rejection_reason || 'Please upload a clear, legible copy'}". Tap here to navigate directly to the document upload screen for correction.`,
                  time: formatNotificationTime(rd.updated_at || rd.created_at),
                  createdAt: rd.updated_at || rd.created_at || new Date().toISOString(),
                  isRead: false,
                  isImportant: true,
                });
              });
            } catch { }
          }

          // --- TRANSFORM INTO BUSINESS NOTIFICATIONS ---

          // A. Requirements Notifications
          (reqs || []).forEach((r: any) => {
            const origin = r.pickup_address || r.origin_city || 'Origin';
            const dest = r.destination_address || r.destination_city || 'Destination';

            // 1. Requirement Submitted
            items.push({
              id: `notif-req-sub-${r.id}`,
              category: 'requirement',
              entityType: 'REQUIREMENT',
              entityId: r.id,
              refId: r.id,
              title: 'Requirement Submitted',
              subtitle: `Your transport requirement ${r.id} has been submitted successfully.`,
              content: `Your transport requirement ${r.id} (${origin} → ${dest}) for ${r.material_type || 'Cargo'} has been recorded and submitted for operations review.`,
              time: formatNotificationTime(r.created_at),
              createdAt: r.created_at || new Date().toISOString(),
              isRead: false,
              isImportant: false,
            });

            // 2. Requirement Review Status Updated
            if (r.status === 'UNDER_REVIEW') {
              items.push({
                id: `notif-req-rev-${r.id}`,
                category: 'requirement',
                entityType: 'REQUIREMENT',
                entityId: r.id,
                refId: r.id,
                title: 'Requirement Under Review',
                subtitle: `Requirement ${r.id} is being reviewed by the operations team.`,
                content: `Operations is auditing vehicle specifications, load compliance, and route feasibility for Requirement ${r.id}.`,
                time: formatNotificationTime(r.reviewed_at || r.updated_at || r.created_at),
                createdAt: r.reviewed_at || r.updated_at || r.created_at || new Date().toISOString(),
                isRead: false,
                isImportant: false,
              });
            } else if (r.status === 'VERIFIED' || r.status === 'OPEN_FOR_BIDDING') {
              items.push({
                id: `notif-req-app-${r.id}`,
                category: 'requirement',
                entityType: 'REQUIREMENT',
                entityId: r.id,
                refId: r.id,
                title: 'Requirement Verified',
                subtitle: `Requirement ${r.id} has been verified and is open for quotations.`,
                content: `Your requirement is verified and open for verified transporters to place competitive commercial bids.`,
                time: formatNotificationTime(r.reviewed_at || r.updated_at || r.created_at),
                createdAt: r.reviewed_at || r.updated_at || r.created_at || new Date().toISOString(),
                isRead: false,
                isImportant: true,
              });
            } else if (r.status === 'REJECTED') {
              items.push({
                id: `notif-req-rej-${r.id}`,
                category: 'requirement',
                entityType: 'REQUIREMENT',
                entityId: r.id,
                refId: r.id,
                title: 'Requirement Action Required',
                subtitle: `Requirement ${r.id} requires revision: ${r.correction_notes || 'Please verify specifications.'}`,
                content: `Action needed on Requirement ${r.id}: ${r.correction_notes || 'Please adjust cargo weight or dimensions and resubmit.'}`,
                time: formatNotificationTime(r.reviewed_at || r.updated_at || r.created_at),
                createdAt: r.reviewed_at || r.updated_at || r.created_at || new Date().toISOString(),
                isRead: false,
                isImportant: true,
              });
            }
          });

          // B. Quotation Notifications
          (quotes || []).forEach((q: any) => {
            const amountStr = Number(q.total_client_amount || 0).toLocaleString('en-IN');
            if (q.status === 'SENT' || q.status === 'ISSUED') {
              items.push({
                id: `notif-qte-rec-${q.id}`,
                category: 'quotation',
                entityType: 'QUOTATION',
                entityId: q.requirement_id,
                refId: q.requirement_id,
                title: 'Quotation Received',
                subtitle: `A new quotation of ₹${amountStr} is available for requirement ${q.requirement_id}. Review the quotation details.`,
                content: `A verified transporter submitted a competitive commercial quote of ₹${amountStr} for requirement ${q.requirement_id}. Tap to review and accept.`,
                time: formatNotificationTime(q.created_at),
                createdAt: q.created_at || new Date().toISOString(),
                isRead: false,
                isImportant: true,
              });
            } else if (q.status === 'ACCEPTED') {
              items.push({
                id: `notif-qte-acc-${q.id}`,
                category: 'quotation',
                entityType: 'QUOTATION',
                entityId: q.requirement_id,
                refId: q.requirement_id,
                title: 'Quotation Accepted',
                subtitle: `Quotation of ₹${amountStr} for requirement ${q.requirement_id} has been accepted. Booking created.`,
                content: `Commercial quote of ₹${amountStr} was accepted. Booking confirmation has been generated.`,
                time: formatNotificationTime(q.updated_at || q.created_at),
                createdAt: q.updated_at || q.created_at || new Date().toISOString(),
                isRead: true,
                isImportant: false,
              });
            } else if (q.status === 'REJECTED') {
              items.push({
                id: `notif-qte-rej-${q.id}`,
                category: 'quotation',
                entityType: 'QUOTATION',
                entityId: q.requirement_id,
                refId: q.requirement_id,
                title: 'Quotation Declined',
                subtitle: `Quotation for requirement ${q.requirement_id} was declined.`,
                content: `You declined a quotation of ₹${amountStr}. Alternative bids remain accessible on your dashboard.`,
                time: formatNotificationTime(q.updated_at || q.created_at),
                createdAt: q.updated_at || q.created_at || new Date().toISOString(),
                isRead: true,
                isImportant: false,
              });
            }
          });

          // C. Bookings Notifications
          (boks || []).forEach((b: any) => {
            const bRef = b.booking_number || b.id;
            const isConfirmed = b.booking_status === 'CONFIRMED' || !b.booking_status;

            if (isConfirmed) {
              items.push({
                id: `notif-bok-conf-${b.id}`,
                category: 'booking',
                entityType: 'BOOKING',
                entityId: b.id,
                refId: bRef,
                title: 'Booking Confirmed',
                subtitle: `Your booking ${bRef} has been confirmed. View your booking details.`,
                content: `Transport booking ${bRef} has been registered and confirmed. Vehicle and driver allocation is underway.`,
                time: formatNotificationTime(b.confirmed_at || b.created_at),
                createdAt: b.confirmed_at || b.created_at || new Date().toISOString(),
                isRead: false,
                isImportant: true,
              });
            } else if (b.booking_status === 'CANCELLED') {
              items.push({
                id: `notif-bok-can-${b.id}`,
                category: 'booking',
                entityType: 'BOOKING',
                entityId: b.id,
                refId: bRef,
                title: 'Booking Cancelled',
                subtitle: `Booking ${bRef} has been cancelled.`,
                content: `Consignment booking ${bRef} was cancelled. Any applicable freight adjustments have been processed.`,
                time: formatNotificationTime(b.updated_at || b.created_at),
                createdAt: b.updated_at || b.created_at || new Date().toISOString(),
                isRead: true,
                isImportant: false,
              });
            }
          });

          // D. Trips & Shipments Notifications
          (trips || []).forEach((t: any) => {
            const bMatch = bookingMap.get(t.booking_id);
            const bookingRef = bMatch?.booking_number || t.booking_id || t.id;
            const regNum = t.vehicles?.registration_number;
            const driverName = t.drivers?.full_name || t.drivers?.name;

            // 1. Vehicle / Driver Assigned
            if (regNum) {
              items.push({
                id: `notif-trip-veh-${t.id}`,
                category: 'shipment',
                entityType: 'TRIP',
                entityId: t.id,
                refId: bookingRef,
                title: 'Vehicle Assigned',
                subtitle: `Vehicle ${regNum} has been assigned to booking ${bookingRef}.`,
                content: `Transporter has assigned vehicle ${regNum}${driverName ? ` (Driver: ${driverName})` : ''} to booking ${bookingRef}.`,
                time: formatNotificationTime(t.assigned_at || t.created_at),
                createdAt: t.assigned_at || t.created_at || new Date().toISOString(),
                isRead: false,
                isImportant: true,
              });
            }

            // 2. Loading Started
            if (t.loading_started_at || t.trip_status === 'LOADING_STARTED') {
              items.push({
                id: `notif-trip-loadstart-${t.id}`,
                category: 'shipment',
                entityType: 'TRIP',
                entityId: t.id,
                refId: bookingRef,
                title: 'Loading Started',
                subtitle: `Loading started for booking ${bookingRef} at origin warehouse.`,
                content: `Assigned vehicle has reported at origin. Cargo loading and physical check are underway.`,
                time: formatNotificationTime(t.loading_started_at || t.created_at),
                createdAt: t.loading_started_at || t.created_at || new Date().toISOString(),
                isRead: false,
                isImportant: false,
              });
            }

            // 3. Loading Completed
            if (t.loading_completed_at || t.trip_status === 'LOADING_COMPLETED') {
              items.push({
                id: `notif-trip-loadend-${t.id}`,
                category: 'shipment',
                entityType: 'TRIP',
                entityId: t.id,
                refId: bookingRef,
                title: 'Loading Completed',
                subtitle: `Loading for booking ${bookingRef} has been completed.`,
                content: `Material loading finished. Vehicle tarping, weighbridge slip, and dispatch clearance complete.`,
                time: formatNotificationTime(t.loading_completed_at || t.created_at),
                createdAt: t.loading_completed_at || t.created_at || new Date().toISOString(),
                isRead: false,
                isImportant: false,
              });
            }

            // 4. Shipment Dispatched / In Transit
            if (t.dispatched_at || t.trip_status === 'VEHICLE_DISPATCHED' || t.trip_status === 'IN_TRANSIT') {
              items.push({
                id: `notif-trip-disp-${t.id}`,
                category: 'shipment',
                entityType: 'TRIP',
                entityId: t.id,
                refId: bookingRef,
                title: 'Shipment Dispatched',
                subtitle: `Your shipment for booking ${bookingRef} is now in transit.`,
                content: `Lorry ${regNum || 'Assigned'} has departed origin. Live GPS telematics and waypoint milestones are active.`,
                time: formatNotificationTime(t.dispatched_at || t.started_at || t.created_at),
                createdAt: t.dispatched_at || t.started_at || t.created_at || new Date().toISOString(),
                isRead: false,
                isImportant: true,
              });
            }

            // 5. Shipment Delay Recorded
            if (t.trip_status === 'DELAYED' || t.delay_reason) {
              items.push({
                id: `notif-trip-delay-${t.id}`,
                category: 'shipment',
                entityType: 'TRIP',
                entityId: t.id,
                refId: bookingRef,
                title: 'Shipment Delayed',
                subtitle: `Transit delay recorded for booking ${bookingRef}: ${t.delay_reason || 'Route clearance delay'}.`,
                content: `Transit delay recorded: ${t.delay_reason || 'Route congestion/clearance'}. The telematics desk is actively tracking.`,
                time: formatNotificationTime(t.updated_at || t.created_at),
                createdAt: t.updated_at || t.created_at || new Date().toISOString(),
                isRead: false,
                isImportant: true,
              });
            }

            // 6. Vehicle Arrived at Destination
            if (t.trip_status === 'REACHED_DESTINATION') {
              items.push({
                id: `notif-trip-dest-${t.id}`,
                category: 'shipment',
                entityType: 'TRIP',
                entityId: t.id,
                refId: bookingRef,
                title: 'Vehicle Arrived at Destination',
                subtitle: `Shipment for booking ${bookingRef} has arrived at destination unloading point.`,
                content: `Lorry ${regNum || ''} arrived at destination warehouse dock. Awaiting receiving team clearance.`,
                time: formatNotificationTime(t.updated_at || t.created_at),
                createdAt: t.updated_at || t.created_at || new Date().toISOString(),
                isRead: false,
                isImportant: false,
              });
            }

            // 7. Unloading Started
            if (t.unloading_started_at || t.trip_status === 'UNLOADING_STARTED') {
              items.push({
                id: `notif-trip-unloadstart-${t.id}`,
                category: 'shipment',
                entityType: 'TRIP',
                entityId: t.id,
                refId: bookingRef,
                title: 'Unloading Started',
                subtitle: `Consignment unloading has commenced for booking ${bookingRef}.`,
                content: `Receiving team has initiated consignment discharge and physical verification.`,
                time: formatNotificationTime(t.unloading_started_at || t.created_at),
                createdAt: t.unloading_started_at || t.created_at || new Date().toISOString(),
                isRead: false,
                isImportant: false,
              });
            }

            // 8. Unloading Completed
            if (t.unloading_completed_at || t.trip_status === 'UNLOADING_COMPLETED') {
              items.push({
                id: `notif-trip-unloadend-${t.id}`,
                category: 'shipment',
                entityType: 'TRIP',
                entityId: t.id,
                refId: bookingRef,
                title: 'Unloading Completed',
                subtitle: `Unloading completed for booking ${bookingRef}. Awaiting POD.`,
                content: `Cargo safely unloaded at destination dock. Awaiting consignee proof of delivery signature.`,
                time: formatNotificationTime(t.unloading_completed_at || t.created_at),
                createdAt: t.unloading_completed_at || t.created_at || new Date().toISOString(),
                isRead: false,
                isImportant: false,
              });
            }

            // 9. Delivery Completed
            if (t.delivered_at || t.trip_status === 'DELIVERED' || t.trip_status === 'COMPLETED') {
              items.push({
                id: `notif-trip-delv-${t.id}`,
                category: 'shipment',
                entityType: 'TRIP',
                entityId: t.id,
                refId: bookingRef,
                title: 'Delivery Completed',
                subtitle: `Your shipment for booking ${bookingRef} has been marked as delivered.`,
                content: `Consignment has been delivered successfully. Verified delivery status recorded.`,
                time: formatNotificationTime(t.delivered_at || t.completed_at || t.created_at),
                createdAt: t.delivered_at || t.completed_at || t.created_at || new Date().toISOString(),
                isRead: false,
                isImportant: true,
              });
            }
          });

          // E. POD Submissions Notifications
          (podSubmissions || []).forEach((pod: any) => {
            const bMatch = bookingMap.get(pod.booking_id);
            const podBRef = bMatch?.booking_number || pod.booking_id || 'Shipment';

            if (pod.review_status === 'PENDING') {
              items.push({
                id: `notif-pod-up-${pod.id}`,
                category: 'document',
                entityType: 'POD',
                entityId: pod.trip_id || pod.booking_id,
                refId: podBRef,
                title: 'POD Uploaded',
                subtitle: `Proof of Delivery uploaded for booking ${podBRef}. Verification in progress.`,
                content: `Consignee delivery challan/e-POD has been uploaded for booking ${podBRef} and is queued for verification.`,
                time: formatNotificationTime(pod.created_at),
                createdAt: pod.created_at || new Date().toISOString(),
                isRead: false,
                isImportant: false,
              });
            } else if (pod.review_status === 'APPROVED') {
              items.push({
                id: `notif-pod-app-${pod.id}`,
                category: 'document',
                entityType: 'POD',
                entityId: pod.trip_id || pod.booking_id,
                refId: podBRef,
                title: 'POD Verified',
                subtitle: `Proof of Delivery (POD) for booking ${podBRef} has been verified.`,
                content: `Consignee stamped delivery document has been verified and approved by the compliance team.`,
                time: formatNotificationTime(pod.reviewed_at || pod.updated_at || pod.created_at),
                createdAt: pod.reviewed_at || pod.updated_at || pod.created_at || new Date().toISOString(),
                isRead: false,
                isImportant: true,
              });
            }
          });

          // F. Invoices Notifications
          (invoices || []).forEach((inv: any) => {
            const invDue = Number(inv.balance_due || inv.total_amount || 0).toLocaleString('en-IN');
            const invPaid = Number(inv.amount_paid || inv.total_amount || 0).toLocaleString('en-IN');

            items.push({
              id: `notif-inv-gen-${inv.id}`,
              category: 'payment',
              entityType: 'INVOICE',
              entityId: inv.booking_id,
              refId: inv.invoice_number,
              title: 'Invoice Generated',
              subtitle: `Commercial invoice ${inv.invoice_number} generated for booking ${inv.booking_id}. Balance due: ₹${invDue}.`,
              content: `Commercial freight invoice ${inv.invoice_number} has been generated. Due date: ${inv.due_date || 'Within credit period'}.`,
              time: formatNotificationTime(inv.created_at),
              createdAt: inv.created_at || new Date().toISOString(),
              isRead: false,
              isImportant: inv.payment_status !== 'PAID',
            });

            if (inv.payment_status === 'PAID' || Number(inv.amount_paid || 0) > 0) {
              items.push({
                id: `notif-inv-paid-${inv.id}`,
                category: 'payment',
                entityType: 'INVOICE',
                entityId: inv.booking_id,
                refId: inv.invoice_number,
                title: 'Payment Received',
                subtitle: `Your payment of ₹${invPaid} for booking ${inv.booking_id} has been received successfully.`,
                content: `Payment of ₹${invPaid} has been received and reconciled against invoice ${inv.invoice_number}.`,
                time: formatNotificationTime(inv.updated_at || inv.created_at),
                createdAt: inv.updated_at || inv.created_at || new Date().toISOString(),
                isRead: false,
                isImportant: false,
              });
            }
          });
        } catch (cErr) {
          console.warn('Client notification fetch notice:', cErr);
        }
      }

      // Deduplicate items strictly by both unique ID and event signature (category + refId + title)
      // Ensures exactly one notification per valid event per recipient with no duplicate noise
      const readIds = await this.getReadNotificationIds(cleanPhone);
      const readSet = new Set(readIds);

      const seenIds = new Set<string>();
      const seenSignatures = new Set<string>();
      let seenWelcome = false;

      const deduplicated = items.filter((item) => {
        if (!item?.id || seenIds.has(item.id)) return false;

        // Clean up duplicate welcome notifications: keep only the single latest welcome item
        const isWelcome =
          item.id?.startsWith('welcome-') ||
          (item.category === 'system' && (item.title?.toLowerCase().includes('welcome') || false));
        if (isWelcome) {
          if (seenWelcome) return false;
          seenWelcome = true;
        }

        seenIds.add(item.id);

        const sig = item.refId
          ? `${item.category || ''}_${item.refId}_${(item.title || '').trim().toLowerCase()}`
          : `${(item.title || '').trim().toLowerCase()}_${(item.subtitle || '').trim().toLowerCase()}`;
        if (seenSignatures.has(sig)) return false;
        seenSignatures.add(sig);

        return true;
      });

      // Sort strictly chronologically, newest first!
      deduplicated.sort((a, b) => {
        const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return timeB - timeA;
      });

      return deduplicated.map((item) => {
        const isItemRead = readSet.has(item.id) || item.isRead === true || item.read === true;
        return {
          ...item,
          isRead: isItemRead,
          read: isItemRead,
        };
      });
    } catch {
      return [];
    }
  },

  // ─── 13. Settings Persistence ─────────────────────────────────────────────
  async getSettings(): Promise<{
    pushTripUpdates: boolean;
    pushQuotations: boolean;
    pushSystemAlerts: boolean;
    biometricLogin: boolean;
    smsAlerts: boolean;
    darkMode: boolean;
    language: string;
  }> {
    const defaults = {
      pushTripUpdates: true,
      pushQuotations: true,
      pushSystemAlerts: true,
      biometricLogin: false,
      smsAlerts: true,
      darkMode: false,
      language: 'English',
    };
    try {
      const stored = await AsyncStorage.getItem('@necl_user_settings');
      if (stored) return { ...defaults, ...JSON.parse(stored) };
      return defaults;
    } catch {
      return defaults;
    }
  },

  async saveSettings(settings: any): Promise<void> {
    try {
      await AsyncStorage.setItem('@necl_user_settings', JSON.stringify(settings));
    } catch (e) {
      console.warn('Failed to save settings:', e);
    }
  },

  // ─── 14. Support Ticket Submission ────────────────────────────────────────
  async submitSupportTicket(ticket: {
    name: string;
    phone: string;
    category: string;
    subject: string;
    message: string;
  }): Promise<{ success: boolean; ticketRef: string }> {
    const refId = 'TRK-TKT-' + Math.floor(100000 + Math.random() * 900000);
    try {
      await supabase.from('auth_audit_log').insert([
        {
          user_id: ticket.phone,
          user_type: 'MOBILE_SUPPORT',
          event_type: 'SUPPORT_TICKET_SUBMITTED',
          details: {
            ticketRef: refId,
            category: ticket.category,
            subject: ticket.subject,
            message: ticket.message,
            submittedAt: new Date().toISOString(),
          },
        },
      ]);
    } catch (e) {
      console.warn('Support ticket log notice:', e);
    }
    return { success: true, ticketRef: refId };
  },

  // ─── 15. Push Notification Token Registration ─────────────────────────────
  async registerPushToken(token: string, userId?: string, role?: string): Promise<boolean> {
    try {
      const res = await callBackendApi('/notifications/register-token', 'POST', {
        pushToken: token,
        userId,
        role,
        platform: 'mobile',
      });
      return !!res?.success;
    } catch (e) {
      console.warn('Failed to register push token with TRUCKS backend:', e);
      return false;
    }
  },
};
