'use client'

import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  AlertTriangle,
  Archive,
  ArrowRight,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  Loader2,
  Package,
  RefreshCw,
} from 'lucide-react'
import Link from 'next/link'

import { PageHeader } from '@/components/layouts/page-header'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { EmptyState } from '@/components/feedback/empty-state'
import { Checkbox } from '@/components/ui/checkbox'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { apiFetch } from '@/lib/http'
import type { RombelDTO, TahunAjaranDTO } from '@/types/domain'
import { useExportBatch, useExportExcel, useExportPdf } from '@/hooks/use-export'
import { cn } from '@/lib/utils'

interface AngkatanPreset {
  angkatan: number
  grade: 'X' | 'XI' | 'XII'
  tahunAjaranId: string
  tahunAjaranKode: string
  label: string
}

function ErrorBox({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-3 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive"
    >
      <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1">{message}</span>
      <Button variant="outline" size="sm" onClick={onRetry} className="gap-2">
        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
        Coba lagi
      </Button>
    </div>
  )
}

type PreviewState =
  | { status: 'idle' }
  | { status: 'checking' }
  | { status: 'ok' }
  | { status: 'error'; message: string }

function previewUrl(rombelId: string): string {
  return `/api/v1/export/preview/pdf/${encodeURIComponent(rombelId)}`
}

/**
 * Periksa dulu apakah server bisa membuat pratinjau, supaya kegagalan tampil
 * sebagai pesan — bukan JSON mentah di dalam bingkai. Bingkai tetap memuat
 * URL aslinya (CSP halaman tidak mengizinkan `blob:` sebagai sumber bingkai);
 * badan respons pemeriksaan dibatalkan begitu statusnya diketahui.
 */
function usePdfPreviewCheck(rombelId: string, attempt: number): PreviewState {
  const [state, setState] = useState<PreviewState>({ status: 'idle' })

  useEffect(() => {
    if (!rombelId) {
      setState({ status: 'idle' })
      return
    }
    const controller = new AbortController()
    setState({ status: 'checking' })

    void (async () => {
      try {
        const res = await fetch(previewUrl(rombelId), { signal: controller.signal })
        if (!res.ok) {
          let message = `server menjawab ${res.status}`
          try {
            const json = (await res.json()) as { error?: { message?: string } }
            if (json?.error?.message) message = json.error.message
          } catch {
            /* bukan JSON */
          }
          throw new Error(message)
        }
        void res.body?.cancel().catch(() => undefined)
        if (!controller.signal.aborted) setState({ status: 'ok' })
      } catch (err) {
        if (controller.signal.aborted) return
        setState({
          status: 'error',
          message: err instanceof Error ? err.message : 'tidak dapat menghubungi server',
        })
      }
    })()

    return () => controller.abort()
  }, [rombelId, attempt])

  return state
}

