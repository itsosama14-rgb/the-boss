import React from 'react';

interface ManagerLogoProps {
  compact?: boolean;
  className?: string;
}

export const ManagerLogo: React.FC<ManagerLogoProps> = ({ compact = false, className = '' }) => {
  return (
    <div className={`flex items-center gap-2.5 select-none ${className}`}>
      <svg
        width="34"
        height="34"
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0"
        aria-hidden="true"
      >
        <rect width="64" height="64" rx="16" fill="#101B35" />
        <rect
          x="2"
          y="2"
          width="60"
          height="60"
          rx="14"
          stroke="#5B8DEF"
          strokeOpacity="0.45"
          strokeWidth="2"
        />
        <path
          d="M16 45V20L26 31L32 22L38 31L48 20V45"
          stroke="#FFFFFF"
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="32" cy="16" r="2.6" fill="#5B8DEF" />
      </svg>
      {!compact && (
        <span className="text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0">
          MANAGER
        </span>
      )}
    </div>
  );
};
