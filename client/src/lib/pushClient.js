import { fetchPushPublicKey, subscribePush, unsubscribePush } from './api.js';
import { savePushPref } from './storage.js';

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

export async function getCurrentPushStatus() {
  if (!isPushSupported()) return { supported: false, subscribed: false, permission: 'unsupported' };
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    return {
      supported: true,
      subscribed: Boolean(sub),
      permission: Notification.permission
    };
  } catch {
    return { supported: true, subscribed: false, permission: Notification.permission };
  }
}

export async function subscribeToWicketPush(matchId = 'demo') {
  if (!isPushSupported()) {
    return {
      ok: false,
      reason: 'unsupported',
      message: 'Web Push notifications are not supported in this browser.'
    };
  }

  let keyResp;
  try {
    keyResp = await fetchPushPublicKey();
  } catch (err) {
    return {
      ok: false,
      reason: 'unavailable',
      message: err?.message || 'Push service is currently unavailable.'
    };
  }

  const publicKey = keyResp?.publicKey || keyResp?.vapidPublicKey;
  if (!publicKey || keyResp?.enabled === false) {
    return {
      ok: false,
      reason: 'unconfigured',
      message: 'Wicket push alerts are not configured on this server (missing VAPID keys).'
    };
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    savePushPref(false);
    return {
      ok: false,
      reason: 'denied',
      message: 'Notification permission was denied. Enable alerts in browser site settings.'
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
      message: 'Wicket push alerts enabled! We will ping you whenever a wicket falls.'
    };
  } catch (err) {
    return {
      ok: false,
      reason: 'error',
      message: err?.message || 'Could not enable wicket push alerts.'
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
