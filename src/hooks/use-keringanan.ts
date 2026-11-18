'use client';

import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
  type UseMutationOptions,
} from '@tanstack/react-query';

import { apiFetch } from '@/lib/http';
import type { ApiMeta } from '@/types/api';
import type {
  KeringananBulkAssignInput,
  KeringananBulkDeleteInput,
  KeringananCheckInput,
  KeringananCreateInput,
  KeringananFilterInput,
  KeringananUpdateInput,
} from '@/lib/validators/keringanan.schema';

export interface KeringananDto {
  id: string;
  siswaId: string;
  periodYear: number;
  periodMonth: number;
  jenis: string;
  persentase: number;
  alasan: string | null;
  buktiUrl: string | null;
  createdAt: string;
  createdBy: string | null;
  siswa?: {
    id: string;
    nis: string;
    nama: string;
    angkatan: number;
  };
}

/** Satu bulan milik satu siswa (entri dilewati / sudah dibayar). */
export interface KeringananPeriodeInfo {
  siswaId: string;
  nis: string;
  nama: string;
  year: number;
  month: number;
  jenis?: string;
}

export interface KeringananBulkAssignResult {
  attempted: number;
  created: number;
  skipped: number;
  skippedDetail?: KeringananPeriodeInfo[];
}

export interface KeringananCheckResult {
  existing: KeringananPeriodeInfo[];
  paid: KeringananPeriodeInfo[];
}

export interface KeringananBulkDeleteResult {
  dryRun: boolean;
  count: number;
  periodStart: { year: number; month: number } | null;
  periodEnd: { year: number; month: number } | null;
  siswa: Array<{ id: string; nis: string; nama: string; count: number }>;
}

interface ListResponse {
  data: KeringananDto[];
  meta?: ApiMeta;
}

function buildParams(filter: Partial<KeringananFilterInput>) {
  const params: Record<string, string | number | undefined> = {};
  if (filter.page !== undefined) params.page = filter.page;
  if (filter.limit !== undefined) params.limit = filter.limit;
  if (filter.siswaId) params.siswaId = filter.siswaId;
  if (filter.search) params.search = filter.search;
  if (filter.jenis) params.jenis = filter.jenis;
  if (filter.year !== undefined) params.year = filter.year;
  if (filter.month !== undefined) params.month = filter.month;
  if (filter.angkatan !== undefined) params.angkatan = filter.angkatan;
  return params;
}

async function fetchKeringananList(
  filter: Partial<KeringananFilterInput>,
): Promise<ListResponse> {
  const params = buildParams(filter);
  const usp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null) usp.set(k, String(v));
  }
  const res = await fetch(`/api/v1/keringanan?${usp.toString()}`, {
    credentials: 'include',
  });
  const json = (await res.json()) as
    | { success: true; data: KeringananDto[]; meta?: ApiMeta }
    | { success: false; error: { message: string } };
  if (!res.ok || json.success === false) {
    const msg = json.success === false ? json.error.message : `Permintaan gagal (${res.status})`;
    throw new Error(msg);
  }
  return { data: json.data, meta: json.meta };
}

/** Keringanan memengaruhi daftar, tab di detail siswa, dan matriks siswa. */
function invalidateKeringanan(qc: QueryClient) {
  void qc.invalidateQueries({ queryKey: ['keringanan'] });
  void qc.invalidateQueries({ queryKey: ['siswa'] });
}

export function useKeringananList(
  filter: Partial<KeringananFilterInput> = {},
  opts: { enabled?: boolean } = {},
) {
  return useQuery({
    queryKey: ['keringanan', 'list', filter],
    queryFn: () => fetchKeringananList(filter),
    enabled: opts.enabled ?? true,
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  });
}

export function useKeringananCreate(
  options?: UseMutationOptions<KeringananDto, Error, KeringananCreateInput>,
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: KeringananCreateInput) =>
      apiFetch<KeringananDto>('/api/v1/keringanan', { method: 'POST', body: input }),
    onSuccess: (...args) => {
      invalidateKeringanan(qc);
      options?.onSuccess?.(...args);
    },
    ...options,
  });
}

export function useKeringananBulkAssign(
  options?: UseMutationOptions<KeringananBulkAssignResult, Error, KeringananBulkAssignInput>,
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: KeringananBulkAssignInput) =>
      apiFetch<KeringananBulkAssignResult>(
        '/api/v1/keringanan/bulk',
        { method: 'POST', body: input },
      ),
    onSuccess: (...args) => {
      invalidateKeringanan(qc);
      options?.onSuccess?.(...args);
    },
    ...options,
  });
}

export function useKeringananUpdate(
  options?: UseMutationOptions<
    KeringananDto,
    Error,
    { id: string; data: KeringananUpdateInput }
  >,
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }) =>
      apiFetch<KeringananDto>(`/api/v1/keringanan/${id}`, { method: 'PATCH', body: data }),
    onSuccess: (...args) => {
      invalidateKeringanan(qc);
      options?.onSuccess?.(...args);
    },
    ...options,
  });
}

export function useKeringananDelete(
  options?: UseMutationOptions<{ id: string }, Error, string>,
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ id: string }>(`/api/v1/keringanan/${id}`, { method: 'DELETE' }),
    onSuccess: (...args) => {
      invalidateKeringanan(qc);
      options?.onSuccess?.(...args);
    },
    ...options,
  });
}

/**
 * Cek (hanya baca) bulan yang sudah punya keringanan / sudah dibayar untuk
 * kombinasi siswa × bulan yang sedang dipilih di form.
 */
export function useKeringananCheck(input: KeringananCheckInput | null) {
  return useQuery({
    queryKey: ['keringanan', 'check', input],
    queryFn: () =>
      apiFetch<KeringananCheckResult>('/api/v1/keringanan/check', {
        method: 'POST',
        body: input,
      }),
    enabled: !!input && input.siswaIds.length > 0 && input.periods.length > 0,
    staleTime: 10_000,
  });
}

/** Hapus banyak entri. Kirim `dryRun: true` untuk sekadar menghitung. */
export function useKeringananBulkDelete() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: Partial<KeringananBulkDeleteInput>) =>
      apiFetch<KeringananBulkDeleteResult>('/api/v1/keringanan/bulk-delete', {
        method: 'POST',
        body: input,
      }),
    onSuccess: (data) => {
      if (!data.dryRun) invalidateKeringanan(qc);
    },
  });
}
