'use client'

import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Loader2,
  Plus,
  RefreshCw,
  Upload,
  Wand2,
  X,
} from 'lucide-react'

import { PageHeader } from '@/components/layouts/page-header'
import { ConfirmDialog } from '@/components/feedback/confirm-dialog'
import { FormFieldWrapper } from '@/components/forms/form-field-wrapper'
import { ExcelUploader } from '@/components/uploaders/excel-uploader'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import {
  useTagihanBpdReview,
  useImportTagihanBpd,
  usePreviewImportTagihanBpd,
  useExportTagihanBpd,
  useDownloadManualTemplate,
  useImportManual,
  useAddManualTagihan,
  useBulkGenerateTagihan,
  usePreviewBulkGenerateTagihan,
  type AddManualTagihanInput,
  type BulkGenerateInput,
  type BulkGenerateResult,
  type ImportManualResult,
  type ImportTagihanResult,
  type ReviewRow,
} from '@/hooks/use-tagihan-bpd'
import {
  NAMA_BULAN,
  NAMA_BULAN_SINGKAT,
  formatAngka,
  formatPeriode,
  formatRupiah,
  formatWaktuWita,
  parseNominal,
  periodeSekarangWita,
} from '@/lib/format'
import { cn } from '@/lib/utils'

type FilterStatus = 'semua' | 'tetap' | 'dihapus_rekonsiliasi' | 'dihapus_manual'

const MAX_UPLOAD_BPD = 20 * 1024 * 1024
const MAX_UPLOAD_MANUAL = 10 * 1024 * 1024
const PAGE_SIZE = 100
const NOMINAL_DEFAULT = 350_000

function errorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback
}

// ─── Bagian kecil yang dipakai ulang ──────────────────────────────────────────

function InfoBox({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
      {children}
    </div>
  )
}

function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-3 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive"
    >
      <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1">{message}</span>
      {onRetry ? (
        <Button variant="outline" size="sm" onClick={onRetry} className="gap-2">
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Coba lagi
        </Button>
      ) : null}
    </div>
  )
}

function Angka({
  label,
  value,
  tone = 'default',
}: {
  label: string
  value: number
  tone?: 'default' | 'success' | 'warning' | 'destructive'
}) {
  return (
    <div className="rounded-md border border-slate-200 bg-white p-3">
      <p className="text-xs text-slate-500">{label}</p>
      <p
        className={cn(
          'mt-1 text-2xl font-bold tabular-nums',
          tone === 'default' && 'text-slate-800',
          tone === 'success' && 'text-success',
          tone === 'warning' && 'text-warning',
          tone === 'destructive' && 'text-destructive',
        )}
      >
        {formatAngka(value)}
      </p>
    </div>
  )
}

function DaftarPeringatan({ items, label }: { items: string[]; label: string }) {
  if (items.length === 0) return null
  return (
    <details className="rounded-md border border-warning/40 bg-warning/5 p-3">
      <summary className="cursor-pointer text-xs font-medium text-slate-700">
        {formatAngka(items.length)} {label}
      </summary>
      <ul className="mt-2 max-h-60 space-y-0.5 overflow-y-auto">
        {items.map((e, i) => (
          <li key={i} className="text-xs text-slate-600">
            {e}
          </li>
        ))}
      </ul>
    </details>
  )
}

function HasilCard({
  title,
  onDismiss,
  children,
}: {
  title: string
  onDismiss: () => void
  children: React.ReactNode
}) {
  return (
    <div className="rounded-lg border border-success/40 bg-success/5 p-4" role="status">
      <div className="flex items-start justify-between gap-3">
        <p className="flex items-center gap-2 text-sm font-semibold text-slate-800">
          <CheckCircle2 className="h-4 w-4 text-success" aria-hidden="true" />
          {title}
        </p>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 w-7 p-0"
          onClick={onDismiss}
          aria-label="Tutup ringkasan hasil"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
      <div className="mt-3 space-y-3">{children}</div>
    </div>
  )
}

// ─── Tab 1: Import tagihan BPD ────────────────────────────────────────────────

interface HasilImportBpd extends ImportTagihanResult {
  fileName: string
  selesaiPada: string
}

