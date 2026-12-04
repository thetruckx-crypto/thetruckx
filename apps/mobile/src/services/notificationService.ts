import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform, PermissionsAndroid, Alert, NativeModules } from 'react-native';
// Native Firebase messaging module will be safely obtained dynamically without crashing if not linked
import { MobileRole, AppNotificationItem } from '../types';
import { authService } from './authService';
import { fetchBackendApi } from '../utils/apiConfig';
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

// Backend URL resolution uses fetchBackendApi() from ../utils/apiConfig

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
    if (!resolvedUserId || !UUID_RE.test(resolvedUserId)) {
      try {
        const session = await authService.getCurrentSession().catch(() => null);
        if (params.role === 'VENDOR' && (session as any)?.vendorId && UUID_RE.test(String((session as any).vendorId))) {
          resolvedUserId = String((session as any).vendorId);
        } else if (params.role === 'CLIENT' && (session as any)?.clientId && UUID_RE.test(String((session as any).clientId))) {
          resolvedUserId = String((session as any).clientId);
        } else if (params.role === 'DRIVER' && (session as any)?.driverId && UUID_RE.test(String((session as any).driverId))) {
          resolvedUserId = String((session as any).driverId);
        }
      } catch { }
    }

    // Always persist device push token immediately on the client
    this.currentToken = params.pushToken;
    await AsyncStorage.setItem(STORAGE_KEYS.DEVICE_TOKEN, params.pushToken).catch(() => { });
    if (resolvedUserId) {
      await AsyncStorage.setItem(STORAGE_KEYS.LAST_REGISTERED_USER, resolvedUserId).catch(() => { });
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

      const finalRes = await fetchBackendApi('/notifications/register-token', {
        method: 'POST',
        timeoutMs: 4000,
        headers,
        body: JSON.stringify(payload),
      });

      const data = await finalRes.json().catch(() => ({ success: finalRes.ok }));
      if (data.success) {
        await AsyncStorage.removeItem(STORAGE_KEYS.PENDING_SYNC_TOKEN).catch(() => { });
        console.log('[NotificationService] Device token registered successfully with backend.');
      } else {
        await AsyncStorage.setItem(STORAGE_KEYS.PENDING_SYNC_TOKEN, JSON.stringify(params)).catch(() => { });
      }
      return data;
    } catch (err: any) {
      console.warn('[NotificationService] Backend FCM token registration deferred:', err?.message || err);
      await AsyncStorage.setItem(STORAGE_KEYS.PENDING_SYNC_TOKEN, JSON.stringify({ ...params, userId: resolvedUserId })).catch(() => { });
      return { success: false, message: 'Token cached locally for FCM backend sync.' };
    }
  }

  /**
   * Persist received FCM notification locally on device (FCM-only mode, no Supabase notifications table)
   */
  async saveLocalFcmNotification(remoteMessage: any, role?: MobileRole): Promise<void> {
    try {
      const session = await authService.getCurrentSession().catch(() => null);
      const effectiveRole = String(role || remoteMessage?.data?.role || session?.role || 'CLIENT').toUpperCase();
      const key = `@necl_fcm_inbox_${effectiveRole}`;
      const raw = await AsyncStorage.getItem(key);
      const existing: any[] = raw ? JSON.parse(raw) : [];

      const title =
        (typeof remoteMessage?.notification?.title === 'string' && remoteMessage.notification.title) ||
        (typeof remoteMessage?.data?.title === 'string' && remoteMessage.data.title) ||
        'THE TRUCKX Notification';
      const body =
        (typeof remoteMessage?.notification?.body === 'string' && remoteMessage.notification.body) ||
        (typeof remoteMessage?.data?.body === 'string' && remoteMessage.data.body) ||
        'New update received.';
      const id =
        remoteMessage?.data?.notificationId ||
        remoteMessage?.messageId ||
        `fcm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

      if (existing.some((it) => it.id === id)) return;

      const item = {
        id,
        category: remoteMessage?.data?.category || 'general',
        notificationType: remoteMessage?.data?.notificationType || 'FCM_PUSH',
        entityType: remoteMessage?.data?.entityType || '',
        entityId: remoteMessage?.data?.entityId || '',
        refId: remoteMessage?.data?.entityId || id,
        deepLink: remoteMessage?.data?.deepLink || '',
        title,
        subtitle: body,
        content: body,
        time: new Date().toLocaleDateString('en-IN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }),
        timestamp: new Date().toISOString(),
        isRead: false,
        read: false,
        isImportant: true,
      };

      await AsyncStorage.setItem(key, JSON.stringify([item, ...existing].slice(0, 50)));
    } catch { }
  }

  async deleteLocalFcmNotification(id: string, role?: MobileRole): Promise<void> {
    try {
      const session = await authService.getCurrentSession().catch(() => null);
      const effectiveRole = String(role || session?.role || 'CLIENT').toUpperCase();
      const key = `@necl_fcm_inbox_${effectiveRole}`;
      const raw = await AsyncStorage.getItem(key);
      if (!raw) return;
      const existing: any[] = JSON.parse(raw);
      await AsyncStorage.setItem(key, JSON.stringify(existing.filter((it) => it.id !== id)));
    } catch { }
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
      await AsyncStorage.removeItem(STORAGE_KEYS.PENDING_SYNC_TOKEN).catch(() => { });
      if (!token) return;
      await fetchBackendApi('/notifications/unregister-token', {
        method: 'POST',
        includeAuth: false,
        body: JSON.stringify({ pushToken: token }),
      }).catch(() => { });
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
      return () => { };
    } catch {
      return () => { };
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
          .catch(() => { });

        return unsubscribe;
      }
      return () => { };
    } catch {
      return () => { };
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

    // Send one-time Welcome Notification on first login/setup for this user
    if (params.userId) {
      const roleKey = (params.role || 'CLIENT').toUpperCase();
      const welcomeKey = `@necl_welcome_notif_sent_${roleKey}_${params.userId}`;
      try {
        const alreadySent = await AsyncStorage.getItem(welcomeKey);
        if (!alreadySent) {
          await AsyncStorage.setItem(welcomeKey, 'true');
          const greetingName = params.fullName ? `, ${params.fullName}` : '';
          const roleBody =
            roleKey === 'DRIVER'
              ? `Welcome${greetingName}! You are connected to THE TRUCKX Driver Console for live trips & dispatch alerts.`
              : roleKey === 'VENDOR'
                ? `Welcome${greetingName}! Manage RFQs, fleet assignments, and trip documents from THE TRUCKX.`
                : `Welcome${greetingName}! Post transport requirements, compare quotes, and track shipments live.`;

          await showSystemPushNotification('Welcome to THE TRUCKX!', roleBody, {
            notificationType: 'WELCOME_NOTIFICATION',
            deepLink: `${roleKey}_DASHBOARD`,
          }).catch(() => {});

          fetchBackendApi('/notifications/send-push', {
            method: 'POST',
            body: JSON.stringify({
              userId: params.userId,
              role: roleKey,
              title: 'Welcome to THE TRUCKX!',
              body: roleBody,
              notificationType: 'WELCOME_NOTIFICATION',
              category: 'account',
              entityType: roleKey,
              entityId: params.userId,
              deepLink: `${roleKey}_DASHBOARD`,
              eventKey: `WELCOME_${roleKey}_${params.userId}`,
            }),
          }).catch(() => {});
        }
      } catch {
        // Non-blocking welcome notification
      }
    }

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
