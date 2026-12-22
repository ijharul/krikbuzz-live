import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Eye, EyeOff, RotateCcw } from 'lucide-react';

const STORAGE_KEY = 'kb-show-pitch';
const DURATION_MS = 1180;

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
    return {
      kind: 'idle',
      badge: 'READY',
      headline: 'READY',
      subline: 'Waiting for next delivery',
      runs: 0
    };
  }

  const isWicket = Boolean(ball.isWicket || ball.eventTag === 'WICKET');
  const extraType = ball.extraType || null;
  const runsBat = Number(ball.runsBat ?? 0);
  const totalRuns = Number(ball.totalRuns ?? ball.runs ?? runsBat + Number(ball.extras ?? 0));
  const batter = shortName(ball.dismissedPlayer || ball.striker);
  const wicketType = String(ball.wicketType || 'out').trim();

  if (isWicket) {
    return {
      kind: 'wicket',
      badge: 'WICKET',
      headline: 'WICKET!',
      subline: batter ? `${batter} · ${wicketType}` : wicketType,
      runs: totalRuns
    };
  }
  if (extraType !== 'wide' && (ball.eventTag === 'SIX' || runsBat === 6)) {
    return {
      kind: 'six',
      badge: 'SIX',
      headline: 'SIX!',
      subline: batter ? `${batter} · maximum` : 'Maximum',
      runs: 6
    };
  }
  if (extraType !== 'wide' && (ball.eventTag === 'FOUR' || runsBat === 4)) {
    return {
      kind: 'four',
      badge: 'FOUR',
      headline: 'FOUR!',
      subline: batter ? `${batter} · boundary` : 'Boundary',
      runs: 4
    };
  }
  if (extraType === 'wide') {
    return {
      kind: 'wide',
      badge: 'WD',
      headline: 'WIDE',
      subline: totalRuns > 1 ? `+${totalRuns} extras` : '+1 extra',
      runs: totalRuns
    };
  }
  if (extraType === 'noball') {
    return {
      kind: 'noball',
      badge: 'NB',
      headline: 'NO BALL',
      subline: runsBat > 0 ? `+${totalRuns} runs · free hit` : '+1 extra · free hit',
      runs: totalRuns
    };
  }
  if (extraType === 'bye' || extraType === 'legbye') {
    const unit = extraType === 'bye' ? 'bye' : 'leg bye';
    return {
      kind: 'run',
      badge: `${totalRuns}${extraType === 'bye' ? 'B' : 'LB'}`,
      headline: `${totalRuns} ${unit.toUpperCase()}${totalRuns === 1 ? '' : 'S'}`,
      subline: batter ? `${batter} · extras` : 'Extras',
      runs: totalRuns
    };
  }
  if (totalRuns === 0) {
    return {
      kind: 'dot',
      badge: 'DOT',
      headline: 'DOT BALL',
      subline: batter ? `${batter} · no run` : 'No run',
      runs: 0
    };
  }
  return {
    kind: 'run',
    badge: `${totalRuns}`,
    headline: totalRuns === 1 ? '1 RUN' : `${totalRuns} RUNS`,
    subline: batter ? `${batter} · ${totalRuns === 1 ? 'single' : totalRuns === 2 ? 'couple' : 'quick running'}` : 'Between the wickets',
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

function getResultCardClasses(kind) {
  switch (kind) {
    case 'wicket':
      return 'bg-[#DC2626] text-white border-[#B91C1C] dark:bg-[#DC2626] dark:border-[#F87171]/40';
    case 'six':
      return 'bg-[#5B4BC4] text-white border-[#4C3DAE] dark:bg-[#6E60D3] dark:border-[#A598F2]/40';
    case 'four':
      return 'bg-[#0052CC] text-white border-[#003E99] dark:bg-[#F5F5F5] dark:text-[#111111] dark:border-white';
    case 'wide':
    case 'noball':
      return 'bg-[#FFFBEB] text-[#92400E] border-[#F5D08A] dark:bg-[#2A2417] dark:text-[#FDE68A] dark:border-[#6B5A2C]';
    case 'run':
      return 'bg-white text-[#0F5132] border-[#BBF7D0] dark:bg-[#18261E] dark:text-[#6EE7B7] dark:border-[#2D4D3B]';
    default:
      return 'bg-white text-[#1E293B] border-[#CBD5E1] dark:bg-[#222222] dark:text-[#E5E5E5] dark:border-[#3A3A3A]';
  }
}

function getResultSubClasses(kind) {
  switch (kind) {
    case 'wicket':
    case 'six':
      return 'text-white/85';
    case 'four':
      return 'text-white/85 dark:text-[#111111]/75';
    case 'wide':
    case 'noball':
      return 'text-[#B45309] dark:text-[#FCD34D]/85';
    case 'run':
      return 'text-[#166534]/80 dark:text-[#A7F3D0]/80';
    default:
      return 'text-[#64748B] dark:text-[#A3A3A3]';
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
 * Full-width broadcast coordinate space: 660 × 132.
 */
function sampleDelivery(kind, runs, p) {
  const releaseP = 0.16;
  const bounceP = kind === 'wide' ? 0.44 : 0.36;
  const contactP = kind === 'wicket' ? 0.52 : 0.48;

  // Bowler stride & seamless over-arm rotation (-145° back → +10° overhead release → +112° follow-through)
  const runT = clamp01(p / releaseP);
  const runEnd = kind === 'noball' ? 140 : 108;
  const bowlerX = 62 + easeInOutQuad(runT) * (runEnd - 62);
  const stride = p < releaseP ? Math.sin(p * 62) * 8 : 0;
  const armAngle =
    p < releaseP
      ? -145 + easeInOutQuad(runT) * 155
      : 10 + easeOutCubic(clamp01((p - releaseP) / 0.24)) * 102;

  const shoulderX = bowlerX + 4;
  const shoulderY = 58;
  const armLength = 21;
  const releaseRad = ((10 - 90) * Math.PI) / 180;
  const hand = {
    x: runEnd + 4 + Math.cos(releaseRad) * armLength,
    y: shoulderY + Math.sin(releaseRad) * armLength
  };

  const pitchPt =
    kind === 'six'
      ? { x: 404, y: 100 }
      : kind === 'four'
        ? { x: 414, y: 101 }
        : kind === 'wide'
          ? { x: 424, y: 88 }
          : kind === 'wicket'
            ? { x: 432, y: 100 }
            : { x: 416, y: 100 };

  const contactPt =
    kind === 'wicket'
      ? { x: 528, y: 81 }
      : kind === 'wide'
        ? { x: 520, y: 54 }
        : { x: 478, y: 81 };

  let ball = { x: hand.x, y: hand.y, visible: true, opacity: 1 };
  let bounceRipple = 0;
  let impactRipple = 0;
  let stumpsBroken = 0;
  let boundaryFlash = 0;
  let noBallFlash = 0;

  if (kind === 'noball' && p >= releaseP - 0.05 && p <= 0.85) {
    noBallFlash = p < 0.45 ? 1 : clamp01(1 - (p - 0.45) / 0.4);
  }

  if (p < releaseP) {
    const rad = ((armAngle - 90) * Math.PI) / 180;
    ball = {
      x: shoulderX + Math.cos(rad) * armLength,
      y: shoulderY + Math.sin(rad) * armLength,
      visible: true,
      opacity: 1
    };
  } else if (p < bounceP) {
    const t = clamp01((p - releaseP) / (bounceP - releaseP));
    const ctrl = { x: (hand.x + pitchPt.x) / 2, y: Math.min(hand.y, pitchPt.y) - 18 };
    ball = { ...quadBezier(hand, ctrl, pitchPt, t), visible: true, opacity: 1 };
  } else if (p < contactP) {
    const t = clamp01((p - bounceP) / (contactP - bounceP));
    const ctrl = {
      x: (pitchPt.x + contactPt.x) / 2,
      y: Math.min(pitchPt.y, contactPt.y) - 10
    };
    ball = { ...quadBezier(pitchPt, ctrl, contactPt, t), visible: true, opacity: 1 };
    bounceRipple = clamp01((p - bounceP) / 0.2);
  } else {
    bounceRipple = 1;
    const outT = clamp01((p - contactP) / (1 - contactP));

    if (kind === 'wicket') {
      stumpsBroken = easeOutCubic(clamp01(outT * 1.6));
      impactRipple = clamp01(outT / 0.45);
      const pt = quadBezier(contactPt, { x: 558, y: 66 }, { x: 590, y: 86 }, easeOutCubic(outT));
      ball = { ...pt, visible: true, opacity: 1 };
    } else if (kind === 'wide') {
      const pt = quadBezier(contactPt, { x: 558, y: 50 }, { x: 592, y: 68 }, easeOutCubic(outT));
      ball = { ...pt, visible: true, opacity: 1 };
    } else if (kind === 'six') {
      impactRipple = clamp01(outT / 0.36);
      const loftT = clamp01(outT / 0.9);
      const pt = quadBezier(contactPt, { x: 248, y: -32 }, { x: 14, y: 56 }, loftT);
      ball = { ...pt, visible: true, opacity: outT > 0.88 ? Math.max(0.15, 1 - (outT - 0.88) / 0.12) : 1 };
      if (outT > 0.65) boundaryFlash = clamp01((outT - 0.65) / 0.35);
    } else if (kind === 'four') {
      impactRipple = clamp01(outT / 0.32);
      const driveT = easeOutCubic(clamp01(outT / 0.86));
      if (driveT < 0.42) {
        const sub = driveT / 0.42;
        ball = { ...quadBezier(contactPt, { x: 382, y: 78 }, { x: 294, y: 103 }, sub), visible: true, opacity: 1 };
      } else {
        const sub = (driveT - 0.42) / 0.58;
        ball = { ...quadBezier({ x: 294, y: 103 }, { x: 158, y: 94 }, { x: 22, y: 101 }, sub), visible: true, opacity: 1 };
      }
      if (outT > 0.62) boundaryFlash = clamp01((outT - 0.62) / 0.38);
    } else if (kind === 'dot') {
      impactRipple = clamp01(outT / 0.3);
      ball = { ...quadBezier(contactPt, { x: 454, y: 92 }, { x: 438, y: 103 }, easeOutCubic(outT)), visible: true, opacity: 1 };
    } else {
      impactRipple = clamp01(outT / 0.3);
      const dist = runs >= 3 ? 116 : runs === 2 ? 205 : 292;
      ball = {
        ...quadBezier(
          contactPt,
          { x: (contactPt.x + dist) / 2, y: runs >= 2 ? 84 : 94 },
          { x: dist, y: 102 },
          easeOutCubic(outT)
        ),
        visible: true,
        opacity: 1
      };
    }
  }

  // Bat swing around batter's hands at (494, 64)
  let batAngle = -14;
  if (kind === 'wide') {
    batAngle = -26;
  } else if (p >= 0.2 && p < 0.38) {
    const t = easeInOutQuad(clamp01((p - 0.2) / 0.18));
    batAngle = -14 - t * 42;
  } else if (p >= 0.38 && p < contactP) {
    const t = easeInOutQuad(clamp01((p - 0.38) / (contactP - 0.38)));
    const meetAngle = kind === 'dot' ? 20 : kind === 'wicket' ? 14 : 46;
    batAngle = -56 + t * (meetAngle + 56);
  } else if (p >= contactP) {
    const t = easeOutCubic(clamp01((p - contactP) / 0.24));
    const meetAngle = kind === 'dot' ? 20 : kind === 'wicket' ? 14 : 46;
    const endAngle =
      kind === 'six'
        ? 124
        : kind === 'four'
          ? 94
          : kind === 'wicket'
            ? 24
            : kind === 'dot'
              ? 18
              : 66;
    batAngle = meetAngle + t * (endAngle - meetAngle);
  }

  const showOutcome = p >= 0.49;

  return {
    bowlerX,
    shoulderX,
    shoulderY,
    stride,
    armAngle,
    armLength,
    batAngle,
    ball,
    pitchPt,
    contactPt,
    bounceRipple,
    impactRipple,
    stumpsBroken,
    boundaryFlash,
    noBallFlash,
    showOutcome,
    hasBounced: p >= bounceP
  };
}

function buildSettledTrail(kind, runs) {
  const pts = [];
  const steps = 28;
  for (let i = 0; i <= steps; i += 1) {
    const p = 0.16 + (i / steps) * 0.84;
    const st = sampleDelivery(kind, runs, p);
    pts.push({ x: st.ball.x, y: st.ball.y });
  }
  return pts;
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
  const completedKeyRef = useRef(null);
  const matchStatusRef = useRef(matchStatus);
  matchStatusRef.current = matchStatus;

  const outcome = useMemo(() => classifyOutcome(lastBall), [lastBall]);
  const ballKey = lastBall
    ? `${lastBall.seq ?? formatBallOver(lastBall)}-${replayNonce}`
    : 'idle';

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
    completedKeyRef.current = null;
    setReplayNonce((n) => n + 1);
  }, [lastBall]);

  useEffect(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    if (!lastBall || !visible || prefersReducedMotion()) {
      setProgress(1);
      setTrail(lastBall ? buildSettledTrail(outcome.kind, outcome.runs) : []);
      completedKeyRef.current = ballKey;
      return undefined;
    }

    if (completedKeyRef.current === ballKey) {
      setProgress(1);
      setTrail(buildSettledTrail(outcome.kind, outcome.runs));
      return undefined;
    }

    if (matchStatusRef.current === 'completed' && replayNonce === 0) {
      setProgress(1);
      setTrail(buildSettledTrail(outcome.kind, outcome.runs));
      completedKeyRef.current = ballKey;
      return undefined;
    }

    let cancelled = false;
    let start = null;
    let pts = [];

    const tick = (now) => {
      if (cancelled) return;
      if (start === null) start = now;
      const p = clamp01((now - start) / DURATION_MS);
      const state = sampleDelivery(outcome.kind, outcome.runs, p);

      if (p >= 0.16) {
        pts = [...pts.slice(-22), { x: state.ball.x, y: state.ball.y }];
      }

      setProgress(p);
      setTrail(pts);

      if (p < 1) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        rafRef.current = null;
        completedKeyRef.current = ballKey;
      }
    };

    setProgress(0);
    setTrail([]);
    rafRef.current = requestAnimationFrame(tick);

    return () => {
      cancelled = true;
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
          <span
            className={`inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-bold tracking-wide leading-none ${getBadgeClasses(
              outcome.kind
            )}`}
          >
            {outcome.badge}
          </span>
          <span className="truncate kb-secondary tabular">
            {lastBall
              ? `${overLabel ? `${overLabel} · ` : ''}${matchupText} — ${outcome.headline}`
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
    <div className="mt-4 overflow-hidden rounded-xl border border-[#D8E5DC] dark:border-[#2E2E2E] bg-[#E3F1E7] dark:bg-[#161C18]">
      {/* Compact broadcast HUD strip */}
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-[#D0E2D5] bg-white/75 dark:border-[#262B27] dark:bg-[#141414]/90">
        <div className="flex items-center gap-2 min-w-0">
          <span
            key={outcome.kind === 'idle' ? 'idle' : `${ballKey}-badge`}
            className={`inline-flex shrink-0 items-center rounded px-1.5 py-0.5 text-[10px] font-bold tracking-wider uppercase leading-none ${getBadgeClasses(
              outcome.kind
            )}`}
          >
            {outcome.badge}
          </span>
          <span className="truncate text-[12px] font-medium text-[#1E293B] dark:text-[#E5E5E5] tabular">
            {lastBall ? (
              <>
                {overLabel && (
                  <span className="mr-1.5 font-semibold text-[#64748B] dark:text-[#8A8A8A]">
                    {overLabel}
                  </span>
                )}
                {matchupText}
                {s.showOutcome && (
                  <span className="hidden sm:inline text-[#64748B] dark:text-[#9E9E9E]">
                    {' '}· {outcome.headline.charAt(0) + outcome.headline.slice(1).toLowerCase()}
                  </span>
                )}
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
              title="Replay last delivery"
              className="inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-[11px] font-medium text-[#64748B] transition-colors hover:bg-[#E2E8F0]/75 hover:text-[#0F172A] dark:text-[#9E9E9E] dark:hover:bg-[#262626] dark:hover:text-[#F5F5F5]"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Replay</span>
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

      {/* Full-width broadcast stadium & pitch simulation */}
      <div
        className="relative w-full aspect-[4.9/1] min-h-[112px] sm:min-h-[132px] max-h-[156px] select-none cursor-pointer overflow-hidden"
        onClick={handleReplay}
        title={lastBall ? 'Click to replay delivery' : undefined}
        role="img"
        aria-label={
          lastBall
            ? `Delivery simulation: ${matchupText}, ${outcome.headline} — ${outcome.subline}`
            : 'Cricket pitch ready for the next delivery'
        }
      >
        <svg
          viewBox="0 0 660 132"
          preserveAspectRatio="xMidYMid slice"
          className="block h-full w-full"
        >
          {/* Full-bleed mowed grass stripes */}
          <g className="text-[#15803D] dark:text-white">
            {[0, 66, 132, 198, 264, 330, 396, 462, 528, 594].map((x, idx) =>
              idx % 2 === 0 ? (
                <rect
                  key={x}
                  x={x}
                  y="0"
                  width="33"
                  height="132"
                  fill="currentColor"
                  opacity="0.05"
                  className="dark:opacity-[0.025]"
                />
              ) : null
            )}
          </g>

          {/* Subtle stadium horizon tint */}
          <ellipse
            cx="330"
            cy="118"
            rx="370"
            ry="96"
            fill="none"
            className="stroke-white/55 dark:stroke-[#2A332D]"
            strokeWidth="1.5"
            strokeDasharray="6 5"
          />

          {/* Curved left boundary rope */}
          <path
            d="M 28 0 Q 12 66 28 132"
            fill="none"
            className="stroke-white/85 dark:stroke-[#424E46]"
            strokeWidth="3"
          />

          {/* Boundary flash glow on FOUR / SIX */}
          {s.boundaryFlash > 0 && (
            <path
              d="M 28 0 Q 12 66 28 132"
              fill="none"
              stroke={outcomeAccent}
              strokeWidth={4 + s.boundaryFlash * 8}
              opacity={(1 - s.boundaryFlash * 0.4) * 0.8}
              strokeLinecap="round"
            />
          )}

          {/* Perspective 22-yard clay pitch */}
          <polygon
            points="108,88 536,88 568,120 76,120"
            className="fill-[#E4D1B1] stroke-[#CCB38A] dark:fill-[#2B2620] dark:stroke-[#403A30]"
            strokeWidth="1.2"
          />
          {/* Subtle darker inner pitch wear strip */}
          <polygon
            points="144,92 496,92 510,115 130,115"
            className="fill-[#D9C29B]/55 dark:fill-[#332D26]/70"
          />

          {/* Crease markings */}
          <line
            x1="146"
            y1="88"
            x2="132"
            y2="120"
            className={
              s.noBallFlash > 0.08
                ? 'stroke-[#D97706]'
                : 'stroke-white/95 dark:stroke-[#737872]'
            }
            strokeWidth={s.noBallFlash > 0.08 ? 4 : 2.2}
          />
          <line
            x1="490"
            y1="88"
            x2="506"
            y2="120"
            className="stroke-white/95 dark:stroke-[#737872]"
            strokeWidth="2.2"
          />

          {/* Ground shadows */}
          <ellipse cx={s.bowlerX} cy="106" rx="14" ry="3.5" fill="#000" opacity="0.18" />
          <ellipse cx="502" cy="106" rx="14" ry="3.5" fill="#000" opacity="0.18" />
          <ellipse cx="596" cy="106" rx="13" ry="3.2" fill="#000" opacity="0.15" />

          {/* Non-striker stumps */}
          <g className="stroke-[#92622E] dark:stroke-[#C8A476]" strokeWidth="2.6" strokeLinecap="round">
            <line x1="118" y1="68" x2="118" y2="100" />
            <line x1="123" y1="68" x2="123" y2="100" />
            <line x1="128" y1="68" x2="128" y2="100" />
            <line x1="117" y1="67" x2="129" y2="67" strokeWidth="2.2" />
          </g>

          {/* Striker stumps + flying bails on WICKET */}
          <g strokeLinecap="round">
            <line
              x1="526"
              y1="62"
              x2="526"
              y2="101"
              className="stroke-[#92622E] dark:stroke-[#C8A476]"
              strokeWidth="2.9"
              transform={`rotate(${s.stumpsBroken * -28} 526 101)`}
            />
            <line
              x1="532"
              y1="62"
              x2="532"
              y2="101"
              className="stroke-[#92622E] dark:stroke-[#C8A476]"
              strokeWidth="2.9"
              transform={`translate(${s.stumpsBroken * 12} ${s.stumpsBroken * -4}) rotate(${s.stumpsBroken * 52} 532 101)`}
            />
            <line
              x1="538"
              y1="62"
              x2="538"
              y2="101"
              className="stroke-[#92622E] dark:stroke-[#C8A476]"
              strokeWidth="2.9"
              transform={`rotate(${s.stumpsBroken * 36} 538 101)`}
            />
            <line
              x1="525"
              y1="61"
              x2="531"
              y2="61"
              className="stroke-[#78350F] dark:stroke-[#FDE68A]"
              strokeWidth="2.8"
              transform={`translate(${s.stumpsBroken * -22} ${s.stumpsBroken * -34 + s.stumpsBroken * s.stumpsBroken * 18}) rotate(${s.stumpsBroken * -155} 528 61)`}
            />
            <line
              x1="533"
              y1="61"
              x2="539"
              y2="61"
              className="stroke-[#78350F] dark:stroke-[#FDE68A]"
              strokeWidth="2.8"
              transform={`translate(${s.stumpsBroken * 28} ${s.stumpsBroken * -36 + s.stumpsBroken * s.stumpsBroken * 20}) rotate(${s.stumpsBroken * 170} 536 61)`}
            />
          </g>

          {/* Crouched Wicketkeeper */}
          <g transform="translate(596, 104)">
            <line x1="-8" y1="-1" x2="-4" y2="-20" className="stroke-white dark:stroke-[#D4D4D4]" strokeWidth="5.2" strokeLinecap="round" />
            <line x1="6" y1="-1" x2="3" y2="-20" className="stroke-[#E2E8F0] dark:stroke-[#A3A3A3]" strokeWidth="5" strokeLinecap="round" />
            <path d="M-3 -21 L3 -35" stroke={bowlingColor} strokeWidth="10" strokeLinecap="round" />
            <circle cx="1" cy="-44" r="5.6" className="fill-[#1E293B] dark:fill-[#F5F5F5]" />
            <line x1="-4" y1="-32" x2="-16" y2="-24" className="stroke-[#334155] dark:stroke-[#D4D4D4]" strokeWidth="3.8" strokeLinecap="round" />
            <circle cx="-17.5" cy="-23.5" r="3.4" className="fill-[#475569] dark:fill-[#E5E5E5]" />
          </g>

          {/* Bowler */}
          <g transform={`translate(${s.bowlerX}, 104)`}>
            <line
              x1={-4 + s.stride * 0.7}
              y1="-1"
              x2="0"
              y2="-26"
              className="stroke-[#1E293B] dark:stroke-[#E5E5E5]"
              strokeWidth="5.2"
              strokeLinecap="round"
            />
            <line
              x1={5 - s.stride * 0.7}
              y1="-1"
              x2="2"
              y2="-26"
              className="stroke-[#475569] dark:stroke-[#A3A3A3]"
              strokeWidth="4.8"
              strokeLinecap="round"
            />
            <line
              x1="1"
              y1="-27"
              x2="5"
              y2="-47"
              stroke={bowlingColor}
              strokeWidth="10.5"
              strokeLinecap="round"
            />
            <circle cx="6.5" cy="-57" r="6" className="fill-[#1E293B] dark:fill-[#F5F5F5]" />
            {/* Front balance arm */}
            <line
              x1="5"
              y1="-44"
              x2="18"
              y2="-36"
              className="stroke-[#334155] dark:stroke-[#BDBDBD]"
              strokeWidth="3.8"
              strokeLinecap="round"
            />
            {/* Bowling arm */}
            <g transform={`translate(4, -46) rotate(${s.armAngle})`}>
              <line
                x1="0"
                y1="0"
                x2="0"
                y2={-s.armLength}
                className="stroke-[#1E293B] dark:stroke-[#F5F5F5]"
                strokeWidth="4"
                strokeLinecap="round"
              />
            </g>
          </g>

          {/* Batter & Willow Bat */}
          <g transform="translate(502, 104)">
            {/* Pads */}
            <line x1="-5" y1="-1" x2="-2" y2="-26" className="stroke-white dark:stroke-[#F0F0F0]" strokeWidth="5.8" strokeLinecap="round" />
            <line x1="6" y1="-1" x2="2" y2="-26" className="stroke-[#E2E8F0] dark:stroke-[#BDBDBD]" strokeWidth="5.4" strokeLinecap="round" />
            {/* Jersey torso */}
            <line x1="0" y1="-27" x2="-3" y2="-47" stroke={battingColor} strokeWidth="10.5" strokeLinecap="round" />
            {/* Helmet + visor */}
            <circle cx="-4.5" cy="-58" r="6.3" className="fill-[#0F172A] dark:fill-[#F5F5F5]" />
            <path d="M-10 -58 L-15 -56.5" className="stroke-[#64748B] dark:stroke-[#737373]" strokeWidth="2.2" strokeLinecap="round" />
            {/* Bat pivoted at hands */}
            <g transform={`translate(-8, -40) rotate(${s.batAngle})`}>
              <line x1="0" y1="0" x2="-3" y2="9" className="stroke-[#334155] dark:stroke-[#D4D4D4]" strokeWidth="3.6" strokeLinecap="round" />
              <line x1="-3" y1="9" x2="-4.5" y2="20" className="stroke-[#0F172A] dark:stroke-[#A3A3A3]" strokeWidth="3.2" strokeLinecap="round" />
              <rect
                x="-8.6"
                y="19"
                width="8"
                height="26"
                rx="1.8"
                fill="#C89B65"
                stroke="#8D6333"
                strokeWidth="1"
              />
            </g>
          </g>

          {/* Hawk-Eye pitch bounce marker (stays visible gently after bounce) */}
          {lastBall && s.hasBounced && (
            <g>
              <ellipse
                cx={s.pitchPt.x}
                cy={s.pitchPt.y + 1}
                rx="5"
                ry="2.2"
                fill={outcome.kind === 'dot' ? '#64748B' : outcomeAccent}
                opacity="0.7"
              />
              {s.bounceRipple < 1 && (
                <ellipse
                  cx={s.pitchPt.x}
                  cy={s.pitchPt.y + 1}
                  rx={5 + s.bounceRipple * 22}
                  ry={2 + s.bounceRipple * 6}
                  fill="none"
                  className="stroke-white dark:stroke-[#F5F5F5]"
                  strokeWidth="1.8"
                  opacity={(1 - s.bounceRipple) * 0.85}
                />
              )}
            </g>
          )}

          {/* Bat contact / stump impact burst */}
          {s.impactRipple > 0 && s.impactRipple < 1 && (
            <circle
              cx={s.contactPt.x}
              cy={s.contactPt.y}
              r={6 + s.impactRipple * 26}
              fill="none"
              stroke={outcomeAccent}
              strokeWidth={3 * (1 - s.impactRipple * 0.5)}
              opacity={1 - s.impactRipple}
            />
          )}

          {/* Hawk-Eye tapered ribbon ball trail */}
          {lastBall &&
            trail.length > 1 &&
            trail.slice(1).map((pt, idx) => {
              const prev = trail[idx];
              const ratio = (idx + 1) / (trail.length - 1);
              return (
                <line
                  key={`${prev.x.toFixed(0)}-${idx}`}
                  x1={prev.x}
                  y1={prev.y}
                  x2={pt.x}
                  y2={pt.y}
                  stroke={outcome.kind === 'dot' ? '#DC2626' : outcomeAccent}
                  strokeWidth={1.2 + ratio * 4.4}
                  opacity={0.08 + ratio * 0.65}
                  strokeLinecap="round"
                />
              );
            })}

          {/* Leather cricket ball */}
          {lastBall && s.ball.visible && (
            <g
              transform={`translate(${s.ball.x.toFixed(1)}, ${s.ball.y.toFixed(1)})`}
              opacity={s.ball.opacity}
            >
              <circle r="6" fill="#DC2626" stroke="#FFFFFF" strokeWidth="1.4" />
              <path
                d="M-3.2 -2.2 Q0 0 3.2 2.2"
                fill="none"
                stroke="#FFFFFF"
                strokeWidth="1"
                opacity="0.95"
              />
            </g>
          )}
        </svg>

        {/* Bold Google-style Outcome Result Card (shown on EVERY ball once delivered) */}
        {lastBall && s.showOutcome && (
          <div
            key={`${ballKey}-result`}
            className="pointer-events-none absolute inset-x-0 top-2.5 sm:top-3 flex justify-center px-3"
          >
            <div
              className={`animate-row-in inline-flex flex-col items-center rounded-xl border px-4 py-1.5 shadow-md ${getResultCardClasses(
                outcome.kind
              )}`}
            >
              <span className="text-[13px] sm:text-[15px] font-extrabold leading-tight tracking-[0.06em]">
                {outcome.headline}
              </span>
              <span
                className={`text-[10.5px] sm:text-[11px] font-medium leading-tight whitespace-nowrap ${getResultSubClasses(
                  outcome.kind
                )}`}
              >
                {outcome.subline}
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
