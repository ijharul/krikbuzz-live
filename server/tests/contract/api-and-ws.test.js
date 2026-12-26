import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { performance } from 'node:perf_hooks';
import { setTimeout as sleep } from 'node:timers/promises';
import { MongoMemoryServer } from 'mongodb-memory-server';
import supertest from 'supertest';
import WebSocket from 'ws';

let mongoServer;
let server;
let request;
let wsBaseUrl;
let closeWsHub;
let closePubSub;
let disconnectMongo;
let stopSimulatorLoop;
let resetLocalRateLimits;

const trackedSockets = new Set();

let adminToken;
let fanToken;
let fanEmail;

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

function trackSocket(ws) {
  trackedSockets.add(ws);
  ws.once('close', () => trackedSockets.delete(ws));
  return ws;
}

function closeSocket(ws) {
  return new Promise((resolve) => {
    if (!ws || ws.readyState === WebSocket.CLOSED) return resolve();
    const timer = setTimeout(() => {
      try {
        ws.terminate();
      } catch {
        // ignore
      }
      resolve();
    }, 1000);
    ws.once('close', () => {
      clearTimeout(timer);
      resolve();
    });
    try {
      ws.close();
    } catch {
      clearTimeout(timer);
      resolve();
    }
  });
}

function openWsClient(pathAndQuery, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const ws = trackSocket(new WebSocket(`${wsBaseUrl}${pathAndQuery}`));
    const messages = [];
    const waiters = [];

    const onMessage = (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw.toString('utf8'));
      } catch {
        return;
      }
      const entry = { msg, receivedAt: performance.now() };
      messages.push(entry);
      for (let i = waiters.length - 1; i >= 0; i -= 1) {
        const w = waiters[i];
        if (w.predicate(msg)) {
          clearTimeout(w.timer);
          waiters.splice(i, 1);
          w.resolve(entry);
        }
      }
    };

    ws.on('message', onMessage);

    const openTimer = setTimeout(() => {
      ws.terminate();
      reject(new Error(`WebSocket open timeout for ${pathAndQuery}`));
    }, timeoutMs);

    ws.once('open', () => {
      clearTimeout(openTimer);
      resolve({
        ws,
        messages,
        waitFor(predicate, waitTimeoutMs = 5000, label = 'message') {
          const existing = messages.find((e) => predicate(e.msg));
          if (existing) return Promise.resolve(existing);
          return new Promise((res, rej) => {
            const timer = setTimeout(() => {
              const idx = waiters.findIndex((item) => item.timer === timer);
              if (idx !== -1) waiters.splice(idx, 1);
              rej(new Error(`Timed out waiting for ${label} on ${pathAndQuery}`));
            }, waitTimeoutMs);
            waiters.push({ predicate, resolve: res, timer });
          });
        },
        close: () => closeSocket(ws)
      });
    });

    ws.once('error', (err) => {
      clearTimeout(openTimer);
      reject(err);
    });
  });
}

function signupUser(name, email, password = 'Password@123', extraBody = {}) {
  return request.post('/api/auth/signup').send({ name, email, password, ...extraBody });
}

