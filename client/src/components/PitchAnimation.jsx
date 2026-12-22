import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Eye, EyeOff, RotateCcw } from 'lucide-react';

const STORAGE_KEY = 'kb-show-pitch';
const DURATION_MS = 1120;
const TRAIL_MAX_PTS = 18;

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

function classifyOutcome(ball) {
  if (!ball) {
    return {
      kind: 'idle',
      badge: 'READY',
      headline: 'READY',
      subline: 'Waiting for next delivery',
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

  if (isWicket) {
    return {
      kind: 'wicket',
      badge: 'WICKET',
      headline: 'WICKET!',
      subline: batter ? `${batter} · ${wicketType}` : wicketType,
      runs: totalRuns,
      accent: '#DC2626'
    };
  }
  if (extraType !== 'wide' && (ball.eventTag === 'SIX' || runsBat === 6)) {
    return {
      kind: 'six',
      badge: 'SIX',
      headline: 'SIX!',
      subline: batter ? `${batter} · maximum` : 'Maximum',
      runs: 6,
      accent: '#5B4BC4'
    };
  }
  if (extraType !== 'wide' && (ball.eventTag === 'FOUR' || runsBat === 4)) {
    return {
      kind: 'four',
      badge: 'FOUR',
      headline: 'FOUR!',
      subline: batter ? `${batter} · boundary` : 'Boundary',
      runs: 4,
      accent: '#0052CC'
    };
  }
  if (extraType === 'wide') {
    return {
      kind: 'wide',
      badge: 'WD',
      headline: 'WIDE',
      subline: totalRuns > 1 ? `+${totalRuns} extras` : '+1 extra',
      runs: totalRuns,
      accent: '#D97706'
    };
  }
  if (extraType === 'noball') {
    return {
      kind: 'noball',
      badge: 'NB',
      headline: 'NO BALL',
      subline: runsBat > 0 ? `+${totalRuns} runs · free hit` : '+1 extra · free hit',
      runs: totalRuns,
      accent: '#D97706'
    };
  }
  if (extraType === 'bye' || extraType === 'legbye') {
    const unit = extraType === 'bye' ? 'bye' : 'leg bye';
    return {
      kind: 'run',
      badge: `${totalRuns}${extraType === 'bye' ? 'B' : 'LB'}`,
      headline: `${totalRuns} ${unit.toUpperCase()}${totalRuns === 1 ? '' : 'S'}`,
      subline: batter ? `${batter} · extras` : 'Extras',
      runs: totalRuns,
      accent: '#16A34A'
    };
  }
  if (totalRuns === 0) {
    return {
      kind: 'dot',
      badge: 'DOT',
      headline: 'DOT BALL',
      subline: batter ? `${batter} · no run` : 'No run',
      runs: 0,
      accent: '#DC2626'
    };
  }
  return {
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

const StaticPitchBackdrop = React.memo(function StaticPitchBackdrop() {
  return (
    <>
      <g className="text-[#15803D] dark:text-white">
        <rect x="0" y="0" width="33" height="132" fill="currentColor" opacity="0.05" className="dark:opacity-[0.025]" />
        <rect x="132" y="0" width="33" height="132" fill="currentColor" opacity="0.05" className="dark:opacity-[0.025]" />
        <rect x="264" y="0" width="33" height="132" fill="currentColor" opacity="0.05" className="dark:opacity-[0.025]" />
        <rect x="396" y="0" width="33" height="132" fill="currentColor" opacity="0.05" className="dark:opacity-[0.025]" />
        <rect x="528" y="0" width="33" height="132" fill="currentColor" opacity="0.05" className="dark:opacity-[0.025]" />
      </g>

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

      <path
        d="M 28 0 Q 12 66 28 132"
        fill="none"
        className="stroke-white/85 dark:stroke-[#424E46]"
        strokeWidth="3"
      />

      <polygon
        points="108,88 536,88 568,120 76,120"
        className="fill-[#E4D1B1] stroke-[#CCB38A] dark:fill-[#2B2620] dark:stroke-[#403A30]"
        strokeWidth="1.2"
      />
      <polygon
        points="144,92 496,92 510,115 130,115"
        className="fill-[#D9C29B]/55 dark:fill-[#332D26]/70"
      />

      <line
        x1="490"
        y1="88"
        x2="506"
        y2="120"
        className="stroke-white/95 dark:stroke-[#737872]"
        strokeWidth="2.2"
      />

      <ellipse cx="502" cy="106" rx="14" ry="3.5" fill="#000" opacity="0.18" />
      <ellipse cx="596" cy="106" rx="13" ry="3.2" fill="#000" opacity="0.15" />

      <g className="stroke-[#92622E] dark:stroke-[#C8A476]" strokeWidth="2.6" strokeLinecap="round">
        <line x1="118" y1="68" x2="118" y2="100" />
        <line x1="123" y1="68" x2="123" y2="100" />
        <line x1="128" y1="68" x2="128" y2="100" />
        <line x1="117" y1="67" x2="129" y2="67" strokeWidth="2.2" />
      </g>
    </>
  );
});

// Pure zero-allocation physics sampler writing directly into reusable `out` object.
function sampleDeliveryInto(out, kind, runs, p) {
  const releaseP = 0.16;
  const bounceP = kind === 'wide' ? 0.44 : 0.36;
  const contactP = kind === 'wicket' ? 0.52 : 0.48;

  const runT = clamp01(p / releaseP);
  const runEnd = kind === 'noball' ? 140 : 108;
  out.bowlerX = 62 + easeInOutQuad(runT) * (runEnd - 62);
  out.stride = p < releaseP ? Math.sin(p * 62) * 8 : 0;
  out.armAngle =
    p < releaseP
      ? -145 + easeInOutQuad(runT) * 155
      : 10 + easeOutCubic(clamp01((p - releaseP) / 0.24)) * 102;

  const armLength = 21;
  const releaseRad = ((10 - 90) * Math.PI) / 180;
  const handX = runEnd + 4 + Math.cos(releaseRad) * armLength;
  const handY = 58 + Math.sin(releaseRad) * armLength;

  const pitchX = kind === 'six' ? 404 : kind === 'four' ? 414 : kind === 'wide' ? 424 : kind === 'wicket' ? 432 : 416;
  const pitchY = kind === 'wide' ? 88 : kind === 'four' ? 101 : 100;
  const contactX = kind === 'wicket' ? 528 : kind === 'wide' ? 520 : 478;
  const contactY = kind === 'wide' ? 54 : 81;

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
  out.hasBounced = p >= bounceP;

  if (kind === 'noball' && p >= releaseP - 0.05 && p <= 0.85) {
    out.noBallFlash = p < 0.45 ? 1 : clamp01(1 - (p - 0.45) / 0.4);
  }

  if (p < releaseP) {
    const rad = ((out.armAngle - 90) * Math.PI) / 180;
    out.x = out.bowlerX + 4 + Math.cos(rad) * armLength;
    out.y = 58 + Math.sin(rad) * armLength;
  } else if (p < bounceP) {
    const t = clamp01((p - releaseP) / (bounceP - releaseP));
    quadBezierInto(out, handX, handY, (handX + pitchX) * 0.5, Math.min(handY, pitchY) - 18, pitchX, pitchY, t);
  } else if (p < contactP) {
    const t = clamp01((p - bounceP) / (contactP - bounceP));
    quadBezierInto(out, pitchX, pitchY, (pitchX + contactX) * 0.5, Math.min(pitchY, contactY) - 10, contactX, contactY, t);
    out.bounceRipple = clamp01((p - bounceP) / 0.2);
  } else {
    out.bounceRipple = 1;
    const outT = clamp01((p - contactP) / (1 - contactP));

    if (kind === 'wicket') {
      out.stumpsBroken = easeOutCubic(clamp01(outT * 1.6));
      out.impactRipple = clamp01(outT / 0.45);
      quadBezierInto(out, contactX, contactY, 558, 66, 590, 86, easeOutCubic(outT));
    } else if (kind === 'wide') {
      quadBezierInto(out, contactX, contactY, 558, 50, 592, 68, easeOutCubic(outT));
    } else if (kind === 'six') {
      out.impactRipple = clamp01(outT / 0.36);
      quadBezierInto(out, contactX, contactY, 248, -32, 14, 56, clamp01(outT / 0.9));
      if (outT > 0.88) out.ballOpacity = Math.max(0.15, 1 - (outT - 0.88) / 0.12);
      if (outT > 0.65) out.boundaryFlash = clamp01((outT - 0.65) / 0.35);
    } else if (kind === 'four') {
      out.impactRipple = clamp01(outT / 0.32);
      const driveT = easeOutCubic(clamp01(outT / 0.86));
      if (driveT < 0.42) {
        quadBezierInto(out, contactX, contactY, 382, 78, 294, 103, driveT / 0.42);
      } else {
        quadBezierInto(out, 294, 103, 158, 94, 22, 101, (driveT - 0.42) / 0.58);
      }
      if (outT > 0.62) out.boundaryFlash = clamp01((outT - 0.62) / 0.38);
    } else if (kind === 'dot') {
      out.impactRipple = clamp01(outT / 0.3);
      quadBezierInto(out, contactX, contactY, 454, 92, 438, 103, easeOutCubic(outT));
    } else {
      out.impactRipple = clamp01(outT / 0.3);
      const dist = runs >= 3 ? 116 : runs === 2 ? 205 : 292;
      quadBezierInto(out, contactX, contactY, (contactX + dist) * 0.5, runs >= 2 ? 84 : 94, dist, 102, easeOutCubic(outT));
    }
  }

  let batAngle = -14;
  if (kind === 'wide') {
    batAngle = -26;
  } else if (p >= 0.2 && p < 0.38) {
    batAngle = -14 - easeInOutQuad(clamp01((p - 0.2) / 0.18)) * 42;
  } else if (p >= 0.38 && p < contactP) {
    const meetAngle = kind === 'dot' ? 20 : kind === 'wicket' ? 14 : 46;
    batAngle = -56 + easeInOutQuad(clamp01((p - 0.38) / (contactP - 0.38))) * (meetAngle + 56);
  } else if (p >= contactP) {
    const meetAngle = kind === 'dot' ? 20 : kind === 'wicket' ? 14 : 46;
    const endAngle = kind === 'six' ? 124 : kind === 'four' ? 94 : kind === 'wicket' ? 24 : kind === 'dot' ? 18 : 66;
    batAngle = meetAngle + easeOutCubic(clamp01((p - contactP) / 0.24)) * (endAngle - meetAngle);
  }
  out.batAngle = batAngle;
}

export default function PitchAnimation({
  lastBall = null,
  battingColor = '#0052CC',
  bowlingColor = '#DC2626',
  matchStatus = 'live'
}) {
  const [visible, setVisible] = useState(readInitialVisibility);
  const [replayNonce, setReplayNonce] = useState(0);

  const rafRef = useRef(null);
  const completedKeyRef = useRef(null);
  const matchStatusRef = useRef(matchStatus);
  matchStatusRef.current = matchStatus;

  // Direct DOM refs — zero React re-renders during the 60fps animation loop.
  const bowlerRef = useRef(null);
  const bowlerShadowRef = useRef(null);
  const bowlerLegARef = useRef(null);
  const bowlerLegBRef = useRef(null);
  const bowlerArmRef = useRef(null);
  const batRef = useRef(null);
  const stumpLRef = useRef(null);
  const stumpMRef = useRef(null);
  const stumpRRef = useRef(null);
  const bailLRef = useRef(null);
  const bailRRef = useRef(null);
  const creaseRef = useRef(null);
  const ropeFlashRef = useRef(null);
  const bounceDotRef = useRef(null);
  const bounceRingRef = useRef(null);
  const impactRingRef = useRef(null);
  const trailTailRef = useRef(null);
  const trailMidRef = useRef(null);
  const trailHeadRef = useRef(null);
  const ballRef = useRef(null);
  const resultCardRef = useRef(null);

  // Reusable typed scratch buffers (zero GC per frame).
  const frameScratchRef = useRef({
    x: 0,
    y: 0,
    bowlerX: 62,
    stride: 0,
    armAngle: -145,
    batAngle: -14,
    pitchX: 416,
    pitchY: 100,
    contactX: 478,
    contactY: 81,
    bounceRipple: 0,
    impactRipple: 0,
    stumpsBroken: 0,
    boundaryFlash: 0,
    noBallFlash: 0,
    ballOpacity: 1,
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
      trailMidRef.current.setAttribute('d', len > split1 ? buildPathSlice(xs, ys, split1 - 1, Math.min(split2, len - 1)) : '');
    }
    if (trailHeadRef.current) {
      trailHeadRef.current.setAttribute('stroke', accent);
      trailHeadRef.current.setAttribute('d', len > split2 ? buildPathSlice(xs, ys, split2 - 1, len - 1) : '');
    }
  }, []);

  const populateSettledTrail = useCallback((kind, runs) => {
    const s = frameScratchRef.current;
    const xs = trailXRef.current;
    const ys = trailYRef.current;
    const count = TRAIL_MAX_PTS;
    for (let i = 0; i < count; i += 1) {
      const p = 0.16 + (i / (count - 1)) * 0.84;
      sampleDeliveryInto(s, kind, runs, p);
      xs[i] = s.x;
      ys[i] = s.y;
    }
    trailLenRef.current = count;
  }, []);

  const applyFrame = useCallback((p, kind, runs, accent, showBall) => {
    const s = frameScratchRef.current;
    sampleDeliveryInto(s, kind, runs, showBall ? p : 0);

    bowlerRef.current?.setAttribute('transform', `translate(${s.bowlerX.toFixed(1)}, 104)`);
    bowlerShadowRef.current?.setAttribute('cx', s.bowlerX.toFixed(1));
    bowlerLegARef.current?.setAttribute('x1', (-4 + s.stride * 0.7).toFixed(1));
    bowlerLegBRef.current?.setAttribute('x1', (5 - s.stride * 0.7).toFixed(1));
    bowlerArmRef.current?.setAttribute('transform', `translate(4, -46) rotate(${s.armAngle.toFixed(1)})`);
    batRef.current?.setAttribute('transform', `translate(-8, -40) rotate(${s.batAngle.toFixed(1)})`);

    const sb = s.stumpsBroken;
    stumpLRef.current?.setAttribute('transform', `rotate(${(sb * -28).toFixed(1)} 526 101)`);
    stumpMRef.current?.setAttribute(
      'transform',
      `translate(${(sb * 12).toFixed(1)} ${(sb * -4).toFixed(1)}) rotate(${(sb * 52).toFixed(1)} 532 101)`
    );
    stumpRRef.current?.setAttribute('transform', `rotate(${(sb * 36).toFixed(1)} 538 101)`);
    bailLRef.current?.setAttribute(
      'transform',
      `translate(${(sb * -22).toFixed(1)} ${(sb * -34 + sb * sb * 18).toFixed(1)}) rotate(${(sb * -155).toFixed(1)} 528 61)`
    );
    bailRRef.current?.setAttribute(
      'transform',
      `translate(${(sb * 28).toFixed(1)} ${(sb * -36 + sb * sb * 20).toFixed(1)}) rotate(${(sb * 170).toFixed(1)} 536 61)`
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
        ropeFlashRef.current.setAttribute('opacity', ((1 - s.boundaryFlash * 0.4) * 0.8).toFixed(2));
      } else {
        ropeFlashRef.current.setAttribute('opacity', '0');
      }
    }

    if (bounceDotRef.current) {
      if (showBall && s.hasBounced) {
        bounceDotRef.current.setAttribute('cx', s.pitchX.toFixed(1));
        bounceDotRef.current.setAttribute('cy', (s.pitchY + 1).toFixed(1));
        bounceDotRef.current.setAttribute('fill', kind === 'dot' ? '#64748B' : accent);
        bounceDotRef.current.setAttribute('opacity', '0.72');
      } else {
        bounceDotRef.current.setAttribute('opacity', '0');
      }
    }

    if (bounceRingRef.current) {
      if (showBall && s.hasBounced && s.bounceRipple < 1) {
        bounceRingRef.current.setAttribute('cx', s.pitchX.toFixed(1));
        bounceRingRef.current.setAttribute('cy', (s.pitchY + 1).toFixed(1));
        bounceRingRef.current.setAttribute('rx', (5 + s.bounceRipple * 22).toFixed(1));
        bounceRingRef.current.setAttribute('ry', (2 + s.bounceRipple * 6).toFixed(1));
        bounceRingRef.current.setAttribute('opacity', ((1 - s.bounceRipple) * 0.85).toFixed(2));
      } else {
        bounceRingRef.current.setAttribute('opacity', '0');
      }
    }

    if (impactRingRef.current) {
      if (showBall && s.impactRipple > 0 && s.impactRipple < 1) {
        impactRingRef.current.setAttribute('cx', s.contactX.toFixed(1));
        impactRingRef.current.setAttribute('cy', s.contactY.toFixed(1));
        impactRingRef.current.setAttribute('r', (6 + s.impactRipple * 26).toFixed(1));
        impactRingRef.current.setAttribute('stroke', accent);
        impactRingRef.current.setAttribute('stroke-width', (3 * (1 - s.impactRipple * 0.5)).toFixed(2));
        impactRingRef.current.setAttribute('opacity', (1 - s.impactRipple).toFixed(2));
      } else {
        impactRingRef.current.setAttribute('opacity', '0');
      }
    }

    if (ballRef.current) {
      if (showBall) {
        ballRef.current.setAttribute('transform', `translate(${s.x.toFixed(1)}, ${s.y.toFixed(1)})`);
        ballRef.current.setAttribute('opacity', s.ballOpacity.toFixed(2));
      } else {
        ballRef.current.setAttribute('opacity', '0');
      }
    }

    if (resultCardRef.current) {
      if (!showBall || p < 0.49) {
        resultCardRef.current.style.opacity = '0';
        resultCardRef.current.style.transform = 'translate3d(0, -6px, 0) scale(0.92)';
      } else {
        const reveal = easeOutCubic(clamp01((p - 0.49) / 0.16));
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

    const { kind, runs, accent } = outcome;

    if (!hasBall) {
      trailLenRef.current = 0;
      writeTrails(accent, 0);
      applyFrame(0, kind, runs, accent, false);
      completedKeyRef.current = ballKey;
      return undefined;
    }

    const snapToEnd = () => {
      populateSettledTrail(kind, runs);
      writeTrails(accent, trailLenRef.current);
      applyFrame(1, kind, runs, accent, true);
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
    applyFrame(0, kind, runs, accent, true);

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

      applyFrame(p, kind, runs, accent, true);

      if (p >= 0.16) {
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

  // Keep unmount clean.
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
                <span className="hidden sm:inline text-[#64748B] dark:text-[#9E9E9E]">
                  {' '}· {outcome.headline.charAt(0) + outcome.headline.slice(1).toLowerCase()}
                </span>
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
          <StaticPitchBackdrop />

          {/* Boundary flash glow on FOUR / SIX */}
          <path
            ref={ropeFlashRef}
            d="M 28 0 Q 12 66 28 132"
            fill="none"
            stroke="#0052CC"
            strokeWidth="4"
            opacity="0"
            strokeLinecap="round"
          />

          {/* Bowler popping crease (flashes amber on No Ball) */}
          <line
            ref={creaseRef}
            x1="146"
            y1="88"
            x2="132"
            y2="120"
            className="stroke-white/95 dark:stroke-[#737872]"
            strokeWidth="2.2"
          />

          {/* Bowler ground shadow */}
          <ellipse ref={bowlerShadowRef} cx="62" cy="106" rx="14" ry="3.5" fill="#000" opacity="0.18" />

          {/* Striker stumps + flying bails */}
          <g strokeLinecap="round">
            <line ref={stumpLRef} x1="526" y1="62" x2="526" y2="101" className="stroke-[#92622E] dark:stroke-[#C8A476]" strokeWidth="2.9" />
            <line ref={stumpMRef} x1="532" y1="62" x2="532" y2="101" className="stroke-[#92622E] dark:stroke-[#C8A476]" strokeWidth="2.9" />
            <line ref={stumpRRef} x1="538" y1="62" x2="538" y2="101" className="stroke-[#92622E] dark:stroke-[#C8A476]" strokeWidth="2.9" />
            <line ref={bailLRef} x1="525" y1="61" x2="531" y2="61" className="stroke-[#78350F] dark:stroke-[#FDE68A]" strokeWidth="2.8" />
            <line ref={bailRRef} x1="533" y1="61" x2="539" y2="61" className="stroke-[#78350F] dark:stroke-[#FDE68A]" strokeWidth="2.8" />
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
          <g ref={bowlerRef} transform="translate(62, 104)">
            <line ref={bowlerLegARef} x1="-4" y1="-1" x2="0" y2="-26" className="stroke-[#1E293B] dark:stroke-[#E5E5E5]" strokeWidth="5.2" strokeLinecap="round" />
            <line ref={bowlerLegBRef} x1="5" y1="-1" x2="2" y2="-26" className="stroke-[#475569] dark:stroke-[#A3A3A3]" strokeWidth="4.8" strokeLinecap="round" />
            <line x1="1" y1="-27" x2="5" y2="-47" stroke={bowlingColor} strokeWidth="10.5" strokeLinecap="round" />
            <circle cx="6.5" cy="-57" r="6" className="fill-[#1E293B] dark:fill-[#F5F5F5]" />
            <line x1="5" y1="-44" x2="18" y2="-36" className="stroke-[#334155] dark:stroke-[#BDBDBD]" strokeWidth="3.8" strokeLinecap="round" />
            <g ref={bowlerArmRef} transform="translate(4, -46) rotate(-145)">
              <line x1="0" y1="0" x2="0" y2="-21" className="stroke-[#1E293B] dark:stroke-[#F5F5F5]" strokeWidth="4" strokeLinecap="round" />
            </g>
          </g>

          {/* Batter & Willow Bat */}
          <g transform="translate(502, 104)">
            <line x1="-5" y1="-1" x2="-2" y2="-26" className="stroke-white dark:stroke-[#F0F0F0]" strokeWidth="5.8" strokeLinecap="round" />
            <line x1="6" y1="-1" x2="2" y2="-26" className="stroke-[#E2E8F0] dark:stroke-[#BDBDBD]" strokeWidth="5.4" strokeLinecap="round" />
            <line x1="0" y1="-27" x2="-3" y2="-47" stroke={battingColor} strokeWidth="10.5" strokeLinecap="round" />
            <circle cx="-4.5" cy="-58" r="6.3" className="fill-[#0F172A] dark:fill-[#F5F5F5]" />
            <path d="M-10 -58 L-15 -56.5" className="stroke-[#64748B] dark:stroke-[#737373]" strokeWidth="2.2" strokeLinecap="round" />
            <g ref={batRef} transform="translate(-8, -40) rotate(-14)">
              <line x1="0" y1="0" x2="-3" y2="9" className="stroke-[#334155] dark:stroke-[#D4D4D4]" strokeWidth="3.6" strokeLinecap="round" />
              <line x1="-3" y1="9" x2="-4.5" y2="20" className="stroke-[#0F172A] dark:stroke-[#A3A3A3]" strokeWidth="3.2" strokeLinecap="round" />
              <rect x="-8.6" y="19" width="8" height="26" rx="1.8" fill="#C89B65" stroke="#8D6333" strokeWidth="1" />
            </g>
          </g>

          {/* Pooled Hawk-Eye pitch bounce marker + ripple */}
          <ellipse ref={bounceDotRef} cx="416" cy="101" rx="5" ry="2.2" fill="#16A34A" opacity="0" />
          <ellipse ref={bounceRingRef} cx="416" cy="101" rx="5" ry="2" fill="none" className="stroke-white dark:stroke-[#F5F5F5]" strokeWidth="1.8" opacity="0" />

          {/* Pooled impact ring */}
          <circle ref={impactRingRef} cx="478" cy="81" r="6" fill="none" stroke="#16A34A" strokeWidth="3" opacity="0" />

          {/* 3 pooled tapered ribbon paths (instead of 22 dynamic SVG nodes) */}
          <path ref={trailTailRef} fill="none" stroke="#16A34A" strokeWidth="2" opacity="0.22" strokeLinecap="round" strokeLinejoin="round" />
          <path ref={trailMidRef} fill="none" stroke="#16A34A" strokeWidth="3.6" opacity="0.46" strokeLinecap="round" strokeLinejoin="round" />
          <path ref={trailHeadRef} fill="none" stroke="#16A34A" strokeWidth="5.2" opacity="0.72" strokeLinecap="round" strokeLinejoin="round" />

          {/* Leather cricket ball */}
          <g ref={ballRef} transform="translate(100, 50)" opacity="0">
            <circle r="6" fill="#DC2626" stroke="#FFFFFF" strokeWidth="1.4" />
            <path d="M-3.2 -2.2 Q0 0 3.2 2.2" fill="none" stroke="#FFFFFF" strokeWidth="1" opacity="0.95" />
          </g>
        </svg>

        {/* Result overlay card revealed via GPU transform/opacity (no React render) */}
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
