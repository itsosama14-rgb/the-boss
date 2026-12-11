import React from 'react';

interface ManagerLogoProps {
  compact?: boolean;
  className?: string;
}

export const ManagerLogo: React.FC<ManagerLogoProps> = ({ compact = false, className = '' }) => {
  return (
    <div className={`flex items-center gap-2.5 select-none ${className}`}>
      <div className="w-9 h-9 rounded-[11px] ios-glass-icon-active flex items-center justify-center shrink-0">
        <svg
          width="24"
          height="24"
          viewBox="0 0 64 64"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="relative z-10"
          aria-hidden="true"
        >
          <path
            d="M14 46V20L26 32L32 22L38 32L50 20V46"
            stroke="#FFFFFF"
            strokeWidth="5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="32" cy="15" r="3.2" fill="#CFF5EA" />
        </svg>
      </div>
      {!compact && (
        <span className="text-lg font-bold tracking-tight text-[#0B1D17] dark:text-white whitespace-nowrap shrink-0">
          MANAGER
        </span>
      )}
    </div>
  );
};
