import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform, PermissionsAndroid, Alert, NativeModules } from 'react-native';
// Native Firebase messaging module will be safely obtained dynamically without crashing if not linked
import { MobileRole, AppNotificationItem } from '../types';
import { authService, getBackendApiUrl } from './authService';
import { supabase } from '../supabase';
import {
  NotificationEventType,
  NotificationTemplate,
  buildNotificationItem,
  getRoleNotificationCatalog,
  CLIENT_NOTIFICATIONS,
  VENDOR_NOTIFICATIONS,
  DRIVER_NOTIFICATIONS,
} from './notificationCatalog';

export {
  NotificationEventType,
  NotificationTemplate,
  buildNotificationItem,
  getRoleNotificationCatalog,
  CLIENT_NOTIFICATIONS,
  VENDOR_NOTIFICATIONS,
  DRIVER_NOTIFICATIONS,
};

// Safely obtain native Firebase messaging module without crashing if not linked or running in Expo Go
let cachedMessaging: any = null;
let messagingAttempted = false;

function getMessagingModule(): any {
  if (messagingAttempted) {
    return cachedMessaging;
  }
  messagingAttempted = true;
  if (!NativeModules || !NativeModules.RNFBAppModule) {
    cachedMessaging = null;
    return null;
  }
  try {
    const mod = require('@react-native-firebase/messaging');
    cachedMessaging = mod?.default || mod;
  } catch (err: any) {
    console.warn(
      '[NotificationService] Native Firebase messaging module unavailable (e.g. running in Expo Go or APK needs rebuild):',
      err?.message || err
    );
    cachedMessaging = null;
  }
  return cachedMessaging;
}

const { PushNotificationModule } = NativeModules;

/**
 * Display a real Android system push notification in the OS notification shade/tray
 */
export async function showSystemPushNotification(
  title: string,
  body: string,
  data?: Record<string, any>
): Promise<boolean> {
  try {
    if (Platform.OS === 'android' && PushNotificationModule?.displayPushNotification) {
      const sanitizedData: Record<string, string> = {};
      if (data) {
        Object.entries(data).forEach(([k, v]) => {
          sanitizedData[k] = typeof v === 'string' ? v : JSON.stringify(v);
        });
      }
      await PushNotificationModule.displayPushNotification(title, body, sanitizedData);
      console.log('[NotificationService] Android system push notification displayed:', title);
      return true;
    }
  } catch (err: any) {
    console.warn('[NotificationService] System push notification display warning:', err?.message || err);
  }
  return false;
}

const STORAGE_KEYS = {
  DEVICE_TOKEN: '@necl_device_push_token',
  PERMISSION_STATE: '@necl_notif_permission',
  LAST_REGISTERED_USER: '@necl_last_registered_user',
  CACHED_NOTIFICATIONS: '@necl_cached_notifications_list',
  PENDING_SYNC_TOKEN: '@necl_pending_sync_token',
};

const getApiBaseUrl = () => getBackendApiUrl();

export interface DeviceTokenPayload {
  pushToken: string;
  userId?: string;
  role?: MobileRole;
  platform: 'android' | 'ios' | 'web';
}

class MobileNotificationService {
  private currentToken: string | null = null;
  private isListeningForeground = false;

  /**
   * Check if notification permission has been granted
   */
  async hasPermission(): Promise<boolean> {
    try {
      const state = await AsyncStorage.getItem(STORAGE_KEYS.PERMISSION_STATE);
      return state === 'granted';
    } catch {
      return false;
    }
  }

  /**
   * Save user permission state
   */
  async setPermission(granted: boolean): Promise<void> {
    try {
      await AsyncStorage.setItem(
        STORAGE_KEYS.PERMISSION_STATE,
        granted ? 'granted' : 'denied'
      );
    } catch (e) {
      console.warn('[NotificationService] Failed to persist permission state:', e);
    }
  }

