import React from 'react';

interface MatePageLogoProps {
  compact?: boolean;
  className?: string;
}

export const MatePageLogo: React.FC<MatePageLogoProps> = ({ compact = false, className = '' }) => {
  return (
    <span className={`inline-flex items-center gap-3 whitespace-nowrap shrink-0 ${className}`}>
      <svg
        width={compact ? 32 : 38}
        height={compact ? 32 : 38}
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect
          x="3"
          y="3"
          width="42"
          height="42"
          rx="8"
          fill="#15181E"
          stroke="#D4AF37"
          strokeWidth="1.5"
        />
        <rect x="7" y="7" width="34" height="34" rx="5" stroke="#D4AF37" strokeOpacity="0.28" strokeWidth="1" />
        {/* Geometric King Cross + Stylized Rook/Crown Motif */}
        <path d="M24 10V16M21 13H27" stroke="#D4AF37" strokeWidth="2" strokeLinecap="round" />
        <path
          d="M16 19L19.5 29H28.5L32 19L27.5 22.5L24 17.5L20.5 22.5L16 19Z"
          fill="#D94E28"
          stroke="#F5F0E6"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        <path d="M17.5 33H30.5" stroke="#D4AF37" strokeWidth="2" strokeLinecap="round" />
        <path d="M15.5 36.5H32.5" stroke="#F5F0E6" strokeOpacity="0.85" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
      <span className="flex flex-col leading-none text-right">
        <span className="font-cinzel text-base sm:text-lg font-bold tracking-[0.14em] text-[#F5F0E6]">
          MATE <span className="text-[#D4AF37]">PAGE</span>
        </span>
        {!compact && (
          <span className="text-[11px] font-medium tracking-wide text-[#B8B0A0] mt-1">
            ميت بيج · مكتبة الشطرنج
          </span>
        )}
      </span>
    </span>
  );
};
