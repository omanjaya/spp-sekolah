'use client';

import { useEffect } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="flex flex-1 items-center justify-center p-8" role="alert">
      <div className="max-w-md space-y-4 text-center">
        <div className="flex justify-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-destructive/10">
            <AlertTriangle className="h-8 w-8 text-destructive" aria-hidden="true" />
          </div>
        </div>
        <h2 className="text-lg font-semibold text-slate-900">Halaman ini gagal dimuat</h2>
        <p className="text-sm text-slate-600">
          Data Anda tidak berubah. Coba muat ulang; jika masih gagal, hubungi administrator dan
          sebutkan kode di bawah.
        </p>
        {error.digest && (
          <p className="font-mono text-xs text-slate-500">Kode kesalahan: {error.digest}</p>
        )}
        <div className="flex justify-center gap-3">
          <Button variant="outline" onClick={() => (window.location.href = '/')}>
            Ke Ringkasan
          </Button>
          <Button onClick={reset}>Coba Lagi</Button>
        </div>
      </div>
    </div>
  );
}
