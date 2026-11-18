'use client';

import type { LucideIcon } from 'lucide-react';
import { Activity } from 'lucide-react';
import { formatWaktuWita } from '@/lib/format';
import { cn } from '@/lib/utils';

export interface ActivityItem {
  id: string;
  icon?: LucideIcon;
  title: string;
  description?: string;
  timestamp: string; // ISO
  tone?: 'default' | 'success' | 'warning' | 'danger';
  meta?: string;
  /** Teks status (mis. "Sebagian gagal") — supaya kondisi tidak hanya lewat warna. */
  statusLabel?: string;
}

interface ActivityFeedProps {
  items: ActivityItem[];
  emptyLabel?: string;
  className?: string;
}

const toneStyles: Record<NonNullable<ActivityItem['tone']>, string> = {
  default: 'text-slate-600 bg-slate-100',
  success: 'text-success bg-success/10',
  warning: 'text-amber-700 bg-warning/15',
  danger: 'text-destructive bg-destructive/10',
};

export function ActivityFeed({ items, emptyLabel = 'Belum ada aktivitas.', className }: ActivityFeedProps) {
  if (items.length === 0) {
    return (
      <div className={cn('flex items-center gap-2 px-1 py-3 text-sm text-slate-500', className)}>
        <Activity className="h-4 w-4 text-slate-400" aria-hidden="true" />
        {emptyLabel}
      </div>
    );
  }
  return (
    <ul className={cn('divide-y divide-slate-100', className)}>
      {items.map((item) => {
        const Icon = item.icon ?? Activity;
        const toneClass = toneStyles[item.tone ?? 'default'];
        return (
          <li key={item.id} className="flex items-start gap-3 py-3">
            <div
              className={cn(
                'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md',
                toneClass,
              )}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1 space-y-0.5">
              <p className="truncate text-sm font-medium text-slate-900" title={item.title}>
                {item.title}
              </p>
              {item.statusLabel ? (
                <p className="text-[11px] font-medium text-slate-600">{item.statusLabel}</p>
              ) : null}
              {item.description ? (
                <p className="truncate text-xs text-slate-500">{item.description}</p>
              ) : null}
              <div className="flex items-center gap-2 text-[11px] text-slate-500">
                <span>{formatWaktuWita(item.timestamp)}</span>
                {item.meta ? <span>· {item.meta}</span> : null}
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
