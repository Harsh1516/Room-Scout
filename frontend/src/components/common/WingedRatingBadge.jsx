import { useId } from 'react';

/**
 * WingedRatingBadge
 * Renders crisp SVG line-art wings with layered depth shadows, darker inner plumage,
 * a geometric lining-numeral rating value, and a metallic gold "RATING" label.
 */
function LineArtWing({ mirrored = false }) {
  const uid = useId().replace(/:/g, '');
  const outerGradId = `wingOuter_${uid}`;
  const midGradId = `wingMid_${uid}`;
  const innerGradId = `wingInner_${uid}`;
  const collarGradId = `wingCollar_${uid}`;
  const shadowId = `wingShadow_${uid}`;

  return (
    <svg
      viewBox="0 0 130 96"
      fill="none"
      aria-hidden="true"
      className={`w-[56px] sm:w-[70px] h-auto block pointer-events-none select-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.16)] ${
        mirrored ? '-scale-x-100' : ''
      }`}
    >
      <defs>
        <linearGradient id={outerGradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="65%" stopColor="#f4f4f5" />
          <stop offset="100%" stopColor="#d4d4d8" />
        </linearGradient>
        <linearGradient id={midGradId} x1="15%" y1="20%" x2="100%" y2="85%">
          <stop offset="0%" stopColor="#f4f4f5" />
          <stop offset="55%" stopColor="#a1a1aa" />
          <stop offset="100%" stopColor="#3f3f46" />
        </linearGradient>
        <linearGradient id={innerGradId} x1="10%" y1="15%" x2="100%" y2="90%">
          <stop offset="0%" stopColor="#d4d4d8" />
          <stop offset="55%" stopColor="#52525b" />
          <stop offset="100%" stopColor="#18181b" />
        </linearGradient>
        <linearGradient id={collarGradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#e4e4e7" />
          <stop offset="50%" stopColor="#52525b" />
          <stop offset="100%" stopColor="#09090b" />
        </linearGradient>
        <filter id={shadowId} x="-10%" y="-10%" width="125%" height="125%">
          <feDropShadow dx="0" dy="0.9" stdDeviation="0.9" floodColor="#000000" floodOpacity="0.28" />
        </filter>
      </defs>

      {/* Layer 1 (Back): Outer primary & secondary flight feathers — closed tapered blades */}
      <g fill={`url(#${outerGradId})`} stroke="#18181b" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round">
        {/* 1. Topmost primary */}
        <path d="M 2 4 C 16 19, 36 30, 62 36 L 60 41 C 32 34, 12 21, 2 4 Z" />
        {/* 2. 2nd primary */}
        <path d="M 6 28 C 20 34, 38 38, 60 39 L 58 45 C 34 44, 17 38, 6 28 Z" />
        {/* 3. 3rd primary */}
        <path d="M 15 47 C 29 50, 46 50, 64 47 L 62 52 C 42 56, 26 54, 15 47 Z" />
        {/* 4. 4th primary */}
        <path d="M 25 60 C 39 60, 54 57, 69 52 L 67 57 C 51 64, 36 65, 25 60 Z" />
        {/* 5. 5th primary */}
        <path d="M 34 71 C 48 69, 61 64, 75 56 L 73 61 C 58 70, 45 74, 34 71 Z" />
        {/* 6. 6th primary */}
        <path d="M 47 81 C 59 77, 70 70, 81 60 L 79 65 C 67 76, 56 82, 47 81 Z" />
        {/* 7. 7th primary */}
        <path d="M 59 88 C 69 82, 78 74, 87 64 L 85 69 C 75 80, 66 86, 59 88 Z" />
        {/* 8. 8th primary */}
        <path d="M 73 92 C 81 85, 88 76, 94 67 L 92 72 C 85 82, 79 88, 73 92 Z" />
        {/* 9. 9th primary */}
        <path d="M 86 92 C 92 84, 96 76, 101 69 L 99 74 C 94 82, 90 88, 86 92 Z" />
        {/* 10–12. Inner tail feathers */}
        <path d="M 98 90 C 102 83, 105 77, 107 71 L 106 76 C 103 82, 101 87, 98 90 Z" />
        <path d="M 108 89 C 110 83, 112 78, 113 73 L 112 78 C 111 83, 110 86, 108 89 Z" />
        <path d="M 115 91 C 116 86, 117 81, 117 77 L 118 82 C 117 86, 116 89, 115 91 Z" />
      </g>

      {/* Layer 2: 2nd upper stepped crest & mid-wing overlapping leaf coverts */}
      <g
        fill={`url(#${midGradId})`}
        stroke="#09090b"
        strokeWidth="1.1"
        strokeLinecap="round"
        strokeLinejoin="round"
        filter={`url(#${shadowId})`}
      >
        {/* 2nd crest tip */}
        <path d="M 41 18 C 50 28, 63 35, 78 38 L 72 43 C 56 39, 46 30, 41 18 Z" />
        {/* Mid-wing leaf coverts */}
        <path d="M 41 42 C 51 40, 62 41, 71 45 C 61 49, 50 48, 41 42 Z" />
        <path d="M 48 51 C 59 48, 70 48, 79 52 C 69 56, 57 56, 48 51 Z" />
        <path d="M 56 60 C 67 56, 77 55, 86 58 C 76 63, 65 64, 56 60 Z" />
        <path d="M 66 68 C 76 63, 86 61, 93 64 C 84 69, 74 71, 66 68 Z" />
        <path d="M 76 75 C 85 69, 93 67, 99 69 C 91 75, 83 77, 76 75 Z" />
        <path d="M 87 81 C 94 75, 100 72, 105 74 C 98 79, 92 82, 87 81 Z" />
      </g>

      {/* Layer 3: Darker inner covert petal row with layered drop shadow */}
      <g
        fill={`url(#${innerGradId})`}
        stroke="#09090b"
        strokeWidth="1.15"
        strokeLinecap="round"
        strokeLinejoin="round"
        filter={`url(#${shadowId})`}
      >
        <path d="M 55 37 C 66 36, 79 38, 89 43 C 77 45, 65 43, 55 37 Z" />
        <path d="M 68 45 C 79 43, 90 44, 99 48 C 88 51, 77 50, 68 45 Z" />
        <path d="M 77 52 C 88 49, 98 50, 107 53 C 96 57, 86 56, 77 52 Z" />
        <path d="M 86 60 C 96 56, 105 56, 112 59 C 103 64, 94 64, 86 60 Z" />
        <path d="M 95 67 C 103 63, 110 62, 115 65 C 108 69, 101 70, 95 67 Z" />
        <path d="M 103 74 C 109 70, 114 68, 118 71 C 113 75, 108 76, 103 74 Z" />
      </g>

      {/* Layer 4 (Front): Smooth S-curved inner shoulder collar with shadow */}
      <path
        d="M 74 34 C 83 42, 98 46, 110 53 C 122 60, 127 71, 122 83 C 120 88, 122 92, 126 95 C 118 90, 116 84, 117 77 C 119 67, 113 58, 101 52 C 89 46, 79 41, 74 34 Z"
        fill={`url(#${collarGradId})`}
        stroke="#09090b"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
        filter={`url(#${shadowId})`}
      />

      {/* Subtle feather vane spine lines */}
      <g stroke="#3f3f46" strokeWidth="0.65" strokeLinecap="round" strokeOpacity="0.65">
        <path d="M 8 11 C 22 23, 38 32, 57 38" />
        <path d="M 13 32 C 26 38, 41 42, 57 42" />
        <path d="M 21 49 C 34 52, 48 52, 62 49" />
        <path d="M 31 61 C 43 61, 55 59, 67 54" />
        <path d="M 40 70 C 51 69, 62 65, 73 59" />
        <path d="M 52 79 C 61 77, 70 72, 79 63" />
        <path d="M 64 85 C 72 81, 79 75, 85 67" />
        <path d="M 77 88 C 83 83, 88 77, 92 70" />
        <path d="M 46 24 C 54 31, 63 36, 73 40" />
      </g>
    </svg>
  );
}

export function WingedRatingBadge({ rating, className = '' }) {
  const displayValue = rating || 'New';

  return (
    <div
      className={`inline-flex items-end justify-center gap-2 sm:gap-3 select-none ${className}`}
      aria-label={`Rating: ${displayValue}`}
    >
      {/* Left Wing */}
      <div className="shrink-0">
        <LineArtWing />
      </div>

      {/* Centered Rating Value & Label */}
      <div className="flex flex-col items-center justify-center py-1.5 text-center shrink-0">
        <span
          className={`font-black leading-none bg-gradient-to-b from-slate-950 via-slate-800 to-slate-600 bg-clip-text text-transparent drop-shadow-[0_1px_1px_rgba(255,255,255,0.9)] ${
            rating
              ? 'text-[17px] sm:text-[20px] tracking-[-0.04em] tabular-nums'
              : 'text-[13px] sm:text-[14px] tracking-tight uppercase'
          }`}
        >
          {displayValue}
        </span>
        <span className="text-[10px] sm:text-[11px] font-extrabold uppercase tracking-normal leading-tight mt-0.5 bg-gradient-to-r from-amber-600 via-yellow-500 to-amber-600 bg-clip-text text-transparent">
          Rating
        </span>
      </div>

      {/* Right Wing */}
      <div className="shrink-0">
        <LineArtWing mirrored />
      </div>
    </div>
  );
}
