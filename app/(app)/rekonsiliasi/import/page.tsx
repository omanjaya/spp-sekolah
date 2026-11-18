'use client';

import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  FileWarning,
  Loader2,
  ShieldAlert,
  ShieldQuestion,
  Upload,
  UserPlus,
  XCircle,
} from 'lucide-react';
import Link from 'next/link';
import { useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';

import { PageHeader } from '@/components/layouts/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ExcelUploader } from '@/components/uploaders/excel-uploader';
import {
  ImportPreviewTable,
  type SelectionState,
} from '@/components/tables/import-preview-table';
import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { useConfirmImport, usePreviewExcel, type ImportConfirmResult } from '@/hooks/use-import';
import { formatAngka, formatPeriode, formatRupiah, formatWaktuWita } from '@/lib/format';
import { HttpError } from '@/lib/http';
import type { ImportAction, ImportSelection } from '@/lib/validators/import.schema';
import type { AnalyzedRow, PreviewResult } from '@/services/import.service';

const nf = { format: (n: number) => formatAngka(n) };

/** Baris yang dikunci (tidak pernah diproses) — sama dengan aturan di server. */
function isLocked(row: AnalyzedRow): boolean {
  return row.status === 'DUPLIKAT_NO_BUKTI' || row.status === 'INVALID';
}

interface ImportOutcome {
  fileName: string;
  finishedAt: Date;
  result: ImportConfirmResult;
  /** Baris gagal, sudah digabung dengan data baris dari pratinjau. */
  failed: Array<{ rowIndex: number; message: string; row?: AnalyzedRow }>;
}

function defaultSelections(preview: PreviewResult): SelectionState {
  const out: SelectionState = {};
  for (const r of preview.rows) {
    // Auto-select Baru + Duplikat Periode (default action = roll-forward)
    // to ensure double-pays automatically flow to next unpaid month.
    const autoSelect = r.status === 'BARU' || r.status === 'DUPLIKAT_PERIODE';
    out[r.rowIndex] = {
      selected: autoSelect,
      action: r.defaultAction,
    };
  }
  return out;
}

export default function ImportPembayaranPage() {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [selections, setSelections] = useState<SelectionState>({});
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [outcome, setOutcome] = useState<ImportOutcome | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);

  const previewMut = usePreviewExcel();
  const confirmMut = useConfirmImport();

  async function runPreview() {
    if (!file) {
      toast.error('Pilih file Excel dulu.');
      return;
    }
    try {
      const res = await previewMut.mutateAsync(file);
      setOutcome(null);
      setFailure(null);
      setPreview(res);
      setSelections(defaultSelections(res));
      setTimeout(() => {
        previewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 100);
    } catch (err) {
      toast.error(err instanceof HttpError ? err.message : 'Gagal memproses file.');
    }
  }

  function reset() {
    setPreview(null);
    setSelections({});
    setFile(null);
  }

  /** Ganti/hapus file → pratinjau lama tidak berlaku lagi, buang supaya tidak ter-import. */
  function onFileChange(next: File | null) {
    setFile(next);
    setPreview(null);
    setSelections({});
    setConfirmOpen(false);
  }

  const summary = useMemo(() => {
    if (!preview)
      return {
        totalSelected: 0,
        totalAmount: 0,
        byAction: { import: 0, replace: 0, roll_forward: 0, create_siswa: 0, skip: 0 },
        unselectedByStatus: {
          BARU: 0,
          DUPLIKAT_NO_BUKTI: 0,
          DUPLIKAT_PERIODE: 0,
          NIS_TIDAK_DIKENAL: 0,
          INVALID: 0,
        },
      };
    let totalSelected = 0;
    let totalAmount = 0;
    const byAction: Record<ImportAction, number> = {
      import: 0,
      replace: 0,
      roll_forward: 0,
      create_siswa: 0,
      skip: 0,
    };
    const unselectedByStatus: Record<string, number> = {
      BARU: 0,
      DUPLIKAT_NO_BUKTI: 0,
      DUPLIKAT_PERIODE: 0,
      NIS_TIDAK_DIKENAL: 0,
      INVALID: 0,
    };
    for (const r of preview.rows) {
      const sel = selections[r.rowIndex];
      if (sel?.selected && !isLocked(r)) {
        totalSelected += 1;
        byAction[sel.action] += 1;
        if (sel.action !== 'skip') totalAmount += r.amount;
      } else {
        unselectedByStatus[r.status] = (unselectedByStatus[r.status] ?? 0) + 1;
      }
    }
    return { totalSelected, totalAmount, byAction, unselectedByStatus };
  }, [preview, selections]);

  async function onConfirm() {
    if (!preview) return;
    const rowByIndex = new Map(preview.rows.map((r) => [r.rowIndex, r]));
    const selectionsPayload: ImportSelection[] = Object.entries(selections)
      .filter(([rowIndex, s]) => {
        const row = rowByIndex.get(Number(rowIndex));
        return s.selected && row !== undefined && !isLocked(row);
      })
      .map(([rowIndex, s]) => ({ rowIndex: Number(rowIndex), action: s.action }));

    if (selectionsPayload.length === 0) {
      toast.error('Tidak ada baris yang dipilih.');
      return;
    }

    try {
      const res = await confirmMut.mutateAsync({
        batchId: preview.batchId,
        selections: selectionsPayload,
      });
      const failed = res.errors.map((e) => ({ ...e, row: rowByIndex.get(e.rowIndex) }));
      setOutcome({
        fileName: file?.name ?? 'file',
        finishedAt: new Date(),
        result: res,
        failed,
      });
      setFailure(null);
      if (failed.length > 0) {
        toast.warning(`Import selesai, tetapi ${failed.length} baris gagal. Lihat rinciannya di halaman ini.`);
      } else {
        toast.success('Import selesai. Ringkasan hasil ada di halaman ini.');
      }
      setConfirmOpen(false);
      reset();
      setTimeout(() => {
        resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 100);
    } catch (err) {
      setConfirmOpen(false);
      const message = err instanceof HttpError ? err.message : 'Gagal menyimpan import.';
      setFailure(message);
      toast.error(message);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Import Pembayaran"
        description="Unggah file Excel rekonsiliasi dari asik.bpdbali. Sistem memeriksa duplikat lebih dulu; tidak ada yang disimpan sebelum Anda menekan Import Sekarang."
      />

      {failure ? (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-md border border-destructive/40 bg-destructive/5 p-4 text-sm"
        >
          <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" aria-hidden="true" />
          <div className="space-y-1">
            <p className="font-medium text-destructive">Import tidak selesai</p>
            <p className="text-slate-700">{failure}</p>
            <p className="text-xs text-slate-500">
              Baris yang sudah tersimpan sebelum kegagalan tetap ada. Periksa{' '}
              <Link href="/laporan/import-batches" className="underline">
                Riwayat Import
              </Link>{' '}
              sebelum mengunggah ulang.
            </p>
          </div>
        </div>
      ) : null}

      {outcome ? (
        <div ref={resultRef}>
          <ImportResultCard outcome={outcome} onDismiss={() => setOutcome(null)} />
        </div>
      ) : null}

      <Card className="border-slate-200">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Upload className="h-4 w-4 text-slate-500" aria-hidden="true" />
            Unggah File
          </CardTitle>
          <CardDescription>
            Sheet yang dibaca: <span className="font-medium">Report Transaksi</span>. Ukuran maksimum 10 MB.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <ExcelUploader
            file={file}
            onChange={onFileChange}
            disabled={previewMut.isPending || confirmMut.isPending}
          />
          <div className="flex items-center justify-end gap-2">
            {preview ? (
              <Button variant="outline" onClick={reset} disabled={confirmMut.isPending}>
                Mulai Ulang
              </Button>
            ) : null}
            <Button onClick={runPreview} disabled={!file || previewMut.isPending}>
              {previewMut.isPending ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
              ) : null}
              Analisis File
            </Button>
          </div>
        </CardContent>
      </Card>

      {preview ? (
        <div ref={previewRef} className="space-y-6">
          {preview.alreadyImported ? (
            <div className="flex items-start gap-3 rounded-md border border-warning/40 bg-warning/10 p-4 text-sm text-slate-800">
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-warning" aria-hidden="true" />
              <div>
                <p className="font-medium">File ini sudah pernah diimport.</p>
                <p className="text-slate-700">
                  Import sebelumnya pada {formatWaktuWita(preview.alreadyImported.at)} (kode{' '}
                  <span className="font-mono text-xs">{preview.alreadyImported.batchId}</span>). Anda masih
                  bisa lanjut bila ada perbaikan — baris dengan no. bukti yang sama otomatis dilewati.
                </p>
              </div>
            </div>
          ) : null}

          {preview.parseErrors.length > 0 ? (
            <div
              role="alert"
              className="flex items-start gap-3 rounded-md border border-destructive/40 bg-destructive/5 p-4 text-sm text-slate-800"
            >
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" aria-hidden="true" />
              <div className="space-y-1">
                <p className="font-medium">Masalah saat membaca file:</p>
                <ul className="list-disc pl-4 text-xs">
                  {preview.parseErrors.map((e, i) => (
                    <li key={i}>{e}</li>
                  ))}
                </ul>
              </div>
            </div>
          ) : null}

          <Card className="border-slate-200">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <FileSpreadsheet className="h-4 w-4 text-slate-500" aria-hidden="true" />
                Pratinjau
              </CardTitle>
              <CardDescription>
                {nf.format(preview.totalRows)} baris dari sheet{' '}
                <span className="font-medium">{preview.sheetName ?? '—'}</span>
                {file ? (
                  <>
                    {' '}
                    · file <span className="font-medium">{file.name}</span>
                  </>
                ) : null}
                . Centang baris yang ingin disimpan dan pilih tindakannya.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ImportPreviewTable
                rows={preview.rows}
                counts={preview.counts}
                selections={selections}
                onSelectionsChange={setSelections}
              />
            </CardContent>
          </Card>

          <div className="grid gap-4 lg:grid-cols-5">
            {/* Detection card — all 5 statuses */}
            <Card className="border-slate-200 lg:col-span-3">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <FileSpreadsheet className="h-4 w-4 text-slate-500" aria-hidden="true" />
                  Deteksi per Status
                </CardTitle>
                <CardDescription>
                  Total {nf.format(preview.totalRows)} baris dikelompokkan ke 5 kategori berdasarkan data yang sudah ada.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ul className="divide-y divide-slate-100 text-sm">
                  <StatusRow
                    icon={<CheckCircle2 className="h-4 w-4 text-success" aria-hidden="true" />}
                    label="Baru"
                    description="NIS dikenal, periode belum pernah dibayar, bukti unik"
                    count={preview.counts.BARU}
                    color="emerald"
                  />
                  <StatusRow
                    icon={<FileWarning className="h-4 w-4 text-slate-500" aria-hidden="true" />}
                    label="Duplikat No. Bukti"
                    description="No. bukti sudah pernah tercatat — otomatis dilewati"
                    count={preview.counts.DUPLIKAT_NO_BUKTI}
                    color="slate"
                    autoSkip
                  />
                  <StatusRow
                    icon={<AlertTriangle className="h-4 w-4 text-warning" aria-hidden="true" />}
                    label="Duplikat Periode"
                    description="Siswa sudah punya pembayaran untuk bulan yang sama (beda no. bukti). Bawaan: otomatis dicentang dan dipindah ke bulan berikutnya yang belum dibayar. Bisa diubah per baris menjadi Lewati atau Ganti (menimpa pembayaran lama)"
                    count={preview.counts.DUPLIKAT_PERIODE}
                    color="amber"
                  />
                  <StatusRow
                    icon={<ShieldQuestion className="h-4 w-4 text-warning" aria-hidden="true" />}
                    label="NIS Tidak Dikenal"
                    description="NIS belum ada di data siswa. Bawaan: tidak dicentang. Pilih Buat siswa + import, atau biarkan dilewati"
                    count={preview.counts.NIS_TIDAK_DIKENAL}
                    color="amber"
                  />
                  <StatusRow
                    icon={<XCircle className="h-4 w-4 text-destructive" aria-hidden="true" />}
                    label="Tidak Valid"
                    description="Data rusak atau kolom wajib kosong — tidak bisa diimport"
                    count={preview.counts.INVALID}
                    color="red"
                    autoSkip
                  />
                </ul>
              </CardContent>
            </Card>

            {/* Action summary + Commit card */}
            <Card className="border-slate-200 lg:col-span-2">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <CheckCircle2 className="h-4 w-4 text-slate-500" aria-hidden="true" />
                  Aksi yang Dipilih
                </CardTitle>
                <CardDescription>
                  Tiap baris disimpan sendiri-sendiri. Bila ada baris yang gagal, baris lain tetap
                  tersimpan dan baris yang gagal ditampilkan setelah import selesai.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <ActionRow
                  icon={<CheckCircle2 className="h-4 w-4 text-success" aria-hidden="true" />}
                  label="Import baru"
                  count={summary.byAction.import}
                />
                <ActionRow
                  icon={<AlertTriangle className="h-4 w-4 text-warning" aria-hidden="true" />}
                  label="Pindah ke bulan berikutnya"
                  count={summary.byAction.roll_forward}
                />
                <ActionRow
                  icon={<AlertTriangle className="h-4 w-4 text-destructive" aria-hidden="true" />}
                  label="Ganti (timpa) pembayaran lama"
                  count={summary.byAction.replace}
                />
                <ActionRow
                  icon={<UserPlus className="h-4 w-4 text-sky-600" aria-hidden="true" />}
                  label="Buat siswa baru + import"
                  count={summary.byAction.create_siswa}
                />

                <div className="space-y-2 border-t border-slate-200 pt-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-500">Total dipilih</span>
                    <span className="font-mono font-semibold">
                      {nf.format(summary.totalSelected)} baris
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-500">Nominal akan masuk</span>
                    <span className="font-mono text-base font-semibold text-success">
                      {formatRupiah(summary.totalAmount)}
                    </span>
                  </div>
                </div>

                <Button
                  onClick={() => setConfirmOpen(true)}
                  disabled={summary.totalSelected - summary.byAction.skip <= 0 || confirmMut.isPending}
                  className="w-full"
                >
                  {confirmMut.isPending ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : null}
                  Import Sekarang
                </Button>
              </CardContent>
            </Card>
          </div>

          <ConfirmDialog
            open={confirmOpen}
            onOpenChange={setConfirmOpen}
            title="Konfirmasi import pembayaran"
            variant={summary.byAction.replace > 0 ? 'destructive' : 'default'}
            description={
              <span className="block space-y-2 text-left">
                <span className="block">
                  File <span className="font-medium text-slate-900">{file?.name ?? '—'}</span> —{' '}
                  {nf.format(summary.totalSelected - summary.byAction.skip)} baris akan disimpan, total{' '}
                  <span className="font-semibold text-slate-900">{formatRupiah(summary.totalAmount)}</span>:
                </span>
                <span className="block rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-slate-700">
                  <span className="block">• {nf.format(summary.byAction.import)} pembayaran baru</span>
                  <span className="block">
                    • {nf.format(summary.byAction.roll_forward)} dipindah ke bulan berikutnya yang belum dibayar
                  </span>
                  <span className="block">
                    • {nf.format(summary.byAction.create_siswa)} siswa baru dibuat (NIS belum dikenal) + pembayarannya
                  </span>
                  <span
                    className={
                      summary.byAction.replace > 0 ? 'block font-semibold text-destructive' : 'block'
                    }
                  >
                    • {nf.format(summary.byAction.replace)} pembayaran lama DITIMPA dengan data dari file ini
                  </span>
                </span>
                {summary.byAction.replace > 0 ? (
                  <span className="block text-destructive">
                    Pembayaran yang ditimpa tidak bisa dikembalikan dari halaman ini. Pastikan pilihan
                    “Ganti” memang disengaja.
                  </span>
                ) : null}
                <span className="block">Lanjutkan?</span>
              </span>
            }
            confirmLabel={
              summary.byAction.replace > 0
                ? `Ya, import dan timpa ${nf.format(summary.byAction.replace)} pembayaran`
                : 'Ya, import'
            }
            onConfirm={onConfirm}
            isLoading={confirmMut.isPending}
          />
        </div>
      ) : null}
    </div>
  );
}

interface StatusRowProps {
  icon: React.ReactNode;
  label: string;
  description: string;
  count: number;
  color: 'emerald' | 'amber' | 'red' | 'slate';
  autoSkip?: boolean;
}

function StatusRow({ icon, label, description, count, color, autoSkip }: StatusRowProps) {
  const dim = count === 0;
  const countClass = {
    emerald: 'text-success',
    amber: 'text-warning',
    red: 'text-destructive',
    slate: 'text-slate-700',
  }[color];
  return (
    <li className={`flex items-start gap-3 py-2.5 ${dim ? 'opacity-60' : ''}`}>
      <div className="mt-0.5">{icon}</div>
      <div className="flex-1 space-y-0.5">
        <div className="flex items-center gap-2">
          <span className="font-medium text-slate-800">{label}</span>
          {autoSkip ? (
            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-slate-600">
              Otomatis dilewati
            </span>
          ) : null}
        </div>
        <p className="text-xs leading-snug text-slate-500">{description}</p>
      </div>
      <div className="text-right">
        <div className={`font-mono text-lg font-semibold tabular-nums ${countClass}`}>
          {nf.format(count)}
        </div>
        <div className="text-[10px] uppercase tracking-wide text-slate-400">baris</div>
      </div>
    </li>
  );
}

interface ActionRowProps {
  icon: React.ReactNode;
  label: string;
  count: number;
}

function ActionRow({ icon, label, count }: ActionRowProps) {
  return (
    <div className="flex items-center justify-between text-sm">
      <div className="flex items-center gap-2">
        {icon}
        <span className="text-slate-700">{label}</span>
      </div>
      <span className="font-mono font-semibold tabular-nums text-slate-900">{nf.format(count)}</span>
    </div>
  );
}

function ImportResultCard({ outcome, onDismiss }: { outcome: ImportOutcome; onDismiss: () => void }) {
  const { result, failed } = outcome;
  const hasFailed = failed.length > 0;
  return (
    <Card className={hasFailed ? 'border-warning/50' : 'border-success/40'} role="status" aria-live="polite">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          {hasFailed ? (
            <AlertTriangle className="h-4 w-4 text-warning" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="h-4 w-4 text-success" aria-hidden="true" />
          )}
          {hasFailed ? 'Import selesai dengan baris gagal' : 'Import selesai'}
        </CardTitle>
        <CardDescription>
          File <span className="font-medium">{outcome.fileName}</span> · {formatWaktuWita(outcome.finishedAt)} ·
          kode <span className="font-mono text-xs">{result.importBatchId}</span>
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3 lg:grid-cols-6">
          <ResultStat label="Pembayaran baru" value={result.success} />
          <ResultStat label="Pindah bulan berikutnya" value={result.rolledForward ?? 0} />
          <ResultStat label="Pembayaran lama ditimpa" value={result.replaced} tone={result.replaced > 0 ? 'warning' : undefined} />
          <ResultStat label="Siswa baru dibuat" value={result.createdSiswa ?? 0} />
          <ResultStat label="Dilewati" value={result.skipped} />
          <ResultStat label="Gagal" value={failed.length} tone={hasFailed ? 'destructive' : undefined} />
        </dl>

        {hasFailed ? (
          <div className="space-y-2">
            <p className="text-sm font-medium text-slate-800">
              Baris yang gagal ({formatAngka(failed.length)}) — belum tersimpan, perbaiki lalu unggah ulang:
            </p>
            <div className="max-h-80 overflow-auto rounded-md border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th scope="col" className="px-3 py-2 font-medium">Baris</th>
                    <th scope="col" className="px-3 py-2 font-medium">NIS</th>
                    <th scope="col" className="px-3 py-2 font-medium">Nama</th>
                    <th scope="col" className="px-3 py-2 font-medium">Periode</th>
                    <th scope="col" className="px-3 py-2 font-medium">No. Bukti</th>
                    <th scope="col" className="px-3 py-2 font-medium">Penyebab</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {failed.map((f) => (
                    <tr key={f.rowIndex}>
                      <td className="px-3 py-2 font-mono">{f.rowIndex + 1}</td>
                      <td className="px-3 py-2 font-mono">{f.row?.nis ?? '—'}</td>
                      <td className="px-3 py-2">{f.row?.nama || '—'}</td>
                      <td className="whitespace-nowrap px-3 py-2">
                        {f.row?.periodYear && f.row?.periodMonth
                          ? formatPeriode(f.row.periodYear, f.row.periodMonth, true)
                          : '—'}
                      </td>
                      <td className="px-3 py-2 font-mono">{f.row?.noBukti || '—'}</td>
                      <td className="px-3 py-2 text-destructive">{f.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link href="/laporan/import-batches">Riwayat Import</Link>
          </Button>
          <Button variant="outline" size="sm" asChild>
            <Link href="/rekonsiliasi">Lihat Data Transaksi</Link>
          </Button>
          <Button variant="ghost" size="sm" onClick={onDismiss}>
            Tutup ringkasan
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function ResultStat({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone?: 'warning' | 'destructive';
}) {
  const toneClass =
    tone === 'destructive' ? 'text-destructive' : tone === 'warning' ? 'text-warning' : 'text-slate-900';
  return (
    <div className="rounded-md border border-slate-200 px-3 py-2">
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className={`font-mono text-lg font-semibold tabular-nums ${toneClass}`}>{formatAngka(value)}</dd>
    </div>
  );
}
