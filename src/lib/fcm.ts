import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { initializeApp, getApps } from 'firebase/app';
import { getMessaging, getToken, isSupported } from 'firebase/messaging';
import { apiFetch } from './api';

export function isWebPushConfigured(): boolean {
  return Boolean(
    import.meta.env.VITE_FIREBASE_API_KEY &&
    import.meta.env.VITE_FIREBASE_PROJECT_ID &&
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID &&
    import.meta.env.VITE_FIREBASE_APP_ID &&
    import.meta.env.VITE_FIREBASE_VAPID_KEY
  );
}

export async function registerDeviceForPush(): Promise<{ ok: boolean; platform: string; message: string }> {
  // Native Android / iOS via Capacitor
  if (Capacitor.isNativePlatform()) {
    const perm = await PushNotifications.requestPermissions();
    if (perm.receive !== 'granted') {
      return { ok: false, platform: 'android', message: 'Notification permission denied on device.' };
    }
    return new Promise((resolve) => {
      PushNotifications.addListener('registration', async (token) => {
        try {
          await apiFetch('/api/notifications?action=token', {
            method: 'POST',
            body: JSON.stringify({ token: token.value, platform: Capacitor.getPlatform(), deviceLabel: 'NUMBLI Mobile App' }),
          });
          resolve({ ok: true, platform: Capacitor.getPlatform(), message: 'Push notifications enabled on this device.' });
        } catch (err) {
          resolve({ ok: false, platform: Capacitor.getPlatform(), message: err instanceof Error ? err.message : 'Failed to save device token.' });
        }
      });
      PushNotifications.addListener('registrationError', () => {
        resolve({ ok: false, platform: Capacitor.getPlatform(), message: 'Could not register native FCM token.' });
      });
      PushNotifications.register();
    });
  }

  // Web Push via Firebase Cloud Messaging
  if (!isWebPushConfigured()) {
    return {
      ok: false,
      platform: 'web',
      message: 'Add VITE_FIREBASE_* keys (including VAPID key) in Vercel environment variables to activate background Web Push.',
    };
  }
  const supported = await isSupported().catch(() => false);
  if (!supported || !('Notification' in window) || !('serviceWorker' in navigator)) {
    return { ok: false, platform: 'web', message: 'This browser does not support Web Push notifications.' };
  }
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') {
    return { ok: false, platform: 'web', message: 'Browser notification permission was denied.' };
  }

  const swReg = await navigator.serviceWorker.register('/firebase-messaging-sw.js');
  const app = getApps().length
    ? getApps()[0]
    : initializeApp({
        apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
        authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
        projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
        storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
        messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
        appId: import.meta.env.VITE_FIREBASE_APP_ID,
      });
  const messaging = getMessaging(app);
  const fcmToken = await getToken(messaging, {
    vapidKey: import.meta.env.VITE_FIREBASE_VAPID_KEY,
    serviceWorkerRegistration: swReg,
  });
  if (!fcmToken) {
    return { ok: false, platform: 'web', message: 'No FCM token returned.' };
  }

  await apiFetch('/api/notifications?action=token', {
    method: 'POST',
    body: JSON.stringify({
      token: fcmToken,
      platform: 'web',
      deviceLabel: navigator.userAgent.includes('Mobile') ? 'Mobile Browser' : 'Desktop Browser',
    }),
  });
  return { ok: true, platform: 'web', message: 'Background push enabled for this browser!' };
}