function ImportBpdTab({
  hasil,
  setHasil,
}: {
  hasil: HasilImportBpd | null
  setHasil: (h: HasilImportBpd | null) => void
}) {
  const review = useTagihanBpdReview()
  const previewMutation = usePreviewImportTagihanBpd()
  const importMutation = useImportTagihanBpd()
  const [file, setFile] = useState<File | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)

  const lastImportAt = review.data?.lastImportAt
  const totalMaster = review.data
    ? review.data.counts.tetap +
      review.data.counts.dihapus_rekonsiliasi +
      review.data.counts.dihapus_manual
    : null

  function pilihFile(f: File | null) {
    setFile(f)
    previewMutation.reset()
    importMutation.reset()
    // Pratinjau hanya MEMBACA file & menghitung dampak — tidak mengubah data.
    if (f) previewMutation.mutate(f)
  }

  const preview = file && previewMutation.isSuccess ? previewMutation.data : null

  async function jalankanImport() {
    if (!file || !preview) return
    try {
      const res = await importMutation.mutateAsync(file)
      setHasil({ ...res, fileName: file.name, selesaiPada: new Date().toISOString() })
      setFile(null)
      previewMutation.reset()
    } catch {
      /* pesan error ditampilkan lewat toast + kotak error di bawah */
    } finally {
      setConfirmOpen(false)
    }
  }

  return (
    <div className="space-y-5">
      <InfoBox>
        Unggah file tagihan dari asik.bpdbali. <strong>Tidak ada yang berubah saat file dipilih</strong>
        {' '}— sistem menampilkan dulu ringkasan dampaknya, dan data baru diganti setelah Anda
        menekan tombol konfirmasi. Tagihan yang dibuat manual atau otomatis tidak ikut dihapus.
      </InfoBox>

      {lastImportAt ? (
        <p className="text-xs text-slate-500">
          Import terakhir: {formatWaktuWita(lastImportAt)}
          {totalMaster !== null ? ` · ${formatAngka(totalMaster)} baris di master` : ''}
        </p>
      ) : null}

      {hasil ? (
        <HasilCard title="Import tagihan BPD selesai" onDismiss={() => setHasil(null)}>
          <p className="text-xs text-slate-600">
            File <span className="font-medium">{hasil.fileName}</span> ·{' '}
            {formatWaktuWita(hasil.selesaiPada)}
          </p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Angka label="Baris di file" value={hasil.totalRows} />
            <Angka label="Dimuat ke master" value={hasil.upserted} tone="success" />
            <Angka label="Baris BPD lama diganti" value={hasil.replaced} tone="warning" />
            <Angka
              label="Gagal dimuat"
              value={hasil.skipped}
              tone={hasil.skipped > 0 ? 'destructive' : 'default'}
            />
          </div>
          <DaftarPeringatan
            items={hasil.parseErrors ?? []}
            label="baris di file dilewati saat dibaca"
          />
        </HasilCard>
      ) : null}

      <ExcelUploader
        file={file}
        onChange={pilihFile}
        maxBytes={MAX_UPLOAD_BPD}
        disabled={importMutation.isPending}
      />

      {previewMutation.isPending ? (
        <div className="flex items-center gap-2 text-sm text-slate-500" role="status">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Membaca file dan menghitung dampaknya (belum ada data yang diubah)...
        </div>
      ) : null}

      {file && previewMutation.isError ? (
        <ErrorBox
          message={errorMessage(previewMutation.error, 'Gagal membaca file.')}
          onRetry={() => previewMutation.mutate(file)}
        />
      ) : null}

      {preview ? (
        <div className="space-y-4 rounded-lg border border-slate-200 bg-white p-4">
          <div>
            <p className="text-sm font-semibold text-slate-800">Ringkasan sebelum import</p>
            <p className="text-xs text-slate-500">
              File: {preview.fileName}. Belum ada yang diubah.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Angka label="Baris valid di file" value={preview.rowsInFile} />
            <Angka
              label="Baris BPD lama yang dihapus"
              value={preview.existingBpdRows}
              tone={preview.existingBpdRows > 0 ? 'destructive' : 'default'}
            />
            <Angka
              label="…yang tidak ada lagi di file baru"
              value={preview.bpdRowsNotInFile}
              tone={preview.bpdRowsNotInFile > 0 ? 'warning' : 'default'}
            />
            <Angka label="Tagihan manual/otomatis dipertahankan" value={preview.otherRowsKept} />
          </div>

          <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">
            <li>
              Semua <strong>{formatAngka(preview.existingBpdRows)}</strong> baris bersumber BPD yang
              ada sekarang dihapus, lalu diganti <strong>{formatAngka(preview.rowsInFile)}</strong>{' '}
              baris dari file ini.
            </li>
            {preview.bpdRowsNotInFile > 0 ? (
              <li>
                <strong>{formatAngka(preview.bpdRowsNotInFile)}</strong> tagihan BPD lama tidak ada
                di file baru, sehingga hilang dari master.
              </li>
            ) : null}
            {preview.otherRowsOverwritten > 0 ? (
              <li>
                <strong>{formatAngka(preview.otherRowsOverwritten)}</strong> tagihan
                manual/otomatis punya NIS dan periode yang sama dengan file, sehingga isinya ditimpa
                data BPD.
              </li>
            ) : null}
            <li>Proses ini tidak bisa dibatalkan dari aplikasi.</li>
          </ul>

          {preview.sameFileImportedAt ? (
            <p className="rounded-md border border-warning/40 bg-warning/5 p-3 text-xs text-slate-700">
              File dengan isi yang sama persis sudah pernah diimport pada{' '}
              {formatWaktuWita(preview.sameFileImportedAt)}.
            </p>
          ) : null}

          {preview.existingBpdRows > 0 && preview.rowsInFile < preview.existingBpdRows / 2 ? (
            <p className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-xs text-destructive">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              File ini jauh lebih sedikit dari data sekarang ({formatAngka(preview.rowsInFile)}{' '}
              berbanding {formatAngka(preview.existingBpdRows)} baris). Pastikan ini file tagihan
              yang lengkap, bukan potongan.
            </p>
          ) : null}

          <DaftarPeringatan
            items={preview.parseErrors ?? []}
            label="baris di file tidak terbaca dan akan dilewati"
          />

          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={() => pilihFile(null)} disabled={importMutation.isPending}>
              Batal
            </Button>
            <Button
              variant="destructive"
              onClick={() => setConfirmOpen(true)}
              disabled={importMutation.isPending}
              className="gap-2"
            >
              {importMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Upload className="h-4 w-4" aria-hidden="true" />
              )}
              Ganti tagihan BPD dengan file ini
            </Button>
          </div>
        </div>
      ) : null}

      {importMutation.isPending ? (
        <div className="flex items-center gap-2 text-sm text-slate-500" role="status">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Mengganti data, bisa sampai 2 menit untuk file besar. Jangan tutup halaman ini...
        </div>
      ) : null}

      {importMutation.isError ? (
        <ErrorBox
          message={`${errorMessage(importMutation.error, 'Gagal mengimport file.')} Data lama tidak berubah.`}
        />
      ) : null}

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        variant="destructive"
        title="Ganti tagihan BPD?"
        description={
          preview
            ? `${formatAngka(preview.existingBpdRows)} baris tagihan BPD yang ada sekarang akan dihapus dan diganti ${formatAngka(preview.rowsInFile)} baris dari "${preview.fileName}". Tindakan ini tidak bisa dibatalkan.`
            : undefined
        }
        confirmLabel={
          preview ? `Ya, ganti ${formatAngka(preview.existingBpdRows)} baris` : 'Ya, ganti'
        }
        isLoading={importMutation.isPending}
        onConfirm={jalankanImport}
      />
    </div>
  )
}

