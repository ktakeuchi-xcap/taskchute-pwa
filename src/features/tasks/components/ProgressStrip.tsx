import type { CSSProperties } from 'react';
import { pickProgressVariant, type ProgressVariant } from '@/features/tasks/progressVariant';

interface ProgressStripProps {
  /** elapsed / estimate (may exceed 1). */
  ratio: number;
  /** Bar color in the normal state. */
  color: string;
  /** Same task session → same look; e.g. taskId + start time. */
  seed: string;
}

const RAINBOW =
  'linear-gradient(90deg,#ff5f6d,#ffc371,#f9f871,#5fe3a1,#5bc0f8,#a78bfa,#ff5f6d,#ffc371,#f9f871,#5fe3a1,#5bc0f8,#a78bfa,#ff5f6d)';

function fillStyle(variant: ProgressVariant, color: string): CSSProperties {
  switch (variant) {
    case 'rainbow':
      return { background: RAINBOW, backgroundSize: '200% 100%' };
    case 'candy':
      return {
        background: `repeating-linear-gradient(90deg, ${color} 0 5px, #fff6 5px 8px)`,
        backgroundSize: '16px 100%',
      };
    case 'comet':
      return { background: `linear-gradient(90deg, transparent, ${color} 70%, #fff)` };
    case 'eater':
      return { background: color };
    case 'inchworm':
      return {
        background: `repeating-linear-gradient(90deg, ${color} 0 6px, transparent 6px 8px)`,
        backgroundSize: '16px 100%',
      };
    case 'neon':
      return { background: '#00e5ff' };
    case 'ember':
      return { background: 'linear-gradient(90deg, #ff3d00, #ff9100 70%, #ffd54f)' };
    case 'shimmer':
      return {
        background: `linear-gradient(90deg, transparent 40%, #ffffffd0 50%, transparent 60%) 0 0 / 300% 100% no-repeat, ${color}`,
      };
    case 'sparkle':
      return {
        background: `radial-gradient(circle, #ffffff 0.8px, transparent 1.2px) 0 0 / 10px 2px repeat-x, ${color}`,
      };
    case 'heartbeat':
      return { background: '#ff6b8b' };
    default:
      return { background: color };
  }
}

/**
 * The 2px progress line under a running task. Most sessions get a plain
 * bar; now and then (decided once per session, see progressVariant.ts) it
 * plays dress-up — a flowing rainbow, candy stripes, a comet, a dot-eater
 * munching the remaining track, an inchworm, a color-cycling neon, a
 * flickering ember, a sweeping shimmer, twinkling sparkles or a double
 * heartbeat pulse — without changing its
 * height or what its length means. Over the estimate it is always plain red.
 */
export function ProgressStrip({ ratio, color, seed }: ProgressStripProps) {
  const over = ratio > 1;
  const variant: ProgressVariant = over ? 'plain' : pickProgressVariant(seed);
  const pct = Math.min(100, Math.max(0, ratio * 100));
  return (
    <div
      className="relative h-0.5 overflow-hidden rounded-[1px] bg-[#333333]"
      data-variant={variant}
    >
      {variant === 'eater' ? (
        // pellets left on the remaining track
        <div
          aria-hidden
          className="absolute inset-y-0 right-0"
          style={{
            left: `${pct}%`,
            background:
              'radial-gradient(circle, #8a8a8a 0.9px, transparent 1.1px) 0 0 / 6px 2px repeat-x',
          }}
        />
      ) : null}
      <div
        className={`relative h-full transition-[width] duration-500 tc-progress-${variant}`}
        style={{
          width: `${pct}%`,
          ...(over ? { background: '#df6057' } : fillStyle(variant, color)),
        }}
      >
        {variant === 'comet' || variant === 'eater' ? (
          <span
            aria-hidden
            className="tc-progress-head absolute inset-y-0 right-0 w-1 rounded-[1px]"
            style={{ background: variant === 'eater' ? '#ffe14d' : '#ffffff' }}
          />
        ) : null}
      </div>
    </div>
  );
}
