'use client';

import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/lib/http';
import type { SummaryDTO, TunggakanRow, PemasukanResult, ImportBatchRow } from '@/services/report.service';

/**
 * Client-side hooks for `/api/v1/reports/*` endpoints.
 * All responses come from the standard `ApiSuccess<T>` envelope; `apiFetch`
 * already unwraps `data` for us.
 */

export function useSummary(tahunAjaranId?: string) {
  return useQuery({
    queryKey: ['reports', 'summary', tahunAjaranId ?? 'active'],
    queryFn: () =>
      apiFetch<SummaryDTO>('/api/v1/reports/summary', {
        searchParams: tahunAjaranId ? { tahunAjaranId } : undefined,
      }),
  });
}

export interface UseTunggakanParams {
  angkatan?: number;
  rombelId?: string;
  minBulan?: number;
  limit?: number;
}

export interface TunggakanResult {
  rows: TunggakanRow[];
  /** Jumlah siswa sebenarnya di server (bisa lebih besar dari `rows.length`). */
  total: number;
}

async function fetchTunggakan(params: UseTunggakanParams): Promise<TunggakanResult> {
  const usp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue;
    usp.set(k, String(v));
  }
  const res = await fetch(`/api/v1/reports/tunggakan?${usp.toString()}`);
  const json = (await res.json().catch(() => null)) as {
    success?: boolean;
    data?: TunggakanRow[];
    meta?: { total?: number };
    error?: { message?: string };
  } | null;
  if (!res.ok || !json?.success) {
    throw new Error(json?.error?.message ?? `Gagal memuat data tunggakan (${res.status}).`);
  }
  const rows = json.data ?? [];
  return { rows, total: json.meta?.total ?? rows.length };
}

export function useTunggakan(params: UseTunggakanParams = {}) {
  return useQuery({
    queryKey: ['reports', 'tunggakan', params],
    queryFn: () => fetchTunggakan(params),
  });
}

export interface UsePemasukanParams {
  year?: number;
  month?: number;
}

export function usePemasukan(params: UsePemasukanParams = {}) {
  return useQuery({
    queryKey: ['reports', 'pemasukan', params],
    queryFn: () =>
      apiFetch<PemasukanResult>('/api/v1/reports/pemasukan', {
        searchParams: {
          year: params.year,
          month: params.month,
        },
      }),
  });
}

export interface UseImportBatchesParams {
  status?: string;
  uploadedBy?: string;
  page?: number;
  limit?: number;
}

export function useImportBatches(params: UseImportBatchesParams = {}) {
  return useQuery({
    queryKey: ['reports', 'import-batches', params],
    queryFn: () =>
      apiFetch<ImportBatchRow[]>('/api/v1/reports/import-batches', {
        searchParams: {
          status: params.status,
          uploadedBy: params.uploadedBy,
          page: params.page,
          limit: params.limit,
        },
      }),
  });
}