// ─── Tab 2: Pembayaran manual ─────────────────────────────────────────────────

interface HasilImportManual extends ImportManualResult {
  fileName: string
  selesaiPada: string
}

function PembayaranManualTab({
  hasil,
  setHasil,
}: {
  hasil: HasilImportManual | null
  setHasil: (h: HasilImportManual | null) => void
}) {
  const templateMutation = useDownloadManualTemplate()
  const importMutation = useImportManual()
  const [file, setFile] = useState<File | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)

  async function jalankan() {
    if (!file) return
    try {
      const res = await importMutation.mutateAsync(file)
      setHasil({ ...res, fileName: file.name, selesaiPada: new Date().toISOString() })
      setFile(null)
    } catch {
      /* ditampilkan di bawah */
    } finally {
      setConfirmOpen(false)
    }
  }

  return (
    <div className="space-y-5">
      <InfoBox>
        Daftarkan pembayaran di luar BPD (tunai, ambil ijazah, kurang mampu) supaya tidak ikut
        ditagihkan lagi. Unduh templat, isi datanya, pilih filenya, lalu tekan{' '}
        <strong>Import</strong>. Tiap bulan pada rentang yang diisi dicatat sebagai keringanan 100%.
      </InfoBox>

      <Button
        variant="outline"
        className="gap-2"
        onClick={() => templateMutation.mutate()}
        disabled={templateMutation.isPending}
      >
        {templateMutation.isPending ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : (
          <Download className="h-4 w-4" aria-hidden="true" />
        )}
        Unduh Templat Excel
      </Button>

      {hasil ? (
        <HasilCard title="Import pembayaran manual selesai" onDismiss={() => setHasil(null)}>
          <p className="text-xs text-slate-600">
            File <span className="font-medium">{hasil.fileName}</span> ·{' '}
            {formatWaktuWita(hasil.selesaiPada)}
          </p>
          <div className="grid grid-cols-2 gap-3">
            <Angka label="Bulan keringanan dicatat" value={hasil.success} tone="success" />
            <Angka
              label="Baris dilewati"
              value={hasil.skipped}
              tone={hasil.skipped > 0 ? 'warning' : 'default'}
            />
          </div>
          <DaftarPeringatan items={hasil.errors} label="catatan/peringatan" />
        </HasilCard>
      ) : null}

      <ExcelUploader
        file={file}
        onChange={(f) => {
          setFile(f)
          importMutation.reset()
        }}
        maxBytes={MAX_UPLOAD_MANUAL}
        disabled={importMutation.isPending}
      />

      {file ? (
        <div className="flex justify-end">
          <Button
            onClick={() => setConfirmOpen(true)}
            disabled={importMutation.isPending}
            className="gap-2"
          >
            {importMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Upload className="h-4 w-4" aria-hidden="true" />
            )}
            Import
          </Button>
        </div>
      ) : null}

      {importMutation.isPending ? (
        <div className="flex items-center gap-2 text-sm text-slate-500" role="status">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Memproses file...
        </div>
      ) : null}

      {importMutation.isError ? (
        <ErrorBox message={errorMessage(importMutation.error, 'Gagal mengimport file.')} />
      ) : null}

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Import pembayaran manual?"
        description={
          file
            ? `Setiap bulan pada rentang di "${file.name}" dicatat sebagai keringanan 100%. Bila siswa sudah punya keringanan di bulan yang sama, keringanan itu diperbarui dengan data dari file ini.`
            : undefined
        }
        confirmLabel="Ya, import"
        isLoading={importMutation.isPending}
        onConfirm={jalankan}
      />
    </div>
  )
}

