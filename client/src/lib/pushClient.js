import { fetchPushPublicKey, subscribePush, unsubscribePush } from './api.js';
import { getPushPref, savePushPref } from './storage.js';

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function isPushSupported() {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

async function ensureServiceWorkerRegistration() {
  let reg = await navigator.serviceWorker.getRegistration('/sw.js');
  if (!reg) {
    reg = await navigator.serviceWorker.register('/sw.js');
  }
  await navigator.serviceWorker.ready;
  return reg;
}

function isNotificationSupported() {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function sendLocalWicketNotification(title, body, tag) {
  if (!isNotificationSupported() || Notification.permission !== 'granted') return;
  try {
    const n = new Notification(title, {
      body,
      tag: tag || undefined,
      icon: '/icon-192.png',
      badge: '/icon-192.png'
    });
    window.setTimeout(() => n.close(), 6000);
  } catch {
    // Ignore browsers that restrict Notification constructor outside SW.
  }
}

export async function getCurrentPushStatus() {
  if (!isNotificationSupported()) {
    return { supported: false, subscribed: false, mode: null, permission: 'unsupported' };
  }
  if (!isPushSupported()) {
    const localActive = getPushPref() && Notification.permission === 'granted';
    return {
      supported: true,
      subscribed: localActive,
      mode: localActive ? 'local' : null,
      permission: Notification.permission
    };
  }
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    if (sub && Notification.permission === 'granted') {
      return {
        supported: true,
        subscribed: true,
        mode: 'webpush',
        permission: Notification.permission
      };
    }
    const localActive = getPushPref() && Notification.permission === 'granted';
    return {
      supported: true,
      subscribed: localActive,
      mode: localActive ? 'local' : null,
      permission: Notification.permission
    };
  } catch {
    const localActive = getPushPref() && Notification.permission === 'granted';
    return {
      supported: true,
      subscribed: localActive,
      mode: localActive ? 'local' : null,
      permission: Notification.permission
    };
  }
}

export async function subscribeToWicketPush(matchId = 'demo') {
  if (!isNotificationSupported()) {
    return {
      ok: false,
      reason: 'unsupported',
      message: 'Notifications are not supported in this browser.'
    };
  }

  let publicKey = '';
  let serverEnabled = false;
  if (isPushSupported()) {
    try {
      const keyResp = await fetchPushPublicKey();
      publicKey = keyResp?.publicKey || keyResp?.vapidPublicKey || '';
      serverEnabled = Boolean(keyResp?.enabled && publicKey);
    } catch {
      serverEnabled = false;
    }
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    savePushPref(false);
    return {
      ok: false,
      reason: 'denied',
      message: 'Notification permission was blocked. Allow alerts in browser site settings.'
    };
  }

  // Graceful fallback: live browser wicket alerts when Web Push isn't available
  if (!serverEnabled) {
    savePushPref(true);
    return {
      ok: true,
      mode: 'local',
      message: 'Live wicket alerts enabled while this tab is open.'
    };
  }

  try {
    const registration = await ensureServiceWorkerRegistration();
    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey)
      });
    }

    await subscribePush(subscription.toJSON ? subscription.toJSON() : subscription, matchId);
    savePushPref(true);
    return {
      ok: true,
      mode: 'webpush',
      message: 'Wicket push alerts enabled! We will ping you whenever a wicket falls.'
    };
  } catch {
    // Fall back cleanly if browser push registration fails (e.g., offline / dev HTTP quirks)
    savePushPref(true);
    return {
      ok: true,
      mode: 'local',
      message: 'Live wicket alerts enabled while this tab is open.'
    };
  }
}

export async function unsubscribeFromWicketPush() {
  savePushPref(false);
  if (!isPushSupported()) return { ok: true, message: 'Push alerts disabled.' };

  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    if (sub) {
      const endpoint = sub.endpoint;
      await sub.unsubscribe().catch(() => {});
      await unsubscribePush(endpoint).catch(() => {});
    }
    return { ok: true, message: 'Wicket push alerts muted.' };
  } catch (err) {
    return {
      ok: false,
      message: err?.message || 'Failed to unsubscribe from push alerts.'
    };
  }
}
