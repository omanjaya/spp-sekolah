'use client';

import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Database,
  Download,
  FileJson,
  HardDrive,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';

import { PageHeader } from '@/components/layouts/page-header';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Progress } from '@/components/ui/progress';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { apiFetch } from '@/lib/http';
import { formatAngka, hariIniWita } from '@/lib/format';

// ─── Types ───────────────────────────────────────────────────────────────────

interface BackupCounts {
  rowCounts:  Record<string, number>;
  totalRows:  number;
}

interface RestoreProgressEvent {
  type:     'progress';
  table:    string;
  total:    number;
  inserted: number;
  skipped:  number;
}

interface RestoreDoneEvent {
  type:    'done';
  summary: Record<string, { inserted: number; skipped: number }>;
  ms:      number;
}

interface RestoreErrorEvent {
  type:    'error';
  message: string;
}

type RestoreEvent = RestoreProgressEvent | RestoreDoneEvent | RestoreErrorEvent;

interface TableProgress {
  table:    string;
  total:    number;
  inserted: number;
  skipped:  number;
  done:     boolean;
}

// ─── Table info ──────────────────────────────────────────────────────────────

const TABLE_LABELS: Record<string, { label: string; icon: string }> = {
  users:                 { label: 'Pengguna',              icon: '👤' },
  settings:              { label: 'Pengaturan Sistem',     icon: '⚙️' },
  tahunAjaran:           { label: 'Tahun Ajaran',          icon: '📅' },
  rombel:                { label: 'Rombel / Kelas',        icon: '🏫' },
  siswa:                 { label: 'Data Siswa',            icon: '👩‍🎓' },
  enrollment:            { label: 'Penempatan Kelas',      icon: '📋' },
  pembayaran:            { label: 'Pembayaran Sumbangan Komite',        icon: '💰' },
  keringanan:            { label: 'Keringanan',            icon: '🎖️' },
  pelunasan:             { label: 'Pelunasan',             icon: '✅' },
  kwitansi:              { label: 'Kwitansi',              icon: '🧾' },
  kwitansiItems:         { label: 'Item Kwitansi',         icon: '🧾' },
  importBatches:         { label: 'Riwayat Import',        icon: '📥' },
  tagihanBpdImportBatch: { label: 'Import Tagihan BPD',   icon: '🏦' },
  tagihanBpdMaster:      { label: 'Tagihan BPD Master',   icon: '🏦' },
  auditLog:              { label: 'Audit Log',             icon: '📜' },
};

const KATA_KONFIRMASI = 'PULIHKAN';