describe('Krikbuzz Live API & WebSocket contract tests', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    process.env.LLM_PROVIDER = 'fallback';
    process.env.ENABLE_SIMULATOR = 'false';
    process.env.REDIS_URL = '';
    process.env.CHAT_RATE_LIMIT_MAX = '5';
    process.env.CHAT_RATE_LIMIT_WINDOW_MS = '10000';
    process.env.DEMO_OVERS_LIMIT = '6';

    const [{ createApp }, mongoMod, seedMod, wsMod, pubsubMod, simMod, rlMod] = await Promise.all([
      import('../../src/app.js'),
      import('../../src/db/mongo.js'),
      import('../../src/db/seed.js'),
      import('../../src/ws/wsHub.js'),
      import('../../src/services/pubsub.js'),
      import('../../src/services/ballSimulator.js'),
      import('../../src/services/rateLimiter.js')
    ]);

    disconnectMongo = mongoMod.disconnectMongo;
    closeWsHub = wsMod.closeWsHub;
    closePubSub = pubsubMod.closePubSub;
    stopSimulatorLoop = simMod.stopSimulatorLoop;
    resetLocalRateLimits = rlMod.resetLocalRateLimits;

    resetLocalRateLimits();

    mongoServer = await MongoMemoryServer.create();
    await mongoMod.connectMongo(mongoServer.getUri('krikbuzz_contract_test'));
    await seedMod.seedDatabase();

    const app = createApp();
    server = http.createServer(app);
    wsMod.attachWsHub(server);

    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    const httpBase = `http://127.0.0.1:${addr.port}`;
    wsBaseUrl = `ws://127.0.0.1:${addr.port}`;
    request = supertest(httpBase);
  });

  after(async () => {
    await Promise.allSettled(Array.from(trackedSockets).map((ws) => closeSocket(ws)));
    trackedSockets.clear();
    if (stopSimulatorLoop) stopSimulatorLoop();
    if (closeWsHub) await closeWsHub();
    if (server) {
      await new Promise((resolve) => server.close(() => resolve()));
    }
    if (closePubSub) await closePubSub();
    if (disconnectMongo) await disconnectMongo();
    if (mongoServer) await mongoServer.stop();
  });

  it('GET /api/health returns 200 ok with instanceId', async () => {
    const res = await request.get('/api/health').expect(200);
    assert.equal(res.body.status, 'ok');
    assert.equal(typeof res.body.instanceId, 'string');
    assert.ok(res.body.instanceId.length > 0);
    assert.equal(res.body.db, 'connected');
  });

  it('enforces signup role=fan, duplicate 409, login 200/401, and /me auth', async () => {
    fanEmail = 'contract-fan@krikbuzz.live';
    const signupRes = await signupUser('Contract Fan', fanEmail, 'Secret@123', { role: 'admin' }).expect(201);
    assert.ok(signupRes.body.token);
    assert.equal(signupRes.body.user.email, fanEmail);
    assert.equal(signupRes.body.user.role, 'fan');
    fanToken = signupRes.body.token;

    // Duplicate email rejected with 409
    await signupUser('Dup Fan', fanEmail, 'Secret@123').expect(409);

    // Wrong password rejected with 401
    await request.post('/api/auth/login').send({ email: fanEmail, password: 'WrongPassword' }).expect(401);

    // Valid fan login
    const fanLogin = await request
      .post('/api/auth/login')
      .send({ email: fanEmail, password: 'Secret@123' })
      .expect(200);
    assert.ok(fanLogin.body.token);
    assert.equal(fanLogin.body.user.role, 'fan');

    // Valid seeded admin login
    const adminLogin = await request
      .post('/api/auth/login')
      .send({ email: 'admin@krikbuzz.live', password: process.env.SEED_ADMIN_PASSWORD || 'Admin@12345' })
      .expect(200);
    assert.ok(adminLogin.body.token);
    assert.equal(adminLogin.body.user.role, 'admin');
    adminToken = adminLogin.body.token;

    // /me with token and without token
    const meRes = await request.get('/api/auth/me').set('Authorization', `Bearer ${fanToken}`).expect(200);
    assert.equal(meRes.body.user.email, fanEmail);
    assert.equal(meRes.body.user.role, 'fan');

    await request.get('/api/auth/me').expect(401);
  });

  it('lists demo match, enforces simulate RBAC, and validates balls?since=', async () => {
    const matchesRes = await request.get('/api/matches').expect(200);
    assert.ok(Array.isArray(matchesRes.body.matches));
    assert.ok(matchesRes.body.matches.some((m) => m.matchId === 'demo'));

    await request.post('/api/matches/demo/simulate').send({}).expect(401);
    await request
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({})
      .expect(403);

    const simRes = await request
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({})
      .expect(200);
    assert.equal(simRes.body.ok, true);
    assert.ok(simRes.body.ball);
    assert.equal(simRes.body.ball.seq, 1);
    assert.ok(simRes.body.scorecard);

    const ballsRes = await request.get('/api/matches/demo/balls?since=0').expect(200);
    assert.equal(ballsRes.body.balls.length, 1);
    assert.equal(ballsRes.body.balls[0].seq, 1);

    await request.get('/api/matches/demo/balls?since=abc').expect(400);
    await request.get('/api/matches/demo/balls?since=-1').expect(400);
  });

  it('fans out a live ball to 50 simultaneous WebSocket clients within 1000ms', async (t) => {
    const clientCount = 50;
    const clients = await Promise.all(
      Array.from({ length: clientCount }, () => openWsClient('/ws?matchId=demo', 8000))
    );

    try {
      await Promise.all(
        clients.map((c) => c.waitFor((m) => m.type === 'snapshot', 8000, 'initial snapshot'))
      );

      const expectedSeq = clients[0].messages.find((e) => e.msg.type === 'snapshot').msg.lastSeq + 1;
      const waitPromises = clients.map((c) =>
        c.waitFor((m) => m.type === 'ball' && m.seq === expectedSeq, 2000, `ball seq ${expectedSeq}`)
      );

      const triggerAt = performance.now();
      const simRes = await request
        .post('/api/matches/demo/simulate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({})
        .expect(200);
      assert.equal(simRes.body.ball.seq, expectedSeq);

      const receipts = await Promise.all(waitPromises);
      const triggerToReceiveMs = receipts.map((r) => r.receivedAt - triggerAt).sort((a, b) => a - b);
      const firstAt = Math.min(...receipts.map((r) => r.receivedAt));
      const spreadMs = receipts.map((r) => r.receivedAt - firstAt).sort((a, b) => a - b);

      const stats = {
        min: triggerToReceiveMs[0].toFixed(2),
        p50: percentile(triggerToReceiveMs, 50).toFixed(2),
        p95: percentile(triggerToReceiveMs, 95).toFixed(2),
        max: triggerToReceiveMs[triggerToReceiveMs.length - 1].toFixed(2),
        spreadMax: spreadMs[spreadMs.length - 1].toFixed(2)
      };

      t.diagnostic(
        `50-client WS fan-out latency (trigger->receive ms): min=${stats.min} p50=${stats.p50} p95=${stats.p95} max=${stats.max} | first->last spread=${stats.spreadMax}ms`
      );
      assert.equal(receipts.length, clientCount);
      assert.ok(
        triggerToReceiveMs[triggerToReceiveMs.length - 1] < 1000,
        `Expected all 50 clients to receive ball within 1000ms, max=${stats.max}ms`
      );
      assert.ok(
        spreadMs[spreadMs.length - 1] < 1000,
        `Expected first->last spread < 1000ms, got ${stats.spreadMax}ms`
      );
    } finally {
      await Promise.all(clients.map((c) => c.close()));
    }
  });

  it('replays missed balls on WS reconnect (?since=k) before live balls with zero duplicates', async () => {
    const firstClient = await openWsClient('/ws?matchId=demo');
    const snap = (await firstClient.waitFor((m) => m.type === 'snapshot', 5000, 'snapshot')).msg;
    const k = snap.lastSeq;
    await firstClient.close();

    // Bowl 4 missed balls including an extra and a wicket
    const outcomes = ['wide', 'single', 'wicket', 'four'];
    for (const forcedOutcome of outcomes) {
      await request
        .post('/api/matches/demo/simulate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ forcedOutcome })
        .expect(200);
    }

    const reconnected = await openWsClient(`/ws?matchId=demo&since=${k}`);
    try {
      await reconnected.waitFor((m) => m.type === 'replay_complete', 5000, 'replay_complete');

      const replayedBalls = reconnected.messages
        .map((e) => e.msg)
        .filter((m) => m.type === 'ball');
      assert.deepEqual(
        replayedBalls.map((b) => b.seq),
        [k + 1, k + 2, k + 3, k + 4]
      );
      assert.ok(replayedBalls.some((b) => b.extraType === 'wide'), 'Expected wide extra in replayed balls');
      assert.ok(replayedBalls.some((b) => b.isWicket === true), 'Expected wicket in replayed balls');

      // Now bowl 1 live ball and ensure it arrives after replay_complete without duplicates
      await request
        .post('/api/matches/demo/simulate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ forcedOutcome: 'two' })
        .expect(200);

      await reconnected.waitFor((m) => m.type === 'ball' && m.seq === k + 5, 5000, 'live ball k+5');

      const eventTypes = reconnected.messages.map((e) => e.msg.type);
      const replayDoneIdx = eventTypes.indexOf('replay_complete');
      const liveBallIdx = reconnected.messages.findIndex((e) => e.msg.type === 'ball' && e.msg.seq === k + 5);
      assert.ok(replayDoneIdx !== -1 && liveBallIdx > replayDoneIdx);

      const allBallSeqs = reconnected.messages
        .map((e) => e.msg)
        .filter((m) => m.type === 'ball')
        .map((b) => b.seq);
      assert.deepEqual(allBallSeqs, [k + 1, k + 2, k + 3, k + 4, k + 5]);
      assert.equal(new Set(allBallSeqs).size, allBallSeqs.length);
    } finally {
      await reconnected.close();
    }
  });

  it('scores over predictions (10/3/0), enforces locking/duplicates, and ranks leaderboard', async () => {
    const alice = (await signupUser('Alice Predictor', 'alice@krikbuzz.live').expect(201)).body;
    const bob = (await signupUser('Bob Predictor', 'bob@krikbuzz.live').expect(201)).body;
    const carol = (await signupUser('Carol Predictor', 'carol@krikbuzz.live').expect(201)).body;

    const matchRes = await request.get('/api/matches/demo').expect(200);
    const { innings: targetInnings, over: targetOver } = matchRes.body.nextPredictableOver;
    assert.equal(targetInnings, 1);
    assert.ok(targetOver >= 2 && targetOver <= 3);

    // Predict upcoming unstarted over -> 201
    await request
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ innings: targetInnings, over: targetOver, bucket: '11+' })
      .expect(201);

    await request
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${bob.token}`)
      .send({ innings: targetInnings, over: targetOver, bucket: '6-10' })
      .expect(201);

    await request
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${carol.token}`)
      .send({ innings: targetInnings, over: targetOver, bucket: '0-5' })
      .expect(201);

    // Double-predict same over -> 409
    await request
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ innings: targetInnings, over: targetOver, bucket: '0-5' })
      .expect(409);

    // Predict already-started over -> 409
    await request
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ innings: 1, over: 1, bucket: '0-5' })
      .expect(409);

    // Complete any legal balls remaining before targetOver
    let legalBalls = matchRes.body.scorecard.legalBalls;
    const startOfTargetLegalBalls = (targetOver - 1) * 6;
    while (legalBalls < startOfTargetLegalBalls) {
      const r = await request
        .post('/api/matches/demo/simulate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ forcedOutcome: 'dot' })
        .expect(200);
      legalBalls = r.body.scorecard.legalBalls;
    }

    // Bowl 6 twos = 12 runs -> '11+' bucket (Alice=10, Bob=3, Carol=0)
    for (let i = 0; i < 6; i += 1) {
      await request
        .post('/api/matches/demo/simulate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ forcedOutcome: 'two' })
        .expect(200);
    }

    const aliceMine = await request
      .get('/api/matches/demo/predictions/me')
      .set('Authorization', `Bearer ${alice.token}`)
      .expect(200);
    assert.equal(aliceMine.body.predictions.length, 1);
    assert.equal(aliceMine.body.predictions[0].status, 'scored');
    assert.equal(aliceMine.body.predictions[0].actualRuns, 12);
    assert.equal(aliceMine.body.predictions[0].actualBucket, '11+');
    assert.equal(aliceMine.body.predictions[0].points, 10);

    const lbRes = await request.get('/api/matches/demo/leaderboard').expect(200);
    assert.equal(lbRes.body.leaderboard.length, 3);
    assert.equal(lbRes.body.leaderboard[0].name, 'Alice Predictor');
    assert.equal(lbRes.body.leaderboard[0].rank, 1);
    assert.equal(lbRes.body.leaderboard[0].points, 10);
    assert.equal(lbRes.body.leaderboard[1].name, 'Bob Predictor');
    assert.equal(lbRes.body.leaderboard[1].rank, 2);
    assert.equal(lbRes.body.leaderboard[1].points, 3);
    assert.equal(lbRes.body.leaderboard[2].name, 'Carol Predictor');
    assert.equal(lbRes.body.leaderboard[2].rank, 3);
    assert.equal(lbRes.body.leaderboard[2].points, 0);
  });

  it('moderates fan chat (201/WS broadcast, 422 abusive) and rate-limits 6th message (429 + Retry-After)', async () => {
    const chatter = (await signupUser('Chat Fan', 'chatfan@krikbuzz.live').expect(201)).body;
    const spammer = (await signupUser('Rate Fan', 'ratefan@krikbuzz.live').expect(201)).body;

    const wsClient = await openWsClient('/ws?matchId=demo');
    try {
      await wsClient.waitFor((m) => m.type === 'snapshot', 5000, 'snapshot');

      const goodText = 'What a sick yorker! Kill the chase!';
      const postRes = await request
        .post('/api/matches/demo/chat')
        .set('Authorization', `Bearer ${chatter.token}`)
        .send({ text: goodText })
        .expect(201);
      assert.equal(postRes.body.message.text, goodText);

      const wsChat = (
        await wsClient.waitFor(
          (m) => m.type === 'chat' && m.message?.id === postRes.body.message.id,
          5000,
          'ws chat event'
        )
      ).msg;
      assert.equal(wsChat.message.text, goodText);

      // Abusive message -> 422
      await request
        .post('/api/matches/demo/chat')
        .set('Authorization', `Bearer ${chatter.token}`)
        .send({ text: 'you are an idiot go die' })
        .expect(422);

      // Chat history excludes blocked message
      const historyRes = await request.get('/api/matches/demo/chat').expect(200);
      assert.ok(historyRes.body.messages.some((m) => m.id === postRes.body.message.id));
      assert.ok(!historyRes.body.messages.some((m) => m.text.includes('you are an idiot')));

      // Rate limit: 5 allowed, 6th returns 429 with Retry-After header
      for (let i = 1; i <= 5; i += 1) {
        await request
          .post('/api/matches/demo/chat')
          .set('Authorization', `Bearer ${spammer.token}`)
          .send({ text: `Go team message ${i}` })
          .expect(201);
      }

      const rlRes = await request
        .post('/api/matches/demo/chat')
        .set('Authorization', `Bearer ${spammer.token}`)
        .send({ text: 'Message 6 should be rate limited' })
        .expect(429);
      assert.ok(rlRes.headers['retry-after'], 'Expected Retry-After header on 429');
      assert.ok(Number(rlRes.headers['retry-after']) >= 1);
    } finally {
      await wsClient.close();
    }
  });

  it('answers grounded Ask-the-Match questions and refuses out-of-scope prompts', async () => {
    const matchRes = await request.get('/api/matches/demo').expect(200);
    const expectedTopScorer = matchRes.body.snapshot.leaders.topScorer.name;

    const topRes = await request
      .post('/api/matches/demo/ask')
      .send({ question: 'Who is the top scorer?' })
      .expect(200);
    assert.equal(topRes.body.refused, false);
    assert.equal(topRes.body.grounded, true);
    assert.ok(topRes.body.answer.includes(expectedTopScorer));

    const scoreRes = await request
      .post('/api/matches/demo/ask')
      .send({ question: 'What is the current score?' })
      .expect(200);
    assert.equal(scoreRes.body.refused, false);
    assert.equal(scoreRes.body.grounded, true);
    assert.ok(scoreRes.body.answer.includes(`${matchRes.body.scorecard.runs}/${matchRes.body.scorecard.wickets}`));

    const wcRes = await request
      .post('/api/matches/demo/ask')
      .send({ question: 'who will win the World Cup next year?' })
      .expect(200);
    assert.equal(wcRes.body.refused, true);
    assert.equal(wcRes.body.grounded, true);

    const salaryRes = await request
      .post('/api/matches/demo/ask')
      .send({ question: 'What is the player salary?' })
      .expect(200);
    assert.equal(salaryRes.body.refused, true);
    assert.equal(salaryRes.body.grounded, true);
  });

  it('generates 3-highlight innings summaries and keeps seq strictly monotonic across looping cycle reset', async () => {
    const createRes = await request
      .post('/api/matches')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        matchId: 'loop-1over',
        title: 'IND vs ENG · 1-Over Loop Test',
        format: 'T1',
        venue: 'Test Oval',
        oversLimit: 1,
        maxWickets: 10,
        battingFirst: 'A',
        status: 'live',
        simulatorEnabled: false,
        isLooping: true,
        teamA: {
          code: 'IND',
          name: 'India',
          color: '#1D4ED8',
          players: ['Rohit', 'Kohli', 'Surya', 'Pant', 'Hardik', 'Jadeja'],
          bowlers: ['Bumrah', 'Siraj']
        },
        teamB: {
          code: 'ENG',
          name: 'England',
          color: '#DC2626',
          players: ['Buttler', 'Salt', 'Brook', 'Root', 'Stokes', 'Curran'],
          bowlers: ['Archer', 'Wood']
        }
      })
      .expect(201);
    assert.equal(createRes.body.match.matchId, 'loop-1over');

    // Bowl innings 1 (6 legal balls = 13 runs)
    const inn1Outcomes = ['four', 'single', 'six', 'dot', 'wicket', 'two'];
    let lastSeq = 0;
    for (const forcedOutcome of inn1Outcomes) {
      const r = await request
        .post('/api/matches/loop-1over/simulate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ forcedOutcome })
        .expect(200);
      assert.ok(r.body.ball.seq > lastSeq);
      lastSeq = r.body.ball.seq;
    }

    // Wait briefly for fire-and-forget innings summary generation
    let summaries = [];
    for (let attempt = 0; attempt < 40; attempt += 1) {
      const sRes = await request.get('/api/matches/loop-1over/summaries').expect(200);
      summaries = sRes.body.summaries;
      if (summaries.length >= 1) break;
      await sleep(50);
    }
    assert.equal(summaries.length, 1);
    assert.equal(summaries[0].innings, 1);
    assert.equal(typeof summaries[0].headline, 'string');
    assert.ok(summaries[0].headline.length > 0);
    assert.equal(summaries[0].highlights.length, 3);

    // Transition from innings_break -> innings 2
    const breakTransition = await request
      .post('/api/matches/loop-1over/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({})
      .expect(200);
    assert.equal(breakTransition.body.ok, true);
    assert.equal(breakTransition.body.scorecard.currentInnings, 2);

    // Bowl innings 2 (6 legal balls = 5 runs -> match completed)
    const inn2Outcomes = ['dot', 'dot', 'single', 'dot', 'dot', 'four'];
    for (const forcedOutcome of inn2Outcomes) {
      const r = await request
        .post('/api/matches/loop-1over/simulate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ forcedOutcome })
        .expect(200);
      assert.ok(r.body.ball.seq > lastSeq);
      lastSeq = r.body.ball.seq;
    }
    const endOfCycle1Seq = lastSeq;
    assert.equal(endOfCycle1Seq, 12);

    // Trigger cycle reset on looping match
    const resetRes = await request
      .post('/api/matches/loop-1over/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({})
      .expect(200);
    assert.equal(resetRes.body.scorecard.currentCycle, 2);
    assert.equal(resetRes.body.scorecard.currentInnings, 1);
    assert.equal(resetRes.body.scorecard.status, 'live');

    // Bowl 2 balls in cycle 2 and verify seq continues monotonically (13, 14)
    const c2b1 = await request
      .post('/api/matches/loop-1over/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ forcedOutcome: 'six' })
      .expect(200);
    const c2b2 = await request
      .post('/api/matches/loop-1over/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ forcedOutcome: 'single' })
      .expect(200);

    assert.equal(c2b1.body.ball.cycle, 2);
    assert.equal(c2b1.body.ball.seq, endOfCycle1Seq + 1);
    assert.equal(c2b2.body.ball.cycle, 2);
    assert.equal(c2b2.body.ball.seq, endOfCycle1Seq + 2);

    // REST replay returns all 14 balls strictly increasing across both cycles
    const allBallsRes = await request.get('/api/matches/loop-1over/balls?since=0').expect(200);
    assert.deepEqual(
      allBallsRes.body.balls.map((b) => b.seq),
      Array.from({ length: 14 }, (_, i) => i + 1)
    );

    // WS replay across cycle boundary (since=10 -> 11, 12, 13, 14)
    const replayWs = await openWsClient('/ws?matchId=loop-1over&since=10');
    try {
      await replayWs.waitFor((m) => m.type === 'replay_complete', 5000, 'replay_complete across cycles');
      const replayedSeqs = replayWs.messages
        .map((e) => e.msg)
        .filter((m) => m.type === 'ball')
        .map((b) => b.seq);
      assert.deepEqual(replayedSeqs, [11, 12, 13, 14]);
    } finally {
      await replayWs.close();
    }
  });

  it('paginates WS replay past 500 missed balls and flags pruned gaps with truncated=true', async () => {
    const { Ball, Match } = await import('../../src/db/models.js');
    await Match.create({
      matchId: 'replay-big',
      title: 'Replay Batch Test',
      shortTitle: 'IND vs AUS',
      format: 'T20',
      oversLimit: 20,
      status: 'live',
      simulatorEnabled: false,
      lastSeq: 520,
      teamA: { code: 'IND', name: 'India', players: ['Rohit'], bowlers: ['Bumrah'] },
      teamB: { code: 'AUS', name: 'Australia', players: ['Head'], bowlers: ['Starc'] }
    });

    const docs = Array.from({ length: 520 }, (_, idx) => {
      const seq = idx + 1;
      return {
        matchId: 'replay-big',
        seq,
        cycle: 1,
        innings: 1,
        over: Math.floor(idx / 6) + 1,
        ballInOver: (idx % 6) + 1,
        battingTeam: 'IND',
        bowlingTeam: 'AUS',
        striker: 'Rohit',
        nonStriker: 'Rohit',
        bowler: 'Starc',
        runsBat: 1,
        extras: 0,
        totalRuns: 1,
        isLegal: true,
        isWicket: false,
        label: '1',
        teamRuns: seq,
        teamWickets: 0,
        legalBalls: seq,
        oversText: `${Math.floor(seq / 6)}.${seq % 6}`,
        runRate: 6,
        commentary: 'Single taken.',
        commentaryStatus: 'fallback'
      };
    });
    await Ball.insertMany(docs);

    const bigWs = await openWsClient('/ws?matchId=replay-big&since=0');
    try {
      const done = (
        await bigWs.waitFor((m) => m.type === 'replay_complete', 8000, 'replay_complete >500')
      ).msg;
      const seqs = bigWs.messages
        .map((e) => e.msg)
        .filter((m) => m.type === 'ball')
        .map((b) => b.seq);
      assert.equal(seqs.length, 520);
      assert.equal(seqs[0], 1);
      assert.equal(seqs[519], 520);
      assert.equal(done.replayedCount, 520);
      assert.equal(done.lastSeq, 520);
      assert.equal(done.truncated, false);
    } finally {
      await bigWs.close();
    }

    // Simulate pruned older cycles: delete seq <= 10, reconnect with since=1
    await Ball.deleteMany({ matchId: 'replay-big', seq: { $lte: 10 } });
    const prunedWs = await openWsClient('/ws?matchId=replay-big&since=1');
    try {
      const done = (
        await prunedWs.waitFor((m) => m.type === 'replay_complete', 5000, 'replay_complete pruned')
      ).msg;
      assert.equal(done.truncated, true);
      assert.equal(done.earliestAvailableSeq, 11);
      assert.equal(done.replayedCount, 510);
    } finally {
      await prunedWs.close();
    }
  });

  it('autoDeliverAfterTransition delivers Ball 1 in the same call across innings break and cycle reset', async () => {
    const { generateAndBroadcastBall } = await import('../../src/services/ballSimulator.js');
    const wsClient = await openWsClient('/ws?matchId=loop-1over');

    try {
      const initialSnap = (await wsClient.waitFor((m) => m.type === 'snapshot', 5000, 'snapshot')).msg;
      let lastSeq = initialSnap.lastSeq;
      assert.equal(initialSnap.scorecard.currentCycle, 2);
      assert.equal(initialSnap.scorecard.currentInnings, 1);

      // Finish remaining balls of cycle 2 innings 1 -> enters innings_break
      let status = initialSnap.scorecard.status;
      for (let i = 0; i < 6 && status !== 'innings_break'; i += 1) {
        const res = await generateAndBroadcastBall({
          matchId: 'loop-1over',
          forcedOutcome: 'dot'
        });
        assert.equal(res.ball.seq, lastSeq + 1);
        lastSeq = res.ball.seq;
        status = res.matchStatus;
      }
      assert.equal(status, 'innings_break');

      // Transition innings_break -> innings 2 AND deliver Ball 1 in the same call
      const inn2Auto = await generateAndBroadcastBall({
        matchId: 'loop-1over',
        autoDeliverAfterTransition: true
      });
      assert.equal(inn2Auto.transition, 'innings_start');
      assert.ok(inn2Auto.ball, 'Expected Ball 1 of innings 2 in the same call');
      assert.equal(inn2Auto.ball.cycle, 2);
      assert.equal(inn2Auto.ball.innings, 2);
      assert.equal(inn2Auto.ball.over, 1);
      assert.equal(inn2Auto.ball.seq, lastSeq + 1);
      assert.equal(inn2Auto.scorecard.currentInnings, 2);
      assert.equal(inn2Auto.scorecard.status, 'live');
      lastSeq = inn2Auto.ball.seq;

      await wsClient.waitFor(
        (m) => m.type === 'match_state' && m.status === 'live' && m.currentInnings === 2,
        5000,
        'innings 2 match_state'
      );
      await wsClient.waitFor(
        (m) => m.type === 'ball' && m.seq === lastSeq && m.innings === 2,
        5000,
        'innings 2 ball 1'
      );

      // Finish remaining balls of cycle 2 innings 2 -> enters completed
      status = inn2Auto.matchStatus;
      for (let i = 0; i < 6 && status !== 'completed'; i += 1) {
        const res = await generateAndBroadcastBall({
          matchId: 'loop-1over',
          forcedOutcome: 'dot'
        });
        assert.equal(res.ball.seq, lastSeq + 1);
        lastSeq = res.ball.seq;
        status = res.matchStatus;
      }
      assert.equal(status, 'completed');

      // Transition completed -> cycle 3 reset AND deliver Ball 1 in the same call
      const resetAuto = await generateAndBroadcastBall({
        matchId: 'loop-1over',
        autoDeliverAfterTransition: true
      });
      assert.equal(resetAuto.transition, 'cycle_reset');
      assert.ok(resetAuto.ball, 'Expected Ball 1 of cycle 3 in the same call');
      assert.equal(resetAuto.ball.cycle, 3);
      assert.equal(resetAuto.ball.innings, 1);
      assert.equal(resetAuto.ball.over, 1);
      assert.equal(resetAuto.ball.seq, lastSeq + 1);
      assert.equal(resetAuto.scorecard.currentCycle, 3);
      assert.equal(resetAuto.scorecard.currentInnings, 1);
      assert.equal(resetAuto.scorecard.status, 'live');
      lastSeq = resetAuto.ball.seq;

      await wsClient.waitFor(
        (m) => m.type === 'cycle_reset' && m.currentCycle === 3,
        5000,
        'cycle 3 reset event'
      );
      await wsClient.waitFor(
        (m) => m.type === 'ball' && m.seq === lastSeq && m.cycle === 3 && m.innings === 1,
        5000,
        'cycle 3 ball 1'
      );
    } finally {
      await wsClient.close();
    }
  });

  it('prevents duplicate ball-state writes when two simulator workers race concurrently (rolling deploy safety)', async () => {
    const { Ball, Match } = await import('../../src/db/models.js');
    const { calculateRunRate, formatOvers } = await import('../../src/services/cricketEngine.js');
    const { generateAndBroadcastBall } = await import('../../src/services/ballSimulator.js');

    await Match.create({
      matchId: 'race-guard',
      title: 'IND vs AUS · Concurrency Test',
      shortTitle: 'IND vs AUS',
      format: 'T6',
      oversLimit: 6,
      maxWickets: 10,
      battingFirst: 'A',
      status: 'live',
      currentCycle: 1,
      currentInnings: 1,
      lastSeq: 0,
      simulatorEnabled: false,
      isLooping: true,
      teamA: {
        code: 'IND',
        name: 'India',
        players: ['Rohit', 'Jaiswal', 'Kohli', 'Surya', 'Pant', 'Hardik', 'Jadeja', 'Axar', 'Kuldeep', 'Bumrah', 'Siraj'],
        bowlers: ['Bumrah', 'Siraj']
      },
      teamB: {
        code: 'AUS',
        name: 'Australia',
        players: ['Head', 'Marsh', 'Smith', 'Maxwell', 'Stoinis', 'David', 'Inglis', 'Cummins', 'Starc', 'Zampa', 'Hazlewood'],
        bowlers: ['Starc', 'Cummins', 'Hazlewood', 'Zampa']
      }
    });

    // Simulate rolling deploy: 2 separate worker processes bypassing in-process matchLocks
    // Part A: overlapping background ticks with minIntervalMs -> only ONE worker delivers per round
    const [tickA, tickB] = await Promise.all([
      generateAndBroadcastBall({ matchId: 'race-guard', forcedOutcome: 'four', bypassLocalLock: true, skipIfLocked: true, minIntervalMs: 1500 }),
      generateAndBroadcastBall({ matchId: 'race-guard', forcedOutcome: 'single', bypassLocalLock: true, skipIfLocked: true, minIntervalMs: 1500 })
    ]);
    const deliveredRolling = [tickA, tickB].filter((r) => Boolean(r?.ball));
    const skippedRolling = [tickA, tickB].filter((r) => r?.skipped === true);
    assert.equal(deliveredRolling.length, 1, 'Only one overlapping worker should deliver during rolling deploy window');
    assert.equal(skippedRolling.length, 1);

    // Part B: 8 rounds of 2 simultaneous waiting workers bypassing local lock -> all 16 deliveries strictly serialized
    for (let round = 0; round < 8; round += 1) {
      const [r1, r2] = await Promise.all([
        generateAndBroadcastBall({ matchId: 'race-guard', forcedOutcome: 'two', bypassLocalLock: true, skipIfLocked: false }),
        generateAndBroadcastBall({ matchId: 'race-guard', forcedOutcome: 'single', bypassLocalLock: true, skipIfLocked: false })
      ]);
      assert.ok(r1?.ball && r2?.ball, `Both serialized workers should complete in round ${round}`);
    }

    // Independently recalculate every stored delivery from ball 1 -> 0 inconsistencies allowed
    const stored = await Ball.find({ matchId: 'race-guard', cycle: 1 }).sort({ seq: 1 }).lean();
    assert.equal(stored.length, 17);

    let expectedRuns = 0;
    let expectedWickets = 0;
    let expectedLegal = 0;
    for (let i = 0; i < stored.length; i += 1) {
      const b = stored[i];
      assert.equal(b.seq, i + 1, 'Sequence must be strictly contiguous');
      expectedRuns += b.totalRuns;
      if (b.isWicket) expectedWickets += 1;
      if (b.isLegal) expectedLegal += 1;
      assert.equal(b.teamRuns, expectedRuns, `Run mismatch at seq=${b.seq}`);
      assert.equal(b.teamWickets, expectedWickets, `Wicket mismatch at seq=${b.seq}`);
      assert.equal(b.legalBalls, expectedLegal, `Legal ball mismatch at seq=${b.seq}`);
      assert.equal(b.oversText, formatOvers(expectedLegal), `Overs mismatch at seq=${b.seq}`);
      assert.equal(b.runRate, calculateRunRate(expectedRuns, expectedLegal), `Run rate mismatch at seq=${b.seq}`);
    }
  });
});