// ─── Tab 3: Periksa & unduh ───────────────────────────────────────────────────

const FILTER_LABEL: Record<FilterStatus, string> = {
  semua: 'Semua',
  tetap: 'Tetap ditagih',
  dihapus_rekonsiliasi: 'Sudah bayar via BPD',
  dihapus_manual: 'Keringanan / manual',
}

function StatusBadge({ status }: { status: ReviewRow['status'] }) {
  if (status === 'tetap') {
    return (
      <Badge variant="outline" className="text-[10px]">
        Tetap ditagih
      </Badge>
    )
  }
  if (status === 'dihapus_rekonsiliasi') {
    return (
      <Badge variant="success" className="text-[10px]">
        Sudah bayar via BPD
      </Badge>
    )
  }
  return (
    <Badge variant="warning" className="text-[10px]">
      Keringanan / manual
    </Badge>
  )
}

const SUMBER_LABEL: Record<ReviewRow['sumber'], string> = {
  BPD: 'BPD',
  MANUAL: 'Manual',
  AUTO_GENERATE: 'Otomatis',
}

interface HasilBulk extends BulkGenerateResult {
  input: BulkGenerateInput
  selesaiPada: string
}

function ReviewExportTab({
  hasilBulk,
  setHasilBulk,
}: {
  hasilBulk: HasilBulk | null
  setHasilBulk: (h: HasilBulk | null) => void
}) {
  const { data, isLoading, isError, error, refetch, isFetching } = useTagihanBpdReview()
  const exportMutation = useExportTagihanBpd()
  const [filter, setFilter] = useState<FilterStatus>('semua')
  const [cari, setCari] = useState('')
  const [page, setPage] = useState(1)
  const [manualOpen, setManualOpen] = useState(false)
  const [bulkOpen, setBulkOpen] = useState(false)

  const counts = data?.counts ?? { tetap: 0, dihapus_rekonsiliasi: 0, dihapus_manual: 0 }
  const total = counts.tetap + counts.dihapus_rekonsiliasi + counts.dihapus_manual
  const countByFilter: Record<FilterStatus, number> = { semua: total, ...counts }

  const rows = data?.rows
  const tetapRows = useMemo(() => (rows ?? []).filter((r) => r.status === 'tetap'), [rows])

  const filteredRows = useMemo(() => {
    const q = cari.trim().toLowerCase()
    return (rows ?? []).filter((r) => {
      if (filter !== 'semua' && r.status !== filter) return false
      if (!q) return true
      return r.nis.toLowerCase().includes(q) || r.nama.toLowerCase().includes(q)
    })
  }, [rows, filter, cari])

  useEffect(() => {
    setPage(1)
  }, [filter, cari])

  const pageCount = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE))
  const safePage = Math.min(page, pageCount)
  const start = (safePage - 1) * PAGE_SIZE
  const pageRows = filteredRows.slice(start, start + PAGE_SIZE)

  return (
    <div className="space-y-5">
      <InfoBox>
        Periksa hasilnya sebelum diunggah ke asik.bpdbali. Hanya baris berstatus{' '}
        <strong>Tetap ditagih</strong> yang masuk ke file unduhan; baris yang sudah dibayar via BPD
        atau mendapat keringanan/pembayaran manual otomatis dikeluarkan.
      </InfoBox>

      {hasilBulk ? (
        <HasilCard
          title={`Tagihan dari tunggakan ${formatPeriode(hasilBulk.input.tahun, hasilBulk.input.bulan)} selesai dibuat`}
          onDismiss={() => setHasilBulk(null)}
        >
          <p className="text-xs text-slate-600">
            {hasilBulk.input.angkatan ? `Angkatan ${hasilBulk.input.angkatan}` : 'Semua angkatan'} ·{' '}
            {formatWaktuWita(hasilBulk.selesaiPada)}
          </p>
          <RincianBulk data={hasilBulk} labelDibuat="Tagihan baru dibuat" />
        </HasilCard>
      ) : null}

      {isLoading ? (
        <div className="space-y-2" role="status" aria-label="Memuat data tagihan">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-8 w-full" />
          ))}
        </div>
      ) : null}

      {isError ? (
        <ErrorBox
          message={`Gagal memuat data tagihan: ${errorMessage(error, 'kesalahan tidak diketahui')}.`}
          onRetry={() => void refetch()}
        />
      ) : null}

      {data && !isLoading ? (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Angka label="Total di master" value={total} />
            <Angka label="Sudah bayar via BPD" value={counts.dihapus_rekonsiliasi} tone="success" />
            <Angka label="Keringanan / manual" value={counts.dihapus_manual} tone="warning" />
            <Angka label="Tetap ditagih" value={counts.tetap} />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap gap-2" role="group" aria-label="Saring status">
              {(Object.keys(FILTER_LABEL) as FilterStatus[]).map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setFilter(val)}
                  aria-pressed={filter === val}
                  className={cn(
                    'rounded-md px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    filter === val
                      ? 'bg-slate-800 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200',
                  )}
                >
                  {FILTER_LABEL[val]} ({formatAngka(countByFilter[val])})
                </button>
              ))}
            </div>

            <div className="ml-auto flex flex-wrap gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setManualOpen(true)}
                className="gap-2"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Tambah Tagihan
              </Button>
              <Button variant="outline" size="sm" onClick={() => setBulkOpen(true)} className="gap-2">
                <Wand2 className="h-4 w-4" aria-hidden="true" />
                Buat dari Tunggakan
              </Button>
              <Button
                size="sm"
                onClick={() => exportMutation.mutate(tetapRows)}
                disabled={exportMutation.isPending || tetapRows.length === 0}
                className="gap-2"
              >
                {exportMutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Download className="h-4 w-4" aria-hidden="true" />
                )}
                Unduh file untuk BPD ({formatAngka(tetapRows.length)} baris)
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Input
              value={cari}
              onChange={(e) => setCari(e.target.value)}
              placeholder="Cari NIS atau nama..."
              aria-label="Cari NIS atau nama"
              className="max-w-xs"
            />
            {isFetching ? (
              <span className="flex items-center gap-1 text-xs text-slate-500" role="status">
                <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                Memperbarui...
              </span>
            ) : null}
          </div>

          {total === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 py-12 text-center text-sm text-slate-500">
              Master tagihan masih kosong. Import file tagihan BPD di tab pertama, atau buat tagihan
              dari tunggakan.
            </div>
          ) : filteredRows.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 py-12 text-center text-sm text-slate-500">
              Tidak ada baris yang cocok dengan saringan{cari.trim() ? ' dan pencarian' : ''} ini.
            </div>
          ) : (
            <>
              <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                <table className="w-full min-w-[820px] border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-100 text-slate-700">
                      <th scope="col" className="border-b border-slate-200 px-2 py-2 text-left font-semibold">#</th>
                      <th scope="col" className="border-b border-slate-200 px-2 py-2 text-left font-semibold">NIS</th>
                      <th scope="col" className="border-b border-slate-200 px-2 py-2 text-left font-semibold">Nama</th>
                      <th scope="col" className="border-b border-slate-200 px-2 py-2 text-left font-semibold">Kelas</th>
                      <th scope="col" className="border-b border-slate-200 px-2 py-2 text-left font-semibold">Periode</th>
                      <th scope="col" className="border-b border-slate-200 px-2 py-2 text-right font-semibold">Nominal</th>
                      <th scope="col" className="border-b border-slate-200 px-2 py-2 text-left font-semibold">Sumber</th>
                      <th scope="col" className="border-b border-slate-200 px-2 py-2 text-left font-semibold">Status</th>
                      <th scope="col" className="border-b border-slate-200 px-2 py-2 text-left font-semibold">Alasan</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pageRows.map((row, idx) => (
                      <tr
                        key={`${row.nis}-${row.tahun}-${row.bulan}`}
                        className={cn(
                          'border-b border-slate-100 hover:bg-slate-50',
                          row.status !== 'tetap' && 'text-slate-500',
                        )}
                      >
                        <td className="px-2 py-1.5 tabular-nums text-slate-400">{start + idx + 1}</td>
                        <td className="px-2 py-1.5 tabular-nums">{row.nis}</td>
                        <td className="px-2 py-1.5">{row.nama}</td>
                        <td className="px-2 py-1.5">
                          {row.kelas}
                          {row.jurusan}
                        </td>
                        <td className="px-2 py-1.5 whitespace-nowrap">
                          {NAMA_BULAN_SINGKAT[row.bulan - 1] ?? row.bulan} {row.tahun}
                        </td>
                        <td className="px-2 py-1.5 text-right tabular-nums">
                          {formatRupiah(row.nominal)}
                        </td>
                        <td className="px-2 py-1.5">{SUMBER_LABEL[row.sumber] ?? row.sumber}</td>
                        <td className="px-2 py-1.5">
                          <StatusBadge status={row.status} />
                        </td>
                        <td className="px-2 py-1.5">{row.alasan ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-col gap-2 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
                <span>
                  Baris {formatAngka(start + 1)}–{formatAngka(start + pageRows.length)} dari{' '}
                  {formatAngka(filteredRows.length)}
                </span>
                <div className="flex items-center gap-2">
                  <span>
                    Halaman {safePage} dari {pageCount}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-9 w-9 p-0"
                    onClick={() => setPage(safePage - 1)}
                    disabled={safePage <= 1}
                    aria-label="Halaman sebelumnya"
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-9 w-9 p-0"
                    onClick={() => setPage(safePage + 1)}
                    disabled={safePage >= pageCount}
                    aria-label="Halaman berikutnya"
                  >
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            </>
          )}

          {data.lastImportAt ? (
            <p className="text-xs text-slate-400">
              Master terakhir diperbarui: {formatWaktuWita(data.lastImportAt)}
            </p>
          ) : null}
        </>
      ) : null}

      <ManualTagihanDialog open={manualOpen} onOpenChange={setManualOpen} />
      <BulkGenerateDialog
        open={bulkOpen}
        onOpenChange={setBulkOpen}
        onDone={(input, res) =>
          setHasilBulk({ ...res, input, selesaiPada: new Date().toISOString() })
        }
      />
    </div>
  )
}

