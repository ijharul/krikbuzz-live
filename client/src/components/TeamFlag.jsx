import React from 'react';

const FLAG_TITLES = {
  IND: 'India',
  AUS: 'Australia',
  ENG: 'England',
  PAK: 'Pakistan',
  SA: 'South Africa',
  NZ: 'New Zealand',
  SL: 'Sri Lanka',
  WI: 'West Indies',
  BAN: 'Bangladesh',
  AFG: 'Afghanistan',
  MI: 'Mumbai Indians',
  CSK: 'Chennai Super Kings',
  RCB: 'Royal Challengers Bengaluru',
  KKR: 'Kolkata Knight Riders'
};

const SIZE_MAP = {
  xs: { w: 18, h: 12, text: 'text-[8px]' },
  sm: { w: 24, h: 16, text: 'text-[9px]' },
  md: { w: 30, h: 20, text: 'text-[10px]' },
  lg: { w: 38, h: 25, text: 'text-[11px]' }
};

function renderFlagSvg(code, w, h) {
  switch (code) {
    case 'IND':
      return (
        <svg width={w} height={h} viewBox="0 0 36 24" aria-hidden="true" className="block">
          <rect width="36" height="8" y="0" fill="#FF9933" />
          <rect width="36" height="8" y="8" fill="#FFFFFF" />
          <rect width="36" height="8" y="16" fill="#138808" />
          <circle cx="18" cy="12" r="2.8" fill="none" stroke="#000080" strokeWidth="0.7" />
          <circle cx="18" cy="12" r="0.6" fill="#000080" />
          {[0, 30, 60, 90, 120, 150].map((deg) => (
            <line
              key={deg}
              x1="18"
              y1="9.4"
              x2="18"
              y2="14.6"
              stroke="#000080"
              strokeWidth="0.35"
              transform={`rotate(${deg} 18 12)`}
            />
          ))}
        </svg>
      );

    case 'AUS':
      return (
        <svg width={w} height={h} viewBox="0 0 36 24" aria-hidden="true" className="block">
          <rect width="36" height="24" fill="#012169" />
          {/* Simplified Union Jack canton */}
          <rect width="18" height="12" fill="#012169" />
          <path d="M0 0L18 12M18 0L0 12" stroke="#FFFFFF" strokeWidth="2.4" />
          <path d="M0 0L18 12M18 0L0 12" stroke="#C8102E" strokeWidth="1.2" />
          <path d="M9 0V12M0 6H18" stroke="#FFFFFF" strokeWidth="3.6" />
          <path d="M9 0V12M0 6H18" stroke="#C8102E" strokeWidth="2" />
          {/* Commonwealth Star */}
          <circle cx="9" cy="18" r="2.1" fill="#FFFFFF" />
          {/* Southern Cross */}
          <circle cx="27" cy="5.5" r="1.15" fill="#FFFFFF" />
          <circle cx="23.5" cy="10" r="1.15" fill="#FFFFFF" />
          <circle cx="30.5" cy="9.5" r="1.15" fill="#FFFFFF" />
          <circle cx="27" cy="18" r="1.25" fill="#FFFFFF" />
          <circle cx="29.4" cy="13.2" r="0.7" fill="#FFFFFF" />
        </svg>
      );

    case 'ENG':
      return (
        <svg width={w} height={h} viewBox="0 0 36 24" aria-hidden="true" className="block">
          <rect width="36" height="24" fill="#FFFFFF" />
          <path d="M18 0V24M0 12H36" stroke="#CE1124" strokeWidth="4.6" />
        </svg>
      );

    case 'PAK':
      return (
        <svg width={w} height={h} viewBox="0 0 36 24" aria-hidden="true" className="block">
          <rect width="36" height="24" fill="#01411C" />
          <rect width="9" height="24" fill="#FFFFFF" />
          <circle cx="23" cy="12" r="5.5" fill="#FFFFFF" />
          <circle cx="24.6" cy="10.8" r="4.8" fill="#01411C" />
          <polygon points="26.5,7.8 27.2,9.7 29.1,9.7 27.5,10.8 28.1,12.7 26.5,11.6 24.9,12.7 25.5,10.8 23.9,9.7 25.8,9.7" fill="#FFFFFF" />
        </svg>
      );

    case 'SA':
      return (
        <svg width={w} height={h} viewBox="0 0 36 24" aria-hidden="true" className="block">
          <rect width="36" height="12" y="0" fill="#E03C31" />
          <rect width="36" height="12" y="12" fill="#001489" />
          <path d="M0 0L16 12L0 24" fill="none" stroke="#FFFFFF" strokeWidth="6" />
          <path d="M14 12H36" stroke="#FFFFFF" strokeWidth="6.4" />
          <path d="M0 0L16 12L0 24M14 12H36" fill="none" stroke="#007749" strokeWidth="4.2" />
          <polygon points="0,3 11,12 0,21" fill="#000000" stroke="#FFB81C" strokeWidth="1.6" />
        </svg>
      );

    case 'NZ':
      return (
        <svg width={w} height={h} viewBox="0 0 36 24" aria-hidden="true" className="block">
          <rect width="36" height="24" fill="#00247D" />
          <path d="M0 0L18 12M18 0L0 12" stroke="#FFFFFF" strokeWidth="2.4" />
          <path d="M0 0L18 12M18 0L0 12" stroke="#CC142B" strokeWidth="1.2" />
          <path d="M9 0V12M0 6H18" stroke="#FFFFFF" strokeWidth="3.6" />
          <path d="M9 0V12M0 6H18" stroke="#CC142B" strokeWidth="2" />
          <circle cx="27" cy="5.8" r="1.2" fill="#CC142B" stroke="#FFFFFF" strokeWidth="0.6" />
          <circle cx="23.8" cy="10.2" r="1.2" fill="#CC142B" stroke="#FFFFFF" strokeWidth="0.6" />
          <circle cx="30.2" cy="9.8" r="1.2" fill="#CC142B" stroke="#FFFFFF" strokeWidth="0.6" />
          <circle cx="27" cy="18" r="1.35" fill="#CC142B" stroke="#FFFFFF" strokeWidth="0.6" />
        </svg>
      );

    case 'MI':
      return (
        <svg width={w} height={h} viewBox="0 0 36 24" aria-hidden="true" className="block">
          <rect width="36" height="24" fill="#004BA0" />
          <rect width="36" height="4" y="20" fill="#D1AB3E" />
          <text x="18" y="14.5" textAnchor="middle" fill="#FFFFFF" fontSize="10" fontWeight="800" fontFamily="Inter, sans-serif">
            MI
          </text>
        </svg>
      );

    case 'CSK':
      return (
        <svg width={w} height={h} viewBox="0 0 36 24" aria-hidden="true" className="block">
          <rect width="36" height="24" fill="#F9CD05" />
          <rect width="36" height="4" y="20" fill="#0052CC" />
          <text x="18" y="14.5" textAnchor="middle" fill="#0B1B32" fontSize="9.5" fontWeight="800" fontFamily="Inter, sans-serif">
            CSK
          </text>
        </svg>
      );

    case 'RCB':
      return (
        <svg width={w} height={h} viewBox="0 0 36 24" aria-hidden="true" className="block">
          <rect width="36" height="24" fill="#B91C1C" />
          <rect width="36" height="4" y="20" fill="#D4AF37" />
          <text x="18" y="14.5" textAnchor="middle" fill="#FFFFFF" fontSize="9.5" fontWeight="800" fontFamily="Inter, sans-serif">
            RCB
          </text>
        </svg>
      );

    case 'KKR':
      return (
        <svg width={w} height={h} viewBox="0 0 36 24" aria-hidden="true" className="block">
          <rect width="36" height="24" fill="#3B235D" />
          <rect width="36" height="4" y="20" fill="#D4AF37" />
          <text x="18" y="14.5" textAnchor="middle" fill="#F7D774" fontSize="9.5" fontWeight="800" fontFamily="Inter, sans-serif">
            KKR
          </text>
        </svg>
      );

    default:
      return null;
  }
}

export default function TeamFlag({ code, name, color = '#0052CC', size = 'sm', className = '' }) {
  const normalized = String(code || '').trim().toUpperCase();
  const dims = SIZE_MAP[size] || SIZE_MAP.sm;
  const svg = renderFlagSvg(normalized, dims.w, dims.h);
  const label = name || FLAG_TITLES[normalized] || normalized || 'Team';

  if (svg) {
    return (
      <span
        role="img"
        aria-label={`${label} flag`}
        title={label}
        className={`inline-flex shrink-0 overflow-hidden rounded-[3px] ring-1 ring-black/15 dark:ring-white/15 ${className}`}
        style={{ width: dims.w, height: dims.h }}
      >
        {svg}
      </span>
    );
  }

  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={`inline-flex shrink-0 items-center justify-center rounded-[3px] font-bold tracking-wide text-white ${dims.text} ${className}`}
      style={{ width: dims.w, height: dims.h, backgroundColor: color }}
    >
      {(normalized || 'TM').slice(0, 3)}
    </span>
  );
}
