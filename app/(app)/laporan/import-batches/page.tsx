'use client';

import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { AlertTriangle, ChevronLeft, ChevronRight, Filter, Inbox, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { EmptyState } from '@/components/feedback/empty-state';
import { ImportBatchTable, type ImportBatchTableRow } from '@/components/tables/import-batch-table';
import { formatAngka } from '@/lib/format';
import { cn } from '@/lib/utils';

const STATUS_OPTIONS = [
  { value: 'ALL', label: 'Semua status' },
  { value: 'COMPLETED', label: 'Berhasil' },
  { value: 'PARTIAL', label: 'Sebagian gagal' },
  { value: 'FAILED', label: 'Gagal' },
  { value: 'PROCESSING', label: 'Memproses' },
  { value: 'PENDING', label: 'Menunggu' },
] as const;

const PAGE_SIZES = [20, 50, 100] as const;

interface BatchListResponse {
  rows: ImportBatchTableRow[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

async function fetchBatches(status: string, page: number, limit: number): Promise<BatchListResponse> {
  const qs = new URLSearchParams({ page: String(page), limit: String(limit) });
  if (status !== 'ALL') qs.set('status', status);
  const res = await fetch(`/api/v1/reports/import-batches?${qs.toString()}`, { credentials: 'include' });
  const json = (await res.json().catch(() => null)) as {
    success?: boolean;
    data?: ImportBatchTableRow[];
    meta?: BatchListResponse['meta'];
    error?: { message?: string };
  } | null;
  if (!res.ok || !json || json.success === false) {
    throw new Error(json?.error?.message ?? `Gagal memuat riwayat import (kode ${res.status}).`);
  }
  const rows = json.data ?? [];
  return {
    rows,
    meta: json.meta ?? { page, limit, total: rows.length, totalPages: 1 },
  };
}

export default function LaporanImportBatchesPage() {
  const [status, setStatus] = useState<string>('ALL');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState<number>(20);

  const { data, isLoading, isFetching, isError, error, refetch } = useQuery({
    queryKey: ['reports', 'import-batches', 'paged', { status, page, limit }],
    queryFn: () => fetchBatches(status, page, limit),
    placeholderData: keepPreviousData,
  });

  const rows = data?.rows ?? [];
  const total = data?.meta.total ?? 0;
  const totalPages = Math.max(data?.meta.totalPages ?? 1, 1);
  const currentPage = Math.min(page, totalPages);
  const firstRow = total === 0 ? 0 : (currentPage - 1) * limit + 1;
  const lastRow = Math.min(currentPage * limit, total);

  return (
    <div className="space-y-4">
      <Card className="border-slate-200">
        <CardHeader>
          <div className="flex items-center gap-2">
            <Filter className="h-4 w-4 text-slate-500" aria-hidden="true" />
            <CardTitle className="text-base font-semibold">Riwayat Import</CardTitle>
          </div>
          <CardDescription>
            Semua file pembayaran yang pernah diimport, terbaru di atas. Filter langsung diterapkan saat
            dipilih.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-full space-y-1.5 sm:w-56">
              <Label htmlFor="import-batch-status">Status</Label>
              <Select
                value={status}
                onValueChange={(v) => {
                  setStatus(v);
                  setPage(1);
                }}
              >
                <SelectTrigger id="import-batch-status">
                  <SelectValue placeholder="Pilih status" />
                </SelectTrigger>
                <SelectContent>
                  {STATUS_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button variant="outline" onClick={() => void refetch()} disabled={isFetching}>
              <RefreshCw className={cn('h-4 w-4', isFetching && 'animate-spin')} aria-hidden="true" />
              Muat Ulang
            </Button>
            {status !== 'ALL' ? (
              <Button
                variant="ghost"
                onClick={() => {
                  setStatus('ALL');
                  setPage(1);
                }}
              >
                Hapus Filter
              </Button>
            ) : null}
          </div>

          {isError ? (
            <div
              role="alert"
              className="flex items-start gap-3 rounded-md border border-destructive/40 bg-destructive/5 p-4 text-sm"
            >
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" aria-hidden="true" />
              <div className="space-y-2">
                <p className="font-medium text-slate-900">Riwayat import gagal dimuat</p>
                <p className="text-slate-600">
                  {error instanceof Error ? error.message : 'Terjadi kesalahan.'} Ini bukan berarti belum
                  ada import.
                </p>
                <Button variant="outline" size="sm" onClick={() => void refetch()}>
                  Coba Lagi
                </Button>
              </div>
            </div>
          ) : (
            <>
              <p className="text-xs text-slate-500">
                Klik panah di kiri baris untuk melihat rincian baris yang gagal. Urutan kolom hanya
                berlaku untuk baris di halaman ini.
              </p>
              <ImportBatchTable
                data={rows}
                isLoading={isLoading}
                pageSize={limit}
                serverPaginated
                emptyState={
                  status !== 'ALL' ? (
                    <EmptyState
                      icon={Inbox}
                      title="Tidak ada import dengan status ini"
                      description="Pilih status lain atau hapus filter."
                    />
                  ) : undefined
                }
              />
              <div className="flex flex-col gap-2 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
                <span>
                  {total === 0
                    ? 'Tidak ada data'
                    : `Menampilkan ${formatAngka(firstRow)}–${formatAngka(lastRow)} dari ${formatAngka(total)} import`}
                </span>
                <div className="flex items-center gap-2">
                  <Select
                    value={String(limit)}
                    onValueChange={(v) => {
                      setLimit(Number(v));
                      setPage(1);
                    }}
                  >
                    <SelectTrigger className="h-8 w-[110px]" aria-label="Jumlah baris per halaman">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {PAGE_SIZES.map((n) => (
                        <SelectItem key={n} value={String(n)}>
                          {n} / halaman
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <span className="tabular-nums">
                    Halaman {currentPage} dari {totalPages}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 w-8 p-0"
                    onClick={() => setPage(Math.max(1, currentPage - 1))}
                    disabled={currentPage <= 1 || isFetching}
                    aria-label="Halaman sebelumnya"
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 w-8 p-0"
                    onClick={() => setPage(Math.min(totalPages, currentPage + 1))}
                    disabled={currentPage >= totalPages || isFetching}
                    aria-label="Halaman berikutnya"
                  >
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
