import { useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/cn';
import { initialsOf } from '@/lib/format';

const sizes = {
  xs: 'size-6 text-[10px]',
  sm: 'size-8 text-xs',
  md: 'size-10 text-sm',
  lg: 'size-12 text-base',
  xl: 'size-[72px] text-2xl',
} as const;

export interface AvatarProps {
  name?: string | null;
  src?: string | null;
  size?: keyof typeof sizes;
  className?: string;
  /** Small status dot in the corner. */
  status?: 'online' | 'offline' | 'busy';
  icon?: LucideIcon;
}

/** Circular avatar: photo when available, otherwise initials on a neutral disc. */
export function Avatar({ name, src, size = 'md', className, status, icon: Icon }: AvatarProps) {
  const [broken, setBroken] = useState(false);
  const showImage = src && !broken;
  return (
    <span className={cn('relative inline-grid shrink-0 place-items-center align-middle', className)}>
      <span
        className={cn(
          'grid overflow-hidden rounded-full bg-surface-3 text-foreground ring-1 ring-line select-none',
          sizes[size],
        )}
      >
        {showImage ? (
          <img
            src={src}
            alt={name ? `${name}'s profile photo` : 'Profile photo'}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setBroken(true)}
            className="size-full object-cover"
          />
        ) : Icon ? (
          <Icon aria-hidden className="size-1/2" />
        ) : (
          <span aria-hidden className="font-semibold">{initialsOf(name)}</span>
        )}
      </span>
      {status && (
        <span
          aria-label={status}
          className={cn(
            'absolute right-0 bottom-0 size-2.5 rounded-full ring-2 ring-surface',
            status === 'online' ? 'bg-success' : status === 'busy' ? 'bg-danger' : 'bg-muted-2',
          )}
        />
      )}
    </span>
  );
}
