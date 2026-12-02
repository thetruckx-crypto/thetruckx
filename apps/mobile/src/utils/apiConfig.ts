import { Platform } from 'react-native';
import Constants from 'expo-constants';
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

/**
 * Builds standard JSON + Authorization headers from the active Supabase session.
 */
export async function getAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  try {
    const { data } = await supabase.auth.getSession();
    const token = data?.session?.access_token;
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
  } catch {
    // Ignore session lookup failure; caller proceeds without bearer token
  }
  return headers;
}
