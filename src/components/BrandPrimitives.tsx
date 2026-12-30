import React from 'react';
import { Atom, Check, Code2, Cpu, Sigma, TrendingUp } from 'lucide-react';
import type { ActivityDayPoint, SubjectSlug } from '@shared/types';

export function SubjectIcon({ slug, className = 'w-5 h-5' }: { slug: SubjectSlug; className?: string }) {
  switch (slug) {
    case 'math':
      return <Sigma className={className} />;
    case 'physics':
      return <Atom className={className} />;
    case 'cs':
      return <Cpu className={className} />;
    case 'programming':
      return <Code2 className={className} />;
    case 'quant':
      return <TrendingUp className={className} />;
  }
}

export function XpDiamond({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M12 2L3 9.5L12 22L21 9.5L12 2Z" fill="url(#xpGem)" stroke="#fde68a" strokeWidth="1" />
      <path d="M3 9.5H21M12 2L8 9.5L12 22L16 9.5L12 2Z" stroke="rgba(255,255,255,0.4)" strokeWidth="0.9" />
      <defs>
        <linearGradient id="xpGem" x1="3" y1="2" x2="21" y2="22" gradientUnits="userSpaceOnUse">
          <stop stopColor="#fef08a" />
          <stop offset="0.5" stopColor="#f59e0b" />
          <stop offset="1" stopColor="#b45309" />
        </linearGradient>
      </defs>
    </svg>
  );
}

/** Scalloped purple streak seal matching the reference UI */
export function StreakBadge({ active, size = 34 }: { active: boolean; size?: number }) {
  return (
    <div
      className="relative flex items-center justify-center shrink-0"
      style={{ width: size, height: size }}
    >
      <svg viewBox="0 0 40 40" className="w-full h-full">
        <path
          d="M20 2.5l3.9 2.9 4.8-.6 2.2 4.3 4.6 1.5.4 4.8 3.6 3.2-1.5 4.6 1.5 4.6-3.6 3.2-.4 4.8-4.6 1.5-2.2 4.3-4.8-.6L20 37.5l-3.9-2.9-4.8.6-2.2-4.3-4.6-1.5-.4-4.8L.5 21.4 2 16.8.5 12.2l3.6-3.2.4-4.8 4.6-1.5 2.2-4.3 4.8.6L20 2.5z"
          fill={active ? 'url(#streakPurple)' : 'rgba(255,255,255,0.08)'}
        />
        <defs>
          <linearGradient id="streakPurple" x1="6" y1="4" x2="34" y2="36" gradientUnits="userSpaceOnUse">
            <stop stopColor="#c084fc" />
            <stop offset="1" stopColor="#7e22ce" />
          </linearGradient>
        </defs>
      </svg>
      {active && <Check className="w-4 h-4 text-white absolute stroke-[3]" />}
    </div>
  );
}

/**
 * Vertical dotted matrix bar chart mirroring the "Highest Study Hour" screen in the reference.
 * Driven strictly by real daily activity points.
 */
export function StudyDotMatrix({ data }: { data: ActivityDayPoint[] }) {
  const rows = 9;
  const maxVal = Math.max(10, ...data.map((d) => d.questions || d.minutes));

  return (
    <div className="w-full">
      <div className="flex items-end gap-2">
        <div className="flex flex-col justify-between h-[156px] text-[10px] n-muted font-mono pr-1 select-none">
          <span>{maxVal}q</span>
          <span>{Math.round(maxVal * 0.66)}q</span>
          <span>{Math.round(maxVal * 0.33)}q</span>
          <span>0</span>
        </div>
        <div className="grid grid-cols-7 gap-2 flex-1">
          {data.map((day) => {
            const val = day.questions;
            const activeRows = val > 0 ? Math.max(1, Math.round((val / maxVal) * rows)) : 0;
            return (
              <div key={day.date} className="flex flex-col items-center gap-2">
                <div className="flex flex-col-reverse gap-1.5 items-center h-[156px] justify-start">
                  {Array.from({ length: rows }).map((_, rIdx) => {
                    const filled = rIdx < activeRows;
                    const isPeak = filled && rIdx === activeRows - 1;
                    return (
                      <div key={rIdx} className="flex gap-1">
                        {[0, 1].map((col) => (
                          <span
                            key={col}
                            className="w-1.5 h-1.5 rounded-full transition-all duration-300"
                            style={
                              isPeak && col === 0
                                ? {
                                    backgroundColor: '#ffffff',
                                    boxShadow: '0 0 10px rgba(255,255,255,0.95), 0 0 18px rgba(192,132,252,0.85)',
                                  }
                                : filled
                                  ? {
                                      backgroundColor: rIdx > activeRows - 3 ? '#c084fc' : rIdx > 2 ? '#9333ea' : '#6b21a8',
                                      boxShadow: rIdx === activeRows - 1 ? '0 0 6px rgba(192,132,252,0.8)' : 'none',
                                    }
                                  : { backgroundColor: 'rgba(255,255,255,0.09)' }
                            }
                          />
                        ))}
                      </div>
                    );
                  })}
                </div>
                <span className="text-[11px] n-muted font-medium">{day.dayLabel}</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function UserAvatar({
  name,
  avatarUrl,
  size = 40,
  ringClass = '',
}: {
  name: string;
  avatarUrl?: string | null;
  size?: number;
  ringClass?: string;
}) {
  const initials = (name || 'N')
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  if (avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt={name}
        width={size}
        height={size}
        className={`rounded-full object-cover shrink-0 ${ringClass}`}
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <div
      className={`rounded-full flex items-center justify-center font-display font-bold text-white shrink-0 bg-gradient-to-br from-purple-500 to-indigo-700 ${ringClass}`}
      style={{ width: size, height: size, fontSize: Math.max(12, Math.round(size * 0.36)) }}
    >
      {initials}
    </div>
  );
}
