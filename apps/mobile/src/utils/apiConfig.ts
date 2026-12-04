import { Platform } from 'react-native';
import Constants from 'expo-constants';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../supabase';

/**
 * Resolves the Express backend API base URL for the current runtime environment
 * (Expo Go host, Android emulator 10.0.2.2, or configured EXPO_PUBLIC_API_URL).
 */
export function getBackendApiUrl(): string {
  const envUrl = process.env.EXPO_PUBLIC_API_URL;
  const hostUri =
    Constants.expoConfig?.hostUri ||
    (Constants as any).manifest2?.extra?.expoGo?.debuggerHost ||
    (Constants as any).manifest?.debuggerHost ||
    '';
  const hostIp = hostUri ? hostUri.split(':')[0] : '';

  if (envUrl) {
    if (Platform.OS === 'android') {
      if (hostIp && hostIp !== 'localhost' && hostIp !== '127.0.0.1') {
        return envUrl.replace(/localhost|127\.0\.0\.1|10\.0\.2\.2/, hostIp);
      }
      return envUrl;
    }
    return envUrl;
  }

  if (hostIp && hostIp !== 'localhost' && hostIp !== '127.0.0.1') {
    return `http://${hostIp}:5000/api`;
  }
  return Platform.OS === 'android' ? 'http://10.0.2.2:5000/api' : 'http://localhost:5000/api';
}

let lastWorkingBaseUrl: string | null = null;

/**
 * Returns deduplicated candidate backend API URLs so Android devices can fall back
 * from LAN IP (if blocked by firewall) to adb-reversed localhost or emulator 10.0.2.2.
 * Prioritizes the last working base URL to avoid repeated timeout delays.
 */
export function getCandidateBackendUrls(): string[] {
  const primary = getBackendApiUrl().replace(/\/+$/, '');
  const list = [primary, 'http://localhost:5000/api'];
  if (Platform.OS === 'android') {
    list.push('http://10.0.2.2:5000/api');
  }
  const deduped = Array.from(new Set(list));
  if (lastWorkingBaseUrl && deduped.includes(lastWorkingBaseUrl)) {
    return [lastWorkingBaseUrl, ...deduped.filter((u) => u !== lastWorkingBaseUrl)];
  }
  return deduped;
}

/**
 * Fetches an API endpoint across candidate backend URLs with timeout and auth-aware short-circuiting.
 * Caches whichever base URL succeeded to eliminate repeated fallback timeouts.
 */
export async function fetchBackendApi(
  endpoint: string,
  options: RequestInit & { timeoutMs?: number; includeAuth?: boolean } = {}
): Promise<Response> {
  const { timeoutMs = 3500, includeAuth = true, headers: extraHeaders, ...rest } = options;
  const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const normalizedPath = cleanEndpoint.replace(/^\/api(?=\/|$)/, '');
  const baseHeaders = includeAuth ? await getAuthHeaders() : { 'Content-Type': 'application/json' };
  const mergedHeaders = { ...baseHeaders, ...(extraHeaders as Record<string, string> | undefined) };

  const candidates = getCandidateBackendUrls();

  // Fast path: if we already know which base URL works, try it first
  if (lastWorkingBaseUrl && candidates.includes(lastWorkingBaseUrl)) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      const res = await fetch(`${lastWorkingBaseUrl}${normalizedPath}`, {
        ...rest,
        headers: mergedHeaders,
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));
      return res;
    } catch {
      lastWorkingBaseUrl = null;
    }
  }

  // First-probe path: race all candidate URLs in parallel so a firewalled LAN IP never delays localhost
  const controllers = candidates.map(() => new AbortController());
  const timers = controllers.map((c) => setTimeout(() => c.abort(), timeoutMs));

  const attemptPromises = candidates.map(async (baseUrl, idx) => {
    try {
      const res = await fetch(`${baseUrl}${normalizedPath}`, {
        ...rest,
        headers: mergedHeaders,
        signal: controllers[idx].signal,
      });
      clearTimeout(timers[idx]);
      lastWorkingBaseUrl = baseUrl;
      controllers.forEach((c, cIdx) => {
        if (cIdx !== idx) {
          clearTimeout(timers[cIdx]);
          try { c.abort(); } catch {}
        }
      });
      return res;
    } catch (err) {
      clearTimeout(timers[idx]);
      throw err;
    }
  });

  // Return the first fulfilled response (manual Promise.any for full ES target compatibility)
  return new Promise<Response>((resolve, reject) => {
    let failures = 0;
    let settled = false;
    let lastErr: any = null;
    if (attemptPromises.length === 0) {
      reject(new Error('No backend URLs configured'));
      return;
    }
    attemptPromises.forEach((p) => {
      p.then(
        (res) => {
          if (!settled) {
            settled = true;
            resolve(res);
          }
        },
        (err) => {
          lastErr = err;
          failures += 1;
          if (!settled && failures === attemptPromises.length) {
            reject(lastErr || new Error('Network request failed'));
          }
        }
      );
    });
  });
}

/**
 * Builds standard JSON + Authorization headers from the active Supabase session.
 */
export async function getAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  try {
    const { data } = await supabase.auth.getSession();
    let token = data?.session?.access_token;
    if (!token) {
      const rawSession = await AsyncStorage.getItem('necl_mobile_session_v2');
      if (rawSession) {
        const parsed = JSON.parse(rawSession);
        if (parsed?.token && !String(parsed.token).startsWith('sess-')) {
          token = parsed.token;
        }
      }
    }
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
  } catch {
    // Ignore session lookup failure; caller proceeds without bearer token
  }
  return headers;
}
