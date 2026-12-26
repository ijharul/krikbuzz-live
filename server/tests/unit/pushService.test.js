import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import webpush from 'web-push';
import { env } from '../../src/config/env.js';
import { PushSubscription } from '../../src/db/models.js';
import {
  __setPushTestHooks,
  getVapidPublicKey,
  initPush,
  isPushEnabled,
  sendWicketPush
} from '../../src/services/pushService.js';

const origVapidPublic = env.vapidPublicKey;
const origVapidPrivate = env.vapidPrivateKey;
const origFind = PushSubscription.find;
const origDeleteMany = PushSubscription.deleteMany;

afterEach(() => {
  env.vapidPublicKey = origVapidPublic;
  env.vapidPrivateKey = origVapidPrivate;
  PushSubscription.find = origFind;
  PushSubscription.deleteMany = origDeleteMany;
  __setPushTestHooks({ sendNotification: null, clearCooldowns: true });
  initPush();
});

describe('pushService unit tests', () => {
  it('configures VAPID keys, delivers formatted wicket push payloads, prunes 410 endpoints, and enforces 45s cooldown', async () => {
    const keys = webpush.generateVAPIDKeys();
    env.vapidPublicKey = keys.publicKey;
    env.vapidPrivateKey = keys.privateKey;
    assert.equal(initPush(), true);
    assert.equal(isPushEnabled(), true);
    assert.equal(getVapidPublicKey(), keys.publicKey);

    const activeEndpoint = 'https://fcm.googleapis.com/fcm/send/active-sub-1';
    const expiredEndpoint = 'https://updates.push.services.mozilla.com/wpush/v2/expired-sub-2';
    const deletedFilters = [];
    const delivered = [];

    PushSubscription.find = () => ({
      lean: async () => [
        { endpoint: activeEndpoint, keys: { p256dh: 'pub1', auth: 'auth1' }, matchId: 'demo' },
        { endpoint: expiredEndpoint, keys: { p256dh: 'pub2', auth: 'auth2' }, matchId: 'demo' }
      ]
    });
    PushSubscription.deleteMany = async (filter) => {
      deletedFilters.push(filter);
      return { deletedCount: 1 };
    };

    __setPushTestHooks({
      clearCooldowns: true,
      sendNotification: async (sub, payloadStr, opts) => {
        if (sub.endpoint === expiredEndpoint) {
          const err = new Error('Gone');
          err.statusCode = 410;
          throw err;
        }
        delivered.push({ sub, payload: JSON.parse(payloadStr), opts });
      }
    });

    const match = { matchId: 'demo', shortTitle: 'IND vs AUS' };
    const wicketBall = {
      seq: 42,
      isWicket: true,
      dismissedPlayer: 'Rohit Sharma',
      striker: 'Rohit Sharma',
      wicketType: 'bowled',
      bowler: 'Mitchell Starc',
      battingTeam: 'IND',
      teamRuns: 38,
      teamWickets: 1,
      oversText: '3.2'
    };

    const res = await sendWicketPush(match, wicketBall);
    assert.equal(res.sent, 1);
    assert.equal(res.pruned, 1);
    assert.equal(delivered.length, 1);
    assert.equal(delivered[0].sub.endpoint, activeEndpoint);
    assert.equal(delivered[0].payload.title, 'Wicket update · IND vs AUS');
    assert.ok(delivered[0].payload.body.includes('Rohit Sharma (bowled) off Mitchell Starc'));
    assert.ok(delivered[0].payload.body.includes('IND 38/1 (3.2)'));
    assert.equal(delivered[0].payload.url, '/?match=demo');
    assert.equal(delivered[0].payload.seq, 42);
    assert.equal(delivered[0].opts.TTL, 60);
    assert.deepEqual(deletedFilters, [{ endpoint: { $in: [expiredEndpoint] } }]);

    // Immediate second wicket on the same match is throttled by the 45s cooldown
    const res2 = await sendWicketPush(match, { ...wicketBall, seq: 43 });
    assert.equal(res2.sent, 0);
    assert.equal(res2.throttled, true);
  });
});