export default function EksporPage() {
  const {
    data: tahunAjaranList,
    isLoading: loadingTA,
    isError: errorTA,
    refetch: refetchTA,
  } = useQuery({
    queryKey: ['tahun-ajaran', 'all'],
    queryFn: () => apiFetch<TahunAjaranDTO[]>('/api/v1/tahun-ajaran'),
  })

  const [showArchive, setShowArchive] = useState(false)
  const [selectedPreset, setSelectedPreset] = useState<AngkatanPreset | null>(null)
  const [selectedRombelIds, setSelectedRombelIds] = useState<Set<string>>(new Set())
  const [previewRombelId, setPreviewRombelId] = useState<string>('')

  // Compute active + archive angkatan presets.
  // Active TA = yang isActive=true. Dari situ turunkan 3 angkatan (X/XI/XII).
  const { activePresets, archivePresets } = useMemo(() => {
    const list = tahunAjaranList ?? []
    const activeTA = list.find((t) => t.isActive)
    const active: AngkatanPreset[] = []
    const archive: AngkatanPreset[] = []
    if (activeTA) {
      // Kelas XII → angkatan = tahunMulai - 2 (masuk 2 tahun lalu)
      // Kelas XI  → angkatan = tahunMulai - 1
      // Kelas X   → angkatan = tahunMulai
      const gradeMap: Array<[number, 'X' | 'XI' | 'XII']> = [
        [activeTA.tahunMulai - 2, 'XII'],
        [activeTA.tahunMulai - 1, 'XI'],
        [activeTA.tahunMulai, 'X'],
      ]
      for (const [angkatan, grade] of gradeMap) {
        active.push({
          angkatan,
          grade,
          tahunAjaranId: activeTA.id,
          tahunAjaranKode: activeTA.kode,
          label: `Kelas ${grade} · Angkatan ${angkatan}`,
        })
      }
      // Archive: semua TA lain (sebelum aktif), derive hanya angkatan XII dari tiap TA
      // (angkatan yang sudah lulus di TA tsb)
      const olderTAs = list
        .filter((t) => !t.isActive && t.tahunMulai < activeTA.tahunMulai)
        .sort((a, b) => b.tahunMulai - a.tahunMulai)
      for (const ta of olderTAs) {
        const angkatan = ta.tahunMulai - 2
        archive.push({
          angkatan,
          grade: 'XII',
          tahunAjaranId: ta.id,
          tahunAjaranKode: ta.kode,
          label: `Angkatan ${angkatan} · Lulus ${ta.tahunAkhir}`,
        })
      }
    }
    return { activePresets: active, archivePresets: archive }
  }, [tahunAjaranList])

  // Auto-select first active preset on load
  useEffect(() => {
    if (!selectedPreset && activePresets.length > 0) {
      // Default: Kelas XII (paling relevan untuk laporan komite)
      const xii = activePresets.find((p) => p.grade === 'XII')
      setSelectedPreset(xii ?? activePresets[0] ?? null)
    }
  }, [activePresets, selectedPreset])

  // Rombels untuk angkatan terpilih: filter rombels di TA terpilih yang grade-nya match
  const {
    data: rombelPayload,
    isLoading: loadingRombel,
    isError: errorRombel,
    refetch: refetchRombel,
  } = useQuery({
    queryKey: ['rombel', 'preset', selectedPreset?.tahunAjaranId, selectedPreset?.grade],
    queryFn: () =>
      apiFetch<RombelDTO[]>('/api/v1/rombel', {
        searchParams: {
          limit: 100,
          tahunAjaranId: selectedPreset?.tahunAjaranId ?? '',
        },
      }),
    enabled: Boolean(selectedPreset?.tahunAjaranId),
  })

  const rombels = useMemo(() => {
    if (!rombelPayload || !selectedPreset) return []
    return rombelPayload.filter((r) => r.grade === selectedPreset.grade)
  }, [rombelPayload, selectedPreset])

  // Reset selections when preset changes
  useEffect(() => {
    setSelectedRombelIds(new Set())
    setPreviewRombelId('')
  }, [selectedPreset?.tahunAjaranId, selectedPreset?.grade])

  // Auto-select first rombel for preview saat data load
  useEffect(() => {
    if (rombels.length > 0 && !previewRombelId) {
      setPreviewRombelId(rombels[0]!.id)
    }
  }, [rombels, previewRombelId])

  const [previewAttempt, setPreviewAttempt] = useState(0)

  const pdfMutation = useExportPdf()
  const excelMutation = useExportExcel()
  const batchMutation = useExportBatch()

  const toggleRombel = (id: string): void => {
    const next = new Set(selectedRombelIds)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setSelectedRombelIds(next)
  }

  const toggleAllRombels = (): void => {
    if (selectedRombelIds.size === rombels.length) {
      setSelectedRombelIds(new Set())
    } else {
      setSelectedRombelIds(new Set(rombels.map((r) => r.id)))
    }
  }

  // Dua pilihan yang terpisah dan diberi nama jelas:
  //  - rombel yang DITAMPILKAN (klik nama)  → pratinjau + unduh satu rombel
  //  - rombel yang DICENTANG                → unduh banyak sekaligus (ZIP)
  const activeRombelId = previewRombelId
  const activeRombel = rombels.find((r) => r.id === activeRombelId)
  const activeKode = activeRombel?.kode ?? ''
  const canDownloadOne = Boolean(activeRombelId)
  const canDownloadBatch = selectedRombelIds.size > 0
  const batchFormat = batchMutation.isPending ? batchMutation.variables?.format : undefined
  const preview = usePdfPreviewCheck(activeRombelId, previewAttempt)
  const [iframeLoadedFor, setIframeLoadedFor] = useState('')
  const iframeReady = preview.status === 'ok' && iframeLoadedFor === activeRombelId

  const handleDownloadPdf = (): void => {
    if (activeRombelId) pdfMutation.mutate(activeRombelId)
  }
  const handleDownloadExcel = (): void => {
    if (activeRombelId) excelMutation.mutate(activeRombelId)
  }
  const handleDownloadBatch = (format: 'pdf' | 'excel' | 'both'): void => {
    if (!canDownloadBatch) return
    batchMutation.mutate({
      filter: { rombelIds: Array.from(selectedRombelIds) },
      format,
    })
  }

  const presetsToShow = showArchive ? archivePresets : activePresets

  return (
    <div className="space-y-6">
      <PageHeader
        title="Ekspor Laporan Komite"
        description="Unduh matriks pembayaran komite per rombel dalam format PDF atau Excel."
      />

      {/* Tautan ke halaman Tagihan BPD */}
      <Card className="border-slate-200 bg-slate-50/60">
        <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4">
          <div className="flex items-center gap-3">
            <FileSpreadsheet className="h-5 w-5 text-slate-500" aria-hidden="true" />
            <div>
              <p className="text-sm font-medium text-slate-800">
                Mau mengunggah tagihan ke asik.bpdbali?
              </p>
              <p className="text-xs text-slate-500">
                File tagihan yang belum dibayar disiapkan di halaman Tagihan BPD.
              </p>
            </div>
          </div>
          <Button asChild variant="outline" size="sm" className="gap-1.5">
            <Link href="/master-data/tagihan">
              Buka Tagihan BPD <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </Button>
        </CardContent>
      </Card>

      {/* Preset angkatan — tab besar */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium text-slate-700">
            {showArchive ? 'Angkatan Arsip (Lulus)' : 'Angkatan Aktif'}
          </h2>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowArchive((v) => !v)}
            disabled={archivePresets.length === 0 && !showArchive}
          >
            {showArchive ? (
              <>
                <GraduationCap className="h-4 w-4" aria-hidden="true" />
                Tampilkan aktif
              </>
            ) : (
              <>
                <Archive className="h-4 w-4" aria-hidden="true" />
                Lihat arsip ({archivePresets.length})
              </>
            )}
          </Button>
        </div>

        {loadingTA ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        ) : errorTA ? (
          <ErrorBox
            message="Gagal memuat daftar tahun ajaran."
            onRetry={() => void refetchTA()}
          />
        ) : presetsToShow.length === 0 ? (
          <EmptyState
            icon={GraduationCap}
            title="Tidak ada angkatan"
            description={
              showArchive
                ? 'Belum ada angkatan yang sudah lulus.'
                : 'Pastikan ada Tahun Ajaran yang aktif di Pengaturan.'
            }
          />
        ) : (
          <div
            className={cn(
              'grid grid-cols-1 gap-3',
              presetsToShow.length === 3
                ? 'sm:grid-cols-3'
                : presetsToShow.length === 2
                  ? 'sm:grid-cols-2'
                  : 'sm:grid-cols-2 lg:grid-cols-3',
            )}
          >
            {presetsToShow.map((preset) => {
              const isSelected =
                selectedPreset?.tahunAjaranId === preset.tahunAjaranId &&
                selectedPreset?.grade === preset.grade
              return (
                <button
                  key={`${preset.tahunAjaranId}-${preset.grade}`}
                  type="button"
                  onClick={() => setSelectedPreset(preset)}
                  aria-pressed={isSelected}
                  className={cn(
                    'rounded-lg border p-4 text-left transition-colors',
                    isSelected
                      ? 'border-slate-900 bg-slate-900 text-white shadow-sm'
                      : 'border-slate-200 bg-white hover:border-slate-400',
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p
                        className={cn(
                          'text-xs uppercase tracking-wide',
                          isSelected ? 'text-slate-300' : 'text-slate-500',
                        )}
                      >
                        Kelas {preset.grade}
                      </p>
                      <p className="mt-1 text-lg font-semibold">
                        Angkatan {preset.angkatan}
                      </p>
                    </div>
                    <GraduationCap
                      className={cn(
                        'h-5 w-5',
                        isSelected ? 'text-slate-300' : 'text-slate-400',
                      )}
                      aria-hidden="true"
                    />
                  </div>
                  <p
                    className={cn(
                      'mt-2 text-xs',
                      isSelected ? 'text-slate-300' : 'text-slate-500',
                    )}
                  >
                    TA {preset.tahunAjaranKode}
                    {showArchive ? ' · arsip' : ''}
                  </p>
                </button>
              )
            })}
          </div>
        )}
      </div>

      {/* Rombel + pratinjau + unduh */}
      {selectedPreset ? (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-[340px_minmax(0,1fr)]">
          <Card className="border-slate-200">
            <CardHeader>
              <CardTitle className="text-base font-semibold">
                Rombel Kelas {selectedPreset.grade}
              </CardTitle>
              <CardDescription>
                {errorRombel
                  ? `TA ${selectedPreset.tahunAjaranKode}`
                  : loadingRombel
                    ? 'Memuat daftar rombel...'
                    : `${rombels.length} rombel di TA ${selectedPreset.tahunAjaranKode}. Klik nama untuk menampilkan; centang untuk mengunduh beberapa sekaligus.`}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {loadingRombel ? (
                <Skeleton className="h-48 w-full" />
              ) : errorRombel ? (
                <ErrorBox
                  message="Gagal memuat daftar rombel."
                  onRetry={() => void refetchRombel()}
                />
              ) : rombels.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Tidak ada rombel kelas {selectedPreset.grade} di tahun ajaran ini.
                </p>
              ) : (
                <>
                  <label className="flex cursor-pointer items-center gap-2 rounded-sm border border-dashed border-slate-200 px-2 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
                    <Checkbox
                      checked={selectedRombelIds.size === rombels.length && rombels.length > 0}
                      onCheckedChange={toggleAllRombels}
                      aria-label="Centang semua rombel"
                    />
                    Centang semua ({rombels.length})
                  </label>

                  <div className="max-h-[420px] space-y-1 overflow-y-auto rounded-md border border-slate-200 p-1">
                    {rombels.map((r) => {
                      const checked = selectedRombelIds.has(r.id)
                      const isPreview = previewRombelId === r.id
                      return (
                        <div
                          key={r.id}
                          className={cn(
                            'flex items-center gap-3 rounded-sm px-2 py-1.5 text-sm',
                            isPreview && 'bg-slate-100',
                          )}
                        >
                          <Checkbox
                            checked={checked}
                            onCheckedChange={() => toggleRombel(r.id)}
                            aria-label={`Centang ${r.kode} untuk unduhan gabungan`}
                          />
                          <button
                            type="button"
                            onClick={() => setPreviewRombelId(r.id)}
                            aria-pressed={isPreview}
                            aria-label={`Tampilkan ${r.kode}`}
                            className="min-w-0 flex-1 cursor-pointer truncate rounded text-left hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <span className="font-medium text-slate-800">{r.kode}</span>
                            {r.waliKelas ? (
                              <span className="ml-2 text-xs text-slate-500">{r.waliKelas}</span>
                            ) : null}
                          </button>
                          {isPreview ? (
                            <Badge variant="outline" className="h-5 shrink-0 text-[10px]">
                              Ditampilkan
                            </Badge>
                          ) : null}
                        </div>
                      )
                    })}
                  </div>
                </>
              )}

              {/* Unduhan gabungan — hanya untuk rombel yang DICENTANG */}
              <div className="space-y-2 border-t border-slate-200 pt-4">
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Unduh rombel yang dicentang ({selectedRombelIds.size})
                </p>
                {canDownloadBatch ? (
                  <p className="text-xs text-slate-500">
                    Semua rombel yang dicentang dikemas dalam satu file ZIP.
                  </p>
                ) : (
                  <p className="text-xs text-slate-500">
                    Belum ada yang dicentang. Centang satu atau lebih rombel di atas.
                  </p>
                )}
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 xl:grid-cols-1">
                  {(
                    [
                      ['pdf', 'PDF (ZIP)', FileText],
                      ['excel', 'Excel (ZIP)', FileSpreadsheet],
                      ['both', 'PDF + Excel (ZIP)', Package],
                    ] as const
                  ).map(([format, label, Icon]) => (
                    <Button
                      key={format}
                      onClick={() => handleDownloadBatch(format)}
                      disabled={!canDownloadBatch || batchMutation.isPending}
                      variant="outline"
                      className="justify-start gap-2"
                    >
                      {batchFormat === format ? (
                        <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
                      ) : (
                        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      )}
                      <span className="truncate">
                        {batchFormat === format ? 'Menyiapkan ZIP...' : label}
                      </span>
                    </Button>
                  ))}
                </div>
                {batchMutation.isPending ? (
                  <p className="text-xs text-slate-500" role="status">
                    Menyiapkan {selectedRombelIds.size} rombel — bisa memakan waktu hingga beberapa
                    menit. Jangan tutup halaman ini.
                  </p>
                ) : null}
              </div>
            </CardContent>
          </Card>

          <Card className="border-slate-200">
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="space-y-1.5">
                <CardTitle className="text-base font-semibold">
                  {activeKode ? `Pratinjau ${activeKode}` : 'Pratinjau'}
                </CardTitle>
                <CardDescription>
                  Matriks komite 3 halaman (Kelas X / XI / XII) untuk rombel yang sedang
                  ditampilkan.
                </CardDescription>
              </div>
              {/* Unduhan satu rombel — selalu untuk rombel yang DITAMPILKAN */}
              <div className="flex shrink-0 flex-wrap gap-2">
                <Button
                  onClick={handleDownloadPdf}
                  disabled={!canDownloadOne || pdfMutation.isPending}
                  size="sm"
                  className="gap-2"
                >
                  {pdfMutation.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <FileText className="h-4 w-4" aria-hidden="true" />
                  )}
                  Unduh PDF{activeKode ? ` ${activeKode}` : ''}
                </Button>
                <Button
                  onClick={handleDownloadExcel}
                  disabled={!canDownloadOne || excelMutation.isPending}
                  variant="secondary"
                  size="sm"
                  className="gap-2"
                >
                  {excelMutation.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                  )}
                  Unduh Excel{activeKode ? ` ${activeKode}` : ''}
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {!activeRombelId ? (
                <EmptyState
                  icon={FileText}
                  title="Belum ada rombel ditampilkan"
                  description="Klik nama salah satu rombel di sisi kiri untuk melihat pratinjau PDF."
                />
              ) : preview.status === 'error' ? (
                <ErrorBox
                  message={`Pratinjau ${activeKode} tidak bisa ditampilkan: ${preview.message}`}
                  onRetry={() => setPreviewAttempt((n) => n + 1)}
                />
              ) : (
                <div className="relative h-[75vh]">
                  {!iframeReady ? (
                    <div
                      className="absolute inset-0 flex flex-col gap-2 rounded-md border border-slate-200 bg-slate-50 p-4"
                      role="status"
                      aria-label="Memuat pratinjau"
                    >
                      <Skeleton className="h-6 w-2/3" />
                      <Skeleton className="h-4 w-full" />
                      <Skeleton className="h-4 w-5/6" />
                      <Skeleton className="mt-2 h-40 w-full" />
                      <Skeleton className="h-4 w-full" />
                      <Skeleton className="h-4 w-4/5" />
                    </div>
                  ) : null}
                  {preview.status === 'ok' ? (
                    <iframe
                      key={`${activeRombelId}-${previewAttempt}`}
                      title={`Pratinjau PDF ${activeKode}`}
                      src={previewUrl(activeRombelId)}
                      className={cn(
                        'h-full w-full rounded-md border border-slate-200 bg-white',
                        !iframeReady && 'invisible',
                      )}
                      onLoad={() => setIframeLoadedFor(activeRombelId)}
                    />
                  ) : null}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  )
}

