import api from './api';
import type {
  NotificationListResponse,
  NotificationPreferences,
  PushTestResponse,
  UpdateNotificationPreferences,
  VapidKeyResponse,
} from '../types/notification';

export type BrowserPermissionState = NotificationPermission | 'unsupported';

export function isPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export function getBrowserNotificationPermission(): BrowserPermissionState {
  if (!isPushSupported()) return 'unsupported';
  return Notification.permission;
}

export function isIOSDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) &&
    !(window as unknown as { MSStream?: unknown }).MSStream
  );
}

export function isStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true ||
    document.referrer.includes('android-app://')
  );
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function keysMatch(existing: ArrayBuffer | null, expected: Uint8Array): boolean {
  if (!existing) return false;
  const current = new Uint8Array(existing);
  if (current.length !== expected.length) return false;
  for (let i = 0; i < current.length; i++) {
    if (current[i] !== expected[i]) return false;
  }
  return true;
}

export const notificationService = {
  async getVapidPublicKey(): Promise<VapidKeyResponse> {
    const res = await api.get<VapidKeyResponse>('/notifications/vapid-public-key/');
    return res.data;
  },

  async getPreferences(): Promise<NotificationPreferences> {
    const res = await api.get<NotificationPreferences>('/notifications/preferences/');
    return res.data;
  },

  async updatePreferences(data: UpdateNotificationPreferences): Promise<NotificationPreferences> {
    const res = await api.patch<NotificationPreferences>('/notifications/preferences/', data);
    return res.data;
  },

  async list(limit = 20): Promise<NotificationListResponse> {
    const res = await api.get<NotificationListResponse>('/notifications/', {
      params: { limit },
    });
    return res.data;
  },

  async markRead(id?: string): Promise<{ unread_count: number }> {
    const payload = id ? { id } : { mark_all: true };
    const res = await api.post<{ unread_count: number }>('/notifications/mark-read/', payload);
    return res.data;
  },

  async sendTest(): Promise<PushTestResponse> {
    const res = await api.post<PushTestResponse>('/notifications/test/');
    return res.data;
  },

  async getCurrentSubscription(): Promise<PushSubscription | null> {
    if (!isPushSupported()) return null;
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg) return null;
    return reg.pushManager.getSubscription();
  },

  async subscribeThisDevice(): Promise<
    | { status: 'subscribed'; subscription: PushSubscription }
    | { status: 'denied' | 'default' }
  > {
    if (!isPushSupported()) {
      throw new Error('This browser does not support Web Push notifications.');
    }

    if (isIOSDevice() && !isStandaloneMode()) {
      throw new Error('On iPhone/iPad, tap Share → "Add to Home Screen" first, then open HisabPoint to enable alerts.');
    }

    const registration = await navigator.serviceWorker.getRegistration();
    if (!registration) {
      throw new Error(
        import.meta.env.DEV
          ? 'Notifications need a production build to register the service worker. Run "npm run build && npm run preview" or use the live app.'
          : 'The app service worker is still loading. Please refresh the page and try again.'
      );
    }

    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      return { status: permission };
    }

    const vapid = await notificationService.getVapidPublicKey();
    if (!vapid.configured || !vapid.public_key) {
      throw new Error('Push notifications are not configured on the server yet (missing VAPID keys).');
    }

    const appServerKey = urlBase64ToUint8Array(vapid.public_key);
    let subscription = await registration.pushManager.getSubscription();

    // Re-subscribe cleanly if VAPID public key was rotated
    if (subscription && !keysMatch(subscription.options?.applicationServerKey ?? null, appServerKey)) {
      await subscription.unsubscribe();
      subscription = null;
    }

    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: appServerKey,
      });
    }

    const json = subscription.toJSON();
    if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
      throw new Error('Browser returned an incomplete push subscription. Please try again.');
    }

    await api.post('/notifications/subscriptions/', {
      endpoint: json.endpoint,
      keys: {
        p256dh: json.keys.p256dh,
        auth: json.keys.auth,
      },
      user_agent: navigator.userAgent.slice(0, 255),
    });

    return { status: 'subscribed', subscription };
  },

  async unsubscribeThisDevice(): Promise<void> {
    if (!isPushSupported()) return;
    const registration = await navigator.serviceWorker.getRegistration();
    if (!registration) return;

    const subscription = await registration.pushManager.getSubscription();
    if (!subscription) return;

    try {
      await api.delete('/notifications/subscriptions/', {
        data: { endpoint: subscription.endpoint },
      });
    } catch {
      // Proceed to remove local subscription even if backend already cleared it
    }

    await subscription.unsubscribe();
  },
};
