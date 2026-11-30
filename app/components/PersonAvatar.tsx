'use client';

import { useMemo } from 'react';
import Avatar from 'boring-avatars';
import { cn } from '@/lib/utils';

/** Brand-aligned palettes — tiny SVG via boring-avatars (~20KB). */
const PALETTES = [
  ['#0095f6', '#4db5f9', '#b2e3fc', '#00376b', '#fafafa'],
  ['#405de6', '#5851db', '#833ab4', '#c13584', '#fafafa'],
  ['#e1306c', '#fd1d1d', '#f77737', '#fcaf45', '#fafafa'],
  ['#262626', '#8e8e8e', '#dbdbdb', '#000000', '#ffffff'],
  ['#00376b', '#0095f6', '#a8d9f7', '#001f3f', '#fafafa'],
  ['#f58529', '#f77737', '#fcaf45', '#8a3b12', '#fff8f0'],
  ['#00a878', '#1ec28f', '#a7f3d0', '#004d3a', '#f0fdf4'],
  ['#737373', '#a8a8a8', '#efefef', '#262626', '#ffffff'],
] as const;

const VARIANTS = ['beam', 'marble', 'ring', 'pixel', 'bauhaus', 'sunset'] as const;

function hashSeed(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function initialsFrom(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return (name.trim().slice(0, 2) || '?').toUpperCase();
}

type Size = 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'hero';

const SIZE_PX: Record<Size, number> = {
  xs: 28,
  sm: 36,
  md: 44,
  lg: 56,
  xl: 80,
  hero: 112,
};

const SIZE_TEXT: Record<Size, string> = {
  xs: 'text-[10px] tracking-wide',
  sm: 'text-[11px] tracking-wide',
  md: 'text-[13px] tracking-wide',
  lg: 'text-base tracking-wide',
  xl: 'text-2xl tracking-tight',
  hero: 'text-[2.35rem] tracking-tight',
};

type Props = {
  name: string;
  /** Stable id preferred so renames keep the same look */
  seed?: string;
  size?: Size;
  className?: string;
  /** Force initials-only circle */
  initialsOnly?: boolean;
  ring?: boolean;
  title?: string;
};

function lookFromSeed(key: string) {
  const h = hashSeed(key.toLowerCase());
  return {
    palette: PALETTES[h % PALETTES.length],
    variant: VARIANTS[(h >>> 3) % VARIANTS.length],
    accent: PALETTES[h % PALETTES.length][0],
  };
}

/**
 * Lightweight deterministic avatar (boring-avatars) from name/seed.
 */
export default function PersonAvatar({
  name,
  seed,
  size = 'md',
  className,
  initialsOnly = false,
  ring = false,
  title,
}: Props) {
  const key = (seed || name || '?').trim() || '?';
  const px = SIZE_PX[size];
  const look = useMemo(() => lookFromSeed(key), [key]);

  if (initialsOnly) {
    return (
      <div
        className={cn(
          'rounded-full shrink-0 flex items-center justify-center font-semibold select-none',
          SIZE_TEXT[size],
          className
        )}
        style={{
          width: px,
          height: px,
          color: look.accent,
          background: `color-mix(in srgb, ${look.accent} 16%, var(--bg-raised))`,
          boxShadow: ring
            ? `0 0 0 2px var(--bg-base), 0 0 0 3.5px var(--primary)`
            : `inset 0 0 0 1px color-mix(in srgb, ${look.accent} 22%, transparent)`,
        }}
        title={title || name}
        aria-label={name}
      >
        {initialsFrom(name)}
      </div>
    );
  }

  return (
    <div
      className={cn('rounded-full shrink-0 overflow-hidden leading-none', className)}
      style={{
        width: px,
        height: px,
        boxShadow: ring
          ? `0 0 0 2px var(--bg-base), 0 0 0 3.5px var(--primary)`
          : undefined,
      }}
      title={title || name}
      aria-label={name}
    >
      <Avatar
        size={px}
        name={key}
        variant={look.variant}
        colors={[...look.palette]}
        title={false}
      />
    </div>
  );
}

export function avatarToneClass(name: string) {
  const tones = [
    'bg-[#0095f6]',
    'bg-[#405de6]',
    'bg-[#833ab4]',
    'bg-[#e1306c]',
    'bg-[#f58529]',
    'bg-[#00a878]',
    'bg-[#262626]',
  ];
  return tones[hashSeed(name || '?') % tones.length];
}

export function getAvatarAccent(seed: string) {
  return lookFromSeed((seed || '?').trim() || '?').accent;
}

export function getInitials(name: string) {
  return initialsFrom(name);
}