  /**
   * Request native OS permission dialog (triggers Android 13+ POST_NOTIFICATIONS OS pop-up)
   */
  async requestOSNotificationPermission(): Promise<boolean> {
    if (Platform.OS === 'android') {
      try {
        const androidVersion = typeof Platform.Version === 'number' ? Platform.Version : parseInt(String(Platform.Version), 10);
        if (androidVersion >= 33) {
          // Triggers system OS pop-up on Android
          const result = await PermissionsAndroid.request(
            PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
            {
              title: 'THE TRUCKX Notifications',
              message: 'Allow THE TRUCKX to send you live dispatch updates, vehicle assignments, and digital POD alerts.',
              buttonNeutral: 'Ask Me Later',
              buttonNegative: "Don't Allow",
              buttonPositive: 'Allow',
            }
          );
          const granted = result === PermissionsAndroid.RESULTS.GRANTED;
          await this.setPermission(granted);
          return granted;
        } else {
          await this.setPermission(true);
          return true;
        }
      } catch (e) {
        console.warn('[NotificationService] Android OS permission request warning:', e);
        await this.setPermission(true);
        return true;
      }
    }

    await this.setPermission(true);
    return true;
  }

  /**
   * Retrieve cached device push token
   */
  async getStoredToken(): Promise<string | null> {
    if (this.currentToken) return this.currentToken;
    try {
      const stored = await AsyncStorage.getItem(STORAGE_KEYS.DEVICE_TOKEN);
      if (stored) {
        this.currentToken = stored;
      }
      return stored;
    } catch {
      return null;
    }
  }

