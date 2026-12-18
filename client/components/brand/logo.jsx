import { useId } from 'react';
import { cn } from '@/lib/utils';

/**
 * The Hydrone mark: a quadcopter seen from above, in the brand blues.
 * Use <Logo /> for mark + name, or <LogoMark /> on its own.
 */
export function LogoMark({ className = 'size-10', animated = false }) {
  const uid = useId().replace(/:/g, '');
  const body = `${uid}-body`;
  const ring = `${uid}-ring`;
  const arm = `${uid}-arm`;
  return (
    <svg
      viewBox="0 0 48 48"
      className={className}
      aria-hidden="true"
      style={animated ? { animation: 'pill-float 2.4s ease-in-out infinite' } : undefined}
    >
      <defs>
        <linearGradient id={body} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#e6ebff" />
          <stop offset="0.45" stopColor="#3b62ff" />
          <stop offset="1" stopColor="#14257a" />
        </linearGradient>
        <linearGradient id={ring} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#6f8cff" />
          <stop offset="1" stopColor="#2147f5" />
        </linearGradient>
        <linearGradient id={arm} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#3b62ff" />
          <stop offset="1" stopColor="#14257a" />
        </linearGradient>
      </defs>

      {/* Arms */}
      <g stroke={`url(#${arm})`} strokeWidth="3.2" strokeLinecap="round">
        <path d="M17 17 9.5 9.5" />
        <path d="M31 17 38.5 9.5" />
        <path d="M17 31 9.5 38.5" />
        <path d="M31 31 38.5 38.5" />
      </g>

      {/* Rotors */}
      {[
        [8, 8],
        [40, 8],
        [8, 40],
        [40, 40],
      ].map(([x, y]) => (
        <g key={`${x}-${y}`}>
          <circle
            cx={x}
            cy={y}
            r="6.2"
            fill="#2147f5"
            fillOpacity="0.22"
            stroke={`url(#${ring})`}
            strokeWidth="1.8"
          />
          <g
            style={
              animated
                ? {
                    transformOrigin: `${x}px ${y}px`,
                    animation: 'rotor-spin 0.45s linear infinite',
                  }
                : undefined
            }
          >
            <path
              d={`M${x - 4.2} ${y}h8.4M${x} ${y - 4.2}v8.4`}
              stroke="#e6ebff"
              strokeOpacity="0.75"
              strokeWidth="1.1"
              strokeLinecap="round"
              transform={`rotate(45 ${x} ${y})`}
            />
          </g>
        </g>
      ))}

      {/* Body */}
      <rect x="15" y="15" width="18" height="18" rx="6.5" fill={`url(#${body})`} />
      <rect
        x="15.5"
        y="15.5"
        width="17"
        height="17"
        rx="6"
        fill="none"
        stroke="#fff"
        strokeOpacity="0.35"
      />
      <circle cx="24" cy="24" r="3.6" fill="#0a0a0a" />
      <circle cx="24" cy="24" r="1.7" fill="#6f8cff" />
      <circle cx="22.9" cy="22.9" r="0.7" fill="#fff" />
    </svg>
  );
}

/** Mark and name together. */
export function Logo({
  className,
  markClassName = 'size-10',
  nameClassName,
  name = 'Hydrone Workflow',
}) {
  return (
    <span className={cn('inline-flex items-center gap-3', className)}>
      <LogoMark className={markClassName} />
      <span className={cn('font-semibold tracking-tight text-foreground', nameClassName)}>
        {name}
      </span>
    </span>
  );
}