function RincianBulk({ data, labelDibuat }: { data: BulkGenerateResult; labelDibuat: string }) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <Angka label={labelDibuat} value={data.created} tone="success" />
        <Angka label="Siswa aktif diperiksa" value={data.totalEligible} />
      </div>
      <dl className="grid grid-cols-1 gap-x-6 gap-y-1 text-xs text-slate-600 sm:grid-cols-2">
        <div className="flex justify-between gap-3">
          <dt>Sudah ada di master</dt>
          <dd className="tabular-nums">{formatAngka(data.alreadyInMaster)}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt>Sudah bayar via BPD</dt>
          <dd className="tabular-nums">{formatAngka(data.paidViaRekon)}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt>Sudah bayar manual</dt>
          <dd className="tabular-nums">{formatAngka(data.paidViaManual)}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt>Keringanan 100%</dt>
          <dd className="tabular-nums">{formatAngka(data.hasKeringanan100)}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt>Sudah pelunasan</dt>
          <dd className="tabular-nums">{formatAngka(data.hasPelunasan)}</dd>
        </div>
      </dl>
    </div>
  )
}

// ─── Halaman ──────────────────────────────────────────────────────────────────

export default function TagihanBpdPage() {
  // Ringkasan hasil disimpan di level halaman supaya tidak hilang saat pindah tab.
  const [hasilImport, setHasilImport] = useState<HasilImportBpd | null>(null)
  const [hasilManual, setHasilManual] = useState<HasilImportManual | null>(null)
  const [hasilBulk, setHasilBulk] = useState<HasilBulk | null>(null)

  return (
    <div className="space-y-5">
      <PageHeader
        title="Tagihan BPD"
        description="Import tagihan dari BPD, catat pembayaran manual, lalu unduh file bersih untuk diunggah kembali ke BPD."
      />

      <Tabs defaultValue="import-bpd">
        <TabsList className="mb-4 h-auto flex-wrap">
          <TabsTrigger value="import-bpd">1. Import Tagihan BPD</TabsTrigger>
          <TabsTrigger value="pembayaran-manual">2. Pembayaran Manual</TabsTrigger>
          <TabsTrigger value="review-export">3. Periksa &amp; Unduh</TabsTrigger>
        </TabsList>

        <TabsContent value="import-bpd">
          <ImportBpdTab hasil={hasilImport} setHasil={setHasilImport} />
        </TabsContent>

        <TabsContent value="pembayaran-manual">
          <PembayaranManualTab hasil={hasilManual} setHasil={setHasilManual} />
        </TabsContent>

        <TabsContent value="review-export">
          <ReviewExportTab hasilBulk={hasilBulk} setHasilBulk={setHasilBulk} />
        </TabsContent>
      </Tabs>
    </div>
  )
}

