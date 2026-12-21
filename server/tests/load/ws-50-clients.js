#!/usr/bin/env node
import { performance } from 'node:perf_hooks';
import { setTimeout as sleep } from 'node:timers/promises';
import WebSocket from 'ws';

const MAX_ALLOWED_SPREAD_MS = 1000;

function printUsage() {
  console.log(
    'Usage: node server/tests/load/ws-50-clients.js <wsUrl> [--clients=50] [--balls=3] [--timeout=15000] [--check-replay]'
  );
  console.log('Example: node server/tests/load/ws-50-clients.js ws://localhost:4000/ws?matchId=demo --clients=50 --balls=3 --check-replay');
}

function parseCliArgs(argv) {
  let wsUrl = null;
  let clients = 50;
  let balls = 3;
  let timeout = 15000;
  let checkReplay = false;

  for (const arg of argv) {
    if (arg === '--help' || arg === '-h') {
      printUsage();
      process.exit(0);
    } else if (arg === '--check-replay') {
      checkReplay = true;
    } else if (arg.startsWith('--clients=')) {
      clients = Number.parseInt(arg.slice('--clients='.length), 10);
    } else if (arg.startsWith('--balls=')) {
      balls = Number.parseInt(arg.slice('--balls='.length), 10);
    } else if (arg.startsWith('--timeout=')) {
      timeout = Number.parseInt(arg.slice('--timeout='.length), 10);
    } else if (!arg.startsWith('--') && !wsUrl) {
      wsUrl = arg;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  if (!wsUrl) {
    throw new Error('Missing required <wsUrl> argument.');
  }
  const parsedUrl = new URL(wsUrl);
  if (parsedUrl.protocol !== 'ws:' && parsedUrl.protocol !== 'wss:') {
    throw new Error(`Invalid WebSocket protocol "${parsedUrl.protocol}". Expected ws: or wss:.`);
  }
  if (!Number.isInteger(clients) || clients < 1) {
    throw new Error(`Invalid --clients value: ${clients}`);
  }
  if (!Number.isInteger(balls) || balls < 1) {
    throw new Error(`Invalid --balls value: ${balls}`);
  }
  if (!Number.isInteger(timeout) || timeout < 1000) {
    throw new Error(`Invalid --timeout value: ${timeout} (must be >= 1000ms)`);
  }

  return { wsUrl, clients, balls, timeout, checkReplay };
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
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

function buildReplayUrl(wsUrl, sinceSeq) {
  const url = new URL(wsUrl);
  url.searchParams.set('since', String(sinceSeq));
  return url.toString();
}

function pad(val, width) {
  return String(val).padEnd(width, ' ');
}

async function runReplayCheck(wsUrl, disconnectSeq, expectedSeqs, timeoutMs) {
  const replayUrl = buildReplayUrl(wsUrl, disconnectSeq);
  const replayedSeqs = [];
  let replayDone = false;

  const ws = new WebSocket(replayUrl);

  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Replay timed out after ${timeoutMs}ms`)), timeoutMs);

      ws.on('message', (raw) => {
        let msg;
        try {
          msg = JSON.parse(raw.toString('utf8'));
        } catch {
          return;
        }
        if (msg.type === 'ball' && Number.isInteger(msg.seq)) {
          replayedSeqs.push(msg.seq);
        } else if (msg.type === 'replay_complete') {
          replayDone = true;
          clearTimeout(timer);
          resolve();
        }
      });

      ws.once('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });

      ws.once('close', (code, reason) => {
        if (!replayDone) {
          clearTimeout(timer);
          reject(new Error(`Replay socket closed early (${code}): ${reason?.toString() || ''}`));
        }
      });
    });
  } finally {
    await closeSocket(ws);
  }

  const uniqueReplayed = new Set(replayedSeqs);
  const hasDuplicates = uniqueReplayed.size !== replayedSeqs.length;
  let strictlyIncreasing = true;
  for (let i = 1; i < replayedSeqs.length; i += 1) {
    if (replayedSeqs[i] <= replayedSeqs[i - 1]) {
      strictlyIncreasing = false;
      break;
    }
  }

  const missing = expectedSeqs.filter((seq) => !uniqueReplayed.has(seq));
  const ok = replayDone && !hasDuplicates && strictlyIncreasing && missing.length === 0;

  return {
    ok,
    disconnectSeq,
    expectedSeqs,
    replayedSeqs,
    missing,
    hasDuplicates,
    strictlyIncreasing
  };
}

async function main() {
  let config;
  try {
    config = parseCliArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`Error: ${err.message}`);
    printUsage();
    process.exit(1);
  }

  const { wsUrl, clients: clientCount, balls: targetBalls, timeout, checkReplay } = config;
  console.log(`Connecting ${clientCount} WebSocket client(s) to ${wsUrl} (target=${targetBalls} ball(s), timeout=${timeout}ms)...`);

  const clientStates = [];
  const ballArrivals = new Map(); // seq -> Map<clientIdx, timestamp>
  let allReady = false;
  let targetReached = false;
  let resolveDone;
  let rejectDone;

  const donePromise = new Promise((resolve, reject) => {
    resolveDone = resolve;
    rejectDone = reject;
  });

  const checkCompletion = () => {
    if (!allReady || targetReached) return;
    const completedSeqs = Array.from(ballArrivals.entries())
      .filter(([, map]) => map.size === clientCount)
      .map(([seq]) => seq);
    if (completedSeqs.length >= targetBalls) {
      targetReached = true;
      resolveDone();
    }
  };

  let connectedCount = 0;
  let snapshotCount = 0;
  let fatalError = null;
  let disconnectProbeSeq = null;

  const connectPromises = Array.from({ length: clientCount }, (_, idx) =>
    new Promise((resolve, reject) => {
      const ws = new WebSocket(wsUrl);
      const state = {
        idx,
        ws,
        lastSnapshotSeq: null,
        receivedSeqs: [],
        seenSet: new Set(),
        duplicates: 0,
        outOfOrder: 0,
        errors: 0
      };
      clientStates.push(state);

      const timer = setTimeout(() => {
        reject(new Error(`Client #${idx} snapshot timeout (${timeout}ms)`));
      }, timeout);

      ws.once('open', () => {
        connectedCount += 1;
      });

      ws.on('message', (raw) => {
        let msg;
        try {
          msg = JSON.parse(raw.toString('utf8'));
        } catch {
          return;
        }

        if (msg.type === 'snapshot') {
          if (state.lastSnapshotSeq === null) {
            state.lastSnapshotSeq = Number.isInteger(msg.lastSeq) ? msg.lastSeq : 0;
            snapshotCount += 1;
            clearTimeout(timer);
            resolve(state);
          }
          return;
        }

        if (msg.type === 'ball' && Number.isInteger(msg.seq) && !msg.replay) {
          const ts = performance.now();
          const prev = state.receivedSeqs.length > 0 ? state.receivedSeqs[state.receivedSeqs.length - 1] : null;
          if (state.seenSet.has(msg.seq)) {
            state.duplicates += 1;
          } else {
            state.seenSet.add(msg.seq);
            if (prev !== null && msg.seq <= prev) {
              state.outOfOrder += 1;
            }
            state.receivedSeqs.push(msg.seq);
          }

          let seqMap = ballArrivals.get(msg.seq);
          if (!seqMap) {
            seqMap = new Map();
            ballArrivals.set(msg.seq, seqMap);
          }
          if (!seqMap.has(idx)) {
            seqMap.set(idx, ts);
          }
          checkCompletion();
        }
      });

      ws.once('error', (err) => {
        state.errors += 1;
        if (state.lastSnapshotSeq === null) {
          clearTimeout(timer);
          reject(new Error(`Client #${idx} error: ${err.message}`));
        }
      });
    })
  );

  let replayProbeClient = null;
  let globalTimer = null;

  try {
    await Promise.all(connectPromises);
    allReady = true;
    console.log(`All ${connectedCount}/${clientCount} clients connected and synced (${snapshotCount} snapshots).`);

    if (checkReplay) {
      // Open a dedicated probe client, record its snapshot seq, and disconnect before live balls arrive
      replayProbeClient = new WebSocket(wsUrl);
      disconnectProbeSeq = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Replay probe snapshot timeout')), timeout);
        replayProbeClient.on('message', (raw) => {
          try {
            const msg = JSON.parse(raw.toString('utf8'));
            if (msg.type === 'snapshot') {
              clearTimeout(timer);
              resolve(Number.isInteger(msg.lastSeq) ? msg.lastSeq : 0);
            }
          } catch {
            // ignore
          }
        });
        replayProbeClient.once('error', (err) => {
          clearTimeout(timer);
          reject(err);
        });
      });
      await closeSocket(replayProbeClient);
      replayProbeClient = null;
      console.log(`[replay] Probe disconnected at seq=${disconnectProbeSeq}; waiting for live balls...`);
    }

    globalTimer = setTimeout(() => {
      if (!targetReached) {
        rejectDone(new Error(`Timed out after ${timeout}ms waiting for ${targetBalls} ball(s) to reach all ${clientCount} clients.`));
      }
    }, timeout);

    checkCompletion();
    await donePromise;
    clearTimeout(globalTimer);
    globalTimer = null;

    // Brief grace window so any late duplicate deliveries would be caught
    await sleep(50);

    const observedSeqs = Array.from(ballArrivals.keys()).sort((a, b) => a - b);
    const liveSeqs = observedSeqs.slice(0, targetBalls);
    const summaryRows = [];
    let allPassed = true;

    for (const seq of liveSeqs) {
      const arrivals = ballArrivals.get(seq);
      const timestamps = Array.from(arrivals.values()).sort((a, b) => a - b);
      const firstTs = timestamps[0] ?? 0;
      const lastTs = timestamps[timestamps.length - 1] ?? 0;
      const offsets = timestamps.map((t) => t - firstTs);
      const spreadMs = lastTs - firstTs;
      const p50 = percentile(offsets, 50);
      const p95 = percentile(offsets, 95);
      const received = arrivals.size;
      const ok = received === clientCount && spreadMs <= MAX_ALLOWED_SPREAD_MS;
      if (!ok) allPassed = false;

      summaryRows.push({
        seq,
        clients: `${received}/${clientCount}`,
        spread: spreadMs.toFixed(2),
        p50: p50.toFixed(2),
        p95: p95.toFixed(2),
        status: ok ? 'PASS' : 'FAIL'
      });
    }

    // Verify per-client sequence integrity across liveSeqs
    let totalDuplicates = 0;
    let totalOutOfOrder = 0;
    let missingDeliveries = 0;
    let maxGapAcrossClients = 0;

    for (const state of clientStates) {
      totalDuplicates += state.duplicates;
      totalOutOfOrder += state.outOfOrder;
      for (const seq of liveSeqs) {
        if (!state.seenSet.has(seq)) missingDeliveries += 1;
      }
      for (let i = 1; i < state.receivedSeqs.length; i += 1) {
        const gap = state.receivedSeqs[i] - state.receivedSeqs[i - 1] - 1;
        if (gap > maxGapAcrossClients) maxGapAcrossClients = gap;
      }
    }

    if (totalDuplicates > 0 || totalOutOfOrder > 0 || missingDeliveries > 0 || maxGapAcrossClients > 0) {
      allPassed = false;
    }

    console.log('');
    console.log('Ball Seq  | Clients   | Spread (ms) | p50 (ms) | p95 (ms) | Status');
    console.log('----------+-----------+-------------+----------+----------+-------');
    for (const row of summaryRows) {
      console.log(
        `${pad(row.seq, 9)} | ${pad(row.clients, 9)} | ${pad(row.spread, 11)} | ${pad(row.p50, 8)} | ${pad(row.p95, 8)} | ${row.status}`
      );
    }
    console.log('');
    console.log(
      `Integrity: duplicates=${totalDuplicates} outOfOrder=${totalOutOfOrder} missing=${missingDeliveries} maxSeqGap=${maxGapAcrossClients}`
    );

    if (checkReplay) {
      const expectedReplaySeqs = observedSeqs.filter((seq) => seq > disconnectProbeSeq);
      const replayResult = await runReplayCheck(wsUrl, disconnectProbeSeq, expectedReplaySeqs, timeout);
      if (!replayResult.ok) {
        allPassed = false;
      }
      console.log(
        `Replay (--since=${replayResult.disconnectSeq}): ${replayResult.ok ? 'PASS' : 'FAIL'} | expected=[${replayResult.expectedSeqs.join(',')}] received=[${replayResult.replayedSeqs.join(',')}] missing=[${replayResult.missing.join(',')}] duplicates=${replayResult.hasDuplicates} ordered=${replayResult.strictlyIncreasing}`
      );
    }

    if (allPassed) {
      console.log(`RESULT: PASS (all ${clientCount} clients received ${targetBalls} ball(s) within ${MAX_ALLOWED_SPREAD_MS}ms)`);
      process.exitCode = 0;
    } else {
      console.error('RESULT: FAIL');
      process.exitCode = 1;
    }
  } catch (err) {
    fatalError = err;
    console.error(`RESULT: FAIL — ${err.message}`);
    process.exitCode = 1;
  } finally {
    if (globalTimer) clearTimeout(globalTimer);
    if (replayProbeClient) await closeSocket(replayProbeClient);
    await Promise.allSettled(clientStates.map((s) => closeSocket(s.ws)));
    if (fatalError) {
      process.exitCode = 1;
    }
  }
}

void main();
