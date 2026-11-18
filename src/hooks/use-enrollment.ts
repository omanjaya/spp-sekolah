'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { apiFetch } from '@/lib/http';
import type { ApiMeta } from '@/types/api';
import type { BulkResult, EnrollmentDTO } from '@/types/domain';

export const enrollmentKeys = {
  all: ['enrollment'] as const,
  bySiswa: (siswaId: string) => ['enrollment', 'siswa', siswaId] as const,
  byRombel: (rombelId: string) => ['enrollment', 'rombel', rombelId] as const,
};

export interface PindahRombelResult {
  enrollment: EnrollmentDTO;
  dari: string;
  ke: string;
  /** Jumlah baris master Tagihan BPD yang kelasnya ikut diperbarui. */
  tagihanDiperbarui: number;
}

async function fetchEnrollments(
  params: Record<string, string | number>,
): Promise<{ items: EnrollmentDTO[]; total: number }> {
  const usp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) usp.set(k, String(v));
  const res = await fetch(`/api/v1/enrollment?${usp.toString()}`);
  const json = (await res.json()) as {
    success: boolean;
    data?: EnrollmentDTO[];
    meta?: ApiMeta;
    error?: { message?: string };
  };
  if (!res.ok || !json.success) {
    throw new Error(json.error?.message ?? 'Gagal memuat data kelas siswa.');
  }
  return { items: json.data ?? [], total: json.meta?.total ?? json.data?.length ?? 0 };
}

/** Riwayat kelas satu siswa (semua tahun ajaran, terbaru dulu). */
export function useSiswaEnrollments(siswaId: string | null | undefined) {
  return useQuery({
    queryKey: enrollmentKeys.bySiswa(siswaId ?? ''),
    queryFn: () => fetchEnrollments({ siswaId: siswaId ?? '', limit: 20 }),
    enabled: !!siswaId,
  });
}

/** Daftar anggota satu rombel (urut nama, maks. 100 — batas server). */
export function useRombelMembers(rombelId: string | null | undefined) {
  return useQuery({
    queryKey: enrollmentKeys.byRombel(rombelId ?? ''),
    queryFn: () => fetchEnrollments({ rombelId: rombelId ?? '', limit: 100 }),
    enabled: !!rombelId,
  });
}

/** Pindahkan siswa ke rombel lain di tahun ajaran yang sama. */
export function usePindahRombel() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ enrollmentId, rombelId }: { enrollmentId: string; rombelId: string }) =>
      apiFetch<PindahRombelResult>(`/api/v1/enrollment/${enrollmentId}/pindah`, {
        method: 'POST',
        body: { rombelId },
      }),
    onSuccess: () => {
      // Kelas tampil di banyak tempat: daftar & detail siswa, jumlah siswa per
      // rombel, anggota rombel, matriks, dan tabel pembayaran/tagihan.
      void qc.invalidateQueries({ queryKey: enrollmentKeys.all });
      void qc.invalidateQueries({ queryKey: ['siswa'] });
      void qc.invalidateQueries({ queryKey: ['rombel'] });
      void qc.invalidateQueries({ queryKey: ['pembayaran'] });
      void qc.invalidateQueries({ queryKey: ['tagihan-bpd-review'] });
    },
  });
}

/** Daftarkan satu siswa ke rombel (untuk siswa yang belum punya kelas di tahun ajaran itu). */
export function useDaftarRombel() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { siswaId: string; rombelId: string; tahunAjaranId: string }) =>
      apiFetch<BulkResult>('/api/v1/enrollment', {
        method: 'POST',
        body: {
          tahunAjaranId: input.tahunAjaranId,
          rombelId: input.rombelId,
          items: [{ siswaId: input.siswaId }],
          movePindahKelas: false,
        },
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: enrollmentKeys.all });
      void qc.invalidateQueries({ queryKey: ['siswa'] });
      void qc.invalidateQueries({ queryKey: ['rombel'] });
    },
  });
}
