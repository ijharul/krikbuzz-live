import { env } from '../config/env.js';
import { generateText, getActiveProvider } from './llmAdapter.js';

const STRUCTURAL_NUMBERS = new Set(['0', '1', '2', '3', '4', '6']);

const MODERATION_RULES = [
  {
    reason: 'Explicit profanity is not allowed in live chat',
    pattern:
      /\b(f+u+c+k\w*|(?!mishit\b)(?:bull)?s+h+i+t+\w*|b+i+t+c+h\w*|a+s+s+h+o+l+e\w*|b+a+s+t+a+r+d\w*|m+o+t+h+e+r+f\w*|d+i+c+k+h+e+a+d\w*|c+u+n+t\w*|w+h+o+r+e\w*|s+l+u+t\w*|p+r+i+c+k\b|d+a+m+n\s+idiot)\b/i
  },
  {
    reason: 'Hate speech or slurs are not allowed in live chat',
    pattern:
      /\b(n+i+g+g+\w*|f+a+g+g+o+t\w*|r+e+t+a+r+d\w*|k+i+k+e\b|c+h+i+n+k\b|p+a+k+i\b|terrorist\w*|go\s+back\s+to\s+your\s+country)\b/i
  },
  {
    reason: 'Threats or abusive language are not allowed in live chat',
    pattern:
      /\b(kill\s+your\s*self|kys|go\s+die|hope\s+you\s+die|i\s+will\s+kill\s+you|i'?ll\s+kill\s+you|murder\s+you|stab\s+you|shoot\s+you|beat\s+you\s+up|bomb\s+the\s+stadium)\b/i
  },
  {
    reason: 'Personal harassment or extreme abuse is not allowed',
    pattern:
      /\b(you\s+are\s+(?:an?\s+)?(?:idiot|moron|loser|stupid|trash|garbage|scum)|shut\s+up\s+idiot|stupid\s+idiot|scam(?:mer)?)\b/i
  },
  {
    reason: 'Spam links and promotional messages are not allowed',
    pattern: /(https?:\/\/|www\.|bit\.ly|t\.me\/|discord\.gg)/i
  },
  {
    reason: 'Suspicious spam or betting promotion is not allowed',
    pattern:
      /\b(free\s+money|buy\s+crypto|whatsapp\s+me|telegram\s+me|click\s+here\s+to\s+win|guaranteed\s+profit|match\s+fixing|betting\s+tip|fix\s+match)\b/i
  },
  {
    reason: 'Excessive repeated characters detected',
    pattern: /(.)\1{9,}/i
  }
];

const OUT_OF_SCOPE_PATTERNS = [
  {
    label: 'future predictions or match odds',
    pattern:
      /\b(who\s+will\s+win|who\s+is\s+going\s+to\s+win|who'?s\s+going\s+to\s+win|will\s+\w+\s+win|who\s+wins|win\s+probability|chance\s+of\s+winning|predict(?:ion)?\s+(?:the\s+)?(?:winner|result|score|match)|odds|betting|likely\s+to\s+win)\b/i
  },
  {
    label: 'weather, pitch conditions, or stadium facts outside the scorecard',
    pattern:
      /\b(weather|rain|forecast|temperature|humidity|pitch\s+report|dew|wind|cloud|sunny|stadium\s+capacity|capacity\s+of|how\s+many\s+seats|when\s+was\s+.+\s+built|ticket\s+price)\b/i
  },
  {
    label: 'player biographies, salaries, injuries, rankings, or external history',
    pattern:
      /\b(salary|net\s+worth|auction|how\s+much\s+.+\s+paid|age|how\s+old|birthday|born|height|weight|wife|married|girlfriend|career|odi|test\s+match|world\s+cup|ipl|ranking|icc\s+ranking|injury|injured|next\s+match|previous\s+match|last\s+year|history|head\s+to\s+head|record\s+against|umpire|coach|owner|ceo|capital\s+of|president\s+of)\b/i
  }
];

const FAMOUS_EXTERNAL_PLAYERS = [
  'tendulkar',
  'sachin',
  'dhoni',
  'babar',
  'shaheen',
  'joe root',
  'ben stokes',
  'williamson',
  'rashid khan',
  'chris gayle',
  'david warner',
  'de villiers',
  'ponting',
  'brian lara',
  'jimmy anderson',
  'stuart broad',
  'shami',
  'ashwin',
  'messi',
  'ronaldo'
];

function normalizeNumberToken(token) {
  const parsed = Number(token);
  if (!Number.isFinite(parsed)) return String(token).trim();
  return String(parsed);
}

export function extractNumbers(text) {
  const matches = String(text || '').match(/\b\d+(?:\.\d+)?\b/g);
  if (!matches) return [];
  return matches;
}

function addNumberValue(targetSet, raw) {
  if (raw === null || raw === undefined) return;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    targetSet.add(String(raw));
    targetSet.add(normalizeNumberToken(raw));
    targetSet.add(raw.toFixed(1));
    targetSet.add(normalizeNumberToken(raw.toFixed(1)));
    targetSet.add(raw.toFixed(2));
    targetSet.add(normalizeNumberToken(raw.toFixed(2)));
    targetSet.add(String(Math.round(raw)));
    return;
  }
  if (typeof raw === 'string') {
    for (const token of extractNumbers(raw)) {
      targetSet.add(token);
      targetSet.add(normalizeNumberToken(token));
    }
  }
}

function collectNumbersFromObject(value, targetSet, seen = new Set()) {
  if (value === null || value === undefined) return;
  if (typeof value === 'number' || typeof value === 'string') {
    addNumberValue(targetSet, value);
    return;
  }
  if (typeof value !== 'object') return;
  if (seen.has(value)) return;
  seen.add(value);

  if (Array.isArray(value)) {
    for (const item of value) {
      collectNumbersFromObject(item, targetSet, seen);
    }
    return;
  }

  for (const val of Object.values(value)) {
    collectNumbersFromObject(val, targetSet, seen);
  }
}

export function verifyNumericGrounding(answer, allowedNumbersSet) {
  const allowed = new Set(STRUCTURAL_NUMBERS);
  if (allowedNumbersSet) {
    for (const item of allowedNumbersSet) {
      allowed.add(String(item));
      allowed.add(normalizeNumberToken(item));
    }
  }

  const found = extractNumbers(answer);
  const ungrounded = [];
  for (const token of found) {
    const normalized = normalizeNumberToken(token);
    if (!allowed.has(token) && !allowed.has(normalized)) {
      ungrounded.push(token);
    }
  }

  return {
    valid: ungrounded.length === 0,
    ungrounded
  };
}

function parseJsonSafe(rawText) {
  if (!rawText) return null;
  const cleaned = String(rawText)
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

export function deterministicModerationCheck(text) {
  const cleaned = String(text || '').trim();
  if (!cleaned) {
    return { allowed: false, reason: 'Message cannot be empty', provider: 'deterministic' };
  }

  for (const rule of MODERATION_RULES) {
    if (rule.pattern.test(cleaned)) {
      return { allowed: false, reason: rule.reason, provider: 'deterministic' };
    }
  }

  return { allowed: true, reason: 'ok', provider: 'deterministic' };
}

export async function moderateChatMessage(text) {
  const det = deterministicModerationCheck(text);
  if (!det.allowed) return det;

  if (!getActiveProvider().configured) {
    return det;
  }

  const res = await generateText({
    systemPrompt:
      'You moderate live cricket fan chat. ALLOW normal cricket banter and excitement (e.g. "terrible shot", "kill the chase", "smashed him!", "sick yorker", "mishit"). BLOCK profanity, hate speech, slurs, harassment, threats, self-harm, scams, or spam. Reply with JSON only: {"allowed": boolean, "reason": string}.',
    userPrompt: `Message: ${JSON.stringify(String(text).trim())}`,
    timeoutMs: env.llmModerationTimeoutMs,
    maxTokens: 80,
    temperature: 0
  });

  const parsed = parseJsonSafe(res?.text);
  if (parsed && typeof parsed.allowed === 'boolean') {
    return {
      allowed: parsed.allowed,
      reason: parsed.reason ? String(parsed.reason).slice(0, 140) : parsed.allowed ? 'ok' : 'Flagged by moderator',
      provider: res.provider
    };
  }

  return det;
}

function buildDeterministicCommentary(ball, snapshotSummary = {}) {
  const seed = Math.abs(Number(ball.seq) || 0) % 3;
  const score = `${ball.battingTeam} ${ball.teamRuns}/${ball.teamWickets} (${ball.oversText})`;
  const chaseNote =
    snapshotSummary?.requiredRuns > 0 && snapshotSummary?.remainingBalls > 0
      ? ` Need ${snapshotSummary.requiredRuns} off ${snapshotSummary.remainingBalls}.`
      : '';
  const dismissed = ball.dismissedPlayer || ball.striker;

  if (ball.isWicket) {
    const type = ball.wicketType || 'out';
    if (type === 'bowled') {
      const lines = [
        `Timber! ${ball.bowler} bowls ${dismissed} right through the gate. ${score}.${chaseNote}`,
        `Clean bowled! ${ball.bowler} shatters the stumps to remove ${dismissed}. ${score}.${chaseNote}`,
        `Wicket! ${ball.bowler} hits timber and ${dismissed} has to walk back. ${score}.${chaseNote}`
      ];
      return lines[seed];
    }
    if (type === 'caught') {
      const catcher = ball.fielder ? ` by ${ball.fielder}` : '';
      const lines = [
        `Caught${catcher}! ${ball.bowler} strikes and removes ${dismissed}. ${score}.${chaseNote}`,
        `Big breakthrough! ${dismissed} holes out${catcher} off ${ball.bowler}. ${score}.${chaseNote}`,
        `In the air and taken${catcher}! ${ball.bowler} gets ${dismissed}. ${score}.${chaseNote}`
      ];
      return lines[seed];
    }
    return `WICKET! ${dismissed} is ${type} as ${ball.bowler} makes the breakthrough. ${score}.${chaseNote}`;
  }

  if (ball.runsBat === 6) {
    const lines = [
      `MASSIVE SIX! ${ball.striker} launches ${ball.bowler} into the stands! ${score}.${chaseNote}`,
      `All the way for 6! ${ball.striker} crushes ${ball.bowler} cleanly over the rope. ${score}.${chaseNote}`,
      `Up and over for six! ${ball.striker} takes ${ball.bowler} downtown. ${score}.${chaseNote}`
    ];
    return lines[seed];
  }

  if (ball.runsBat === 4) {
    const lines = [
      `FOUR! ${ball.striker} pierces the gap off ${ball.bowler} and finds the rope. ${score}.${chaseNote}`,
      `Cracking boundary! ${ball.striker} puts ${ball.bowler} away for 4. ${score}.${chaseNote}`,
      `Timed beautifully for 4! ${ball.striker} keeps the scoreboard ticking off ${ball.bowler}. ${score}.${chaseNote}`
    ];
    return lines[seed];
  }

  if (ball.extraType === 'wide') {
    return `Wide ball from ${ball.bowler}; ${ball.extras} extra added for ${score}.${chaseNote}`;
  }
  if (ball.extraType === 'noball') {
    return `No-ball from ${ball.bowler}! ${ball.totalRuns} total run${ball.totalRuns === 1 ? '' : 's'} on the delivery. ${score}.${chaseNote}`;
  }
  if (ball.extraType === 'bye' || ball.extraType === 'legbye') {
    const extraName = ball.extraType === 'bye' ? 'bye' : 'leg-bye';
    return `${ball.extras} ${extraName}${ball.extras === 1 ? '' : 's'} taken off ${ball.bowler}. ${score}.${chaseNote}`;
  }

  if (ball.totalRuns === 0) {
    const lines = [
      `Dot ball! Tight line from ${ball.bowler} to ${ball.striker}. ${score}.${chaseNote}`,
      `No run there as ${ball.bowler} builds pressure on ${ball.striker}. ${score}.${chaseNote}`,
      `Solidly defended by ${ball.striker} off ${ball.bowler}, zero runs. ${score}.${chaseNote}`
    ];
    return lines[seed];
  }

  const unit = ball.totalRuns === 1 ? 'run' : 'runs';
  const lines = [
    `${ball.striker} picks up ${ball.totalRuns} ${unit} off ${ball.bowler}. ${score}.${chaseNote}`,
    `Quick ${ball.totalRuns} ${unit} from ${ball.striker} against ${ball.bowler}. ${score}.${chaseNote}`,
    `${ball.striker} rotates the innings with ${ball.totalRuns} ${unit} off ${ball.bowler}. ${score}.${chaseNote}`
  ];
  return lines[seed];
}

export async function generateBallCommentary(ball, snapshotSummary = {}, options = {}) {
  const fallbackText = buildDeterministicCommentary(ball, snapshotSummary);
  if (options?.skipLlm || !getActiveProvider().configured) {
    return { commentary: fallbackText, provider: 'deterministic', status: 'fallback' };
  }

  const facts = {
    innings: ball.innings,
    over: ball.over,
    bowler: ball.bowler,
    striker: ball.striker,
    nonStriker: ball.nonStriker,
    battingTeam: ball.battingTeam,
    runsBat: ball.runsBat,
    extras: ball.extras,
    extraType: ball.extraType || null,
    totalRuns: ball.totalRuns,
    isWicket: ball.isWicket,
    wicketType: ball.wicketType || null,
    dismissedPlayer: ball.dismissedPlayer || null,
    fielder: ball.fielder || null,
    score: `${ball.teamRuns}/${ball.teamWickets}`,
    overs: ball.oversText,
    requiredRuns: snapshotSummary?.requiredRuns ?? null,
    remainingBalls: snapshotSummary?.remainingBalls ?? null
  };

  const allowedNumbers = new Set();
  collectNumbersFromObject(facts, allowedNumbers);

  const res = await generateText({
    systemPrompt:
      'You are a live cricket broadcast commentator. Write ONE punchy sentence (max 28 words) describing ONLY the ball provided. Use exact names and numbers from the JSON. Never invent stats or predictions.',
    userPrompt: JSON.stringify(facts),
    timeoutMs: Math.max(env.llmCommentaryTimeoutMs, 6000),
    maxTokens: 110,
    temperature: 0.45
  });

  if (!res?.text) {
    return { commentary: fallbackText, provider: 'deterministic', status: 'fallback' };
  }

  const cleaned = res.text.replace(/\s+/g, ' ').replace(/^["']|["']$/g, '').trim().slice(0, 280);
  const check = verifyNumericGrounding(cleaned, allowedNumbers);
  if (!cleaned || cleaned.length < 12 || /[,;:\-]$/.test(cleaned) || !check.valid) {
    console.warn(
      '[ai] commentary grounding/format rejected:',
      `provider=${res.provider} model=${res.model || 'unknown'} valid=${check.valid} ungrounded=${JSON.stringify(check.ungrounded)} text=${JSON.stringify(cleaned.slice(0, 120))}`
    );
    return { commentary: fallbackText, provider: 'deterministic', status: 'fallback' };
  }

  return { commentary: cleaned, provider: res.provider, status: 'ready' };
}

function getAllSquadPlayers(snapshot) {
  const list = [];
  const seen = new Set();
  for (const team of [snapshot?.teamA, snapshot?.teamB]) {
    if (!team) continue;
    const allNames = [...(team.players || []), ...(team.bowlers || [])];
    for (const name of allNames) {
      const key = String(name).toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      list.push({ name, team: team.code });
    }
  }
  return list;
}

function findMentionedSquadPlayers(questionLower, snapshot) {
  const squad = getAllSquadPlayers(snapshot);
  const matches = [];
  const lastNameCounts = new Map();
  const firstNameCounts = new Map();

  for (const p of squad) {
    const parts = p.name.toLowerCase().split(/\s+/);
    const last = parts[parts.length - 1];
    const first = parts[0];
    lastNameCounts.set(last, (lastNameCounts.get(last) || 0) + 1);
    firstNameCounts.set(first, (firstNameCounts.get(first) || 0) + 1);
  }

  for (const p of squad) {
    const full = p.name.toLowerCase();
    const parts = full.split(/\s+/);
    const last = parts[parts.length - 1];
    const first = parts[0];

    const fullHit = questionLower.includes(full);
    const lastHit =
      last.length >= 3 &&
      lastNameCounts.get(last) === 1 &&
      new RegExp(`\\b${last.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(questionLower);
    const firstHit =
      first.length >= 4 &&
      firstNameCounts.get(first) === 1 &&
      new RegExp(`\\b${first.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(questionLower);

    if (fullHit || lastHit || firstHit) {
      matches.push(p);
    }
  }

  return matches;
}

function isOutOfScopeQuestion(question, snapshot) {
  const q = String(question || '').trim().toLowerCase();
  if (!q) return { outOfScope: true, reason: 'Please ask a question about the live match.' };

  for (const rule of OUT_OF_SCOPE_PATTERNS) {
    if (rule.pattern.test(q)) {
      return {
        outOfScope: true,
        reason: `I can only answer questions strictly grounded in this live match's recorded scorecard and ball-by-ball data. I don't have information about ${rule.label}.`
      };
    }
  }

  const squadText = getAllSquadPlayers(snapshot)
    .map((p) => p.name.toLowerCase())
    .join(' | ');

  for (const ext of FAMOUS_EXTERNAL_PLAYERS) {
    if (q.includes(ext) && !squadText.includes(ext)) {
      return {
        outOfScope: true,
        reason: `That player is not part of this match's squads or recorded scorecard data.`
      };
    }
  }

  // Catch explicit unknown player queries like "how many runs did John Smith score"
  const rawQuestion = String(question || '');
  const namedMatch = rawQuestion.match(
    /(?:how many (?:runs|wickets|sixes|fours) did|stats for|strike rate of|economy of)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/
  );
  if (namedMatch) {
    const candidate = namedMatch[1].toLowerCase();
    const teamCodes = [
      snapshot?.teamA?.code?.toLowerCase(),
      snapshot?.teamB?.code?.toLowerCase(),
      snapshot?.teamA?.name?.toLowerCase(),
      snapshot?.teamB?.name?.toLowerCase()
    ].filter(Boolean);
    const mentioned = findMentionedSquadPlayers(candidate, snapshot);
    if (mentioned.length === 0 && !teamCodes.some((tc) => candidate.includes(tc))) {
      return {
        outOfScope: true,
        reason: `I couldn't find ${namedMatch[1]} in this match's squads or recorded scorecard data.`
      };
    }
  }

  return { outOfScope: false, reason: null };
}

function getPlayerStatsFromSnapshot(playerName, snapshot) {
  let batting = null;
  let bowling = null;
  let batTeam = null;
  let bowlTeam = null;

  for (const inn of [snapshot?.innings1, snapshot?.innings2]) {
    if (!inn) continue;
    const batHit = inn.batting.find((b) => b.name.toLowerCase() === playerName.toLowerCase());
    if (batHit) {
      batting = batHit;
      batTeam = inn.battingTeam.code;
    }
    const bowlHit = inn.bowling.find((bw) => bw.name.toLowerCase() === playerName.toLowerCase());
    if (bowlHit) {
      bowling = bowlHit;
      bowlTeam = inn.bowlingTeam.code;
    }
  }

  return { batting, bowling, batTeam, bowlTeam };
}

function formatInningsSummaryLine(inn) {
  if (!inn) return 'not started yet';
  return `${inn.battingTeam.code} ${inn.runs}/${inn.wickets} in ${inn.overs} overs (RR ${inn.runRate})`;
}

export function answerDeterministically(question, snapshot, cycleBalls = []) {
  const scope = isOutOfScopeQuestion(question, snapshot);
  if (scope.outOfScope) {
    return {
      answer: scope.reason,
      refused: true,
      grounded: true,
      factsUsed: [],
      provider: 'deterministic'
    };
  }

  const q = String(question || '').trim().toLowerCase();
  const cur = snapshot.current;
  const inn1 = snapshot.innings1;
  const inn2 = snapshot.innings2;
  const leaders = snapshot.leaders || {};

  // 1. Top scorer
  if (/(top\s+scorer|highest\s+scorer|leading\s+scorer|most\s+runs|best\s+batter|highest\s+run)/.test(q)) {
    if (!leaders.topScorer) {
      return {
        answer: 'No batting runs have been recorded yet in this match.',
        refused: false,
        grounded: true,
        factsUsed: ['leaders.topScorer'],
        provider: 'deterministic'
      };
    }
    const ts = leaders.topScorer;
    return {
      answer: `${ts.name} (${ts.team}) is the top scorer with ${ts.runs} runs off ${ts.balls} balls (${ts.fours} fours, ${ts.sixes} sixes, SR ${ts.strikeRate}).`,
      refused: false,
      grounded: true,
      factsUsed: ['leaders.topScorer'],
      provider: 'deterministic'
    };
  }

  // 2. Top wicket-taker
  if (/(top\s+wicket|most\s+wickets|leading\s+wicket|best\s+bowler|highest\s+wicket)/.test(q)) {
    if (!leaders.topWicketTaker) {
      return {
        answer: 'No bowling figures have been recorded yet in this match.',
        refused: false,
        grounded: true,
        factsUsed: ['leaders.topWicketTaker'],
        provider: 'deterministic'
      };
    }
    const tw = leaders.topWicketTaker;
    if (tw.wickets === 0) {
      return {
        answer: `No bowler has taken a wicket yet. Best economy so far belongs to ${tw.name} (${tw.team}) with 0/${tw.runsConceded} in ${tw.overs} overs (econ ${tw.economy}).`,
        refused: false,
        grounded: true,
        factsUsed: ['leaders.topWicketTaker'],
        provider: 'deterministic'
      };
    }
    return {
      answer: `${tw.name} (${tw.team}) is the top wicket-taker with ${tw.wickets} wicket${tw.wickets === 1 ? '' : 's'} for ${tw.runsConceded} runs in ${tw.overs} overs (economy ${tw.economy}).`,
      refused: false,
      grounded: true,
      factsUsed: ['leaders.topWicketTaker'],
      provider: 'deterministic'
    };
  }

  // 3. Most sixes / fours
  if (/most\s+sixes/.test(q)) {
    if (!leaders.mostSixes) {
      return {
        answer: 'No sixes have been hit yet in this match.',
        refused: false,
        grounded: true,
        factsUsed: ['leaders.mostSixes'],
        provider: 'deterministic'
      };
    }
    const ms = leaders.mostSixes;
    return {
      answer: `${ms.name} (${ms.team}) has hit the most sixes with ${ms.sixes} six${ms.sixes === 1 ? '' : 'es'} (${ms.runs} runs total).`,
      refused: false,
      grounded: true,
      factsUsed: ['leaders.mostSixes'],
      provider: 'deterministic'
    };
  }

  if (/most\s+fours/.test(q)) {
    if (!leaders.mostFours) {
      return {
        answer: 'No fours have been hit yet in this match.',
        refused: false,
        grounded: true,
        factsUsed: ['leaders.mostFours'],
        provider: 'deterministic'
      };
    }
    const mf = leaders.mostFours;
    return {
      answer: `${mf.name} (${mf.team}) has hit the most fours with ${mf.fours} four${mf.fours === 1 ? '' : 's'} (${mf.runs} runs total).`,
      refused: false,
      grounded: true,
      factsUsed: ['leaders.mostFours'],
      provider: 'deterministic'
    };
  }

  // 4. Best strike rate / best economy
  if (/best\s+strike\s*rate|highest\s+strike\s*rate/.test(q)) {
    if (!leaders.bestStrikeRate) {
      return {
        answer: 'Not enough batting data yet for a best strike rate.',
        refused: false,
        grounded: true,
        factsUsed: ['leaders.bestStrikeRate'],
        provider: 'deterministic'
      };
    }
    const sr = leaders.bestStrikeRate;
    return {
      answer: `${sr.name} (${sr.team}) has the best strike rate at ${sr.strikeRate} (${sr.runs} runs off ${sr.balls} balls).`,
      refused: false,
      grounded: true,
      factsUsed: ['leaders.bestStrikeRate'],
      provider: 'deterministic'
    };
  }

  if (/best\s+economy|lowest\s+economy/.test(q)) {
    if (!leaders.bestEconomy) {
      return {
        answer: 'No bowling overs have been bowled yet.',
        refused: false,
        grounded: true,
        factsUsed: ['leaders.bestEconomy'],
        provider: 'deterministic'
      };
    }
    const ec = leaders.bestEconomy;
    return {
      answer: `${ec.name} (${ec.team}) has the best economy at ${ec.economy} (${ec.wickets}/${ec.runsConceded} in ${ec.overs} overs).`,
      refused: false,
      grounded: true,
      factsUsed: ['leaders.bestEconomy'],
      provider: 'deterministic'
    };
  }

  // 5. Specific squad player stats
  const mentionedPlayers = findMentionedSquadPlayers(q, snapshot);
  if (mentionedPlayers.length > 0) {
    const p = mentionedPlayers[0];
    const stats = getPlayerStatsFromSnapshot(p.name, snapshot);
    const parts = [];
    if (stats.batting) {
      const b = stats.batting;
      parts.push(
        `Batting (${stats.batTeam}): ${b.runs} runs off ${b.balls} balls (${b.fours} fours, ${b.sixes} sixes, SR ${b.strikeRate}, ${b.out ? b.dismissalText : 'not out'})`
      );
    }
    if (stats.bowling) {
      const bw = stats.bowling;
      parts.push(
        `Bowling (${stats.bowlTeam}): ${bw.wickets}/${bw.runsConceded} in ${bw.overs} overs (econ ${bw.economy}, ${bw.wides} wides, ${bw.noBalls} no-balls)`
      );
    }
    if (parts.length === 0) {
      return {
        answer: `${p.name} (${p.team}) is in the squad but has not batted or bowled yet in this match.`,
        refused: false,
        grounded: true,
        factsUsed: [`player:${p.name}`],
        provider: 'deterministic'
      };
    }
    return {
      answer: `${p.name} — ${parts.join('. ')}.`,
      refused: false,
      grounded: true,
      factsUsed: [`player:${p.name}`],
      provider: 'deterministic'
    };
  }

  // 6. Specific over breakdown (e.g. "over 2")
  const overMatch = q.match(/\bover\s*(\d+)\b/);
  if (overMatch) {
    const overNum = Number(overMatch[1]);
    const targetInn = q.includes('innings 1') || q.includes('1st innings') ? inn1 : q.includes('innings 2') || q.includes('2nd innings') ? inn2 : cur.innings === 2 && inn2 ? inn2 : inn1;
    const foundOver = targetInn?.overByOver?.find((ov) => ov.over === overNum);
    if (!foundOver) {
      return {
        answer: `Over ${overNum} of innings ${targetInn?.innings || cur.innings} has not been bowled yet.`,
        refused: false,
        grounded: true,
        factsUsed: [`over:${overNum}`],
        provider: 'deterministic'
      };
    }
    return {
      answer: `Innings ${targetInn.innings}, Over ${overNum} (${foundOver.bowler}): ${foundOver.runs} run${foundOver.runs === 1 ? '' : 's'}, ${foundOver.wickets} wicket${foundOver.wickets === 1 ? '' : 's'}, ${foundOver.legalBalls} legal ball${foundOver.legalBalls === 1 ? '' : 's'}. Total after over: ${foundOver.cumulativeRuns}/${foundOver.cumulativeWickets}.`,
      refused: false,
      grounded: true,
      factsUsed: [`innings${targetInn.innings}.overByOver[${overNum}]`],
      provider: 'deterministic'
    };
  }

  // 7. Target / chase / required runs / RRR
  if (/(target|required|need|rrr|chase|chasing|how many more)/.test(q)) {
    if (cur.innings !== 2 || cur.target === null) {
      return {
        answer: `This is still innings 1 (${formatInningsSummaryLine(inn1)}), so no target has been set yet.`,
        refused: false,
        grounded: true,
        factsUsed: ['innings1'],
        provider: 'deterministic'
      };
    }
    if (snapshot.status === 'completed' && snapshot.resultText) {
      return {
        answer: `The target was ${cur.target}. Final result: ${snapshot.resultText} (${formatInningsSummaryLine(inn2)}).`,
        refused: false,
        grounded: true,
        factsUsed: ['resultText', 'current.target'],
        provider: 'deterministic'
      };
    }
    return {
      answer: `${cur.battingTeam.code} are chasing a target of ${cur.target} and need ${cur.requiredRuns} runs from ${cur.remainingBalls} balls (RRR ${cur.requiredRunRate}). Current score: ${cur.runs}/${cur.wickets} in ${cur.overs} overs.`,
      refused: false,
      grounded: true,
      factsUsed: ['current.target', 'current.requiredRuns', 'current.remainingBalls', 'current.requiredRunRate'],
      provider: 'deterministic'
    };
  }

  // 8. Extras
  if (/(extra|wide|no.?ball|bye|leg.?bye)/.test(q)) {
    const activeInn = cur.innings === 2 && inn2 ? inn2 : inn1;
    const eb = activeInn.extrasBreakdown;
    const inn1Total = inn1.extras;
    const inn2Total = inn2 ? inn2.extras : 0;
    return {
      answer: `Extras in innings ${activeInn.innings} (${activeInn.battingTeam.code}): ${activeInn.extras} total (${eb.wide} wides, ${eb.noball} no-balls, ${eb.bye} byes, ${eb.legbye} leg-byes). Combined match extras: ${inn1Total + inn2Total}.`,
      refused: false,
      grounded: true,
      factsUsed: [`innings${activeInn.innings}.extrasBreakdown`],
      provider: 'deterministic'
    };
  }

  // 9. Boundaries (fours / sixes)
  if (/(boundar|sixes|fours|\b4s\b|\b6s\b)/.test(q)) {
    const activeInns = [inn1, inn2].filter(Boolean);
    let totalFours = 0;
    let totalSixes = 0;
    for (const inn of activeInns) {
      for (const b of inn.batting) {
        totalFours += b.fours;
        totalSixes += b.sixes;
      }
    }
    const boundaryRuns = totalFours * 4 + totalSixes * 6;
    return {
      answer: `Across the match so far: ${totalFours} fours and ${totalSixes} sixes (${boundaryRuns} boundary runs).`,
      refused: false,
      grounded: true,
      factsUsed: ['batting.fours', 'batting.sixes'],
      provider: 'deterministic'
    };
  }

  // 10. Fall of wickets
  if (/(fall of wicket|fow|wickets fallen|who got out|dismissed)/.test(q)) {
    const activeInn = cur.innings === 2 && inn2 ? inn2 : inn1;
    if (activeInn.fallOfWickets.length === 0) {
      return {
        answer: `No wickets have fallen in innings ${activeInn.innings} (${activeInn.battingTeam.code}).`,
        refused: false,
        grounded: true,
        factsUsed: [`innings${activeInn.innings}.fallOfWickets`],
        provider: 'deterministic'
      };
    }
    const list = activeInn.fallOfWickets
      .map((f) => `${f.wicketNumber}-${f.runs} (${f.player}, ${f.overs})`)
      .join(', ');
    return {
      answer: `Fall of wickets for ${activeInn.battingTeam.code}: ${list}.`,
      refused: false,
      grounded: true,
      factsUsed: [`innings${activeInn.innings}.fallOfWickets`],
      provider: 'deterministic'
    };
  }

  // 11. Last ball / recent over
  if (/(last ball|latest ball|previous ball|what just happened|recent ball)/.test(q)) {
    const last = [...cycleBalls].sort((a, b) => (a.seq || 0) - (b.seq || 0)).at(-1);
    if (!last) {
      return {
        answer: 'No balls have been bowled yet in this match cycle.',
        refused: false,
        grounded: true,
        factsUsed: ['cycleBalls'],
        provider: 'deterministic'
      };
    }
    return {
      answer: `Last ball (${last.oversText}, over ${last.over}): ${last.bowler} to ${last.striker} — ${last.label} (${last.totalRuns} run${last.totalRuns === 1 ? '' : 's'}). Score: ${last.battingTeam} ${last.teamRuns}/${last.teamWickets}.`,
      refused: false,
      grounded: true,
      factsUsed: ['lastBall'],
      provider: 'deterministic'
    };
  }

  // 12. Status / winner / result
  if (/(winner|who won|result|status|match over|completed|batting first)/.test(q)) {
    if (snapshot.status === 'completed' && snapshot.resultText) {
      return {
        answer: `Match completed: ${snapshot.resultText}. Innings 1: ${formatInningsSummaryLine(inn1)}. Innings 2: ${formatInningsSummaryLine(inn2)}.`,
        refused: false,
        grounded: true,
        factsUsed: ['status', 'resultText'],
        provider: 'deterministic'
      };
    }
    if (snapshot.status === 'innings_break') {
      return {
        answer: `Innings break. ${formatInningsSummaryLine(inn1)}. Target for ${inn2?.battingTeam?.code || snapshot.teamB.code} is ${inn1.runs + 1}.`,
        refused: false,
        grounded: true,
        factsUsed: ['status', 'innings1'],
        provider: 'deterministic'
      };
    }
    return {
      answer: `Match is live (${snapshot.shortTitle}, ${inn1.battingTeam.code} batted first). Current score: ${cur.battingTeam.code} ${cur.runs}/${cur.wickets} in ${cur.overs} overs (RR ${cur.runRate}).`,
      refused: false,
      grounded: true,
      factsUsed: ['status', 'current'],
      provider: 'deterministic'
    };
  }

  // 13. Innings comparison / summaries
  if (/(first innings|innings 1|1st innings)/.test(q)) {
    return {
      answer: `Innings 1: ${formatInningsSummaryLine(inn1)}. Extras: ${inn1.extras}.`,
      refused: false,
      grounded: true,
      factsUsed: ['innings1'],
      provider: 'deterministic'
    };
  }

  if (/(second innings|innings 2|2nd innings)/.test(q)) {
    if (!inn2) {
      return {
        answer: 'Innings 2 has not started yet.',
        refused: false,
        grounded: true,
        factsUsed: ['innings2'],
        provider: 'deterministic'
      };
    }
    return {
      answer: `Innings 2: ${formatInningsSummaryLine(inn2)} chasing ${cur.target}. Extras: ${inn2.extras}.`,
      refused: false,
      grounded: true,
      factsUsed: ['innings2'],
      provider: 'deterministic'
    };
  }

  // 14. Current score / crease / run rate / summary
  if (/(score|runs|wickets|overs|run\s*rate|crease|batting|bowling|summary|scorecard|crr|who is playing|who'?s batting|who'?s bowling)/.test(q)) {
    const strikerText = cur.striker ? `${cur.striker.name} ${cur.striker.runs}(${cur.striker.balls})` : 'N/A';
    const nonStrikerText = cur.nonStriker
      ? `${cur.nonStriker.name} ${cur.nonStriker.runs}(${cur.nonStriker.balls})`
      : 'N/A';
    const bowlerText = cur.bowler
      ? `${cur.bowler.name} ${cur.bowler.wickets}/${cur.bowler.runsConceded} (${cur.bowler.overs})`
      : 'N/A';
    const chaseText =
      cur.innings === 2 && cur.target !== null && snapshot.status !== 'completed'
        ? ` Target ${cur.target}, need ${cur.requiredRuns} off ${cur.remainingBalls} (RRR ${cur.requiredRunRate}).`
        : '';
    return {
      answer: `${cur.battingTeam.code} ${cur.runs}/${cur.wickets} in ${cur.overs} overs (RR ${cur.runRate}). At crease: ${strikerText} & ${nonStrikerText}. Bowler: ${bowlerText}.${chaseText}`,
      refused: false,
      grounded: true,
      factsUsed: ['current'],
      provider: 'deterministic'
    };
  }

  return {
    answer:
      "I can only answer questions strictly grounded in this live match's scorecard and ball-by-ball data (such as current score, top scorer, wickets, overs, extras, player stats, or chase requirements).",
    refused: true,
    grounded: true,
    factsUsed: [],
    provider: 'deterministic'
  };
}

function buildCompactMatchFacts(snapshot, cycleBalls = []) {
  const summarizeInnings = (inn) => {
    if (!inn) return null;
    return {
      innings: inn.innings,
      battingTeam: inn.battingTeam.code,
      bowlingTeam: inn.bowlingTeam.code,
      runs: inn.runs,
      wickets: inn.wickets,
      overs: inn.overs,
      runRate: inn.runRate,
      extras: inn.extrasBreakdown,
      batting: inn.batting.map((b) => ({
        name: b.name,
        runs: b.runs,
        balls: b.balls,
        fours: b.fours,
        sixes: b.sixes,
        strikeRate: b.strikeRate,
        out: b.out,
        dismissal: b.dismissalText
      })),
      bowling: inn.bowling.map((bw) => ({
        name: bw.name,
        overs: bw.overs,
        runs: bw.runsConceded,
        wickets: bw.wickets,
        economy: bw.economy,
        wides: bw.wides,
        noBalls: bw.noBalls
      })),
      fallOfWickets: inn.fallOfWickets,
      overByOver: inn.overByOver.map((ov) => ({
        over: ov.over,
        bowler: ov.bowler,
        runs: ov.runs,
        wickets: ov.wickets,
        legalBalls: ov.legalBalls,
        cumulativeRuns: ov.cumulativeRuns,
        cumulativeWickets: ov.cumulativeWickets
      }))
    };
  };

  return {
    match: {
      title: snapshot.title,
      shortTitle: snapshot.shortTitle,
      venue: snapshot.venue,
      format: snapshot.format,
      oversLimit: snapshot.oversLimit,
      maxWickets: snapshot.maxWickets,
      status: snapshot.status,
      winner: snapshot.winner,
      resultText: snapshot.resultText
    },
    current: {
      innings: snapshot.current.innings,
      battingTeam: snapshot.current.battingTeam.code,
      bowlingTeam: snapshot.current.bowlingTeam.code,
      runs: snapshot.current.runs,
      wickets: snapshot.current.wickets,
      overs: snapshot.current.overs,
      runRate: snapshot.current.runRate,
      target: snapshot.current.target,
      requiredRuns: snapshot.current.requiredRuns,
      remainingBalls: snapshot.current.remainingBalls,
      requiredRunRate: snapshot.current.requiredRunRate,
      striker: snapshot.current.striker?.name || null,
      nonStriker: snapshot.current.nonStriker?.name || null,
      bowler: snapshot.current.bowler?.name || null
    },
    leaders: snapshot.leaders,
    innings1: summarizeInnings(snapshot.innings1),
    innings2: summarizeInnings(snapshot.innings2),
    recentBalls: cycleBalls.slice(-8).map((b) => ({
      innings: b.innings,
      over: b.over,
      oversText: b.oversText,
      striker: b.striker,
      bowler: b.bowler,
      label: b.label,
      totalRuns: b.totalRuns,
      isWicket: b.isWicket,
      wicketType: b.wicketType || null,
      teamRuns: b.teamRuns,
      teamWickets: b.teamWickets
    }))
  };
}

export async function askTheMatch(question, snapshot, cycleBalls = []) {
  const scope = isOutOfScopeQuestion(question, snapshot);
  if (scope.outOfScope) {
    return {
      answer: scope.reason,
      refused: true,
      grounded: true,
      factsUsed: [],
      provider: 'deterministic'
    };
  }

  if (!getActiveProvider().configured) {
    return answerDeterministically(question, snapshot, cycleBalls);
  }

  const facts = buildCompactMatchFacts(snapshot, cycleBalls);
  const allowedNumbers = new Set();
  collectNumbersFromObject(facts, allowedNumbers);

  const res = await generateText({
    systemPrompt:
      'You are Ask-the-Match, a strict cricket facts assistant. Answer in 1-2 concise plain-English sentences (never return JSON, code blocks, or markdown) using ONLY the JSON match facts provided. Never invent, extrapolate, or guess any number. If the question cannot be answered strictly from the JSON (including predictions, weather, salaries, career stats, or players not in the JSON), reply starting with literally "REFUSE: " followed by a brief polite explanation.',
    userPrompt: `Match facts JSON:\n${JSON.stringify(facts)}\n\nQuestion: ${String(question).trim()}`,
    timeoutMs: Math.max(env.llmTimeoutMs, 5000),
    maxTokens: 240,
    temperature: 0.1
  });

  if (!res?.text) {
    return answerDeterministically(question, snapshot, cycleBalls);
  }

  const trimmed = res.text.trim();
  if (/^REFUSE:/i.test(trimmed)) {
    return {
      answer: trimmed.replace(/^REFUSE:\s*/i, '').trim() || 'That information is not in this live match scorecard.',
      refused: true,
      grounded: true,
      factsUsed: [],
      provider: res.provider
    };
  }

  const grounding = verifyNumericGrounding(trimmed, allowedNumbers);
  if (
    !grounding.valid ||
    trimmed.length < 10 ||
    /^[\[{]/.test(trimmed) ||
    /[,;:\-]$/.test(trimmed)
  ) {
    console.warn(
      '[ai] ask grounding/format rejected:',
      `provider=${res.provider} model=${res.model || 'unknown'} valid=${grounding.valid} ungrounded=${JSON.stringify(grounding.ungrounded)} text=${JSON.stringify(trimmed.slice(0, 120))}`
    );
    return answerDeterministically(question, snapshot, cycleBalls);
  }

  return {
    answer: trimmed,
    refused: false,
    grounded: true,
    factsUsed: ['snapshot', 'cycleBalls'],
    provider: res.provider
  };
}

function buildDeterministicSummary(snapshot, inningsNumber) {
  const inn = Number(inningsNumber) === 2 ? snapshot.innings2 : snapshot.innings1;
  if (!inn) {
    return {
      headline: `Innings ${inningsNumber} not started`,
      highlights: [
        `Innings ${inningsNumber} has 0 runs recorded so far.`,
        `Match overs limit is ${snapshot.oversLimit} overs per side.`,
        `No wickets have fallen in innings ${inningsNumber}.`
      ],
      provider: 'deterministic'
    };
  }

  const teamCode = inn.battingTeam.code;
  const bowlCode = inn.bowlingTeam.code;
  const headline =
    Number(inningsNumber) === 2 && snapshot.resultText
      ? `${snapshot.resultText} — ${teamCode} finished on ${inn.runs}/${inn.wickets} (${inn.overs})`
      : `${teamCode} posted ${inn.runs}/${inn.wickets} in ${inn.overs} overs`;

  const h1 =
    Number(inningsNumber) === 1
      ? `${teamCode} scored ${inn.runs}/${inn.wickets} in ${inn.overs} overs at a run rate of ${inn.runRate}, setting ${bowlCode} a target of ${inn.runs + 1}.`
      : `${teamCode} finished on ${inn.runs}/${inn.wickets} in ${inn.overs} overs (RR ${inn.runRate}) chasing ${inn.target ?? snapshot.innings1.runs + 1}.`;

  const topBatter = [...inn.batting].sort(
    (a, b) => b.runs - a.runs || b.strikeRate - a.strikeRate
  )[0];
  const h2 = topBatter
    ? `${topBatter.name} led the batting with ${topBatter.runs} runs off ${topBatter.balls} balls (${topBatter.fours} fours, ${topBatter.sixes} sixes, SR ${topBatter.strikeRate}).`
    : `${teamCode} conceded ${inn.extras} extras during the innings.`;

  const topBowler = [...inn.bowling].sort(
    (a, b) => b.wickets - a.wickets || a.economy - b.economy
  )[0];
  const h3 = topBowler
    ? `${topBowler.name} (${bowlCode}) returned ${topBowler.wickets}/${topBowler.runsConceded} in ${topBowler.overs} overs (economy ${topBowler.economy}); total extras were ${inn.extras}.`
    : `Total extras in innings ${inningsNumber} came to ${inn.extras} (${inn.extrasBreakdown.wide} wides, ${inn.extrasBreakdown.noball} no-balls).`;

  return {
    headline,
    highlights: [h1, h2, h3],
    provider: 'deterministic'
  };
}

export async function generateInningsSummary(snapshot, inningsNumber) {
  const det = buildDeterministicSummary(snapshot, inningsNumber);
  const inn = Number(inningsNumber) === 2 ? snapshot.innings2 : snapshot.innings1;
  if (!inn || !getActiveProvider().configured) {
    return det;
  }

  const facts = {
    innings: inn.innings,
    battingTeam: inn.battingTeam.code,
    bowlingTeam: inn.bowlingTeam.code,
    runs: inn.runs,
    wickets: inn.wickets,
    overs: inn.overs,
    runRate: inn.runRate,
    target: inn.target ?? null,
    resultText: Number(inningsNumber) === 2 ? snapshot.resultText : null,
    extras: inn.extras,
    topBatters: [...inn.batting]
      .sort((a, b) => b.runs - a.runs)
      .slice(0, 3)
      .map((b) => ({ name: b.name, runs: b.runs, balls: b.balls, fours: b.fours, sixes: b.sixes, sr: b.strikeRate })),
    topBowlers: [...inn.bowling]
      .sort((a, b) => b.wickets - a.wickets || a.economy - b.economy)
      .slice(0, 3)
      .map((bw) => ({ name: bw.name, wickets: bw.wickets, runs: bw.runsConceded, overs: bw.overs, econ: bw.economy }))
  };

  const allowedNumbers = new Set();
  collectNumbersFromObject(facts, allowedNumbers);
  addNumberValue(allowedNumbers, inn.runs + 1);
  addNumberValue(allowedNumbers, snapshot.oversLimit);
  addNumberValue(allowedNumbers, inn.extrasBreakdown?.wide);
  addNumberValue(allowedNumbers, inn.extrasBreakdown?.noball);
  addNumberValue(allowedNumbers, inn.extrasBreakdown?.bye);
  addNumberValue(allowedNumbers, inn.extrasBreakdown?.legbye);

  const res = await generateText({
    systemPrompt:
      'Summarize a completed cricket innings using ONLY the JSON facts. Return JSON only: {"headline": string, "highlights": [string, string, string]} with EXACTLY 3 concise grounded highlight sentences containing exact numbers from the JSON.',
    userPrompt: JSON.stringify(facts),
    timeoutMs: Math.max(env.llmCommentaryTimeoutMs, 7000),
    maxTokens: 360,
    temperature: 0.25
  });

  if (!res?.text) {
    return det;
  }

  const parsed = parseJsonSafe(res.text);
  if (
    parsed &&
    typeof parsed.headline === 'string' &&
    Array.isArray(parsed.highlights) &&
    parsed.highlights.length === 3 &&
    parsed.highlights.every((h) => typeof h === 'string' && h.trim().length > 0)
  ) {
    const combinedText = [parsed.headline, ...parsed.highlights].join(' ');
    const check = verifyNumericGrounding(combinedText, allowedNumbers);
    if (check.valid) {
      return {
        headline: parsed.headline.trim().slice(0, 180),
        highlights: parsed.highlights.map((h) => h.trim().slice(0, 260)),
        provider: res.provider
      };
    }
    console.warn(
      '[ai] summary parse/grounding rejected:',
      `provider=${res.provider} model=${res.model || 'unknown'} reason=grounding ungrounded=${JSON.stringify(check.ungrounded)}`
    );
    return det;
  }

  console.warn(
    '[ai] summary parse/grounding rejected:',
    `provider=${res.provider} model=${res.model || 'unknown'} reason=invalid_json text=${JSON.stringify(res.text.slice(0, 140))}`
  );
  return det;
}