// ─── Isian periode (dipakai dua dialog) ───────────────────────────────────────

function validasiTahun(v: string): string | undefined {
  if (!/^\d{4}$/.test(v.trim())) return 'Isi tahun 4 angka, mis. 2026.'
  const n = Number(v)
  if (n < 2000 || n > 2100) return 'Tahun harus antara 2000 dan 2100.'
  return undefined
}

function PeriodeFields({
  tahun,
  bulan,
  onTahun,
  onBulan,
  errorTahun,
  disabled,
}: {
  tahun: string
  bulan: string
  onTahun: (v: string) => void
  onBulan: (v: string) => void
  errorTahun?: string
  disabled?: boolean
}) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <FormFieldWrapper label="Bulan" required>
        <Select value={bulan} onValueChange={onBulan} disabled={disabled}>
          <SelectTrigger aria-label="Bulan">
            <SelectValue placeholder="Pilih bulan" />
          </SelectTrigger>
          <SelectContent>
            {NAMA_BULAN.map((nama, i) => (
              <SelectItem key={nama} value={String(i + 1)}>
                {nama}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FormFieldWrapper>
      <FormFieldWrapper label="Tahun" required error={errorTahun}>
        <Input
          value={tahun}
          onChange={(e) => onTahun(e.target.value)}
          inputMode="numeric"
          maxLength={4}
          disabled={disabled}
        />
      </FormFieldWrapper>
    </div>
  )
}

// ─── Dialog: tambah satu tagihan ──────────────────────────────────────────────

function ManualTagihanDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
}) {
  const addManual = useAddManualTagihan()
  const sekarang = periodeSekarangWita()
  const [nis, setNis] = useState('')
  const [tahun, setTahun] = useState(String(sekarang.year))
  const [bulan, setBulan] = useState(String(sekarang.month))
  const [nominal, setNominal] = useState(formatAngka(NOMINAL_DEFAULT))
  const [dicoba, setDicoba] = useState(false)

  const nominalAngka = parseNominal(nominal)
  const errNis = !nis.trim() ? 'NIS wajib diisi.' : undefined
  const errTahun = validasiTahun(tahun)
  const errNominal =
    nominalAngka === null
      ? 'Isi nominal dengan angka, mis. 350.000.'
      : nominalAngka <= 0
        ? 'Nominal harus lebih dari 0.'
        : nominalAngka > 100_000_000
          ? 'Nominal terlalu besar.'
          : undefined
  const valid = !errNis && !errTahun && !errNominal

  function tutup(v: boolean) {
    if (!v) {
      addManual.reset()
      setDicoba(false)
    }
    onOpenChange(v)
  }

  async function simpan(e: React.FormEvent) {
    e.preventDefault()
    setDicoba(true)
    if (!valid || nominalAngka === null) return
    const input: AddManualTagihanInput = {
      nis: nis.trim(),
      tahun: Number(tahun),
      bulan: Number(bulan),
      nominal: nominalAngka,
    }
    try {
      await addManual.mutateAsync(input)
      // Hanya ditutup & dikosongkan bila tagihan benar-benar dibuat.
      setNis('')
      setNominal(formatAngka(NOMINAL_DEFAULT))
      setDicoba(false)
      onOpenChange(false)
    } catch {
      /* dialog tetap terbuka; pesan tampil di bawah form */
    }
  }

  return (
    <Dialog open={open} onOpenChange={tutup}>
      <DialogContent className="max-w-md">
        <form onSubmit={simpan} className="space-y-4" noValidate>
          <DialogHeader>
            <DialogTitle>Tambah Tagihan</DialogTitle>
            <DialogDescription>
              Menambah satu baris tagihan ke master untuk satu siswa. Kelas diisi otomatis dari
              rombel siswa di tahun ajaran aktif.
            </DialogDescription>
          </DialogHeader>

          <FormFieldWrapper label="NIS" required error={dicoba ? errNis : undefined}>
            <Input
              value={nis}
              onChange={(e) => setNis(e.target.value)}
              placeholder="Mis. 25093"
              inputMode="numeric"
              autoFocus
            />
          </FormFieldWrapper>

          <PeriodeFields
            tahun={tahun}
            bulan={bulan}
            onTahun={setTahun}
            onBulan={setBulan}
            errorTahun={dicoba ? errTahun : undefined}
            disabled={addManual.isPending}
          />

          <FormFieldWrapper
            label="Nominal (Rp)"
            required
            error={dicoba ? errNominal : undefined}
            hint={nominalAngka !== null ? `Terbaca: ${formatRupiah(nominalAngka)}` : undefined}
          >
            <Input
              value={nominal}
              onChange={(e) => setNominal(e.target.value)}
              onBlur={() => {
                if (nominalAngka !== null) setNominal(formatAngka(nominalAngka))
              }}
              inputMode="numeric"
            />
          </FormFieldWrapper>

          {addManual.isError ? (
            <ErrorBox message={errorMessage(addManual.error, 'Tagihan tidak ditambahkan.')} />
          ) : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => tutup(false)}
              disabled={addManual.isPending}
            >
              Batal
            </Button>
            <Button type="submit" disabled={addManual.isPending} className="gap-2">
              {addManual.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : null}
              Tambah
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

// ─── Dialog: buat tagihan dari tunggakan ──────────────────────────────────────

function BulkGenerateDialog({
  open,
  onOpenChange,
  onDone,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  onDone: (input: BulkGenerateInput, res: BulkGenerateResult) => void
}) {
  const preview = usePreviewBulkGenerateTagihan()
  const generate = useBulkGenerateTagihan()
  const sekarang = periodeSekarangWita()
  const [tahun, setTahun] = useState(String(sekarang.year))
  const [bulan, setBulan] = useState(String(sekarang.month))
  const [angkatan, setAngkatan] = useState('')
  const [dicoba, setDicoba] = useState(false)

  const errTahun = validasiTahun(tahun)
  const errAngkatan = angkatan.trim() ? validasiTahun(angkatan) : undefined
  const valid = !errTahun && !errAngkatan
  const sibuk = preview.isPending || generate.isPending
  const hasilPratinjau = preview.isSuccess ? preview.data : null

  function ubah<T>(setter: (v: T) => void) {
    return (v: T) => {
      setter(v)
      // Isian berubah → hitungan lama tidak berlaku lagi.
      preview.reset()
      generate.reset()
    }
  }

  function inputSekarang(): BulkGenerateInput {
    return {
      tahun: Number(tahun),
      bulan: Number(bulan),
      angkatan: angkatan.trim() ? Number(angkatan) : undefined,
    }
  }

  function tutup(v: boolean) {
    if (!v) {
      preview.reset()
      generate.reset()
      setDicoba(false)
    }
    onOpenChange(v)
  }

  function hitung(e: React.FormEvent) {
    e.preventDefault()
    setDicoba(true)
    if (!valid) return
    preview.mutate(inputSekarang())
  }

  async function buat() {
    const input = inputSekarang()
    try {
      const res = await generate.mutateAsync(input)
      onDone(input, res)
      tutup(false)
    } catch {
      /* dialog tetap terbuka; pesan tampil di bawah */
    }
  }

  return (
    <Dialog open={open} onOpenChange={tutup}>
      <DialogContent className="max-w-md">
        <form onSubmit={hitung} className="space-y-4" noValidate>
          <DialogHeader>
            <DialogTitle>Buat Tagihan dari Tunggakan</DialogTitle>
            <DialogDescription>
              Membuat tagihan untuk semua siswa aktif yang belum membayar pada periode terpilih dan
              belum ada di master. Siswa yang sudah bayar, mendapat keringanan 100%, atau sudah
              pelunasan dilewati. Sistem menghitung dulu; tagihan baru dibuat setelah Anda
              menyetujui jumlahnya.
            </DialogDescription>
          </DialogHeader>

          <PeriodeFields
            tahun={tahun}
            bulan={bulan}
            onTahun={ubah(setTahun)}
            onBulan={ubah(setBulan)}
            errorTahun={dicoba ? errTahun : undefined}
            disabled={sibuk}
          />

          <FormFieldWrapper
            label="Angkatan"
            hint="Kosongkan untuk semua angkatan."
            error={dicoba ? errAngkatan : undefined}
          >
            <Input
              value={angkatan}
              onChange={(e) => ubah(setAngkatan)(e.target.value)}
              placeholder="Mis. 2025"
              inputMode="numeric"
              maxLength={4}
              disabled={sibuk}
            />
          </FormFieldWrapper>

          {hasilPratinjau ? (
            <div className="space-y-3 rounded-md border border-slate-200 bg-slate-50 p-3">
              <p className="text-sm font-medium text-slate-800">
                Hasil hitung untuk {formatPeriode(Number(tahun), Number(bulan))} — belum ada yang
                dibuat
              </p>
              <RincianBulk data={hasilPratinjau} labelDibuat="Tagihan yang akan dibuat" />
            </div>
          ) : null}

          {preview.isError ? (
            <ErrorBox message={errorMessage(preview.error, 'Gagal menghitung tagihan.')} />
          ) : null}
          {generate.isError ? (
            <ErrorBox message={errorMessage(generate.error, 'Gagal membuat tagihan.')} />
          ) : null}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => tutup(false)} disabled={sibuk}>
              Batal
            </Button>
            {hasilPratinjau ? (
              <Button
                type="button"
                onClick={() => void buat()}
                disabled={sibuk || hasilPratinjau.created === 0}
                className="gap-2"
              >
                {generate.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : null}
                {hasilPratinjau.created === 0
                  ? 'Tidak ada yang perlu dibuat'
                  : `Buat ${formatAngka(hasilPratinjau.created)} tagihan`}
              </Button>
            ) : (
              <Button type="submit" disabled={sibuk} className="gap-2">
                {preview.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : null}
                Hitung dulu
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
