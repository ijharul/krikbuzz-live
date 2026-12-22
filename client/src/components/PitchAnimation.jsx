import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Eye, EyeOff, RotateCcw } from 'lucide-react';

const STORAGE_KEY = 'kb-show-pitch';
const DURATION_MS = 1480;

function readInitialVisibility() {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'false') return false;
  } catch {
    // Ignore storage errors in restricted contexts.
  }
  return true;
}

function prefersReducedMotion() {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function shortName(name) {
  const clean = String(name || '').trim();
  if (!clean) return '';
  const parts = clean.split(/\s+/);
  return parts[parts.length - 1] || clean;
}

function formatBallOver(ball) {
  if (!ball) return '';
  if (ball.over !== undefined && ball.ballInOver !== undefined) {
    return `${Math.max(0, Number(ball.over) - 1)}.${Number(ball.ballInOver)}`;
  }
  return ball.oversText || '';
}

function classifyOutcome(ball) {
  if (!ball) {
    return { kind: 'idle', badge: 'READY', label: 'Waiting for delivery', runs: 0 };
  }

  const isWicket = Boolean(ball.isWicket || ball.eventTag === 'WICKET');
  const extraType = ball.extraType || null;
  const runsBat = Number(ball.runsBat ?? 0);
  const totalRuns = Number(ball.totalRuns ?? ball.runs ?? runsBat + Number(ball.extras ?? 0));

  if (isWicket) {
    const dismissed = shortName(ball.dismissedPlayer || ball.striker);
    return {
      kind: 'wicket',
      badge: 'WICKET',
      label: dismissed ? `OUT · ${dismissed}` : 'WICKET!',
      runs: totalRuns
    };
  }
  if (extraType !== 'wide' && (ball.eventTag === 'SIX' || runsBat === 6)) {
    return { kind: 'six', badge: 'SIX', label: 'SIX!', runs: 6 };
  }
  if (extraType !== 'wide' && (ball.eventTag === 'FOUR' || runsBat === 4)) {
    return { kind: 'four', badge: 'FOUR', label: 'FOUR!', runs: 4 };
  }
  if (extraType === 'wide') {
    return {
      kind: 'wide',
      badge: 'WD',
      label: totalRuns > 1 ? `Wide +${totalRuns - 1}` : 'Wide ball',
      runs: totalRuns
    };
  }
  if (extraType === 'noball') {
    return {
      kind: 'noball',
      badge: 'NB',
      label: runsBat > 0 ? `No ball · +${runsBat}` : 'No ball',
      runs: totalRuns
    };
  }
  if (extraType === 'bye' || extraType === 'legbye') {
    return {
      kind: 'run',
      badge: `${totalRuns}${extraType === 'bye' ? 'B' : 'LB'}`,
      label: `${totalRuns} ${extraType === 'bye' ? 'bye' : 'leg bye'}${totalRuns === 1 ? '' : 's'}`,
      runs: totalRuns
    };
  }
  if (totalRuns === 0) {
    return { kind: 'dot', badge: 'DOT', label: 'Dot ball', runs: 0 };
  }
  return {
    kind: 'run',
    badge: `${totalRuns}`,
    label: totalRuns === 1 ? '1 run' : `${totalRuns} runs`,
    runs: totalRuns
  };
}

function getBadgeClasses(kind) {
  switch (kind) {
    case 'wicket':
      return 'bg-[#DC2626] text-white dark:bg-[#E14A4A]';
    case 'six':
      return 'bg-[#5B4BC4] text-white dark:bg-[#6E60D3]';
    case 'four':
      return 'bg-[#0052CC] text-white dark:bg-[#F5F5F5] dark:text-[#111111]';
    case 'wide':
    case 'noball':
      return 'bg-[#FEF3C7] text-[#92400E] border border-[#F5D08A] dark:bg-[#2A2417] dark:text-[#E9C46A] dark:border-[#4A3E20]';
    case 'run':
      return 'bg-[#E6F4EA] text-[#166534] border border-[#BBF7D0] dark:bg-[#18291F] dark:text-[#6EE7B7] dark:border-[#244030]';
    case 'dot':
      return 'bg-[#E2E8F0] text-[#334155] dark:bg-[#2A2A2A] dark:text-[#D4D4D4]';
    default:
      return 'bg-[#F1F5F9] text-[#64748B] border border-[#E2E8F0] dark:bg-[#222222] dark:text-[#9E9E9E] dark:border-[#2E2E2E]';
  }
}

function quadBezier(p0, p1, p2, t) {
  const mt = 1 - t;
  return {
    x: mt * mt * p0.x + 2 * mt * t * p1.x + t * t * p2.x,
    y: mt * mt * p0.y + 2 * mt * t * p1.y + t * t * p2.y
  };
}

function clamp01(v) {
  if (v <= 0) return 0;
  if (v >= 1) return 1;
  return v;
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

function easeInOutQuad(t) {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

/**
 * Computes delivery physics state at normalized progress p ∈ [0, 1].
 * Coordinate space: 640 × 92 (bowler on left facing right, batter & stumps on right).
 */
function sampleDelivery(kind, runs, p) {
  const releaseP = 0.16;
  const bounceP = kind === 'wide' ? 0.50 : 0.40;
  const contactP = kind === 'wicket' ? 0.56 : 0.53;

  // Bowler run-up & seamless over-arm rotation (-145° back → +12° overhead release → +115° follow-through)
  const runT = clamp01(p / releaseP);
  const runEnd = kind === 'noball' ? 132 : 104;
  const bowlerX = 48 + easeInOutQuad(runT) * (runEnd - 48);
  const stride = p < releaseP ? Math.sin(p * 65) * 6 : 0;
  const armAngle =
    p < releaseP
      ? -145 + easeInOutQuad(runT) * 157
      : 12 + easeOutCubic(clamp01((p - releaseP) / 0.22)) * 103;

  // Delivery ball path: exact hand release → pitch → bat/stumps → outcome
  const releaseRad = ((12 - 90) * Math.PI) / 180;
  const hand = {
    x: runEnd + 2 + Math.cos(releaseRad) * 14,
    y: 44 + Math.sin(releaseRad) * 14
  };
  const pitchPt =
    kind === 'six'
      ? { x: 392, y: 69 }
      : kind === 'four'
        ? { x: 398, y: 69 }
        : kind === 'wide'
          ? { x: 408, y: 60 }
          : kind === 'wicket'
            ? { x: 416, y: 69 }
            : { x: 402, y: 69 };

  const contactPt =
    kind === 'wicket'
      ? { x: 496, y: 58 }
      : kind === 'wide'
        ? { x: 492, y: 40 }
        : { x: 460, y: 57 };

  let ball = { x: hand.x, y: hand.y, visible: p >= 0.08, opacity: 1 };
  let bounceRipple = 0;
  let impactRipple = 0;
  let stumpsBroken = 0;
  let boundaryFlash = 0;
  let noBallFlash = 0;

  if (kind === 'noball' && p >= releaseP - 0.05 && p <= releaseP + 0.35) {
    noBallFlash = 1 - Math.abs((p - (releaseP + 0.1)) / 0.25);
  }

  if (p < releaseP) {
    // Ball held in bowler's swinging hand (matches `hand` exactly at p = releaseP)
    const rad = ((armAngle - 90) * Math.PI) / 180;
    ball = {
      x: bowlerX + 2 + Math.cos(rad) * 14,
      y: 44 + Math.sin(rad) * 14,
      visible: true,
      opacity: 1
    };
  } else if (p < bounceP) {
    const t = clamp01((p - releaseP) / (bounceP - releaseP));
    const ctrl = { x: (hand.x + pitchPt.x) / 2, y: Math.min(hand.y, pitchPt.y) - 10 };
    const pt = quadBezier(hand, ctrl, pitchPt, t);
    ball = { ...pt, visible: true, opacity: 1 };
  } else if (p < contactP) {
    const t = clamp01((p - bounceP) / (contactP - bounceP));
    const ctrl = {
      x: (pitchPt.x + contactPt.x) / 2,
      y: Math.min(pitchPt.y, contactPt.y) - 6
    };
    const pt = quadBezier(pitchPt, ctrl, contactPt, t);
    ball = { ...pt, visible: true, opacity: 1 };
    bounceRipple = clamp01((p - bounceP) / 0.18);
  } else {
    bounceRipple = clamp01((p - bounceP) / 0.22);
    const outT = clamp01((p - contactP) / (1 - contactP));

    if (kind === 'wicket') {
      stumpsBroken = easeOutCubic(clamp01(outT * 1.55));
      impactRipple = clamp01(outT / 0.45);
      // Ball deflects past shattered stumps into keeper zone
      const pt = quadBezier(contactPt, { x: 526, y: 50 }, { x: 556, y: 66 }, easeOutCubic(outT));
      ball = { ...pt, visible: true, opacity: outT > 0.85 ? 1 - (outT - 0.85) * 4 : 1 };
    } else if (kind === 'wide') {
      const pt = quadBezier(contactPt, { x: 528, y: 38 }, { x: 558, y: 47 }, easeOutCubic(outT));
      ball = { ...pt, visible: true, opacity: 1 };
    } else if (kind === 'six') {
      impactRipple = clamp01(outT / 0.35);
      // Dramatic soaring parabolic loft back over bowler and past left boundary rope
      const loftT = clamp01(outT / 0.88);
      const pt = quadBezier(contactPt, { x: 245, y: -22 }, { x: 10, y: 44 }, loftT);
      ball = { ...pt, visible: true, opacity: outT > 0.86 ? Math.max(0, 1 - (outT - 0.86) / 0.14) : 1 };
      if (outT > 0.72) boundaryFlash = clamp01((outT - 0.72) / 0.28);
    } else if (kind === 'four') {
      impactRipple = clamp01(outT / 0.3);
      // Crisp hard low drive shooting fast across the outfield to left boundary rope
      const driveT = easeOutCubic(clamp01(outT / 0.84));
      if (driveT < 0.42) {
        const sub = driveT / 0.42;
        const pt = quadBezier(contactPt, { x: 372, y: 55 }, { x: 288, y: 71 }, sub);
        ball = { ...pt, visible: true, opacity: 1 };
      } else {
        const sub = (driveT - 0.42) / 0.58;
        const pt = quadBezier({ x: 288, y: 71 }, { x: 152, y: 66 }, { x: 18, y: 70 }, sub);
        ball = { ...pt, visible: true, opacity: 1 };
      }
      if (outT > 0.68) boundaryFlash = clamp01((outT - 0.68) / 0.32);
    } else if (kind === 'dot') {
      impactRipple = clamp01(outT / 0.28);
      const pt = quadBezier(contactPt, { x: 442, y: 64 }, { x: 430, y: 72 }, easeOutCubic(outT));
      ball = { ...pt, visible: true, opacity: 1 };
    } else {
      // 1, 2, 3 runs or noball with runs
      impactRipple = clamp01(outT / 0.28);
      const dist = runs >= 3 ? 112 : runs === 2 ? 190 : 268;
      const pt = quadBezier(
        contactPt,
        { x: (contactPt.x + dist) / 2, y: runs >= 2 ? 59 : 66 },
        { x: dist, y: 71 },
        easeOutCubic(outT)
      );
      ball = { ...pt, visible: true, opacity: 1 };
    }
  }

  // Bat swing angle (pivot around batter's hands at (472, 48))
  // Backlift (0.24→0.42), forward swing meets ball at contactP (0.53) at ~+46°, then follow-through
  let batAngle = -14;
  if (kind === 'wide') {
    batAngle = -22; // shoulders arms / leaves wide ball
  } else if (p >= 0.24 && p < 0.42) {
    const t = easeInOutQuad(clamp01((p - 0.24) / 0.18));
    batAngle = -14 - t * 38; // backlift to -52°
  } else if (p >= 0.42 && p < contactP) {
    const t = easeInOutQuad(clamp01((p - 0.42) / (contactP - 0.42)));
    const meetAngle = kind === 'dot' ? 20 : kind === 'wicket' ? 12 : 46;
    batAngle = -52 + t * (meetAngle + 52);
  } else if (p >= contactP && p < 0.76) {
    const t = easeOutCubic(clamp01((p - contactP) / (0.76 - contactP)));
    const meetAngle = kind === 'dot' ? 20 : kind === 'wicket' ? 12 : 46;
    const endAngle =
      kind === 'six'
        ? 122
        : kind === 'four'
          ? 92
          : kind === 'wicket'
            ? 24
            : kind === 'dot'
              ? 18
              : 66;
    batAngle = meetAngle + t * (endAngle - meetAngle);
  } else if (p >= 0.76) {
    batAngle =
      kind === 'six'
        ? 122
        : kind === 'four'
          ? 92
          : kind === 'wicket'
            ? 24
            : kind === 'dot'
              ? 18
              : 66;
  }

  const showOutcome = p >= 0.54;

  return {
    bowlerX,
    stride,
    armAngle,
    batAngle,
    ball,
    pitchPt,
    contactPt,
    bounceRipple,
    impactRipple,
    stumpsBroken,
    boundaryFlash,
    noBallFlash,
    showOutcome
  };
}

export default function PitchAnimation({
  lastBall = null,
  battingColor = '#0052CC',
  bowlingColor = '#DC2626',
  matchStatus = 'live'
}) {
  const [visible, setVisible] = useState(readInitialVisibility);
  const [replayNonce, setReplayNonce] = useState(0);
  const [progress, setProgress] = useState(1);
  const [trail, setTrail] = useState([]);
  const rafRef = useRef(null);
  const lastPlayedKeyRef = useRef(null);
  const matchStatusRef = useRef(matchStatus);
  matchStatusRef.current = matchStatus;

  const outcome = useMemo(() => classifyOutcome(lastBall), [lastBall]);
  const ballKey = lastBall ? `${lastBall.seq ?? formatBallOver(lastBall)}-${replayNonce}` : 'idle';

  const toggleVisible = useCallback(() => {
    setVisible((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(STORAGE_KEY, String(next));
      } catch {
        // Ignore storage errors.
      }
      return next;
    });
  }, []);

  const handleReplay = useCallback(() => {
    if (!lastBall) return;
    setReplayNonce((n) => n + 1);
  }, [lastBall]);

  useEffect(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    if (!lastBall || !visible || prefersReducedMotion()) {
      setProgress(1);
      setTrail([]);
      lastPlayedKeyRef.current = ballKey;
      return undefined;
    }

    if (lastPlayedKeyRef.current === ballKey) {
      return undefined;
    }
    lastPlayedKeyRef.current = ballKey;

    if (matchStatusRef.current === 'completed' && replayNonce === 0) {
      setProgress(1);
      setTrail([]);
      return undefined;
    }

    let start = null;
    let pts = [];

    const tick = (now) => {
      if (start === null) start = now;
      const elapsed = now - start;
      const p = clamp01(elapsed / DURATION_MS);
      const state = sampleDelivery(outcome.kind, outcome.runs, p);

      if (state.ball.visible && p >= 0.14) {
        pts = [...pts.slice(-11), { x: state.ball.x, y: state.ball.y, o: state.ball.opacity }];
      }

      setProgress(p);
      setTrail(pts);

      if (p < 1) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        rafRef.current = null;
      }
    };

    setProgress(0);
    setTrail([]);
    rafRef.current = requestAnimationFrame(tick);

    return () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [ballKey, lastBall, visible, outcome.kind, outcome.runs, replayNonce]);

  const s = useMemo(
    () => sampleDelivery(outcome.kind, outcome.runs, lastBall ? progress : 0),
    [outcome.kind, outcome.runs, lastBall, progress]
  );

  // Build trajectory tracer path for settled/in-flight view
  const tracerPath = useMemo(() => {
    if (!lastBall || trail.length < 2) return '';
    return trail.map((pt, i) => `${i === 0 ? 'M' : 'L'}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(' ');
  }, [lastBall, trail]);

  const overLabel = formatBallOver(lastBall);
  const matchupText = lastBall
    ? `${shortName(lastBall.bowler)} to ${shortName(lastBall.striker)}`
    : '';

  const outcomeAccent =
    outcome.kind === 'wicket'
      ? '#DC2626'
      : outcome.kind === 'six'
        ? '#5B4BC4'
        : outcome.kind === 'four'
          ? '#0052CC'
          : outcome.kind === 'wide' || outcome.kind === 'noball'
            ? '#D97706'
            : '#16A34A';

  if (!visible) {
    return (
      <div className="mt-3.5 flex items-center justify-between gap-2 rounded-lg border border-[#E6EAF0] bg-[#F8FAFC] px-3 py-1.5 text-[11px] dark:border-[#2E2E2E] dark:bg-[#141414]">
        <div className="flex items-center gap-2 min-w-0">
          <span className={`inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-bold tracking-wide leading-none ${getBadgeClasses(outcome.kind)}`}>
            {outcome.badge}
          </span>
          <span className="truncate kb-secondary tabular">
            {lastBall
              ? `${overLabel ? `${overLabel} · ` : ''}${matchupText} — ${outcome.label}`
              : 'Live pitch animation hidden'}
          </span>
        </div>
        <button
          type="button"
          onClick={toggleVisible}
          className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium kb-muted transition-colors hover:bg-[#E2E8F0]/70 hover:text-[#0F172A] dark:hover:bg-[#262626] dark:hover:text-[#F5F5F5]"
        >
          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Show pitch</span>
        </button>
      </div>
    );
  }

  return (
    <div className="mt-3.5 overflow-hidden rounded-xl border border-[#E2E8F0] dark:border-[#2E2E2E] bg-[#E8F3EB] dark:bg-[#171C19]">
      {/* Compact broadcast HUD strip */}
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-[#D6E5DA] bg-white/65 dark:border-[#262C28] dark:bg-[#141414]/85">
        <div className="flex items-center gap-2 min-w-0">
          <span
            key={outcome.kind === 'idle' ? 'idle' : `${ballKey}-badge`}
            className={`inline-flex shrink-0 items-center rounded px-1.5 py-0.5 text-[10px] font-bold tracking-wider uppercase leading-none ${getBadgeClasses(outcome.kind)} ${
              s.showOutcome && lastBall ? 'animate-row-in' : ''
            }`}
          >
            {outcome.badge}
          </span>
          <span className="truncate text-[11.5px] font-medium text-[#1E293B] dark:text-[#D4D4D4] tabular">
            {lastBall ? (
              <>
                {overLabel && (
                  <span className="mr-1.5 font-semibold text-[#64748B] dark:text-[#8A8A8A]">
                    {overLabel}
                  </span>
                )}
                {matchupText}
              </>
            ) : (
              'Pitch ready · Live ball tracker'
            )}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {lastBall && (
            <button
              type="button"
              onClick={handleReplay}
              aria-label="Replay last delivery animation"
              title="Replay last ball"
              className="flex h-6 w-6 items-center justify-center rounded-md text-[#64748B] transition-colors hover:bg-[#E2E8F0]/75 hover:text-[#0F172A] dark:text-[#9E9E9E] dark:hover:bg-[#262626] dark:hover:text-[#F5F5F5]"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={toggleVisible}
            aria-label="Hide pitch animation"
            title="Hide pitch animation"
            className="flex h-6 w-6 items-center justify-center rounded-md text-[#64748B] transition-colors hover:bg-[#E2E8F0]/75 hover:text-[#0F172A] dark:text-[#9E9E9E] dark:hover:bg-[#262626] dark:hover:text-[#F5F5F5]"
          >
            <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Responsive side-elevation cricket pitch animation */}
      <div
        className="relative w-full h-[76px] sm:h-[86px] select-none cursor-pointer"
        onClick={handleReplay}
        title={lastBall ? 'Click to replay delivery' : undefined}
        role="img"
        aria-label={
          lastBall
            ? `Delivery animation: ${matchupText}, ${outcome.label}`
            : 'Cricket pitch ready for the next delivery'
        }
      >
        <svg
          viewBox="0 0 640 92"
          preserveAspectRatio="xMidYMid meet"
          className="block h-full w-full"
        >
          <defs>
            <linearGradient id="kb-turf-grad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="currentColor" stopOpacity="0.06" />
              <stop offset="100%" stopColor="currentColor" stopOpacity="0.14" />
            </linearGradient>
          </defs>

          {/* Subtle mowed grass stripes */}
          <g className="text-[#15803D] dark:text-white">
            {[0, 80, 160, 240, 320, 400, 480, 560].map((x, idx) =>
              idx % 2 === 0 ? (
                <rect
                  key={x}
                  x={x}
                  y="0"
                  width="40"
                  height="92"
                  fill="currentColor"
                  opacity="0.045"
                  className="dark:opacity-[0.025]"
                />
              ) : null
            )}
          </g>

          {/* Left boundary rope & 30-yard circle hint */}
          <line
            x1="20"
            y1="4"
            x2="20"
            y2="86"
            className="stroke-white/80 dark:stroke-[#3B443E]"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          <text
            x="26"
            y="14"
            className="fill-[#3D6A4A] dark:fill-[#68786E]"
            fontSize="7"
            fontWeight="700"
            letterSpacing="0.08em"
          >
            ROPE
          </text>
          <line
            x1="184"
            y1="62"
            x2="184"
            y2="84"
            className="stroke-white/60 dark:stroke-[#2F3833]"
            strokeWidth="1.2"
            strokeDasharray="3 3"
          />

          {/* Boundary flash glow on 4 / 6 */}
          {s.boundaryFlash > 0 && (
            <line
              x1="20"
              y1="4"
              x2="20"
              y2="86"
              stroke={outcomeAccent}
              strokeWidth={3 + s.boundaryFlash * 6}
              opacity={(1 - s.boundaryFlash * 0.45) * 0.75}
              strokeLinecap="round"
            />
          )}

          {/* Perspective 22-yard clay pitch strip */}
          <polygon
            points="114,66 494,66 514,81 96,81"
            className="fill-[#E4D1B1] stroke-[#D0B892] dark:fill-[#2C2822] dark:stroke-[#3E3930]"
            strokeWidth="1"
          />

          {/* Popping & bowling creases */}
          <line
            x1="140"
            y1="66"
            x2="132"
            y2="81"
            className={
              s.noBallFlash > 0.1
                ? 'stroke-[#D97706]'
                : 'stroke-white/90 dark:stroke-[#6D716C]'
            }
            strokeWidth={s.noBallFlash > 0.1 ? 3 : 1.6}
          />
          <line
            x1="468"
            y1="66"
            x2="478"
            y2="81"
            className="stroke-white/90 dark:stroke-[#6D716C]"
            strokeWidth="1.6"
          />

          {/* Ground shadows */}
          <ellipse cx={s.bowlerX} cy="75" rx="10" ry="2.6" fill="#000" opacity="0.16" />
          <ellipse cx="476" cy="75" rx="10" ry="2.6" fill="#000" opacity="0.16" />
          <ellipse cx="556" cy="75" rx="9" ry="2.4" fill="#000" opacity="0.14" />

          {/* Non-striker stumps (bowler's end) */}
          <g className="stroke-[#92622E] dark:stroke-[#C5A173]" strokeWidth="1.8" strokeLinecap="round">
            <line x1="118" y1="53" x2="118" y2="71" />
            <line x1="121" y1="53" x2="121" y2="71" />
            <line x1="124" y1="53" x2="124" y2="71" />
            <line x1="117.5" y1="52.5" x2="124.5" y2="52.5" strokeWidth="1.5" />
          </g>

          {/* Striker stumps + exploding bails on WICKET */}
          <g strokeLinecap="round">
            <line
              x1="496"
              y1="50"
              x2="496"
              y2="72"
              className="stroke-[#92622E] dark:stroke-[#C5A173]"
              strokeWidth="2"
              transform={`rotate(${s.stumpsBroken * -26} 496 72)`}
            />
            <line
              x1="500"
              y1="50"
              x2="500"
              y2="72"
              className="stroke-[#92622E] dark:stroke-[#C5A173]"
              strokeWidth="2"
              transform={`translate(${s.stumpsBroken * 8} ${s.stumpsBroken * -3}) rotate(${s.stumpsBroken * 48} 500 72)`}
            />
            <line
              x1="504"
              y1="50"
              x2="504"
              y2="72"
              className="stroke-[#92622E] dark:stroke-[#C5A173]"
              strokeWidth="2"
              transform={`rotate(${s.stumpsBroken * 34} 504 72)`}
            />
            {/* Bails */}
            <line
              x1="495.5"
              y1="49.5"
              x2="499.5"
              y2="49.5"
              className="stroke-[#78350F] dark:stroke-[#F5D08A]"
              strokeWidth="2"
              transform={`translate(${s.stumpsBroken * -14} ${s.stumpsBroken * -22 + s.stumpsBroken * s.stumpsBroken * 12}) rotate(${s.stumpsBroken * -140} 497.5 49.5)`}
            />
            <line
              x1="500.5"
              y1="49.5"
              x2="504.5"
              y2="49.5"
              className="stroke-[#78350F] dark:stroke-[#F5D08A]"
              strokeWidth="2"
              transform={`translate(${s.stumpsBroken * 20} ${s.stumpsBroken * -24 + s.stumpsBroken * s.stumpsBroken * 14}) rotate(${s.stumpsBroken * 155} 502.5 49.5)`}
            />
          </g>

          {/* Subtle Wicketkeeper crouched behind stumps */}
          <g className="text-[#1E293B] dark:text-[#A3A3A3]" transform="translate(556, 74)">
            <line x1="-5" y1="-1" x2="-3" y2="-13" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" />
            <line x1="4" y1="-1" x2="2" y2="-13" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" />
            <path d="M-2 -14 L2 -23" stroke={bowlingColor} strokeWidth="6" strokeLinecap="round" />
            <circle cx="0" cy="-29" r="3.6" fill="currentColor" />
            <line x1="-3" y1="-21" x2="-11" y2="-16" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
            <circle cx="-12" cy="-15.5" r="2.1" className="fill-[#64748B] dark:fill-[#D4D4D4]" />
          </g>

          {/* Animated Bowler (runs in, delivers over-arm) */}
          <g transform={`translate(${s.bowlerX}, 74)`}>
            {/* Legs */}
            <line
              x1={-2 + s.stride * 0.6}
              y1="-1"
              x2="0"
              y2="-17"
              className="stroke-[#1E293B] dark:stroke-[#D4D4D4]"
              strokeWidth="3.3"
              strokeLinecap="round"
            />
            <line
              x1={3 - s.stride * 0.6}
              y1="-1"
              x2="1"
              y2="-17"
              className="stroke-[#334155] dark:stroke-[#A3A3A3]"
              strokeWidth="3.3"
              strokeLinecap="round"
            />
            {/* Torso / Jersey */}
            <line
              x1="0"
              y1="-18"
              x2="3"
              y2="-31"
              stroke={bowlingColor}
              strokeWidth="6.4"
              strokeLinecap="round"
            />
            {/* Head */}
            <circle cx="4" cy="-38" r="3.9" className="fill-[#1E293B] dark:fill-[#E5E5E5]" />
            {/* Non-bowling front arm */}
            <line
              x1="3"
              y1="-29"
              x2="12"
              y2="-24"
              className="stroke-[#334155] dark:stroke-[#A3A3A3]"
              strokeWidth="2.6"
              strokeLinecap="round"
            />
            {/* Rotating bowling arm */}
            <g transform={`translate(2, -30) rotate(${s.armAngle})`}>
              <line
                x1="0"
                y1="0"
                x2="0"
                y2="-14"
                className="stroke-[#1E293B] dark:stroke-[#F5F5F5]"
                strokeWidth="2.7"
                strokeLinecap="round"
              />
            </g>
          </g>

          {/* Animated Batter & Willow Bat */}
          <g transform="translate(476, 74)">
            {/* Legs / Pads */}
            <line
              x1="-3"
              y1="-1"
              x2="-1"
              y2="-17"
              className="stroke-white dark:stroke-[#E5E5E5]"
              strokeWidth="3.8"
              strokeLinecap="round"
            />
            <line
              x1="4"
              y1="-1"
              x2="1"
              y2="-17"
              className="stroke-[#E2E8F0] dark:stroke-[#B5B5B5]"
              strokeWidth="3.6"
              strokeLinecap="round"
            />
            {/* Torso / Jersey */}
            <line
              x1="0"
              y1="-18"
              x2="-2"
              y2="-31"
              stroke={battingColor}
              strokeWidth="6.6"
              strokeLinecap="round"
            />
            {/* Helmeted head + visor */}
            <circle cx="-3" cy="-38" r="4.2" className="fill-[#0F172A] dark:fill-[#F5F5F5]" />
            <path d="M-7 -38 L-10 -37.2" className="stroke-[#94A3B8] dark:stroke-[#737373]" strokeWidth="1.4" strokeLinecap="round" />

            {/* Cricket bat pivoting from wrists */}
            <g transform={`translate(-4, -26) rotate(${s.batAngle})`}>
              {/* Arms holding handle */}
              <line
                x1="0"
                y1="0"
                x2="-2"
                y2="6"
                className="stroke-[#334155] dark:stroke-[#D4D4D4]"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
              {/* Handle */}
              <line
                x1="-2"
                y1="6"
                x2="-3"
                y2="13"
                className="stroke-[#0F172A] dark:stroke-[#9E9E9E]"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
              {/* Willow blade */}
              <rect
                x="-5.6"
                y="12.5"
                width="5.2"
                height="16.5"
                rx="1.2"
                fill="#C89B65"
                stroke="#8D6333"
                strokeWidth="0.7"
              />
            </g>
          </g>

          {/* Pitch bounce ripple */}
          {s.bounceRipple > 0 && s.bounceRipple < 1 && (
            <ellipse
              cx={s.pitchPt.x}
              cy={s.pitchPt.y + 1.5}
              rx={3 + s.bounceRipple * 14}
              ry={1.2 + s.bounceRipple * 3.8}
              fill="none"
              className="stroke-white/85 dark:stroke-[#E5E5E5]/60"
              strokeWidth="1.3"
              opacity={1 - s.bounceRipple}
            />
          )}

          {/* Bat contact / stump shatter impact ring */}
          {s.impactRipple > 0 && s.impactRipple < 1 && (
            <circle
              cx={s.contactPt.x}
              cy={s.contactPt.y}
              r={4 + s.impactRipple * 18}
              fill="none"
              stroke={outcomeAccent}
              strokeWidth={2.2 * (1 - s.impactRipple * 0.5)}
              opacity={1 - s.impactRipple}
            />
          )}

          {/* Crisp ball motion tracer trail */}
          {tracerPath && (
            <path
              d={tracerPath}
              fill="none"
              stroke={outcome.kind === 'dot' || outcome.kind === 'idle' ? '#DC2626' : outcomeAccent}
              strokeWidth={outcome.kind === 'six' || outcome.kind === 'four' ? '2.2' : '1.6'}
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity="0.52"
              strokeDasharray={outcome.kind === 'six' ? '4 3' : undefined}
            />
          )}

          {/* Leather cricket ball */}
          {lastBall && s.ball.visible && (
            <g
              transform={`translate(${s.ball.x.toFixed(1)}, ${s.ball.y.toFixed(1)})`}
              opacity={s.ball.opacity}
            >
              <circle r="4.4" fill="#DC2626" stroke="#FFFFFF" strokeWidth="1" />
              <path
                d="M-2.2 -1.6 Q0 0 2.2 1.6"
                fill="none"
                stroke="#FFFFFF"
                strokeWidth="0.7"
                opacity="0.9"
              />
            </g>
          )}

          {/* Floating Outcome Stamp inside clear mid-sky lane */}
          {lastBall && s.showOutcome && (outcome.kind === 'four' || outcome.kind === 'six' || outcome.kind === 'wicket') && (
            <g transform="translate(305, 42)" className="animate-row-in">
              <rect
                x="-46"
                y="-12"
                width="92"
                height="24"
                rx="12"
                fill={outcomeAccent}
              />
              <text
                x="0"
                y="4"
                textAnchor="middle"
                fill="#FFFFFF"
                fontSize="11"
                fontWeight="800"
                letterSpacing="0.08em"
              >
                {outcome.kind === 'wicket' ? 'OUT!' : outcome.kind === 'six' ? 'SIX!' : 'FOUR!'}
              </text>
            </g>
          )}
        </svg>
      </div>
    </div>
  );
}