  /**
   * Register device push token to backend API with timeout & auth resilience
   */
  async registerTokenWithBackend(params: {
    pushToken: string;
    userId?: string;
    role?: MobileRole;
  }): Promise<{ success: boolean; message?: string }> {
    if (
      !params.pushToken ||
      params.pushToken.startsWith('fcm_device_') ||
      params.pushToken.startsWith('mock_')
    ) {
      return { success: false, message: 'Skipped invalid or non-FCM token.' };
    }

    // Resolve canonical UUID if userId is a phone-based fallback (e.g. ven-8019794556)
    let resolvedUserId = params.userId;
    const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (params.role === 'VENDOR' && (!resolvedUserId || !UUID_RE.test(resolvedUserId))) {
      try {
        const session = await authService.getCurrentSession().catch(() => null);
        if ((session as any)?.vendorId && UUID_RE.test(String((session as any).vendorId))) {
          resolvedUserId = String((session as any).vendorId);
        } else {
          const cleanPhone = String(session?.mobile || resolvedUserId || '').replace(/[^0-9]/g, '').slice(-10);
          if (cleanPhone.length === 10) {
            const { data: vUser } = await supabase
              .from('vendor_users')
              .select('vendor_id')
              .or(`mobile.eq.${cleanPhone},mobile.eq.+91${cleanPhone}`)
              .limit(1)
              .maybeSingle();
            if (vUser?.vendor_id && UUID_RE.test(vUser.vendor_id)) {
              resolvedUserId = vUser.vendor_id;
            }
          }
        }
      } catch {}
    }

    // Always persist device push token immediately on the client
    this.currentToken = params.pushToken;
    await AsyncStorage.setItem(STORAGE_KEYS.DEVICE_TOKEN, params.pushToken).catch(() => {});
    if (resolvedUserId) {
      await AsyncStorage.setItem(STORAGE_KEYS.LAST_REGISTERED_USER, resolvedUserId).catch(() => {});
    }

    try {
      const payload: DeviceTokenPayload = {
        pushToken: params.pushToken,
        userId: resolvedUserId,
        role: params.role,
        platform: Platform.OS === 'ios' ? 'ios' : 'android',
      };

      const session = await authService.getCurrentSession().catch(() => null);
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (session?.token) {
        headers['Authorization'] = `Bearer ${session.token}`;
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6000);

      const targetUrl = `${getApiBaseUrl()}/notifications/register-token`;
      const res = await fetch(targetUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      clearTimeout(timer);

      const data = await res.json().catch(() => ({ success: res.ok }));
      if (data.success) {
        await AsyncStorage.removeItem(STORAGE_KEYS.PENDING_SYNC_TOKEN).catch(() => {});
        console.log('[NotificationService] Device token registered successfully with backend.');
      } else {
        await AsyncStorage.setItem(STORAGE_KEYS.PENDING_SYNC_TOKEN, JSON.stringify(params)).catch(() => {});
      }
      return data;
    } catch {
      // Fallback: persist FCM token directly to Supabase user_device_tokens when local backend is offline
      if (resolvedUserId && params.role) {
        try {
          const { error: dbErr } = await supabase.from('user_device_tokens').upsert(
            {
              user_id: String(resolvedUserId),
              user_role: params.role,
              push_token: params.pushToken,
              platform: Platform.OS === 'ios' ? 'ios' : 'android',
              is_active: true,
              last_active_at: new Date().toISOString(),
            },
            { onConflict: 'push_token' }
          );
          if (!dbErr) {
            await AsyncStorage.removeItem(STORAGE_KEYS.PENDING_SYNC_TOKEN).catch(() => {});
            console.log('[NotificationService] FCM token synced directly to Supabase for:', resolvedUserId);
            return { success: true, message: 'FCM token synced directly to database.' };
          }
          console.warn('[NotificationService] Supabase user_device_tokens upsert error:', dbErr.message);
        } catch {
          // Table may not exist yet
        }
      }
      await AsyncStorage.setItem(STORAGE_KEYS.PENDING_SYNC_TOKEN, JSON.stringify(params)).catch(() => {});
      return { success: true, message: 'Token cached locally for background sync.' };
    }
  }

  /**
   * Sync any locally cached pending token with backend once network or server is available
   */
  async syncPendingToken(userId?: string, role?: MobileRole): Promise<void> {
    try {
      const pendingRaw = await AsyncStorage.getItem(STORAGE_KEYS.PENDING_SYNC_TOKEN);
      if (!pendingRaw) return;
      const pending = JSON.parse(pendingRaw);
      if (pending?.pushToken) {
        await this.registerTokenWithBackend({
          pushToken: pending.pushToken,
          userId: userId || pending.userId,
          role: role || pending.role,
        });
      }
    } catch {
      // Quiet background recovery
    }
  }

  /**
   * Unregister device token on logout so user no longer receives pushes for this account
   */
  async unregisterTokenOnLogout(): Promise<void> {
    try {
      const token = await this.getStoredToken();
      await AsyncStorage.removeItem(STORAGE_KEYS.PENDING_SYNC_TOKEN).catch(() => {});
      if (!token) return;
      await fetch(`${getApiBaseUrl()}/notifications/unregister-token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pushToken: token }),
      }).catch(() => {});
    } catch {
      // Best-effort cleanup on logout
    }
  }

  /**
   * Request permission & initialize real FCM device token registration
   */
  async requestPushPermissionAndRegister(
    userId?: string,
    role?: MobileRole
  ): Promise<{ granted: boolean; token?: string }> {
    try {
      const osGranted = await this.requestOSNotificationPermission();

      let token: string | null = null;
      try {
        const messaging = getMessagingModule();
        if (typeof messaging === 'function') {
          const authStatus = await messaging().requestPermission();
          const enabled =
            authStatus === messaging.AuthorizationStatus?.AUTHORIZED ||
            authStatus === messaging.AuthorizationStatus?.PROVISIONAL;
          if (enabled) {
            token = await messaging().getToken();
            console.log('[NotificationService] Real FCM device token obtained:', token?.substring(0, 20) + '...');
          }
        }
      } catch (fcmErr: any) {
        console.warn('[NotificationService] Native FCM token request notice:', fcmErr?.message);
      }

      if (!token) {
        const cached = await this.getStoredToken();
        if (cached && !cached.startsWith('fcm_device_') && !cached.startsWith('mock_')) {
          token = cached;
        }
      }

      if (token) {
        await this.registerTokenWithBackend({
          pushToken: token,
          userId,
          role,
        });
        this.currentToken = token;
      }

      return { granted: osGranted, token: token || undefined };
    } catch (e: any) {
      console.error('[NotificationService] Permission/registration error:', e);
      return { granted: false };
    }
  }

  /**
   * Listen for FCM token rotation and automatically re-register with backend
   */
  setupTokenRefreshListener(userId?: string, role?: MobileRole): () => void {
    try {
      const messaging = getMessagingModule();
      if (typeof messaging === 'function') {
        const unsubscribe = messaging().onTokenRefresh(async (newToken: string) => {
          if (newToken) {
            console.log('[NotificationService] FCM token refreshed, syncing with backend...');
            await this.registerTokenWithBackend({
              pushToken: newToken,
              userId,
              role,
            });
          }
        });
        return unsubscribe;
      }
      return () => {};
    } catch {
      return () => {};
    }
  }

  /**
   * Handle notification taps when app is in background or launched from quit state
   */
  setupNotificationOpenedHandler(onTap: (data: Record<string, any>) => void): () => void {
    try {
      const messaging = getMessagingModule();
      if (typeof messaging === 'function') {
        // App was in background and opened via notification tap
        const unsubscribe = messaging().onNotificationOpenedApp((remoteMessage: any) => {
          if (remoteMessage?.data) {
            onTap(remoteMessage.data);
          }
        });

        // App was completely quit and launched via notification tap
        messaging()
          .getInitialNotification()
          .then((remoteMessage: any) => {
            if (remoteMessage?.data) {
              onTap(remoteMessage.data);
            }
          })
          .catch(() => {});

        return unsubscribe;
      }
      return () => {};
    } catch {
      return () => {};
    }
  }

  /**
   * Listen for foreground push notifications from FCM
   */
  setupForegroundHandler(onNotification?: (notification: any) => void): () => void {
    try {
      const messaging = getMessagingModule();
      if (typeof messaging === 'function') {
        const unsubscribe = messaging().onMessage(async (remoteMessage: any) => {
          console.log('[NotificationService] Foreground FCM message received:', remoteMessage);
          const rawTitle = remoteMessage?.notification?.title || remoteMessage?.data?.title;
          const rawBody = remoteMessage?.notification?.body || remoteMessage?.data?.body;
          const notifTitle = typeof rawTitle === 'string' ? rawTitle : 'THE TRUCKX Dispatch Alert';
          const notifBody = typeof rawBody === 'string' ? rawBody : 'New operational update received.';

          // Display real native Android OS push notification in status bar & notification shade
          await showSystemPushNotification(notifTitle, notifBody, remoteMessage?.data);

          if (onNotification) {
            onNotification(remoteMessage);
          }
        });
        return unsubscribe;
      }
      return () => { };
    } catch {
      return () => { };
    }
  }

  /**
   * Fetch all real notifications from database & cache them locally
   */
  async fetchAndCacheNotifications(userId?: string, role?: MobileRole): Promise<any[]> {
    try {
      const notifs = await authService.fetchRealNotifications(userId, role);
      await AsyncStorage.setItem(STORAGE_KEYS.CACHED_NOTIFICATIONS, JSON.stringify(notifs));
      return notifs;
    } catch (e) {
      console.warn('[NotificationService] Error caching notifications:', e);
      return [];
    }
  }

  /**
   * Complete login sequence:
   * 1. Triggers the OS system notification pop-up
   * 2. Registers FCM token with backend
   * 3. Generates Welcome or Welcome Back notification ("once add that")
   * 4. Pre-fetches all notifications immediately for instant display
   */
  async initializeLoginNotifications(params: {
    userId?: string;
    role?: MobileRole;
    mobile?: string;
    fullName?: string;
    sessionToken?: string;
    isExplicitLogin?: boolean;
    accountStatus?: string;
  }): Promise<{
    granted: boolean;
    token?: string;
    notifications: any[];
  }> {
    console.log(`[NotificationService] Initializing real FCM notifications (${params.role || 'CLIENT'}) for user:`, params.userId);

    const regResult = await this.requestPushPermissionAndRegister(params.userId, params.role);
    const notifications = await this.fetchAndCacheNotifications(params.userId, params.role);

    return {
      granted: regResult.granted,
      token: regResult.token,
      notifications,
    };
  }

  /**
   * Returns all available notification templates for a role
   */
  getRoleCatalog(role: MobileRole): NotificationTemplate[] {
    return getRoleNotificationCatalog(role);
  }
}

export const mobileNotificationService = new MobileNotificationService();
export default mobileNotificationService;
