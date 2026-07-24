'use client';

import { forwardRef } from 'react';
import { cn } from '@/lib/cn';

type Variant = 'sys' | 'gold' | 'ghost';
type Size = 'sm' | 'md' | 'lg' | 'icon';

const variants: Record<Variant, string> = {
  sys: 'btn-sys',
  gold: 'btn-gold',
  // bare bordered control — the prevalent transparent secondary button
  ghost: 'border border-line text-ink2 hover:text-ink hover:border-lineglow transition',
};

// The chamfer size is coupled to the button size so the clip-path always
// matches the control, and call sites never pass chamfer/chamfer-sm by hand.
const sizes: Record<Size, string> = {
  sm: 'px-3 py-1.5 text-[11px] chamfer-sm',
  md: 'px-4 py-2 text-xs chamfer',
  lg: 'px-6 py-3 text-sm chamfer',
  icon: 'p-2 chamfer-sm',
};

/** Shared class recipe — use on <a>/<Link> that should look like a Button. */
export function buttonVariants({
  variant = 'sys',
  size = 'md',
  className,
}: { variant?: Variant; size?: Size; className?: string } = {}) {
  return cn(
    'inline-flex items-center justify-center gap-2 font-mono uppercase tracking-wider select-none disabled:opacity-35 disabled:pointer-events-none',
    variants[variant],
    sizes[size],
    className,
  );
}

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, type = 'button', ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={buttonVariants({ variant, size, className })}
      {...props}
    />
  ),
);
Button.displayName = 'Button';
