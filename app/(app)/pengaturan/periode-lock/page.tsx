'use client';

import { Lock, LockOpen, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

import { PageHeader } from '@/components/layouts/page-header';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { FormFieldWrapper } from '@/components/forms/form-field-wrapper';
import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { ErrorState, errorMessage } from '@/components/feedback/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { NAMA_BULAN, formatPeriode, formatWaktuWita, periodeSekarangWita } from '@/lib/format';
import { apiFetch, HttpError } from '@/lib/http';
import type { PeriodeLockDto } from '@/services/periode-lock.service';

const CURRENT_YEAR = periodeSekarangWita().year;
const YEARS = Array.from({ length: 10 }, (_, i) => CURRENT_YEAR - 5 + i);
const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

export default function PeriodeLockPage() {
  const queryClient = useQueryClient();

  const [selectedYear, setSelectedYear] = useState<string>(String(CURRENT_YEAR));
  const [selectedMonth, setSelectedMonth] = useState<string>('');
  const [catatan, setCatatan] = useState('');

  const [pendingLock, setPendingLock] = useState<{ year: number; month: number } | null>(null);
  const [pendingUnlock, setPendingUnlock] = useState<PeriodeLockDto | null>(null);

  const {
    data: locks,
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
  } = useQuery<PeriodeLockDto[]>({
    queryKey: ['periode-lock'],
    queryFn: () => apiFetch<PeriodeLockDto[]>('/api/v1/periode-lock'),
  });

  const lockMutation = useMutation({
    mutationFn: (body: { periodYear: number; periodMonth: number; catatan?: string }) =>
      apiFetch<PeriodeLockDto>('/api/v1/periode-lock', {
        method: 'POST',
        body,
      }),
    onSuccess: (data) => {
      toast.success(`Periode ${formatPeriode(data.periodYear, data.periodMonth)} berhasil dikunci.`);
      void queryClient.invalidateQueries({ queryKey: ['periode-lock'] });
      setSelectedMonth('');
      setCatatan('');
      setPendingLock(null);
    },
    onError: (err) => {
      const msg = err instanceof HttpError ? err.message : 'Gagal mengunci periode.';
      toast.error(msg);
    },
  });

  const unlockMutation = useMutation({
    mutationFn: (yearMonth: string) =>
      apiFetch<{ message: string }>(`/api/v1/periode-lock/${yearMonth}`, { method: 'DELETE' }),
    onSuccess: (_data, yearMonth) => {
      const [y, m] = yearMonth.split('-').map(Number);
      toast.success(`Kunci periode ${y && m ? formatPeriode(y, m) : yearMonth} dibuka.`);
      void queryClient.invalidateQueries({ queryKey: ['periode-lock'] });
      setPendingUnlock(null);
    },
    onError: (err) => {
      const msg = err instanceof HttpError ? err.message : 'Gagal membuka kunci periode.';
      toast.error(msg);
    },
  });

  const sudahTerkunci =
    !!selectedMonth &&
    !!locks?.some(
      (l) => l.periodYear === Number(selectedYear) && l.periodMonth === Number(selectedMonth),
    );

  function askLock() {
    if (!selectedYear || !selectedMonth) {
      toast.error('Pilih tahun dan bulan terlebih dahulu.');
      return;
    }
    setPendingLock({ year: Number(selectedYear), month: Number(selectedMonth) });
  }

  function confirmLock() {
    if (!pendingLock) return;
    lockMutation.mutate({
      periodYear: pendingLock.year,
      periodMonth: pendingLock.month,
      catatan: catatan.trim() || undefined,
    });
  }

  function confirmUnlock() {
    if (!pendingUnlock) return;
    const mm = String(pendingUnlock.periodMonth).padStart(2, '0');
    unlockMutation.mutate(`${pendingUnlock.periodYear}-${mm}`);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Kunci Periode"
        description="Kunci bulan tagihan yang sudah ditutup agar pembayarannya tidak bisa ditambah, diubah, atau dibatalkan."
      />

      {/* Form kunci periode baru */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Kunci Periode Baru</CardTitle>
          <CardDescription>
            Setelah dikunci, tidak ada pembayaran yang bisa dibuat atau diubah pada periode tersebut.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormFieldWrapper label="Tahun" htmlFor="lock-tahun">
              <Select value={selectedYear} onValueChange={setSelectedYear}>
                <SelectTrigger id="lock-tahun">
                  <SelectValue placeholder="Pilih tahun" />
                </SelectTrigger>
                <SelectContent>
                  {YEARS.map((y) => (
                    <SelectItem key={y} value={String(y)}>
                      {y}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormFieldWrapper>

            <FormFieldWrapper
              label="Bulan"
              htmlFor="lock-bulan"
              error={sudahTerkunci ? 'Periode ini sudah dikunci.' : undefined}
            >
              <Select value={selectedMonth} onValueChange={setSelectedMonth}>
                <SelectTrigger id="lock-bulan">
                  <SelectValue placeholder="Pilih bulan" />
                </SelectTrigger>
                <SelectContent>
                  {MONTHS.map((m) => (
                    <SelectItem key={m} value={String(m)}>
                      {NAMA_BULAN[m - 1]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormFieldWrapper>
          </div>

          <FormFieldWrapper label="Catatan (opsional)">
            <Textarea
              value={catatan}
              onChange={(e) => setCatatan(e.target.value)}
              placeholder="Alasan penguncian periode..."
              rows={2}
            />
          </FormFieldWrapper>

          <div className="flex justify-end">
            <Button
              onClick={askLock}
              disabled={lockMutation.isPending || !selectedYear || !selectedMonth || sudahTerkunci}
            >
              {lockMutation.isPending ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Lock className="mr-2 h-4 w-4" aria-hidden="true" />
              )}
              Kunci Periode
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Tabel periode terkunci */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Periode Terkunci</CardTitle>
          <CardDescription>
            Daftar semua periode yang saat ini dikunci.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-2" aria-busy="true">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
            </div>
          ) : isError ? (
            <ErrorState
              title="Daftar periode terkunci gagal dimuat"
              message={errorMessage(error)}
              onRetry={() => void refetch()}
              isRetrying={isFetching}
            />
          ) : !locks || locks.length === 0 ? (
            <p className="text-sm text-slate-500">Belum ada periode yang dikunci.</p>
          ) : (
            <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Periode</TableHead>
                  <TableHead>Dikunci Oleh</TableHead>
                  <TableHead>Dikunci Pada</TableHead>
                  <TableHead>Catatan</TableHead>
                  <TableHead className="text-right">Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {locks.map((lock) => {
                  const mm = String(lock.periodMonth).padStart(2, '0');
                  const yearMonth = `${lock.periodYear}-${mm}`;
                  return (
                    <TableRow key={lock.id}>
                      <TableCell className="font-medium">
                        {formatPeriode(lock.periodYear, lock.periodMonth)}
                      </TableCell>
                      <TableCell>{lock.lockedByNama ?? lock.lockedById}</TableCell>
                      <TableCell className="whitespace-nowrap text-slate-600">
                        {formatWaktuWita(lock.lockedAt)}
                      </TableCell>
                      <TableCell className="max-w-xs truncate text-slate-600" title={lock.catatan ?? undefined}>
                        {lock.catatan ?? '—'}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setPendingUnlock(lock)}
                          disabled={unlockMutation.isPending && unlockMutation.variables === yearMonth}
                          aria-label={`Buka kunci periode ${formatPeriode(lock.periodYear, lock.periodMonth)}`}
                        >
                          {unlockMutation.isPending && unlockMutation.variables === yearMonth ? (
                            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                          ) : (
                            <LockOpen className="h-4 w-4" aria-hidden="true" />
                          )}
                          Buka kunci
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={!!pendingLock}
        onOpenChange={(open) => !open && setPendingLock(null)}
        title={pendingLock ? `Kunci periode ${formatPeriode(pendingLock.year, pendingLock.month)}?` : 'Kunci periode?'}
        description={
          pendingLock
            ? `Setelah dikunci, pembayaran untuk tagihan ${formatPeriode(pendingLock.year, pendingLock.month)} tidak bisa ditambah, diubah, dibatalkan, atau diimport — termasuk dari file BPD. Kunci bisa dibuka lagi oleh Super Admin.`
            : null
        }
        confirmLabel="Kunci periode"
        isLoading={lockMutation.isPending}
        onConfirm={confirmLock}
      />

      <ConfirmDialog
        open={!!pendingUnlock}
        onOpenChange={(open) => !open && setPendingUnlock(null)}
        title={
          pendingUnlock
            ? `Buka kunci periode ${formatPeriode(pendingUnlock.periodYear, pendingUnlock.periodMonth)}?`
            : 'Buka kunci periode?'
        }
        description={
          pendingUnlock
            ? `Pembayaran untuk tagihan ${formatPeriode(pendingUnlock.periodYear, pendingUnlock.periodMonth)} akan bisa ditambah, diubah, dan dibatalkan lagi. Laporan periode ini yang sudah dicetak bisa menjadi tidak cocok.`
            : null
        }
        variant="destructive"
        confirmLabel="Buka kunci"
        isLoading={unlockMutation.isPending}
        onConfirm={confirmUnlock}
      />
    </div>
  );
}
