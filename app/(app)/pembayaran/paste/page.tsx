'use client';

import { Clipboard, Loader2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';

import { PageHeader } from '@/components/layouts/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import {
  ImportPreviewTable,
  type SelectionState,
} from '@/components/tables/import-preview-table';
import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { useConfirmImport, usePreviewPaste } from '@/hooks/use-import';
import { HttpError } from '@/lib/http';
import type { ImportSelection } from '@/lib/validators/import.schema';
import type { PreviewResult } from '@/services/import.service';

import { formatAngka, formatRupiah } from '@/lib/format';

function defaultSelections(preview: PreviewResult): SelectionState {
  const out: SelectionState = {};
  for (const r of preview.rows) {
    out[r.rowIndex] = { selected: r.status === 'BARU', action: r.defaultAction };
  }
  return out;
}

export default function PastePembayaranPage() {
  const [text, setText] = useState('');
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [selections, setSelections] = useState<SelectionState>({});
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [hasil, setHasil] = useState<{
    success: number;
    replaced: number;
    skipped: number;
    errors: Array<{ rowIndex: number; message: string }>;
  } | null>(null);

  const previewMut = usePreviewPaste();
  const confirmMut = useConfirmImport();

  async function runPreview() {
    if (!text.trim()) {
      toast.error('Tempel dulu data dari spreadsheet.');
      return;
    }
    setHasil(null);
    try {
      const res = await previewMut.mutateAsync({ text });
      setPreview(res);
      setSelections(defaultSelections(res));
    } catch (err) {
      toast.error(err instanceof HttpError ? err.message : 'Gagal memproses teks.');
    }
  }

  function reset() {
    setPreview(null);
    setSelections({});
    setText('');
  }

  const summary = useMemo(() => {
    if (!preview) return { count: 0, total: 0, replace: 0 };
    let count = 0;
    let total = 0;
    let replace = 0;
    for (const r of preview.rows) {
      const s = selections[r.rowIndex];
      if (!s?.selected) continue;
      count += 1;
      if (s.action !== 'skip') total += r.amount;
      if (s.action === 'replace') replace += 1;
    }
    return { count, total, replace };
  }, [preview, selections]);

  async function onConfirm() {
    if (!preview) return;
    const payload: ImportSelection[] = Object.entries(selections)
      .filter(([, s]) => s.selected)
      .map(([rowIndex, s]) => ({ rowIndex: Number(rowIndex), action: s.action }));
    if (payload.length === 0) {
      toast.error('Tidak ada baris yang dipilih.');
      return;
    }
    try {
      const res = await confirmMut.mutateAsync({ batchId: preview.batchId, selections: payload });
      setConfirmOpen(false);
      setHasil({
        success: res.success,
        replaced: res.replaced,
        skipped: res.skipped,
        errors: (res.errors ?? []).map((er) => ({ rowIndex: er.rowIndex, message: er.message })),
      });
      if ((res.errors ?? []).length > 0) {
        toast.warning(`Import selesai dengan ${res.errors.length} baris gagal. Lihat ringkasan di halaman.`);
      } else {
        toast.success(`Import selesai: ${res.success} baru, ${res.replaced} diganti, ${res.skipped} dilewati.`);
      }
      reset();
    } catch (err) {
      setConfirmOpen(false);
      toast.error(err instanceof HttpError ? err.message : 'Gagal mengimpor data.');
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tempel Data dari Spreadsheet"
        description="Salin baris dari Google Sheets / Excel lalu tempel di sini. Urutan kolom: NIS, Nama, Periode (TTTT-BB, mis. 2026-07), Nominal, Tanggal, No. Bukti."
      />

      <Card className="border-slate-200">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Clipboard className="h-4 w-4 text-slate-500" aria-hidden="true" />
            Data yang Ditempel
          </CardTitle>
          <CardDescription>
            Baris judul kolom boleh ada atau tidak. Pemisah kolom: tab (hasil salin dari spreadsheet) atau titik koma. Maksimum 500.000 karakter.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <label htmlFor="paste-tsv" className="sr-only">
            Data pembayaran yang ditempel dari spreadsheet
          </label>
          <Textarea
            id="paste-tsv"
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={10}
            className="font-mono text-xs"
            placeholder={'NIS\tNama\tPeriode\tAmount\tTanggal\tNoBukti\n12345\tBudi\t2025-07\t350000\t01/07/2025\tXYZ001'}
          />
          <div className="flex justify-end gap-2">
            {preview ? (
              <Button variant="outline" onClick={reset} disabled={confirmMut.isPending}>
                Mulai ulang
              </Button>
            ) : null}
            <Button onClick={runPreview} disabled={previewMut.isPending || !text.trim()}>
              {previewMut.isPending ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
              ) : null}
              Analisis
            </Button>
          </div>
        </CardContent>
      </Card>

      {hasil ? (
        <Card className="border-slate-200" role="status">
          <CardHeader>
            <CardTitle className="text-base">Hasil impor terakhir</CardTitle>
            <CardDescription>
              {formatAngka(hasil.success)} pembayaran baru, {formatAngka(hasil.replaced)} diganti,{' '}
              {formatAngka(hasil.skipped)} dilewati
              {hasil.errors.length > 0 ? `, ${formatAngka(hasil.errors.length)} gagal` : ''}.
            </CardDescription>
          </CardHeader>
          {hasil.errors.length > 0 ? (
            <CardContent>
              <p className="mb-2 text-sm font-medium text-destructive">Baris yang gagal:</p>
              <ul className="max-h-60 space-y-1 overflow-y-auto text-sm">
                {hasil.errors.map((er) => (
                  <li key={`${er.rowIndex}-${er.message}`} className="flex gap-2">
                    <span className="shrink-0 font-mono text-xs text-slate-500">
                      Baris {er.rowIndex + 1}
                    </span>
                    <span>{er.message}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
          ) : null}
        </Card>
      ) : null}

      {preview ? (
        <>
          <Card className="border-slate-200">
            <CardHeader>
              <CardTitle className="text-base">Pratinjau</CardTitle>
              <CardDescription>
                {formatAngka(preview.totalRows)} baris terdeteksi.
                {preview.rows.length === 0 ? ' Periksa urutan kolom dan pemisahnya.' : ''}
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

          <Card className="border-slate-200">
            <CardHeader>
              <CardTitle className="text-base">Ringkasan</CardTitle>
            </CardHeader>
            <CardContent className="flex items-end justify-between">
              <div>
                <p className="text-xs text-slate-500">Dipilih</p>
                <p className="font-mono text-lg font-semibold">{formatAngka(summary.count)} baris</p>
                <p className="mt-2 text-xs text-slate-500">Total nominal</p>
                <p className="font-mono text-lg font-semibold text-success">
                  {formatRupiah(summary.total)}
                </p>
                {summary.replace > 0 ? (
                  <p className="mt-2 text-xs font-medium text-destructive">
                    {formatAngka(summary.replace)} pembayaran lama akan ditimpa (aksi &ldquo;Ganti&rdquo;).
                  </p>
                ) : null}
              </div>
              <Button
                onClick={() => setConfirmOpen(true)}
                disabled={summary.count === 0 || confirmMut.isPending}
              >
                Impor Sekarang
              </Button>
            </CardContent>
          </Card>

          <ConfirmDialog
            open={confirmOpen}
            onOpenChange={setConfirmOpen}
            title="Impor data yang ditempel?"
            description={
              <>
                {formatAngka(summary.count)} baris akan diproses, total {formatRupiah(summary.total)}.
                {summary.replace > 0 ? (
                  <>
                    {' '}
                    <strong className="text-destructive">
                      {formatAngka(summary.replace)} pembayaran yang sudah ada akan ditimpa
                    </strong>{' '}
                    dengan data baru dan tidak bisa dikembalikan otomatis.
                  </>
                ) : (
                  ' Tidak ada pembayaran lama yang ditimpa.'
                )}
              </>
            }
            variant={summary.replace > 0 ? 'destructive' : 'default'}
            confirmLabel="Ya, impor"
            onConfirm={onConfirm}
            isLoading={confirmMut.isPending}
          />
        </>
      ) : null}
    </div>
  );
}
