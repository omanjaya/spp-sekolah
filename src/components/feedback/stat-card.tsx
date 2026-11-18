import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Card, CardContent } from '@/components/ui/card';

export type StatCardTone = 'default' | 'success' | 'warning' | 'danger';

interface StatCardProps {
  label: string;
  value: string | number;
  hint?: ReactNode;
  icon?: LucideIcon;
  tone?: StatCardTone;
  className?: string;
  /** Teks status singkat yang ditampilkan di samping nilai (mis. "Perlu perhatian"). */
  statusLabel?: string;
}

const toneStyles: Record<StatCardTone, { icon: string; bg: string }> = {
  default: { icon: 'text-slate-700', bg: 'bg-slate-100' },
  success: { icon: 'text-success', bg: 'bg-success/10' },
  warning: { icon: 'text-amber-700', bg: 'bg-warning/15' },
  danger: { icon: 'text-destructive', bg: 'bg-destructive/10' },
};

/** Teks status untuk pembaca layar — kondisi tidak boleh hanya lewat warna ikon. */
const toneLabel: Record<StatCardTone, string | null> = {
  default: null,
  success: 'Baik',
  warning: 'Perlu perhatian',
  danger: 'Bermasalah',
};

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = 'default',
  className,
  statusLabel,
}: StatCardProps) {
  const styles = toneStyles[tone];
  return (
    <Card className={cn('border-slate-200', className)}>
      <CardContent className="flex h-full items-start justify-between gap-3 p-4 sm:p-5">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            {label}
          </p>
          <p className="break-words font-mono text-xl font-semibold leading-tight tabular-nums text-slate-900 2xl:text-2xl">
            {value}
          </p>
          {statusLabel ? (
            <p className="text-xs font-medium text-slate-700">{statusLabel}</p>
          ) : toneLabel[tone] ? (
            <span className="sr-only">Status: {toneLabel[tone]}</span>
          ) : null}
          {hint ? (
            <div className="mt-auto pt-1 text-xs leading-snug text-slate-500">{hint}</div>
          ) : null}
        </div>
        {Icon ? (
          <div
            className={cn(
              'flex h-9 w-9 shrink-0 items-center justify-center rounded-md',
              styles.bg,
            )}
          >
            <Icon className={cn('h-4 w-4', styles.icon)} aria-hidden="true" />
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
