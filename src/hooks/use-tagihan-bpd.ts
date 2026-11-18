'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'

import { apiFetch, apiUpload, HttpError, apiFetchRaw } from '@/lib/http'
import { filenameFromResponse, triggerBlobDownload } from '@/hooks/use-export'
import { formatAngka, hariIniWita } from '@/lib/format'
import type {
  ImportTagihanPreview,
  TagihanReviewResult,
  ReviewRow,
} from '@/services/tagihan-bpd.service'

export type { TagihanReviewResult, ReviewRow }

export interface ImportTagihanResult {
  importBatchId: string
  totalRows: number
  upserted: number
  skipped: number
  /** Baris bersumber BPD lama yang dihapus sebelum file baru dimuat. */
  replaced: number
  parseErrors?: string[]
}

export type ImportTagihanPreviewResult = ImportTagihanPreview & { parseErrors?: string[] }

export interface ImportManualResult {
  success: number
  skipped: number
  errors: string[]
}

export function useTagihanBpdReview() {
  return useQuery({
    queryKey: ['tagihan-bpd-review'],
    queryFn: () => apiFetch<TagihanReviewResult>('/api/v1/master-data/tagihan-bpd/review'),
  })
}

/** Hitung dampak import (baris diganti/dihapus) TANPA mengubah data. */
export function usePreviewImportTagihanBpd() {
  return useMutation({
    mutationFn: (file: File) => {
      const fd = new FormData()
      fd.append('file', file)
      return apiUpload<ImportTagihanPreviewResult>('/api/v1/master-data/tagihan-bpd/import', fd, {
        searchParams: { dryRun: '1' },
      })
    },
    onError: (err) => {
      const msg = err instanceof HttpError ? err.message : 'Gagal membaca file tagihan BPD.'
      toast.error(msg)
    },
  })
}

export function useImportTagihanBpd() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (file: File) => {
      const fd = new FormData()
      fd.append('file', file)
      return apiUpload<ImportTagihanResult>('/api/v1/master-data/tagihan-bpd/import', fd)
    },
    onSuccess: (data) => {
      toast.success(
        `Import selesai: ${formatAngka(data.upserted)} baris dimuat, ${formatAngka(data.replaced)} baris BPD lama diganti.`,
      )
      void qc.invalidateQueries({ queryKey: ['tagihan-bpd-review'] })
    },
    onError: (err) => {
      const msg = err instanceof HttpError ? err.message : 'Gagal mengimport file tagihan BPD.'
      toast.error(msg)
    },
  })
}

export function useExportTagihanBpd() {
  return useMutation({
    mutationFn: async (rows: ReviewRow[]) => {
      const res = await apiFetchRaw('/api/v1/master-data/tagihan-bpd/export', {
        method: 'POST',
        body: { rows },
      })
      if (!res.ok) {
        let message = `Unduh gagal (${res.status})`
        try {
          const json = (await res.json()) as { error?: { message?: string } }
          if (json?.error?.message) message = json.error.message
        } catch {
          /* ignore */
        }
        throw new HttpError('EXPORT_FAILED', message, res.status)
      }
      const blob = await res.blob()
      const date = hariIniWita()
      const name = filenameFromResponse(res, `Tagihan_SMAN_1_DENPASAR_upload_${date}.xlsx`)
      triggerBlobDownload(blob, name)
    },
    onSuccess: () => toast.success('File upload BPD berhasil diunduh.'),
    onError: (err) => {
      const msg = err instanceof HttpError ? err.message : 'Gagal mengekspor file tagihan.'
      toast.error(msg)
    },
  })
}

export function useDownloadManualTemplate() {
  return useMutation({
    mutationFn: async () => {
      const res = await fetch('/api/v1/master-data/tagihan-manual/template')
      if (!res.ok) {
        throw new HttpError('DOWNLOAD_FAILED', `Unduh gagal (${res.status})`, res.status)
      }
      const blob = await res.blob()
      const name = filenameFromResponse(res, 'Template_PembayaranManual.xlsx')
      triggerBlobDownload(blob, name)
    },
    onSuccess: () => toast.success('Template berhasil diunduh.'),
    onError: (err) => {
      const msg = err instanceof HttpError ? err.message : 'Gagal mengunduh template.'
      toast.error(msg)
    },
  })
}

