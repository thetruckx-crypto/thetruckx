/**
 * Centralized FCM Push Notification & Device Token Registry Service
 * Uses Firebase Cloud Messaging (FCM HTTP v1 via firebase-admin) ONLY.
 * Persists device tokens, notifications, and delivery logs to Supabase with local file fallback.
 */

import fs from 'fs';
import path from 'path';
import { initializeApp, cert, getApps } from 'firebase-admin/app';
import { getMessaging } from 'firebase-admin/messaging';
import { supabase } from '../supabase';

export type NotificationRole = 'CLIENT' | 'VENDOR' | 'DRIVER' | 'ADMIN';

export interface DeviceTokenRecord {
  pushToken: string;
  userId?: string;
  role?: NotificationRole;
  platform?: 'android' | 'ios' | 'web';
  registeredAt: string;
  lastActiveAt: string;
}

export interface RoleNotificationPayload {
  userId: string;
  role: NotificationRole;
  title: string;
  message: string;
  notificationType: string;
  category?: string;
  entityType?: string;
  entityId?: string;
  deepLink?: string;
  eventKey?: string;
  data?: Record<string, any>;
}

const TOKENS_FILE = path.join(__dirname, '..', '..', 'data', 'device_tokens.json');

let firebaseAdminInitialized = false;
function initFirebaseAdmin(): boolean {
  if (firebaseAdminInitialized) return true;
  try {
    const serviceAccountPath = path.join(__dirname, '..', '..', 'service-account.json');
    if (fs.existsSync(serviceAccountPath)) {
      const serviceAccount = JSON.parse(fs.readFileSync(serviceAccountPath, 'utf-8'));
      if (getApps().length === 0) {
        initializeApp({
          credential: cert(serviceAccount),
        });
      }
      firebaseAdminInitialized = true;
      console.log('[NotificationService] Firebase Admin SDK initialized with project:', serviceAccount.project_id);
      return true;
    }
  } catch (err: any) {
    console.warn('[NotificationService] Firebase Admin initialization notice:', err?.message);
  }
  return false;
}

export class NotificationService {
  private static tokens: DeviceTokenRecord[] = [];
  private static initialized = false;
  private static recentDispatches = new Map<string, number>();
  private static DEDUP_WINDOW_MS = 60 * 1000; // 60 seconds cooldown per recipient per event