/** Ambil pesan error dari respons yang belum tentu JSON (mis. 413 dari proxy). */
async function pesanDariRespons(res: Response): Promise<string> {
  const text = await res.text().catch(() => '');
  try {
    const json = JSON.parse(text) as { error?: { message?: string } };
    if (json?.error?.message) return json.error.message;
  } catch {
    /* bukan JSON */
  }
  if (res.status === 413) return 'File terlalu besar untuk diterima server.';
  if (res.status === 401 || res.status === 403) return 'Sesi habis atau Anda tidak berhak. Silakan login ulang.';
  if (res.status === 504 || res.status === 502) return 'Server tidak merespons tepat waktu. Coba lagi.';
  return `Server menjawab dengan kesalahan (${res.status}).`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

// ─── Main Page ───────────────────────────────────────────────────────────────

export default function BackupPage() {
  const queryClient = useQueryClient();
  const [isDownloading, setIsDownloading] = useState(false);

  // ── Restore state ────────────────────────────────────────────────────
  const [restoreFile, setRestoreFile]         = useState<File | null>(null);
  const [isRestoring, setIsRestoring]         = useState(false);
  const [restoreProgress, setRestoreProgress] = useState<TableProgress[]>([]);
  const [restoreDone, setRestoreDone]         = useState(false);
  const [restoreError, setRestoreError]       = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // ── Restore confirmation dialog state ────────────────────────────────
  const [showRestoreConfirm, setShowRestoreConfirm] = useState(false);
  const [confirmText, setConfirmText] = useState('');

  const { data: countsData, isLoading, isError, refetch: refetchCounts } = useQuery({
    queryKey: ['backup', 'counts'],
    queryFn: () => apiFetch<BackupCounts>('/api/v1/backup?countsOnly=true'),
    staleTime: 60_000,
  });

  // Estimasi ukuran: ~350 bytes/row uncompressed, ~1:6 gzip ratio for JSON
  const estimatedUncompressed = (countsData?.totalRows ?? 0) * 350;
  const estimatedCompressed   = Math.round(estimatedUncompressed / 6);

  async function handleDownload() {
    setIsDownloading(true);
    toast.info('Membuat backup… harap tunggu.');
    try {
      const res = await fetch('/api/v1/backup', { credentials: 'include' });
      if (!res.ok) throw new Error(await pesanDariRespons(res));

      const blob  = await res.blob();
      const url   = URL.createObjectURL(blob);
      const a     = document.createElement('a');
      const date  = hariIniWita();
      a.href      = url;
      a.download  = `spp_backup_${date}.json.gz`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      toast.success(`Backup selesai. File: spp_backup_${date}.json.gz`);
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : 'Gagal membuat backup.');
    } finally {
      setIsDownloading(false);
    }
  }

  async function handleRestore() {
    if (!restoreFile) return;

    setIsRestoring(true);
    setRestoreProgress([]);
    setRestoreDone(false);
    setRestoreError(null);

    const formData = new FormData();
    formData.append('file', restoreFile);

    try {
      const res = await fetch('/api/v1/backup/restore', {
        method: 'POST',
        credentials: 'include',
        body: formData,
      });

      if (!res.ok) throw new Error(await pesanDariRespons(res));

      // Read SSE stream
      const reader = res.body?.getReader();
      if (!reader) throw new Error('Server tidak mengirim hasil pemulihan.');

      // Stream bisa putus tanpa event `done`/`error` (koneksi/proxy). Lacak supaya
      // pengguna tidak dikembalikan ke pemilih file tanpa penjelasan.
      let selesai = false;

      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        // SSE events are separated by \n\n
        const parts = buffer.split('\n\n');
        buffer = parts.pop() ?? '';

        for (const part of parts) {
          const line = part.replace(/^data: /, '').trim();
          if (!line) continue;
          try {
            const event = JSON.parse(line) as RestoreEvent;
            if (event.type === 'progress') {
              setRestoreProgress((prev) => {
                const idx = prev.findIndex((p) => p.table === event.table);
                const updated: TableProgress = {
                  table:    event.table,
                  total:    event.total,
                  inserted: event.inserted,
                  skipped:  event.skipped,
                  done:     true,
                };
                if (idx >= 0) {
                  const next = [...prev];
                  next[idx] = updated;
                  return next;
                }
                return [...prev, updated];
              });
            } else if (event.type === 'done') {
              selesai = true;
              setRestoreDone(true);
              const totalInserted = Object.values(event.summary).reduce((s, v) => s + v.inserted, 0);
              toast.success(`Pemulihan selesai. ${formatAngka(totalInserted)} baris ditambahkan.`);
            } else if (event.type === 'error') {
              selesai = true;
              setRestoreError(event.message);
              toast.error(`Pemulihan gagal: ${event.message}`);
            }
          } catch {
            // ignore malformed event
          }
        }
      }

      if (!selesai) {
        throw new Error(
          'Sambungan ke server terputus sebelum pemulihan selesai. Sebagian tabel mungkin sudah terisi. Aman untuk mengulang dengan file yang sama: data yang sudah masuk akan dilewati.',
        );
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Gagal memulihkan data.';
      setRestoreError(msg);
      toast.error(msg);
    } finally {
      setIsRestoring(false);
      // Data di seluruh aplikasi bisa berubah → buang semua cache (termasuk angka "Isi Backup").
      void queryClient.invalidateQueries();
    }
  }

  function resetRestore() {
    setRestoreFile(null);
    setRestoreProgress([]);
    setRestoreDone(false);
    setRestoreError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Backup Data"
        description="Unduh salinan seluruh data sistem, atau pulihkan data dari file backup."
      />

      {/* ── Info Cards ── */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card className="border-slate-200">
          <CardContent className="flex items-center gap-4 p-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
              <Database className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-xs text-slate-500">Total Baris</p>
              {isLoading ? (
                <Skeleton className="h-6 w-24 mt-1" />
              ) : (
                <p className="text-xl font-bold tabular-nums">
                  {isError ? '—' : formatAngka(countsData?.totalRows ?? 0)}
                </p>
              )}
            </div>
          </CardContent>
        </Card>

        <Card className="border-slate-200">
          <CardContent className="flex items-center gap-4 p-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
              <FileJson className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-xs text-slate-500">Perkiraan Ukuran</p>
              {isLoading ? (
                <Skeleton className="h-6 w-24 mt-1" />
              ) : (
                <p className="text-xl font-bold tabular-nums">
                  {isError ? '—' : formatBytes(estimatedCompressed)}
                  <span className="ml-1 text-xs font-normal text-slate-400">
                    (terkompresi)
                  </span>
                </p>
              )}
            </div>
          </CardContent>
        </Card>

        <Card className="border-slate-200">
          <CardContent className="flex items-center gap-4 p-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
              <HardDrive className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-xs text-slate-500">Format File</p>
              <p className="text-xl font-bold">JSON + GZip</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* ── Download Card ── */}
      <Card className="border-slate-200">
        <CardHeader>
          <div className="flex items-center gap-2">
            <Archive className="h-4 w-4 text-slate-500" aria-hidden="true" />
            <CardTitle className="text-base font-semibold">Unduh Backup</CardTitle>
          </div>
          <CardDescription>
            Semua tabel disalin ke satu file terkompresi (.json.gz). Untuk data yang besar proses
            ini bisa memakan waktu beberapa menit.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {isError && (
            <div
              role="alert"
              className="flex flex-wrap items-center gap-3 rounded-md border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm text-destructive"
            >
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                Gagal memuat jumlah data. Backup tetap bisa diunduh.
              </span>
              <Button variant="outline" size="sm" onClick={() => void refetchCounts()}>
                Coba lagi
              </Button>
            </div>
          )}

          <Button
            size="lg"
            onClick={() => void handleDownload()}
            disabled={isDownloading || isLoading}
            className="gap-2"
          >
            {isDownloading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Membuat backup…
              </>
            ) : (
              <>
                <Download className="h-4 w-4" aria-hidden="true" />
                Unduh Backup Sekarang
              </>
            )}
          </Button>

          <p className="text-xs text-slate-500">
            File: <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono">
              spp_backup_{hariIniWita()}.json.gz
            </code>
          </p>
        </CardContent>
      </Card>

      {/* ── Tabel per model ── */}
      <Card className="border-slate-200">
        <CardHeader>
          <CardTitle className="text-base font-semibold">Isi Backup</CardTitle>
          <CardDescription>Semua tabel berikut disertakan dalam file backup.</CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 8 }).map((_, i) => (
                <Skeleton key={i} className="h-9 w-full" />
              ))}
            </div>
          ) : isError ? (
            <p className="text-sm text-slate-500">
              Rincian tabel tidak dapat dimuat. Gunakan tombol &quot;Coba lagi&quot; di atas.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-md border border-slate-200">
              <table className="w-full text-sm">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Tabel
                    </th>
                    <th className="px-4 py-2.5 text-right text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Jumlah Baris
                    </th>
                    <th className="px-4 py-2.5 text-right text-xs font-semibold uppercase tracking-wide text-slate-500 hidden sm:table-cell">
                      Perkiraan Ukuran
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {Object.entries(countsData?.rowCounts ?? {}).map(([key, count]) => {
                    const info = TABLE_LABELS[key] ?? { label: key, icon: '📁' };
                    const estBytes = count * 350;
                    return (
                      <tr key={key} className="hover:bg-slate-50/60">
                        <td className="px-4 py-2.5">
                          <span className="mr-2">{info.icon}</span>
                          <span className="font-medium text-slate-800">{info.label}</span>
                          <span className="ml-2 font-mono text-xs text-slate-400">{key}</span>
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                          {formatAngka(count)}
                        </td>
                        <td className="px-4 py-2.5 text-right text-slate-500 hidden sm:table-cell text-xs">
                          {formatBytes(estBytes)}
                        </td>
                      </tr>
                    );
                  })}
                  {/* Total row */}
                  <tr className="bg-slate-50 font-semibold">
                    <td className="px-4 py-2.5 text-slate-800">Total</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-900">
                      {formatAngka(countsData?.totalRows ?? 0)}
                    </td>
                    <td className="px-4 py-2.5 text-right text-slate-600 hidden sm:table-cell text-xs">
                      {formatBytes(estimatedUncompressed)} → {formatBytes(estimatedCompressed)} terkompresi
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* ── Restore Card ── */}
      <Card className="border-slate-200">
        <CardHeader>
          <div className="flex items-center gap-2">
            <RefreshCw className="h-4 w-4 text-slate-500" aria-hidden="true" />
            <CardTitle className="text-base font-semibold">Pulihkan Data</CardTitle>
          </div>
          <CardDescription>
            Unggah file backup <code className="rounded bg-slate-100 px-1 font-mono">.json.gz</code> untuk
            mengembalikan data yang hilang. Pemulihan hanya <strong>menambah</strong> baris yang belum
            ada; data yang sudah ada tidak ditimpa dan tidak dihapus.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">

          {/* File picker */}
          {!isRestoring && !restoreDone && (
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <label
                  htmlFor="restore-file"
                  className="flex cursor-pointer items-center gap-2 rounded-md border border-dashed border-slate-300 bg-slate-50 px-4 py-3 text-sm text-slate-600 transition hover:border-slate-400 hover:bg-slate-100"
                >
                  <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {restoreFile ? (
                    <span className="font-medium text-slate-800">{restoreFile.name}</span>
                  ) : (
                    <span>Pilih file <strong>.json.gz</strong>…</span>
                  )}
                </label>
                <input
                  ref={fileInputRef}
                  id="restore-file"
                  type="file"
                  accept=".gz,.json.gz"
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0] ?? null;
                    setRestoreFile(f);
                    setRestoreError(null);
                  }}
                />
              </div>

              {restoreFile && (
                <p className="text-xs text-slate-500">
                  Ukuran: <strong>{formatBytes(restoreFile.size)}</strong>
                </p>
              )}

              {restoreError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm text-destructive"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Pemulihan gagal: {restoreError}</span>
                </div>
              )}

              <div className="flex items-center gap-2">
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={() => {
                    setConfirmText('');
                    setShowRestoreConfirm(true);
                  }}
                  disabled={!restoreFile}
                  className="gap-2"
                >
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  Mulai Pemulihan
                </Button>
                {restoreFile && (
                  <Button variant="ghost" size="sm" onClick={resetRestore}>
                    Batal
                  </Button>
                )}
              </div>
            </div>
          )}

          {/* Progress */}
          {(isRestoring || restoreDone || restoreProgress.length > 0) && (
            <div className="space-y-3">
              {isRestoring && !restoreDone && (
                <div className="flex items-center gap-2 text-sm text-slate-600">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Sedang memulihkan… jangan tutup halaman ini.
                </div>
              )}

              {restoreDone && (
                <div className="flex items-center gap-2 text-sm font-medium text-success" role="status">
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Pemulihan selesai. Semua tabel sudah diproses.
                </div>
              )}

              {!isRestoring && !restoreDone && restoreProgress.length > 0 && (
                <p className="text-sm font-medium text-slate-700">
                  Tabel yang sempat diproses sebelum pemulihan berhenti:
                </p>
              )}

              <div className="overflow-hidden rounded-md border border-slate-200">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50">
                    <tr>
                      <th className="px-3 py-2 text-left font-semibold uppercase tracking-wide text-slate-500">Tabel</th>
                      <th className="px-3 py-2 text-right font-semibold uppercase tracking-wide text-slate-500">Total</th>
                      <th className="px-3 py-2 text-right font-semibold uppercase tracking-wide text-slate-500 hidden sm:table-cell">Ditambahkan</th>
                      <th className="px-3 py-2 text-right font-semibold uppercase tracking-wide text-slate-500 hidden sm:table-cell">Sudah ada</th>
                      <th className="px-3 py-2 text-left font-semibold uppercase tracking-wide text-slate-500 w-32">Kemajuan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {restoreProgress.map((p) => {
                      const info = TABLE_LABELS[p.table] ?? { label: p.table, icon: '📁' };
                      const pct  = p.total > 0 ? Math.round((p.inserted + p.skipped) / p.total * 100) : 100;
                      return (
                        <tr key={p.table} className="hover:bg-slate-50/60">
                          <td className="px-3 py-2">
                            <span className="mr-1">{info.icon}</span>
                            <span className="font-medium text-slate-700">{info.label}</span>
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums text-slate-600">
                            {formatAngka(p.total)}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums text-success hidden sm:table-cell">
                            +{formatAngka(p.inserted)}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums text-slate-400 hidden sm:table-cell">
                            {formatAngka(p.skipped)}
                          </td>
                          <td className="px-3 py-2">
                            <Progress value={pct} className="h-1.5" aria-label={`Kemajuan ${info.label}`} />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {restoreDone && (
                <Button variant="outline" size="sm" onClick={resetRestore} className="gap-2">
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Pulihkan File Lain
                </Button>
              )}
            </div>
          )}

          <p className="rounded-md border border-warning/40 bg-warning/5 px-3 py-2 text-xs text-slate-700">
            <strong>Tentang akun pengguna:</strong> akun yang sudah ada tidak diubah — kata sandinya
            tetap. Akun yang hanya ada di file backup dibuat dalam keadaan <strong>nonaktif</strong>{' '}
            tanpa kata sandi yang bisa dipakai; Super Admin perlu mengaktifkannya dan mengatur kata
            sandi baru di Pengaturan → Pengguna.
          </p>
        </CardContent>
      </Card>

      {/* ── Restore Confirmation Dialog ── */}
      <AlertDialog open={showRestoreConfirm} onOpenChange={setShowRestoreConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
              Pulihkan data dari file ini?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-left">
              Baris yang belum ada di database akan ditambahkan; data yang sudah ada tidak ditimpa.
              Baris yang sudah ditambahkan tidak bisa dibatalkan dari aplikasi.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {restoreFile && (
            <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
              <p className="font-medium text-slate-800">{restoreFile.name}</p>
              <p className="text-slate-500">{formatBytes(restoreFile.size)}</p>
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="restore-confirm">
              Ketik <strong>{KATA_KONFIRMASI}</strong> untuk melanjutkan
            </Label>
            <Input
              id="restore-confirm"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder={KATA_KONFIRMASI}
              className="font-mono"
              autoComplete="off"
            />
          </div>
          <AlertDialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setShowRestoreConfirm(false);
                setConfirmText('');
              }}
            >
              Batal
            </Button>
            <Button
              variant="destructive"
              disabled={confirmText.trim().toUpperCase() !== KATA_KONFIRMASI}
              onClick={() => {
                setShowRestoreConfirm(false);
                setConfirmText('');
                void handleRestore();
              }}
            >
              <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
              Ya, Pulihkan Sekarang
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ── Catatan keamanan ── */}
      <Card className="border-slate-200">
        <CardContent className="space-y-3 p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            Catatan Keamanan &amp; Penggunaan
          </div>
          <ul className="list-disc space-y-1.5 pl-5 text-xs text-slate-600">
            <li>
              <strong>Kata sandi tidak disertakan.</strong> File backup tidak memuat kata sandi
              pengguna. Akun yang dipulihkan dari backup dibuat nonaktif sampai Super Admin
              mengaktifkan dan mengatur kata sandinya.
            </li>
            <li>
              <strong>File hanya dikompresi, tidak dienkripsi.</strong> Siapa pun yang memegang
              file ini bisa membuka isinya (mis. dengan 7-Zip atau WinRAR), termasuk data siswa dan
              pembayaran.
            </li>
            <li>
              <strong>Simpan di tempat aman.</strong> Jangan mengunggahnya ke penyimpanan publik
              atau mengirimnya lewat grup percakapan.
            </li>
            <li>
              <strong>Backup rutin.</strong> Unduh backup minimal sekali seminggu, terutama sebelum
              dan sesudah import data besar.
            </li>
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
