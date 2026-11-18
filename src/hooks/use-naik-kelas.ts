'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiFetch, apiUpload } from '@/lib/http';

// ---------- Types ----------------------------------------------------------

export type NaikKelasStatus =
  | 'MATCH'
  | 'NAMA_BEDA'
  | 'NIS_TIDAK_DIKENAL'
  | 'SUDAH_ASSIGN';

export type NaikKelasAction =
  | 'assign'
  | 'skip'
  | 'pakai_db'
  | 'pakai_excel'
  | 'buat_baru';

export interface AnalyzedRow {
  rowIndex: number;
  nis: string;
  namaExcel: string;
  namaDb?: string | null;
  siswaId?: string | null;
  rombelKodeAsal?: string | null;
  rombelKodeTujuan: string;
  status: NaikKelasStatus;
  rombelBaru: boolean;
  defaultAction: NaikKelasAction;
}

export interface TidakTerassignItem {
  nis: string;
  nama: string;
}

export interface NaikKelasPreviewCounts {
  MATCH: number;
  NAMA_BEDA: number;
  NIS_TIDAK_DIKENAL: number;
  SUDAH_ASSIGN: number;
}

export interface NaikKelasPreviewResult {
  batchId: string;
  fileName: string;
  totalRows: number;
  rows: AnalyzedRow[];
  counts: NaikKelasPreviewCounts;
  tidakTerassign: TidakTerassignItem[];
}

export interface NaikKelasSelection {
  rowIndex: number;
  action: NaikKelasAction;
}

export interface NaikKelasConfirmInput {
  batchId: string;
  tahunAjaranId: string;
  selections: NaikKelasSelection[];
}

export interface NaikKelasConfirmResult {
  assigned: number;
  skipped: number;
  namaUpdated: number;
  siswaCreated: number;
  errors: Array<{ rowIndex: number; message: string }>;
}

// ---------- Hooks ----------------------------------------------------------

export function usePreviewNaikKelas() {
  return useMutation({
    mutationFn: ({ file, tahunAjaranId }: { file: File; tahunAjaranId: string }) => {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('tahunAjaranId', tahunAjaranId);
      return apiUpload<NaikKelasPreviewResult>('/api/v1/naik-kelas/preview', fd);
    },
  });
}

/** Query yang basi setelah enrollment berubah (daftar siswa, rombel, transaksi per kelas). */
function invalidateEnrollmentViews(qc: ReturnType<typeof useQueryClient>) {
  for (const key of ['siswa', 'rombel', 'enrollment', 'pembayaran', 'reports']) {
    void qc.invalidateQueries({ queryKey: [key] });
  }
}

export function useConfirmNaikKelas() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: NaikKelasConfirmInput) =>
      apiFetch<NaikKelasConfirmResult>('/api/v1/naik-kelas/confirm', {
        method: 'POST',
        body: input,
      }),
    onSuccess: () => invalidateEnrollmentViews(qc),
  });
}

export interface NaikKelasManualInput {
  siswaId: string;
  rombelKode: string;
  tahunAjaranId: string;
  /** Wajib `true` agar rombel yang belum ada boleh dibuat. */
  buatRombelBaru?: boolean;
}

export interface NaikKelasManualResult {
  enrollmentId: string;
  nis: string;
  nama: string;
  rombelKode: string;
  rombelDibuat: boolean;
  tahunAjaran: string;
}

export function useManualNaikKelas() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: NaikKelasManualInput) =>
      apiFetch<NaikKelasManualResult>('/api/v1/naik-kelas/manual', {
        method: 'POST',
        body: input,
      }),
    onSuccess: () => invalidateEnrollmentViews(qc),
  });
}
