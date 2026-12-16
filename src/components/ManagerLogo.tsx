import React from 'react';

interface ManagerLogoProps {
  compact?: boolean;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export const ManagerLogo: React.FC<ManagerLogoProps> = ({
  compact = false,
  size = 'md',
  className = '',
}) => {
  const boxSize =
    size === 'lg' ? 'w-16 h-16 rounded-2xl p-1.5' : size === 'sm' ? 'w-8 h-8 rounded-[10px] p-1' : 'w-9 h-9 rounded-[11px] p-1';

  return (
    <div className={`flex items-center gap-2.5 select-none ${className}`}>
      <div
        className={`${boxSize} ios-glass-icon !bg-white/95 dark:!bg-white/92 !border-white/60 flex items-center justify-center shrink-0 shadow-[0_8px_22px_-6px_rgba(15,107,91,0.42)]`}
      >
        <img
          src="/assets/manager-emblem.png"
          alt="MANAGER"
          className="w-full h-full object-contain relative z-10 rounded-[7px]"
        />
      </div>
      {!compact && (
        <div className="flex flex-col leading-none">
          <span className="text-lg font-extrabold tracking-tight text-[#0B1D17] dark:text-white whitespace-nowrap shrink-0">
            MANAGER
          </span>
          {size === 'lg' && (
            <span className="text-[10px] font-semibold tracking-[0.14em] text-[#0F6B5B] dark:text-[#7FE0C7] mt-1">
              STORE MANAGEMENT SYSTEM
            </span>
          )}
        </div>
      )}
    </div>
  );
};
