'use client';

import { RefreshCw, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface ErrorStateProps {
  title?: string;
  /** Pesan teknis dari server (opsional) — ditampilkan kecil di bawah judul. */
  message?: string | null;
  onRetry?: () => void;
  isRetrying?: boolean;
  className?: string;
}

/** Tampilan "gagal memuat" — JANGAN pakai empty state untuk kondisi error. */
export function ErrorState({
  title = 'Data gagal dimuat',
  message,
  onRetry,
  isRetrying,
  className,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={cn(
        'flex flex-col items-center justify-center rounded-md border border-destructive/30 bg-destructive/5 px-6 py-10 text-center',
        className,
      )}
    >
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-destructive/10 text-destructive">
        <TriangleAlert className="h-5 w-5" aria-hidden="true" />
      </div>
      <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
      <p className="mt-1 max-w-sm text-sm text-slate-600">
        {message || 'Periksa koneksi lalu coba lagi. Angka di halaman ini belum tentu lengkap.'}
      </p>
      {onRetry ? (
        <Button variant="outline" size="sm" className="mt-4" onClick={onRetry} disabled={isRetrying}>
          <RefreshCw className={cn('h-4 w-4', isRetrying && 'animate-spin')} aria-hidden="true" />
          Coba lagi
        </Button>
      ) : null}
    </div>
  );
}

export function errorMessage(err: unknown): string | null {
  return err instanceof Error ? err.message : null;
}