  private static init() {
    if (this.initialized) return;
    try {
      if (fs.existsSync(TOKENS_FILE)) {
        const raw = fs.readFileSync(TOKENS_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        this.tokens = Array.isArray(parsed) ? parsed : [];
      }
    } catch {
      this.tokens = [];
    }
    this.initialized = true;
  }

  private static persist() {
    try {
      const dir = path.dirname(TOKENS_FILE);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(TOKENS_FILE, JSON.stringify(this.tokens, null, 2), 'utf-8');
    } catch (e: any) {
      console.error('[NotificationService] Failed to persist device tokens:', e.message);
    }
  }

  private static isFakeOrNonFcmToken(token: string): boolean {
    const t = token.trim();
    return (
      !t ||
      t.startsWith('ExponentPushToken') ||
      t.startsWith('ExpoPushToken') ||
      t.startsWith('mock_') ||
      t.startsWith('fcm_device_') ||
      t.startsWith('fcm_client_demo_') ||
      t.startsWith('fcm_vendor_sample_') ||
      t.startsWith('fcm_driver_sample_') ||
      /^fcm_[a-z]+_demo_/.test(t)
    );
  }

  /**
   * Register or update a real FCM device push token (supports multiple devices per user)
   */
  static async registerToken(data: {
    pushToken: string;
    userId?: string;
    role?: NotificationRole;
    platform?: 'android' | 'ios' | 'web';
  }): Promise<{ success: boolean; registered: boolean }> {
    this.init();

    if (!data.pushToken || typeof data.pushToken !== 'string') {
      return { success: false, registered: false };
    }

    const trimmedToken = data.pushToken.trim();
    if (this.isFakeOrNonFcmToken(trimmedToken)) {
      return { success: false, registered: false };
    }

    const existingIndex = this.tokens.findIndex((t) => t.pushToken === trimmedToken);
    const now = new Date().toISOString();

    if (existingIndex >= 0) {
      this.tokens[existingIndex] = {
        ...this.tokens[existingIndex],
        userId: data.userId || this.tokens[existingIndex].userId,
        role: data.role || this.tokens[existingIndex].role,
        platform: data.platform || this.tokens[existingIndex].platform,
        lastActiveAt: now,
      };
    } else {
      this.tokens.push({
        pushToken: trimmedToken,
        userId: data.userId,
        role: data.role,
        platform: data.platform,
        registeredAt: now,
        lastActiveAt: now,
      });
    }

    this.persist();

    // Sync to Supabase user_device_tokens table if available
    if (data.userId && data.role) {
      try {
        await supabase.from('user_device_tokens').upsert(
          {
            user_id: String(data.userId),
            user_role: data.role,
            push_token: trimmedToken,
            platform: data.platform || 'android',
            is_active: true,
            last_active_at: now,
          },
          { onConflict: 'push_token' }
        );
      } catch {
        // Table may not be migrated yet; local registry remains active
      }
    }

    return { success: true, registered: true };
  }

  /**
   * Remove or deactivate an invalid, expired, or logged-out device token
   */
  static async removeToken(pushToken: string): Promise<void> {
    this.init();
    const prevLen = this.tokens.length;
    this.tokens = this.tokens.filter((t) => t.pushToken !== pushToken);
    if (this.tokens.length !== prevLen) {
      this.persist();
    }

    try {
      await supabase
        .from('user_device_tokens')
        .update({ is_active: false, last_active_at: new Date().toISOString() })
        .eq('push_token', pushToken);
    } catch {
      // Ignore if table not present
    }
  }

  /**
   * Retrieve active real FCM tokens for a specific user ID and/or role (supports multiple devices)
   */
  static getTokens(filter?: { userId?: string; role?: string }): string[] {
    this.init();
    let matches = this.tokens.filter((t) => !this.isFakeOrNonFcmToken(t.pushToken));

    if (filter?.userId) {
      matches = matches.filter((t) => t.userId === filter.userId);
    }
    if (filter?.role) {
      matches = matches.filter((t) => t.role === filter.role);
    }

    return Array.from(new Set(matches.map((t) => t.pushToken)));
  }

  /**
   * Retrieve active real FCM tokens from Supabase + local cache
   */
  static async getTokensAsync(filter?: { userId?: string; role?: string }): Promise<string[]> {
    const localTokens = this.getTokens(filter);
    try {
      let query = supabase
        .from('user_device_tokens')
        .select('push_token')
        .eq('is_active', true);

      if (filter?.userId) {
        query = query.eq('user_id', filter.userId);
      }
      if (filter?.role) {
        query = query.eq('user_role', filter.role);
      }

      const { data } = await query;
      const dbTokens = (data || [])
        .map((r: any) => r.push_token)
        .filter((t: string) => Boolean(t && !this.isFakeOrNonFcmToken(t)));

      return Array.from(new Set([...localTokens, ...dbTokens]));
    } catch {
      return localTokens;
    }
  }

  /**
   * Record delivery attempt to notification_delivery_logs
   */
  private static async logDelivery(entry: {
    notificationId?: string | null;
    userId?: string;
    userRole?: string;
    deviceTokenSnippet?: string;
    status: 'SENT' | 'FAILED' | 'SKIPPED_NO_TOKEN' | 'SUPPRESSED_DUPLICATE' | 'TOKEN_INVALIDATED';
    fcmMessageId?: string;
    errorCode?: string;
    errorMessage?: string;
  }): Promise<void> {
    try {
      await supabase.from('notification_delivery_logs').insert([
        {
          notification_id: entry.notificationId || null,
          user_id: entry.userId || null,
          user_role: entry.userRole || null,
          device_token_snippet: entry.deviceTokenSnippet || null,
          status: entry.status,
          fcm_message_id: entry.fcmMessageId || null,
          error_code: entry.errorCode || null,
          error_message: entry.errorMessage || null,
        },
      ]);
    } catch {
      // Non-fatal if migration hasn't been applied yet
    }
  }

  /**
   * Centralized business-event notification dispatcher:
   * 1. Deduplicates within cooldown window
   * 2. Persists real notification into Supabase `notifications`
   * 3. Dispatches FCM push to all active devices for the target user & role
   * 4. Logs delivery results & cleans up invalid tokens
   */
  static async dispatchRoleNotification(payload: RoleNotificationPayload): Promise<{
    success: boolean;
    notificationId?: string;
    dispatchedCount: number;
  }> {
    const eventSignature = payload.eventKey || `${payload.role}:${payload.userId}:${payload.notificationType}:${payload.entityId || payload.title}`;
    const now = Date.now();
    const lastSent = this.recentDispatches.get(eventSignature);
    if (lastSent && now - lastSent < this.DEDUP_WINDOW_MS) {
      await this.logDelivery({
        userId: payload.userId,
        userRole: payload.role,
        status: 'SUPPRESSED_DUPLICATE',
        errorMessage: `Duplicate suppressed for ${eventSignature}`,
      });
      return { success: true, dispatchedCount: 0 };
    }
    this.recentDispatches.set(eventSignature, now);

    // Persist notification record in Supabase
    let notificationId: string | undefined;
    try {
      const { data: inserted } = await supabase
        .from('notifications')
        .insert([
          {
            user_id: String(payload.userId),
            user_role: payload.role,
            title: payload.title,
            message: payload.message,
            notification_type: payload.notificationType,
            category: payload.category || 'general',
            related_entity_type: payload.entityType || null,
            related_entity_id: payload.entityId || null,
            deep_link: payload.deepLink || null,
            event_key: eventSignature,
            is_read: false,
            delivery_status: 'PENDING',
            metadata: payload.data || {},
          },
        ])
        .select('id')
        .single();
      notificationId = inserted?.id;
    } catch {
      // Continue dispatching FCM even if table isn't migrated yet
    }

    const tokens = await this.getTokensAsync({ userId: payload.userId, role: payload.role });
    if (tokens.length === 0) {
      await this.logDelivery({
        notificationId,
        userId: payload.userId,
        userRole: payload.role,
        status: 'SKIPPED_NO_TOKEN',
        errorMessage: 'No active FCM device tokens registered for recipient',
      });
      return { success: false, notificationId, dispatchedCount: 0 };
    }

    const pushRes = await this.sendPush({
      to: tokens,
      title: payload.title,
      body: payload.message,
      data: {
        ...(payload.data || {}),
        notificationId: notificationId || '',
        notificationType: payload.notificationType,
        role: payload.role,
        entityType: payload.entityType || '',
        entityId: payload.entityId || '',
        deepLink: payload.deepLink || '',
        eventId: eventSignature,
      },
      notificationId,
      userId: payload.userId,
      userRole: payload.role,
    });

    if (notificationId) {
      try {
        await supabase
          .from('notifications')
          .update({
            delivery_status: pushRes.dispatchedCount > 0 ? 'DELIVERED' : 'FAILED',
          })
          .eq('id', notificationId);
      } catch {
        // Ignore if table not migrated
      }
    }

    return {
      success: pushRes.dispatchedCount > 0,
      notificationId,
      dispatchedCount: pushRes.dispatchedCount,
    };
  }

  /**
   * FCM-only Push Notification Dispatcher (Firebase Cloud Messaging HTTP v1)
   */
  static async sendPush(payload: {
    to: string | string[];
    title: string;
    body: string;
    data?: Record<string, any>;
    sound?: 'default' | null;
    channelId?: string;
    notificationId?: string;
    userId?: string;
    userRole?: string;
  }): Promise<{ success: boolean; dispatchedCount: number; tickets: any[] }> {
    const rawTokens = Array.isArray(payload.to) ? payload.to : [payload.to];
    const validTokens = rawTokens.filter((token) => Boolean(token && !this.isFakeOrNonFcmToken(token)));

    if (validTokens.length === 0) {
      return { success: false, dispatchedCount: 0, tickets: [] };
    }

    const now = Date.now();
    if (this.recentDispatches.size > 500) {
      for (const [key, timestamp] of this.recentDispatches.entries()) {
        if (now - timestamp > 300000) {
          this.recentDispatches.delete(key);
        }
      }
    }

    const nonDuplicateTokens = validTokens.filter((token) => {
      const eventKey =
        payload.data?.eventId ||
        payload.data?.refId ||
        payload.data?.tripId ||
        payload.data?.bookingId ||
        `${payload.title}_${payload.body}`;
      const dispatchSignature = `${token}:${eventKey}`;
      const lastDispatch = this.recentDispatches.get(dispatchSignature);
      if (lastDispatch && now - lastDispatch < this.DEDUP_WINDOW_MS) {
        return false;
      }
      this.recentDispatches.set(dispatchSignature, now);
      return true;
    });

    if (nonDuplicateTokens.length === 0) {
      return {
        success: true,
        dispatchedCount: 0,
        tickets: [{ status: 'suppressed_duplicate', message: 'Duplicate push suppressed within cooldown window.' }],
      };
    }

    const allTickets: any[] = [];
    let totalDispatched = 0;
    const hasAdmin = initFirebaseAdmin();

    for (const token of nonDuplicateTokens) {
      const tokenSnippet = token.substring(0, 15) + '...';

      if (!hasAdmin) {
        await this.logDelivery({
          notificationId: payload.notificationId,
          userId: payload.userId,
          userRole: payload.userRole || payload.data?.role,
          deviceTokenSnippet: tokenSnippet,
          status: 'FAILED',
          errorCode: 'FIREBASE_ADMIN_NOT_INITIALIZED',
          errorMessage: 'Firebase Admin SDK not initialized (missing service-account.json)',
        });
        allTickets.push({
          status: 'error',
          platform: 'fcm_v1',
          tokenSnippet,
          message: 'Firebase Admin SDK not initialized',
        });
        continue;
      }

      try {
        const message = {
          token,
          notification: {
            title: payload.title,
            body: payload.body,
          },
          android: {
            priority: 'high' as const,
            notification: {
              icon: payload.data?.icon || 'notification_icon',
              color: '#FA5700',
              sound: payload.sound || 'default',
              channelId:
                payload.channelId ||
                (String(payload.data?.role || '').toUpperCase() === 'CLIENT'
                  ? 'thetruckx_client_alerts'
                  : String(payload.data?.role || '').toUpperCase() === 'VENDOR'
                    ? 'thetruckx_vendor_alerts'
                    : String(payload.data?.role || '').toUpperCase() === 'DRIVER'
                      ? 'thetruckx_driver_alerts'
                      : 'thetruckx_alerts'),
            },
          },
          data: Object.fromEntries(
            Object.entries(payload.data || {}).map(([k, v]) => [k, String(v)])
          ),
        };

        const response = await getMessaging().send(message as any);
        await this.logDelivery({
          notificationId: payload.notificationId,
          userId: payload.userId,
          userRole: payload.userRole || payload.data?.role,
          deviceTokenSnippet: tokenSnippet,
          status: 'SENT',
          fcmMessageId: response,
        });
        allTickets.push({
          status: 'ok',
          id: response,
          platform: 'fcm_v1',
          tokenSnippet,
          message: 'FCM HTTP v1 push dispatched successfully',
        });
        totalDispatched++;
      } catch (fcmErr: any) {
        const errCode = fcmErr?.code || fcmErr?.errorInfo?.code || '';
        const isInvalidToken =
          errCode === 'messaging/registration-token-not-registered' ||
          errCode === 'messaging/invalid-registration-token';

        if (isInvalidToken) {
          await this.removeToken(token);
        }

        await this.logDelivery({
          notificationId: payload.notificationId,
          userId: payload.userId,
          userRole: payload.userRole || payload.data?.role,
          deviceTokenSnippet: tokenSnippet,
          status: isInvalidToken ? 'TOKEN_INVALIDATED' : 'FAILED',
          errorCode: errCode || 'FCM_SEND_ERROR',
          errorMessage: fcmErr?.message || 'FCM dispatch failed',
        });

        allTickets.push({
          status: 'error',
          platform: 'fcm_v1',
          tokenSnippet,
          message: fcmErr?.message || 'FCM dispatch failed',
        });
      }
    }

    return {
      success: totalDispatched > 0,
      dispatchedCount: totalDispatched,
      tickets: allTickets,
    };
  }
}
