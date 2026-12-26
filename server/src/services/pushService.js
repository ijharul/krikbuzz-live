import webpush from 'web-push';
import { env } from '../config/env.js';
import { PushSubscription } from '../db/models.js';

let pushEnabled = false;
let activePublicKey = '';
let usingEphemeralDevKeys = false;

export function initPush() {
  let publicKey = env.vapidPublicKey;
  let privateKey = env.vapidPrivateKey;
  usingEphemeralDevKeys = false;

  if (!publicKey || !privateKey) {
    if (!env.isProd && !env.isTest) {
      try {
        const generated = webpush.generateVAPIDKeys();
        publicKey = generated.publicKey;
        privateKey = generated.privateKey;
        usingEphemeralDevKeys = true;
      } catch (err) {
        pushEnabled = false;
        activePublicKey = '';
        console.warn('[push] Failed to generate dev VAPID keys:', err?.message || err);
        return false;
      }
    } else {
      pushEnabled = false;
      activePublicKey = '';
      return false;
    }
  }

  try {
    webpush.setVapidDetails(env.vapidSubject, publicKey, privateKey);
    activePublicKey = publicKey;
    pushEnabled = true;
    if (usingEphemeralDevKeys) {
      console.log(
        '[push] Using auto-generated dev VAPID keys (set VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY in production).'
      );
    }
  } catch (err) {
    pushEnabled = false;
    activePublicKey = '';
    console.warn('[push] Failed to configure VAPID details:', err?.message || err);
  }
  return pushEnabled;
}

export function isPushEnabled() {
  return pushEnabled;
}

export function getVapidPublicKey() {
  return pushEnabled ? activePublicKey : '';
}

export async function saveSubscription({ endpoint, keys, matchId = 'demo', userId = null }) {
  if (!endpoint || !keys?.p256dh || !keys?.auth) {
    const err = new Error('Invalid push subscription payload');
    err.statusCode = 400;
    throw err;
  }

  const normalizedMatchId = String(matchId || 'demo').toLowerCase();
  const doc = await PushSubscription.findOneAndUpdate(
    { endpoint },
    {
      $set: {
        endpoint,
        keys: { p256dh: keys.p256dh, auth: keys.auth },
        matchId: normalizedMatchId,
        userId: userId || null
      }
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  return doc;
}

export async function removeSubscription(endpoint) {
  if (!endpoint) return { deletedCount: 0 };
  return PushSubscription.deleteOne({ endpoint });
}

const PUSH_COOLDOWN_MS = 45_000;
const lastPushAt = new Map();
let sendNotificationImpl = (sub, payload, opts) => webpush.sendNotification(sub, payload, opts);

export function __setPushTestHooks({ sendNotification, clearCooldowns } = {}) {
  if (typeof sendNotification === 'function') {
    sendNotificationImpl = sendNotification;
  } else if (sendNotification === null) {
    sendNotificationImpl = (sub, payload, opts) => webpush.sendNotification(sub, payload, opts);
  }
  if (clearCooldowns) {
    lastPushAt.clear();
  }
}

export async function sendWicketPush(match, ball) {
  if (!pushEnabled || !match?.matchId || !ball?.isWicket) {
    return { sent: 0, pruned: 0 };
  }

  // Throttle repeated wicket notifications on looping demo matches so browsers
  // never flag rapid alerts as notification spam.
  const now = Date.now();
  const prev = lastPushAt.get(match.matchId) || 0;
  if (now - prev < PUSH_COOLDOWN_MS) {
    return { sent: 0, pruned: 0, throttled: true };
  }

  const subscriptions = await PushSubscription.find({ matchId: match.matchId }).lean();
  if (subscriptions.length === 0) {
    return { sent: 0, pruned: 0 };
  }
  lastPushAt.set(match.matchId, now);

  const dismissed = ball.dismissedPlayer || ball.striker;
  const payload = JSON.stringify({
    title: `Wicket update · ${match.shortTitle}`,
    body: `${dismissed} (${ball.wicketType || 'out'}) off ${ball.bowler} — ${ball.battingTeam} ${ball.teamRuns}/${ball.teamWickets} (${ball.oversText})`,
    matchId: match.matchId,
    url: `/?match=${encodeURIComponent(match.matchId)}`,
    seq: ball.seq,
    tag: `wicket-${match.matchId}`
  });

  const expiredEndpoints = [];
  let sent = 0;

  await Promise.allSettled(
    subscriptions.map(async (sub) => {
      try {
        await sendNotificationImpl(
          { endpoint: sub.endpoint, keys: sub.keys },
          payload,
          { TTL: 60 }
        );
        sent += 1;
      } catch (err) {
        if (err?.statusCode === 404 || err?.statusCode === 410) {
          expiredEndpoints.push(sub.endpoint);
        }
      }
    })
  );

  if (expiredEndpoints.length > 0) {
    await PushSubscription.deleteMany({ endpoint: { $in: expiredEndpoints } });
  }

  return { sent, pruned: expiredEndpoints.length };
}
