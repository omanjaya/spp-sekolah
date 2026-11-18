'use client';

import { Suspense, useState, useCallback } from 'react';
import { useSearchParams, useRouter, usePathname } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Filter, Printer, Layers, Archive, Loader2, History } from 'lucide-react';

import { EmptyState } from '@/components/feedback/empty-state';
import { ErrorState, errorMessage } from '@/components/feedback/error-state';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { STATUS_SISWA_LABEL, formatAngka, formatRupiah } from '@/lib/format';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { apiFetch } from '@/lib/http';
import { useTahunAjaranList } from '@/hooks/use-tahun-ajaran';
import { useRombelList } from '@/hooks/use-rombel';
import type { TahunAjaranDTO, RombelDTO } from '@/types/domain';
import type { PerRombelResult, PerRombelSiswaRow } from '@/app/api/v1/reports/per-rombel/route';

type Grade = 'X' | 'XI' | 'XII';

function KetuntasanBar({ value }: { value: number }) {
  const clamped = Math.min(100, Math.max(0, value));
  const color = clamped >= 80 ? 'bg-success' : clamped >= 50 ? 'bg-warning' : 'bg-destructive';
  // Angka persen selalu ditulis; warna batang hanya penguat.
  return (
    <div className="flex items-center justify-end gap-2">
      <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${clamped}%` }} />
      </div>
      <span className="w-10 text-right text-xs tabular-nums text-slate-700">{clamped}%</span>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const variant: Record<string, 'success' | 'warning' | 'secondary' | 'destructive' | 'outline'> = {
    AKTIF: 'success',
    PINDAH: 'warning',
    LULUS: 'secondary',
    DO: 'destructive',
    CUTI: 'outline',
  };
  return <Badge variant={variant[status] ?? 'outline'}>{STATUS_SISWA_LABEL[status] ?? status}</Badge>;
}

function SiswaTable({
  data,
  isLoading,
  rombelDipilih,
}: {
  data: PerRombelSiswaRow[];
  isLoading: boolean;
  rombelDipilih: boolean;
}) {
  if (!rombelDipilih) {
    return (
      <EmptyState
        title="Pilih rombel"
        description="Pilih tahun ajaran, tingkat, lalu rombel di atas untuk melihat daftar siswa."
      />
    );
  }
  if (isLoading) {
    return (
      <div className="space-y-2" aria-busy="true">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-9 w-full" />
        ))}
      </div>
    );
  }
  if (data.length === 0) {
    return (
      <EmptyState
        title="Rombel ini belum punya siswa"
        description="Belum ada siswa yang ditempatkan di rombel ini pada tahun ajaran yang dipilih."
      />
    );
  }

  const totalBayar = data.reduce((acc, r) => acc + r.totalBayar, 0);
  const totalTunggakan = data.reduce((acc, r) => acc + r.totalTunggakan, 0);

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-left text-xs font-medium text-slate-500">
            <th scope="col" className="w-8 pb-2 pr-4">No</th>
            <th scope="col" className="pb-2 pr-4">NIS</th>
            <th scope="col" className="pb-2 pr-4">Nama Siswa</th>
            <th scope="col" className="pb-2 pr-4">Status</th>
            <th scope="col" className="pb-2 pr-4 text-right">Total Bayar</th>
            <th scope="col" className="pb-2 pr-4 text-right">Tunggakan</th>
            <th scope="col" className="pb-2 text-right">Bulan Lunas</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {data.map((row, i) => (
            <tr key={row.siswaId} className="hover:bg-slate-50">
              <td className="py-2.5 pr-4 text-xs tabular-nums text-slate-500">{i + 1}</td>
              <td className="py-2.5 pr-4 font-mono text-xs tabular-nums">{row.nis}</td>
              <td className="py-2.5 pr-4 font-medium text-slate-900">{row.nama}</td>
              <td className="py-2.5 pr-4">
                <StatusBadge status={row.statusSiswa} />
              </td>
              <td className="whitespace-nowrap py-2.5 pr-4 text-right font-mono text-xs tabular-nums">
                {formatRupiah(row.totalBayar)}
              </td>
              <td className="whitespace-nowrap py-2.5 pr-4 text-right font-mono text-xs tabular-nums">
                {row.totalTunggakan > 0 ? (
                  <span className="font-semibold text-destructive">
                    {formatRupiah(row.totalTunggakan)}
                  </span>
                ) : (
                  <span className="text-slate-600">Lunas</span>
                )}
              </td>
              <td className="py-2.5">
                <KetuntasanBar value={row.persentaseLunas} />
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-slate-200 font-semibold">
            <td colSpan={4} className="py-2.5 pr-4 text-slate-900">
              Total {formatAngka(data.length)} siswa
            </td>
            <td className="whitespace-nowrap py-2.5 pr-4 text-right font-mono text-xs tabular-nums">
              {formatRupiah(totalBayar)}
            </td>
            <td className="whitespace-nowrap py-2.5 pr-4 text-right font-mono text-xs tabular-nums">
              {formatRupiah(totalTunggakan)}
            </td>
            <td />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function LaporanPerRombelContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const tahunAjaranId = searchParams.get('tahunAjaranId') ?? '';
  const grade = (searchParams.get('grade') ?? '') as Grade | '';
  const rombelId = searchParams.get('rombelId') ?? '';

  function setFilter(key: string, value: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (value) params.set(key, value);
    else params.delete(key);
    // Reset rombelId when grade changes
    if (key === 'grade') params.delete('rombelId');
    if (key === 'tahunAjaranId') { params.delete('grade'); params.delete('rombelId'); }
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  }

  const { data: tahunAjaranList = [], isError: taError } = useTahunAjaranList();

  // Derive active tahun ajaran for default
  const activeTahunAjaran = tahunAjaranList.find((ta) => ta.isActive) ?? tahunAjaranList[0];
  const effectiveTahunAjaranId = tahunAjaranId || activeTahunAjaran?.id || '';

  const { data: rombelData, isError: rombelError } = useRombelList(
    effectiveTahunAjaranId
      ? { tahunAjaranId: effectiveTahunAjaranId, grade: grade || undefined, limit: 100 }
      : {},
  );
  const rombelList: RombelDTO[] = [...(rombelData?.items ?? [])].sort((a, b) =>
    a.kode.localeCompare(b.kode, 'id', { numeric: true }),
  );
  const selectedTahunKode =
    tahunAjaranList.find((ta) => ta.id === effectiveTahunAjaranId)?.kode ?? '';

  // Fetch report
  const {
    data: report,
    isLoading: reportLoading,
    isError: reportError,
    error: reportErr,
    refetch: refetchReport,
    isFetching: reportFetching,
  } = useQuery({
    queryKey: ['reports', 'per-rombel', rombelId, effectiveTahunAjaranId],
    queryFn: () =>
      apiFetch<PerRombelResult>('/api/v1/reports/per-rombel', {
        searchParams: { rombelId, tahunAjaranId: effectiveTahunAjaranId },
      }),
    enabled: !!rombelId && !!effectiveTahunAjaranId,
  });

  const siswaRows = report?.siswa ?? [];
  const totalBayar = siswaRows.reduce((acc, r) => acc + r.totalBayar, 0);
  const totalTunggakan = siswaRows.reduce((acc, r) => acc + r.totalTunggakan, 0);
  const avgLunas =
    siswaRows.length > 0
      ? Math.round(siswaRows.reduce((acc, r) => acc + r.persentaseLunas, 0) / siswaRows.length)
      : 0;

  const [zipLoading, setZipLoading] = useState(false);
  /** Tombol cetak yang baru diklik — dikunci sebentar supaya klik ganda tidak membuka banyak tab. */
  const [printing, setPrinting] = useState<'rombel' | 'riwayat' | 'tingkat' | null>(null);

  function openPdf(kind: 'rombel' | 'riwayat' | 'tingkat', params: Record<string, string>) {
    if (printing) return;
    setPrinting(kind);
    const qs = new URLSearchParams(params).toString();
    window.open(`/api/v1/reports/per-rombel/pdf?${qs}`, '_blank', 'noopener');
    toast.info(
      kind === 'tingkat'
        ? 'PDF semua rombel sedang disiapkan di tab baru. Ini bisa memakan waktu hingga satu menit.'
        : 'PDF dibuka di tab baru.',
    );
    window.setTimeout(() => setPrinting(null), kind === 'tingkat' ? 8000 : 3000);
  }

  function handlePrintRombel() {
    if (!rombelId || !effectiveTahunAjaranId) return;
    openPdf('rombel', { rombelId, tahunAjaranId: effectiveTahunAjaranId });
  }

  function handlePrintGrade() {
    if (!grade || !effectiveTahunAjaranId) return;
    openPdf('tingkat', { grade, tahunAjaranId: effectiveTahunAjaranId });
  }

  function handlePrintHistory() {
    if (!rombelId || !effectiveTahunAjaranId) return;
    openPdf('riwayat', { rombelId, tahunAjaranId: effectiveTahunAjaranId, mode: 'history' });
  }

  const handleZipDownload = useCallback(async () => {
    if (!rombelId) return;
    setZipLoading(true);
    try {
      const params = new URLSearchParams({ rombelId });
      if (effectiveTahunAjaranId) params.set('tahunAjaranId', effectiveTahunAjaranId);
      const res = await fetch(`/api/v1/kwitansi/bulk-pdf?${params.toString()}`);
      if (!res.ok) {
        const json = await res.json().catch(() => null) as { error?: { message?: string } } | null;
        toast.error(json?.error?.message ?? 'Gagal mengunduh ZIP kwitansi.');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const cd = res.headers.get('Content-Disposition') ?? '';
      const match = cd.match(/filename="([^"]+)"/);
      a.download = match?.[1] ?? 'Kwitansi_Rombel.zip';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      toast.error('Gagal mengunduh ZIP kwitansi.');
    } finally {
      setZipLoading(false);
    }
  }, [rombelId, effectiveTahunAjaranId]);

  return (
    <div className="space-y-4">
      <Card className="border-slate-200">
        <CardHeader>
          <div className="flex items-center gap-2">
            <Filter className="h-4 w-4 text-slate-500" aria-hidden="true" />
            <CardTitle className="text-base font-semibold">Filter</CardTitle>
          </div>
          <CardDescription>
            Pilih tahun ajaran, tingkat, lalu rombel. Bulan yang dibayar, mendapat keringanan 100%,
            atau tercakup pelunasan dihitung lunas.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="pr-tahun">Tahun Ajaran</Label>
              <Select
                value={effectiveTahunAjaranId}
                onValueChange={(v) => setFilter('tahunAjaranId', v)}
              >
                <SelectTrigger id="pr-tahun">
                  <SelectValue placeholder="Pilih tahun ajaran..." />
                </SelectTrigger>
                <SelectContent>
                  {tahunAjaranList.map((ta: TahunAjaranDTO) => (
                    <SelectItem key={ta.id} value={ta.id}>
                      {ta.kode}
                      {ta.isActive ? ' (aktif)' : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pr-tingkat">Tingkat</Label>
              <Select
                value={grade}
                onValueChange={(v) => setFilter('grade', v)}
                disabled={!effectiveTahunAjaranId}
              >
                <SelectTrigger id="pr-tingkat">
                  <SelectValue placeholder="Pilih tingkat…" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="X">Kelas X</SelectItem>
                  <SelectItem value="XI">Kelas XI</SelectItem>
                  <SelectItem value="XII">Kelas XII</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pr-rombel">Rombel</Label>
              <Select
                value={rombelId}
                onValueChange={(v) => setFilter('rombelId', v)}
                disabled={!grade}
              >
                <SelectTrigger id="pr-rombel">
                  <SelectValue placeholder={grade ? 'Pilih rombel…' : 'Pilih tingkat dulu'} />
                </SelectTrigger>
                <SelectContent>
                  {rombelList.map((r: RombelDTO) => (
                    <SelectItem key={r.id} value={r.id}>
                      {r.kode}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          {taError || rombelError ? (
            <p role="alert" className="mt-3 text-xs text-destructive">
              Daftar {taError ? 'tahun ajaran' : 'rombel'} gagal dimuat. Muat ulang halaman untuk
              mencoba lagi.
            </p>
          ) : null}
        </CardContent>
      </Card>

      {report && !reportError && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Card className="border-slate-200">
            <CardContent className="p-4">
              <p className="text-xs text-slate-500">Total Bayar</p>
              <p className="mt-1 font-mono text-lg font-semibold tabular-nums">
                {formatRupiah(totalBayar)}
              </p>
            </CardContent>
          </Card>
          <Card className="border-slate-200">
            <CardContent className="p-4">
              <p className="text-xs text-slate-500">Total Tunggakan</p>
              <p
                className={`mt-1 font-mono text-lg font-semibold tabular-nums ${totalTunggakan > 0 ? 'text-destructive' : 'text-slate-900'}`}
              >
                {formatRupiah(totalTunggakan)}
              </p>
              <p className="text-xs text-slate-500">
                {totalTunggakan > 0 ? 'Masih ada tunggakan' : 'Tidak ada tunggakan'}
              </p>
            </CardContent>
          </Card>
          <Card className="border-slate-200">
            <CardContent className="p-4">
              <p className="text-xs text-slate-500">Rata-rata Bulan Lunas</p>
              <p className="mt-1 font-mono text-lg font-semibold tabular-nums">{avgLunas}%</p>
            </CardContent>
          </Card>
        </div>
      )}

      <Card className="border-slate-200">
        <CardHeader className="space-y-3">
          <div className="space-y-1">
            <CardTitle className="text-base font-semibold">
              Daftar Siswa
              {report && !reportError ? ` — ${report.rombelKode} (${siswaRows.length} siswa)` : ''}
            </CardTitle>
            {report && !reportError ? (
              <CardDescription>
                Tahun Ajaran {report.tahunAjaranKode} · {report.totalBulan} bulan tagihan
              </CardDescription>
            ) : null}
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
            <div className="space-y-1">
              <Button
                variant="outline"
                size="sm"
                className="w-full"
                onClick={handlePrintRombel}
                disabled={!rombelId || !effectiveTahunAjaranId || printing !== null}
              >
                {printing === 'rombel' ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Printer className="h-4 w-4" aria-hidden="true" />
                )}
                Cetak Rombel
              </Button>
              <p className="text-xs text-slate-500">
                Rombel ini, TA {selectedTahunKode || 'terpilih'} — 1 lembar F4.
              </p>
            </div>
            <div className="space-y-1">
              <Button
                variant="outline"
                size="sm"
                className="w-full"
                onClick={handlePrintHistory}
                disabled={!rombelId || !effectiveTahunAjaranId || printing !== null}
              >
                {printing === 'riwayat' ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <History className="h-4 w-4" aria-hidden="true" />
                )}
                Cetak Riwayat
              </Button>
              <p className="text-xs text-slate-500">
                Rombel ini sejak kelas X — 1 lembar per tahun ajaran.
              </p>
            </div>
            <div className="space-y-1">
              <Button
                variant="outline"
                size="sm"
                className="w-full"
                onClick={handlePrintGrade}
                disabled={!grade || !effectiveTahunAjaranId || printing !== null}
              >
                {printing === 'tingkat' ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Layers className="h-4 w-4" aria-hidden="true" />
                )}
                Cetak Semua Kelas {grade || ''}
              </Button>
              <p className="text-xs text-slate-500">
                Semua rombel di tingkat yang dipilih — 1 lembar per rombel, agak lama.
              </p>
            </div>
            <div className="space-y-1">
              <Button
                variant="outline"
                size="sm"
                className="w-full"
                onClick={() => void handleZipDownload()}
                disabled={!rombelId || zipLoading}
              >
                {zipLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Archive className="h-4 w-4" aria-hidden="true" />
                )}
                {zipLoading ? 'Mengunduh…' : 'Unduh Kwitansi (ZIP)'}
              </Button>
              <p className="text-xs text-slate-500">Semua kwitansi siswa di rombel ini.</p>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {reportError && rombelId ? (
            <ErrorState
              title="Laporan rombel gagal dimuat"
              message={errorMessage(reportErr)}
              onRetry={() => void refetchReport()}
              isRetrying={reportFetching}
            />
          ) : (
            <SiswaTable
              data={siswaRows}
              isLoading={reportLoading && !!rombelId}
              rombelDipilih={!!rombelId}
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function LaporanPerRombelPage() {
  return (
    <Suspense>
      <LaporanPerRombelContent />
    </Suspense>
  );
}