export function useImportManual() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (file: File) => {
      const fd = new FormData()
      fd.append('file', file)
      return apiUpload<ImportManualResult>('/api/v1/master-data/tagihan-manual/import', fd)
    },
    onSuccess: (data) => {
      toast.success(
        `Import selesai: ${formatAngka(data.success)} periode keringanan ditambahkan.`,
      )
      void qc.invalidateQueries({ queryKey: ['tagihan-bpd-review'] })
    },
    onError: (err) => {
      const msg = err instanceof HttpError ? err.message : 'Gagal mengimport pembayaran manual.'
      toast.error(msg)
    },
  })
}

// ─── Manual add (ad-hoc per NIS) ──────────────────────────────────────────────

export interface AddManualTagihanInput {
  nis: string
  tahun: number
  bulan: number
  nominal: number
  keterangan?: string
}

export interface AddManualTagihanResult {
  created: boolean
  reason?: string
  nama?: string
}

export function useAddManualTagihan() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (input: AddManualTagihanInput) => {
      const data = await apiFetch<AddManualTagihanResult>('/api/v1/master-data/tagihan-bpd/manual', {
        method: 'POST',
        body: input,
      })
      // Server menjawab 200 + created:false bila tagihan tidak dibuat. Jadikan
      // error supaya dialog tetap terbuka dan isian tidak hilang.
      if (!data.created) {
        throw new HttpError('NOT_CREATED', data.reason ?? 'Tagihan tidak ditambahkan.', 409)
      }
      return data
    },
    onSuccess: (data) => {
      toast.success(`Tagihan ditambahkan untuk ${data.nama ?? '(siswa)'}`)
      void qc.invalidateQueries({ queryKey: ['tagihan-bpd-review'] })
    },
    onError: (err) => {
      const msg = err instanceof HttpError ? err.message : 'Gagal menambahkan tagihan.'
      toast.error(msg)
    },
  })
}

// ─── Bulk generate dari tunggakan ─────────────────────────────────────────────

export interface BulkGenerateInput {
  tahun: number
  bulan: number
  angkatan?: number
}

export interface BulkGenerateResult {
  totalEligible: number
  alreadyInMaster: number
  paidViaRekon: number
  paidViaManual: number
  hasKeringanan100: number
  hasPelunasan: number
  /** Jumlah tagihan yang dibuat (atau akan dibuat, bila pratinjau). */
  created: number
  dryRun?: boolean
}

/** Hitung berapa tagihan yang AKAN dibuat, tanpa menulis apa pun. */
export function usePreviewBulkGenerateTagihan() {
  return useMutation({
    mutationFn: (input: BulkGenerateInput) =>
      apiFetch<BulkGenerateResult>('/api/v1/master-data/tagihan-bpd/bulk-from-tunggakan', {
        method: 'POST',
        body: { ...input, dryRun: true },
      }),
    onError: (err) => {
      const msg = err instanceof HttpError ? err.message : 'Gagal menghitung tagihan.'
      toast.error(msg)
    },
  })
}

export function useBulkGenerateTagihan() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: BulkGenerateInput) =>
      apiFetch<BulkGenerateResult>('/api/v1/master-data/tagihan-bpd/bulk-from-tunggakan', {
        method: 'POST',
        body: input,
      }),
    onSuccess: (data) => {
      toast.success(`${formatAngka(data.created)} tagihan baru dibuat.`)
      void qc.invalidateQueries({ queryKey: ['tagihan-bpd-review'] })
    },
    onError: (err) => {
      const msg = err instanceof HttpError ? err.message : 'Gagal membuat tagihan.'
      toast.error(msg)
    },
  })
}
