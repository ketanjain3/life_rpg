import { cn } from '@/lib/cn';

/** The signature glassmorphic HUD panel (corner brackets + scanline via .hud). */
export function Hud({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('hud', className)} {...props} />;
}
