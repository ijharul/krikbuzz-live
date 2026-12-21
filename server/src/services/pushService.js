import webpush from 'web-push';
import { env } from '../config/env.js';
import { PushSubscription } from '../db/models.js';

let pushEnabled = false;

export function initPush() {
  if (!env.vapidPublicKey || !env.vapidPrivateKey) {
    pushEnabled = false;
    return false;
  }
  try {
    webpush.setVapidDetails(env.vapidSubject, env.vapidPublicKey, env.vapidPrivateKey);
    pushEnabled = true;
  } catch (err) {
    pushEnabled = false;
    console.warn('[push] Failed to configure VAPID details:', err?.message || err);
  }
  return pushEnabled;
}

export function isPushEnabled() {
  return pushEnabled;
}

export function getVapidPublicKey() {
  return pushEnabled ? env.vapidPublicKey : '';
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

export async function sendWicketPush(match, ball) {
  if (!pushEnabled || !match?.matchId || !ball?.isWicket) {
    return { sent: 0, pruned: 0 };
  }

  const subscriptions = await PushSubscription.find({ matchId: match.matchId }).lean();
  if (subscriptions.length === 0) {
    return { sent: 0, pruned: 0 };
  }

  const dismissed = ball.dismissedPlayer || ball.striker;
  const payload = JSON.stringify({
    title: `WICKET! ${match.shortTitle}`,
    body: `${dismissed} ${ball.wicketType || 'out'} off ${ball.bowler} — ${ball.battingTeam} ${ball.teamRuns}/${ball.teamWickets} (${ball.oversText})`,
    matchId: match.matchId,
    seq: ball.seq,
    tag: `wicket-${match.matchId}-${ball.seq}`
  });

  const expiredEndpoints = [];
  let sent = 0;

  await Promise.allSettled(
    subscriptions.map(async (sub) => {
      try {
        await webpush.sendNotification(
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
