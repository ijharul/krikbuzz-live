import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Eye, EyeOff, RotateCcw } from 'lucide-react';

const STORAGE_KEY = 'kb-show-pitch';
const DURATION_MS = 1040;
const TRAIL_MAX_PTS = 20;

function readInitialVisibility() {
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== 'false';
  } catch {
    return true;
  }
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

function getPitchLength(kind, runs) {
  if (kind === 'wicket') return { label: 'Full / Yorker', x: 454, y: 95 };
  if (kind === 'six') return { label: 'Full / Slot', x: 418, y: 95 };
  if (kind === 'four') return { label: 'Full length', x: 408, y: 96 };
  if (kind === 'wide') return { label: 'Wide line', x: 422, y: 83 };
  if (kind === 'dot') return { label: 'Good length', x: 372, y: 94 };
  if (runs >= 2) return { label: 'Good length', x: 392, y: 95 };
  return { label: 'Short of good', x: 360, y: 94 };
}

function classifyOutcome(ball) {
  if (!ball) {
    return {
      kind: 'idle',
      badge: 'READY',
      headline: 'READY',
      subline: 'Waiting for next delivery',
      length: '',
      pitchX: 392,
      pitchY: 95,
      runs: 0,
      accent: '#16A34A'
    };
  }

  const isWicket = Boolean(ball.isWicket || ball.eventTag === 'WICKET');
  const extraType = ball.extraType || null;
  const runsBat = Number(ball.runsBat ?? 0);
  const totalRuns = Number(ball.totalRuns ?? ball.runs ?? runsBat + Number(ball.extras ?? 0));
  const batter = shortName(ball.dismissedPlayer || ball.striker);
  const wicketType = String(ball.wicketType || 'out').trim();

  let base;
  if (isWicket) {
    base = {
      kind: 'wicket',
      badge: 'WICKET',
      headline: 'WICKET!',
      subline: batter ? `${batter} · ${wicketType}` : wicketType,
      runs: totalRuns,
      accent: '#DC2626'
    };
  } else if (extraType !== 'wide' && (ball.eventTag === 'SIX' || runsBat === 6)) {
    base = {
      kind: 'six',
      badge: 'SIX',
      headline: 'SIX!',
      subline: batter ? `${batter} · maximum` : 'Maximum',
      runs: 6,
      accent: '#5B4BC4'
    };
  } else if (extraType !== 'wide' && (ball.eventTag === 'FOUR' || runsBat === 4)) {
    base = {
      kind: 'four',
      badge: 'FOUR',
      headline: 'FOUR!',
      subline: batter ? `${batter} · boundary` : 'Boundary',
      runs: 4,
      accent: '#0052CC'
    };
  } else if (extraType === 'wide') {
    base = {
      kind: 'wide',
      badge: 'WD',
      headline: 'WIDE',
      subline: totalRuns > 1 ? `+${totalRuns} extras` : '+1 extra',
      runs: totalRuns,
      accent: '#D97706'
    };
  } else if (extraType === 'noball') {
    base = {
      kind: 'noball',
      badge: 'NB',
      headline: 'NO BALL',
      subline: runsBat > 0 ? `+${totalRuns} runs · free hit` : '+1 extra · free hit',
      runs: totalRuns,
      accent: '#D97706'
    };
  } else if (extraType === 'bye' || extraType === 'legbye') {
    const unit = extraType === 'bye' ? 'bye' : 'leg bye';
    base = {
      kind: 'run',
      badge: `${totalRuns}${extraType === 'bye' ? 'B' : 'LB'}`,
      headline: `${totalRuns} ${unit.toUpperCase()}${totalRuns === 1 ? '' : 'S'}`,
      subline: batter ? `${batter} · extras` : 'Extras',
      runs: totalRuns,
      accent: '#16A34A'
    };
  } else if (totalRuns === 0) {
    base = {
      kind: 'dot',
      badge: 'DOT',
      headline: 'DOT BALL',
      subline: batter ? `${batter} · no run` : 'No run',
      runs: 0,
      accent: '#DC2626'
    };
  } else {
    base = {
      kind: 'run',
      badge: `${totalRuns}`,
      headline: totalRuns === 1 ? '1 RUN' : `${totalRuns} RUNS`,
      subline: batter
        ? `${batter} · ${totalRuns === 1 ? 'single' : totalRuns === 2 ? 'couple' : 'quick running'}`
        : 'Between the wickets',
      runs: totalRuns,
      accent: '#16A34A'
    };
  }

  const len = getPitchLength(base.kind, base.runs);
  return { ...base, length: len.label, pitchX: len.x, pitchY: len.y };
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

function clamp01(v) {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function easeOutCubic(t) {
  const m = 1 - t;
  return 1 - m * m * m;
}

function easeInOutQuad(t) {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

function quadBezierInto(out, p0x, p0y, p1x, p1y, p2x, p2y, t) {
  const mt = 1 - t;
  const a = mt * mt;
  const b = 2 * mt * t;
  const c = t * t;
  out.x = a * p0x + b * p1x + c * p2x;
  out.y = a * p0y + b * p1y + c * p2y;
}

function buildPathSlice(xs, ys, startIdx, endIdx) {
  if (endIdx - startIdx < 1) return '';
  let d = `M${xs[startIdx].toFixed(1)},${ys[startIdx].toFixed(1)}`;
  for (let i = startIdx + 1; i <= endIdx; i += 1) {
    d += `L${xs[i].toFixed(1)},${ys[i].toFixed(1)}`;
  }
  return d;
}

// Static minimalist stadium field, 22-yard pitch, length zone markers & non-striker stumps.
const StaticFieldBackdrop = React.memo(function StaticFieldBackdrop() {
  return (
    <>
      {/* Subtle mowed outfield turf stripes */}
      <g className="text-[#15803D] dark:text-white">
        <rect x="0" y="0" width="33" height="124" fill="currentColor" opacity="0.05" className="dark:opacity-[0.025]" />
        <rect x="132" y="0" width="33" height="124" fill="currentColor" opacity="0.05" className="dark:opacity-[0.025]" />
        <rect x="264" y="0" width="33" height="124" fill="currentColor" opacity="0.05" className="dark:opacity-[0.025]" />
        <rect x="396" y="0" width="33" height="124" fill="currentColor" opacity="0.05" className="dark:opacity-[0.025]" />
        <rect x="528" y="0" width="33" height="124" fill="currentColor" opacity="0.05" className="dark:opacity-[0.025]" />
      </g>

      {/* Subtle 30-yard oval dashed ring */}
      <ellipse
        cx="340"
        cy="108"
        rx="355"
        ry="90"
        fill="none"
        className="stroke-white/55 dark:stroke-[#2A332D]"
        strokeWidth="1.4"
        strokeDasharray="6 5"
      />

      {/* Curved left boundary rope */}
      <path
        d="M 28 0 Q 10 62 28 124"
        fill="none"
        className="stroke-white/90 dark:stroke-[#46524A]"
        strokeWidth="3"
      />

      {/* Subtle center pitch-map centerline */}
      <line
        x1="98"
        y1="96"
        x2="548"
        y2="96"
        className="stroke-white/30 dark:stroke-[#2F3731]"
        strokeWidth="1"
        strokeDasharray="4 4"
      />

      {/* 22-yard perspective clay pitch strip */}
      <polygon
        points="92,80 554,80 584,113 62,113"
        className="fill-[#E5D3B4] stroke-[#CCB38A] dark:fill-[#2B2620] dark:stroke-[#403A30]"
        strokeWidth="1.2"
      />
      <polygon
        points="132,84 514,84 530,108 116,108"
        className="fill-[#DAC39C]/55 dark:fill-[#332D26]/70"
      />

      {/* Faint Hawk-Eye length zone ticks (Short / Good / Full / Yorker) */}
      <g className="stroke-[#9E845E]/35 dark:stroke-[#5C5345]/60" strokeWidth="1" strokeDasharray="3 3">
        <line x1="340" y1="81" x2="340" y2="112" />
        <line x1="398" y1="81" x2="398" y2="112" />
        <line x1="448" y1="81" x2="448" y2="112" />
      </g>
      <g
        className="fill-[#7A6445]/75 dark:fill-[#8F8472]"
        fontSize="6.5"
        fontWeight="600"
        letterSpacing="0.06em"
      >
        <text x="369" y="109" textAnchor="middle">GOOD</text>
        <text x="423" y="109" textAnchor="middle">FULL</text>
        <text x="466" y="109" textAnchor="middle">YORK</text>
      </g>

      {/* Striker popping crease */}
      <line
        x1="490"
        y1="80"
        x2="508"
        y2="113"
        className="stroke-white/95 dark:stroke-[#7C827B]"
        strokeWidth="2.2"
      />

      {/* Non-striker stumps (bowler's end) */}
      <g className="stroke-[#92622E] dark:stroke-[#C8A476]" strokeWidth="2.6" strokeLinecap="round">
        <line x1="104" y1="60" x2="104" y2="92" />
        <line x1="110" y1="60" x2="110" y2="92" />
        <line x1="116" y1="60" x2="116" y2="92" />
        <line x1="103" y1="59" x2="117" y2="59" strokeWidth="2.2" />
      </g>

      {/* Subtle shadow under floating bat */}
      <ellipse cx="484" cy="96" rx="18" ry="3.2" fill="#000" opacity="0.16" />
    </>
  );
});

// Pure zero-allocation physics sampler writing into `out`.
function sampleDeliveryInto(out, kind, runs, pitchX, pitchY, p) {
  const releaseX = 112;
  const releaseY = 44;
  const bounceP = kind === 'wide' ? 0.36 : 0.30;
  const contactP = kind === 'wicket' ? 0.48 : 0.44;
  const contactX = kind === 'wicket' ? 544 : kind === 'wide' ? 536 : kind === 'dot' ? 486 : 475;
  const contactY = kind === 'wide' ? 48 : kind === 'wicket' ? 74 : kind === 'dot' ? 71 : 67;

  out.pitchX = pitchX;
  out.pitchY = pitchY;
  out.contactX = contactX;
  out.contactY = contactY;
  out.bounceRipple = 0;
  out.impactRipple = 0;
  out.stumpsBroken = 0;
  out.boundaryFlash = 0;
  out.noBallFlash = 0;
  out.ballOpacity = 1;
  out.ballScale = 1;
  out.batFlash = 0;
  out.hasBounced = p >= bounceP;

  if (kind === 'noball' && p >= 0.02 && p <= 0.85) {
    out.noBallFlash = p < 0.45 ? 1 : clamp01(1 - (p - 0.45) / 0.4);
  }

  // Ball trajectory: release → bounce on clay → bat/stumps → outcome
  if (p < bounceP) {
    const t = clamp01(p / bounceP);
    quadBezierInto(
      out,
      releaseX,
      releaseY,
      (releaseX + pitchX) * 0.52,
      Math.min(releaseY, pitchY) - 18,
      pitchX,
      pitchY,
      t
    );
  } else if (p < contactP) {
    const t = clamp01((p - bounceP) / (contactP - bounceP));
    quadBezierInto(
      out,
      pitchX,
      pitchY,
      (pitchX + contactX) * 0.5,
      Math.min(pitchY, contactY) - 9,
      contactX,
      contactY,
      t
    );
    out.bounceRipple = clamp01((p - bounceP) / 0.22);
  } else {
    out.bounceRipple = 1;
    const outT = clamp01((p - contactP) / (1 - contactP));

    if (kind === 'wicket') {
      out.stumpsBroken = easeOutCubic(clamp01(outT * 1.65));
      out.impactRipple = clamp01(outT / 0.45);
      quadBezierInto(out, contactX, contactY, 582, 58, 622, 82, easeOutCubic(outT));
    } else if (kind === 'wide') {
      quadBezierInto(out, contactX, contactY, 580, 44, 624, 64, easeOutCubic(outT));
    } else if (kind === 'six') {
      out.impactRipple = clamp01(outT / 0.36);
      out.batFlash = clamp01(1 - outT / 0.22);
      const loftT = clamp01(outT / 0.9);
      quadBezierInto(out, contactX, contactY, 242, -36, 12, 46, loftT);
      out.ballScale = 1 + Math.sin(loftT * Math.PI) * 0.32;
      if (outT > 0.88) out.ballOpacity = Math.max(0.2, 1 - (outT - 0.88) / 0.12);
      if (outT > 0.62) out.boundaryFlash = clamp01((outT - 0.62) / 0.38);
    } else if (kind === 'four') {
      out.impactRipple = clamp01(outT / 0.32);
      out.batFlash = clamp01(1 - outT / 0.2);
      const driveT = easeOutCubic(clamp01(outT / 0.86));
      if (driveT < 0.44) {
        quadBezierInto(out, contactX, contactY, 376, 70, 276, 97, driveT / 0.44);
      } else {
        quadBezierInto(out, 276, 97, 146, 88, 22, 95, (driveT - 0.44) / 0.56);
      }
      if (outT > 0.58) out.boundaryFlash = clamp01((outT - 0.58) / 0.42);
    } else if (kind === 'dot') {
      out.impactRipple = clamp01(outT / 0.3);
      out.batFlash = clamp01(1 - outT / 0.18);
      quadBezierInto(out, contactX, contactY, 456, 86, 440, 96, easeOutCubic(outT));
    } else {
      out.impactRipple = clamp01(outT / 0.3);
      out.batFlash = clamp01(1 - outT / 0.18);
      const dist = runs >= 3 ? 114 : runs === 2 ? 204 : 292;
      quadBezierInto(
        out,
        contactX,
        contactY,
        (contactX + dist) * 0.5,
        runs >= 2 ? 78 : 88,
        dist,
        96,
        easeOutCubic(outT)
      );
    }
  }

  // Minimalist floating willow bat pivot at (492, 42)
  let batAngle = -10;
  if (kind === 'wide') {
    batAngle = -24;
  } else if (p < 0.24) {
    batAngle = -10 - easeInOutQuad(clamp01(p / 0.24)) * 34; // smooth backlift to -44°
  } else if (p < contactP) {
    const meetAngle = kind === 'dot' ? 12 : kind === 'wicket' ? 4 : 34;
    batAngle = -44 + easeInOutQuad(clamp01((p - 0.24) / (contactP - 0.24))) * (meetAngle + 44);
  } else {
    const meetAngle = kind === 'dot' ? 12 : kind === 'wicket' ? 4 : 34;
    const endAngle =
      kind === 'six'
        ? 112
        : kind === 'four'
          ? 82
          : kind === 'wicket'
            ? 14
            : kind === 'dot'
              ? 10
              : 54;
    batAngle = meetAngle + easeOutCubic(clamp01((p - contactP) / 0.26)) * (endAngle - meetAngle);
  }
  out.batAngle = batAngle;
}

export default function PitchAnimation({
  lastBall = null,
  battingColor = '#0052CC',
  matchStatus = 'live'
}) {
  const [visible, setVisible] = useState(readInitialVisibility);
  const [replayNonce, setReplayNonce] = useState(0);

  const rafRef = useRef(null);
  const completedKeyRef = useRef(null);
  const matchStatusRef = useRef(matchStatus);
  matchStatusRef.current = matchStatus;

  // Direct DOM refs — zero React re-renders during the 60fps delivery loop.
  const batGroupRef = useRef(null);
  const batFlashRef = useRef(null);
  const stumpLRef = useRef(null);
  const stumpMRef = useRef(null);
  const stumpRRef = useRef(null);
  const bailLRef = useRef(null);
  const bailRRef = useRef(null);
  const creaseRef = useRef(null);
  const ropeFlashRef = useRef(null);
  const releaseMarkerRef = useRef(null);
  const bounceDotRef = useRef(null);
  const bounceRingRef = useRef(null);
  const impactRingRef = useRef(null);
  const trailTailRef = useRef(null);
  const trailMidRef = useRef(null);
  const trailHeadRef = useRef(null);
  const ballRef = useRef(null);
  const resultCardRef = useRef(null);

  const frameScratchRef = useRef({
    x: 112,
    y: 44,
    batAngle: -10,
    pitchX: 392,
    pitchY: 95,
    contactX: 482,
    contactY: 74,
    bounceRipple: 0,
    impactRipple: 0,
    stumpsBroken: 0,
    boundaryFlash: 0,
    noBallFlash: 0,
    ballOpacity: 1,
    ballScale: 1,
    batFlash: 0,
    hasBounced: false
  });
  const trailXRef = useRef(new Float32Array(TRAIL_MAX_PTS));
  const trailYRef = useRef(new Float32Array(TRAIL_MAX_PTS));
  const trailLenRef = useRef(0);

  const outcome = useMemo(() => classifyOutcome(lastBall), [lastBall]);
  const ballKey = lastBall ? `${lastBall.seq ?? formatBallOver(lastBall)}-${replayNonce}` : 'idle';
  const hasBall = Boolean(lastBall);

  const writeTrails = useCallback((accent, len) => {
    const xs = trailXRef.current;
    const ys = trailYRef.current;
    if (len < 2) {
      trailTailRef.current?.setAttribute('d', '');
      trailMidRef.current?.setAttribute('d', '');
      trailHeadRef.current?.setAttribute('d', '');
      return;
    }
    const split1 = Math.max(1, Math.floor(len * 0.4));
    const split2 = Math.max(split1 + 1, Math.floor(len * 0.72));

    if (trailTailRef.current) {
      trailTailRef.current.setAttribute('stroke', accent);
      trailTailRef.current.setAttribute('d', buildPathSlice(xs, ys, 0, Math.min(split1, len - 1)));
    }
    if (trailMidRef.current) {
      trailMidRef.current.setAttribute('stroke', accent);
      trailMidRef.current.setAttribute(
        'd',
        len > split1 ? buildPathSlice(xs, ys, split1 - 1, Math.min(split2, len - 1)) : ''
      );
    }
    if (trailHeadRef.current) {
      trailHeadRef.current.setAttribute('stroke', accent);
      trailHeadRef.current.setAttribute(
        'd',
        len > split2 ? buildPathSlice(xs, ys, split2 - 1, len - 1) : ''
      );
    }
  }, []);

  const populateSettledTrail = useCallback((kind, runs, pitchX, pitchY) => {
    const s = frameScratchRef.current;
    const xs = trailXRef.current;
    const ys = trailYRef.current;
    for (let i = 0; i < TRAIL_MAX_PTS; i += 1) {
      const p = (i / (TRAIL_MAX_PTS - 1)) * 1;
      sampleDeliveryInto(s, kind, runs, pitchX, pitchY, p);
      xs[i] = s.x;
      ys[i] = s.y;
    }
    trailLenRef.current = TRAIL_MAX_PTS;
  }, []);

  const applyFrame = useCallback((p, kind, runs, pitchX, pitchY, accent, showBall) => {
    const s = frameScratchRef.current;
    sampleDeliveryInto(s, kind, runs, pitchX, pitchY, showBall ? p : 0);

    batGroupRef.current?.setAttribute('transform', `translate(492, 42) rotate(${s.batAngle.toFixed(1)})`);
    if (batFlashRef.current) {
      batFlashRef.current.setAttribute('opacity', (showBall ? s.batFlash * 0.75 : 0).toFixed(2));
    }

    const sb = s.stumpsBroken;
    stumpLRef.current?.setAttribute('transform', `rotate(${(sb * -28).toFixed(1)} 540 94)`);
    stumpMRef.current?.setAttribute(
      'transform',
      `translate(${(sb * 12).toFixed(1)} ${(sb * -4).toFixed(1)}) rotate(${(sb * 50).toFixed(1)} 546 94)`
    );
    stumpRRef.current?.setAttribute('transform', `rotate(${(sb * 36).toFixed(1)} 552 94)`);
    bailLRef.current?.setAttribute(
      'transform',
      `translate(${(sb * -22).toFixed(1)} ${(sb * -34 + sb * sb * 18).toFixed(1)}) rotate(${(sb * -155).toFixed(1)} 542 54)`
    );
    bailRRef.current?.setAttribute(
      'transform',
      `translate(${(sb * 28).toFixed(1)} ${(sb * -36 + sb * sb * 20).toFixed(1)}) rotate(${(sb * 170).toFixed(1)} 550 54)`
    );

    if (creaseRef.current) {
      if (s.noBallFlash > 0.08) {
        creaseRef.current.setAttribute('stroke', '#D97706');
        creaseRef.current.setAttribute('stroke-width', '4');
      } else {
        creaseRef.current.removeAttribute('stroke');
        creaseRef.current.setAttribute('stroke-width', '2.2');
      }
    }

    if (ropeFlashRef.current) {
      if (s.boundaryFlash > 0) {
        ropeFlashRef.current.setAttribute('stroke', accent);
        ropeFlashRef.current.setAttribute('stroke-width', (4 + s.boundaryFlash * 8).toFixed(1));
        ropeFlashRef.current.setAttribute('opacity', ((1 - s.boundaryFlash * 0.4) * 0.85).toFixed(2));
      } else {
        ropeFlashRef.current.setAttribute('opacity', '0');
      }
    }

    if (releaseMarkerRef.current) {
      releaseMarkerRef.current.setAttribute('opacity', showBall ? '0.65' : '0.3');
    }

    if (bounceDotRef.current) {
      if (showBall && s.hasBounced) {
        bounceDotRef.current.setAttribute('cx', s.pitchX.toFixed(1));
        bounceDotRef.current.setAttribute('cy', (s.pitchY + 1).toFixed(1));
        bounceDotRef.current.setAttribute('fill', kind === 'dot' ? '#64748B' : accent);
        bounceDotRef.current.setAttribute('opacity', '0.82');
      } else {
        bounceDotRef.current.setAttribute('opacity', '0');
      }
    }

    if (bounceRingRef.current) {
      if (showBall && s.hasBounced && s.bounceRipple < 1) {
        bounceRingRef.current.setAttribute('cx', s.pitchX.toFixed(1));
        bounceRingRef.current.setAttribute('cy', (s.pitchY + 1).toFixed(1));
        bounceRingRef.current.setAttribute('rx', (5 + s.bounceRipple * 24).toFixed(1));
        bounceRingRef.current.setAttribute('ry', (2 + s.bounceRipple * 6.5).toFixed(1));
        bounceRingRef.current.setAttribute('opacity', ((1 - s.bounceRipple) * 0.9).toFixed(2));
      } else {
        bounceRingRef.current.setAttribute('opacity', '0');
      }
    }

    if (impactRingRef.current) {
      if (showBall && s.impactRipple > 0 && s.impactRipple < 1) {
        impactRingRef.current.setAttribute('cx', s.contactX.toFixed(1));
        impactRingRef.current.setAttribute('cy', s.contactY.toFixed(1));
        impactRingRef.current.setAttribute('r', (6 + s.impactRipple * 28).toFixed(1));
        impactRingRef.current.setAttribute('stroke', accent);
        impactRingRef.current.setAttribute('stroke-width', (3 * (1 - s.impactRipple * 0.5)).toFixed(2));
        impactRingRef.current.setAttribute('opacity', (1 - s.impactRipple).toFixed(2));
      } else {
        impactRingRef.current.setAttribute('opacity', '0');
      }
    }

    if (ballRef.current) {
      if (showBall) {
        ballRef.current.setAttribute(
          'transform',
          `translate(${s.x.toFixed(1)}, ${s.y.toFixed(1)}) scale(${s.ballScale.toFixed(2)})`
        );
        ballRef.current.setAttribute('opacity', s.ballOpacity.toFixed(2));
      } else {
        ballRef.current.setAttribute('opacity', '0');
      }
    }

    if (resultCardRef.current) {
      if (!showBall || p < 0.45) {
        resultCardRef.current.style.opacity = '0';
        resultCardRef.current.style.transform = 'translate3d(0, -6px, 0) scale(0.92)';
      } else {
        const reveal = easeOutCubic(clamp01((p - 0.45) / 0.16));
        resultCardRef.current.style.opacity = reveal.toFixed(3);
        resultCardRef.current.style.transform = `translate3d(0, ${((1 - reveal) * -6).toFixed(2)}px, 0) scale(${(0.92 + reveal * 0.08).toFixed(3)})`;
      }
    }
  }, []);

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
    if (!hasBall) return;
    completedKeyRef.current = null;
    setReplayNonce((n) => n + 1);
  }, [hasBall]);

  useLayoutEffect(() => {
    if (!visible) return undefined;

    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    const { kind, runs, pitchX, pitchY, accent } = outcome;

    if (!hasBall) {
      trailLenRef.current = 0;
      writeTrails(accent, 0);
      applyFrame(0, kind, runs, pitchX, pitchY, accent, false);
      completedKeyRef.current = ballKey;
      return undefined;
    }

    const snapToEnd = () => {
      populateSettledTrail(kind, runs, pitchX, pitchY);
      writeTrails(accent, trailLenRef.current);
      applyFrame(1, kind, runs, pitchX, pitchY, accent, true);
      completedKeyRef.current = ballKey;
    };

    if (
      prefersReducedMotion() ||
      document.hidden ||
      completedKeyRef.current === ballKey ||
      (matchStatusRef.current === 'completed' && replayNonce === 0)
    ) {
      snapToEnd();
      return undefined;
    }

    let cancelled = false;
    let start = null;
    trailLenRef.current = 0;
    writeTrails(accent, 0);
    applyFrame(0, kind, runs, pitchX, pitchY, accent, true);

    const onVisibilityChange = () => {
      if (document.hidden && !cancelled) {
        if (rafRef.current) {
          cancelAnimationFrame(rafRef.current);
          rafRef.current = null;
        }
        snapToEnd();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    const tick = (now) => {
      if (cancelled) return;
      if (start === null) start = now;
      const p = clamp01((now - start) / DURATION_MS);

      applyFrame(p, kind, runs, pitchX, pitchY, accent, true);

      const s = frameScratchRef.current;
      const xs = trailXRef.current;
      const ys = trailYRef.current;
      let len = trailLenRef.current;
      if (len === 0 || Math.hypot(s.x - xs[len - 1], s.y - ys[len - 1]) >= 14) {
        if (len < TRAIL_MAX_PTS) {
          xs[len] = s.x;
          ys[len] = s.y;
          len += 1;
        } else {
          xs.copyWithin(0, 1);
          ys.copyWithin(0, 1);
          xs[TRAIL_MAX_PTS - 1] = s.x;
          ys[TRAIL_MAX_PTS - 1] = s.y;
        }
        trailLenRef.current = len;
        writeTrails(accent, len);
      }

      if (p < 1) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        rafRef.current = null;
        completedKeyRef.current = ballKey;
      }
    };

    rafRef.current = requestAnimationFrame(tick);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [ballKey, hasBall, visible, outcome, replayNonce, applyFrame, populateSettledTrail, writeTrails]);

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const overLabel = formatBallOver(lastBall);
  const matchupText = lastBall
    ? `${shortName(lastBall.bowler)} to ${shortName(lastBall.striker)}`
    : '';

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
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-[#D0E2D5] bg-white/75 dark:border-[#262B27] dark:bg-[#141414]/90">
        <div className="flex items-center gap-2 min-w-0">
          <span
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
                {outcome.length && (
                  <span className="hidden sm:inline text-[#64748B] dark:text-[#9E9E9E]">
                    {' '}· {outcome.length}
                  </span>
                )}
              </>
            ) : (
              'Pitch ready · Ball tracker'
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

      <div
        className="relative w-full aspect-[5.2/1] min-h-[108px] sm:min-h-[126px] max-h-[146px] select-none cursor-pointer overflow-hidden"
        onClick={handleReplay}
        title={lastBall ? 'Click to replay delivery' : undefined}
        role="img"
        aria-label={
          lastBall
            ? `Ball tracker: ${matchupText}, ${outcome.length}, ${outcome.headline} — ${outcome.subline}`
            : 'Cricket field ready for the next delivery'
        }
      >
        <svg
          viewBox="0 0 660 124"
          preserveAspectRatio="xMidYMid slice"
          className="block h-full w-full"
        >
          <StaticFieldBackdrop />

          {/* Boundary rope glow on FOUR / SIX */}
          <path
            ref={ropeFlashRef}
            d="M 28 0 Q 10 62 28 124"
            fill="none"
            stroke="#0052CC"
            strokeWidth="4"
            opacity="0"
            strokeLinecap="round"
          />

          {/* Bowler popping crease (flashes amber on No Ball) */}
          <line
            ref={creaseRef}
            x1="140"
            y1="80"
            x2="124"
            y2="113"
            className="stroke-white/95 dark:stroke-[#7C827B]"
            strokeWidth="2.2"
          />

          {/* Clean release origin dot */}
          <circle
            ref={releaseMarkerRef}
            cx="112"
            cy="44"
            r="3.2"
            className="fill-white dark:fill-[#D4D4D4]"
            opacity="0.3"
          />

          {/* Striker stumps + flying bails (shatter on WICKET) */}
          <g strokeLinecap="round">
            <line ref={stumpLRef} x1="540" y1="55" x2="540" y2="94" className="stroke-[#92622E] dark:stroke-[#C8A476]" strokeWidth="2.9" />
            <line ref={stumpMRef} x1="546" y1="55" x2="546" y2="94" className="stroke-[#92622E] dark:stroke-[#C8A476]" strokeWidth="2.9" />
            <line ref={stumpRRef} x1="552" y1="55" x2="552" y2="94" className="stroke-[#92622E] dark:stroke-[#C8A476]" strokeWidth="2.9" />
            <line ref={bailLRef} x1="539" y1="54" x2="545" y2="54" className="stroke-[#78350F] dark:stroke-[#FDE68A]" strokeWidth="2.8" />
            <line ref={bailRRef} x1="547" y1="54" x2="553" y2="54" className="stroke-[#78350F] dark:stroke-[#FDE68A]" strokeWidth="2.8" />
          </g>

          {/* Minimalist Cricket Bat (zero players) */}
          <g ref={batGroupRef} transform="translate(492, 42) rotate(-10)">
            {/* Subtle team-colored grip handle */}
            <rect x="-2.2" y="-10" width="4.4" height="17" rx="2.2" fill={battingColor} />
            <line x1="-2.2" y1="-4" x2="2.2" y2="-4" stroke="#FFFFFF" strokeWidth="0.9" opacity="0.6" />
            <line x1="-2.2" y1="0" x2="2.2" y2="0" stroke="#FFFFFF" strokeWidth="0.9" opacity="0.6" />
            {/* Bat shoulders & willow blade */}
            <path
              d="M -5.8 7 Q -6 5 -2.2 5 L 2.2 5 Q 6 5 5.8 7 L 5.8 39 Q 5.8 43 0 43.5 Q -5.8 43 -5.8 39 Z"
              fill="#D4A66F"
              stroke="#8C6232"
              strokeWidth="1"
            />
            {/* Blade spine highlight */}
            <line x1="0" y1="7" x2="0" y2="41" stroke="#F0D0A2" strokeWidth="1.3" opacity="0.7" />
            {/* Sweet-spot impact flash */}
            <rect
              ref={batFlashRef}
              x="-5.8"
              y="22"
              width="11.6"
              height="16"
              rx="2"
              fill="#FFFFFF"
              opacity="0"
            />
          </g>

          {/* Pooled Hawk-Eye pitch bounce marker + expanding ring */}
          <ellipse ref={bounceDotRef} cx="392" cy="96" rx="5.5" ry="2.4" fill="#16A34A" opacity="0" />
          <ellipse ref={bounceRingRef} cx="392" cy="96" rx="5" ry="2" fill="none" className="stroke-white dark:stroke-[#F5F5F5]" strokeWidth="1.9" opacity="0" />

          {/* Pooled bat / stump impact ring */}
          <circle ref={impactRingRef} cx="482" cy="74" r="6" fill="none" stroke="#16A34A" strokeWidth="3" opacity="0" />

          {/* 3 pooled tapered Hawk-Eye ribbon trail paths */}
          <path ref={trailTailRef} fill="none" stroke="#16A34A" strokeWidth="2.2" opacity="0.22" strokeLinecap="round" strokeLinejoin="round" />
          <path ref={trailMidRef} fill="none" stroke="#16A34A" strokeWidth="3.8" opacity="0.48" strokeLinecap="round" strokeLinejoin="round" />
          <path ref={trailHeadRef} fill="none" stroke="#16A34A" strokeWidth="5.4" opacity="0.78" strokeLinecap="round" strokeLinejoin="round" />

          {/* Cricket leather ball with stitched white seam */}
          <g ref={ballRef} transform="translate(112, 44)" opacity="0">
            <circle r="6.4" fill="#DC2626" stroke="#FFFFFF" strokeWidth="1.5" />
            <path d="M-3.4 -2.2 Q0 0 3.4 2.2" fill="none" stroke="#FFFFFF" strokeWidth="1.1" opacity="0.95" />
          </g>
        </svg>

        {/* Centered Google-style delivery result card (GPU transform/opacity, zero React re-renders) */}
        <div className="pointer-events-none absolute inset-x-0 top-2.5 sm:top-3 flex justify-center px-3">
          <div
            ref={resultCardRef}
            style={{
              opacity: 0,
              transform: 'translate3d(0, -6px, 0) scale(0.92)',
              willChange: 'transform, opacity'
            }}
            className={`inline-flex flex-col items-center rounded-xl border px-4 py-1.5 shadow-md ${getResultCardClasses(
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
      </div>
    </div>
  );
}
