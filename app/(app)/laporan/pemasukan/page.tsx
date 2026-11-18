'use client';

import { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { Download, FileBarChart, Filter, TrendingUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
// Recharts pulls ~200KB; defer so page TTI isn't blocked by chart bundle.
const LineChart = dynamic(
  () => import('@/components/charts/line-chart').then((m) => m.LineChart),
  { ssr: false, loading: () => <div className="h-[260px] w-full animate-pulse rounded bg-slate-100" /> },
) as typeof import('@/components/charts/line-chart').LineChart;
import { EmptyState } from '@/components/feedback/empty-state';
import { ErrorState, errorMessage } from '@/components/feedback/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { usePemasukan } from '@/hooks/use-reports';
import {
  NAMA_BULAN,
  formatAngka,
  formatPeriode,
  formatRupiah,
  hariIniWita,
  periodeSekarangWita,
} from '@/lib/format';
import { unduhCsv } from '../_lib/csv';

const SEMUA_BULAN = 'SEMUA';

export default function LaporanPemasukanPage() {
  const sekarang = periodeSekarangWita();
  const [year, setYear] = useState(sekarang.year);
  const [month, setMonth] = useState<number | null>(sekarang.month);

  const yearOptions = useMemo(
    () => Array.from({ length: 9 }, (_, i) => sekarang.year + 2 - i),
    [sekarang.year],
  );

  const { data, isLoading, isError, error, refetch, isFetching } = usePemasukan({
    year,
    month: month ?? undefined,
  });
  const chartData = data?.series12Bulan ?? [];
  const hasChartData = chartData.some((p) => p.total > 0);
  const breakdown = useMemo(
    () => [...(data?.breakdown ?? [])].sort((a, b) => b.totalAmount - a.totalAmount),
    [data],
  );

  const periodeLabel = month ? formatPeriode(year, month) : `Tahun ${year} (semua bulan)`;
  const chartAkhir = chartData[chartData.length - 1];
  const chartAwal = chartData[0];

  const handleExport = () => {
    if (!data) return;
    unduhCsv(`pemasukan-${year}${month ? `-${String(month).padStart(2, '0')}` : ''}-${hariIniWita()}.csv`, [
      ['Periode tagihan', periodeLabel],
      [],
      ['Kode Cabang', 'Jumlah Transaksi', 'Nominal (Rp)', 'Biaya Admin (Rp)'],
      ...breakdown.map((r) => [r.kodeCabang, r.transaksi, r.totalAmount, r.totalAdm]),
      ['TOTAL', data.transaksi, data.totalAmount, data.totalAdm],
    ]);
  };

  return (
    <div className="space-y-4">
      <Card className="border-slate-200">
        <CardHeader>
          <div className="flex items-center gap-2">
            <Filter className="h-4 w-4 text-slate-500" aria-hidden="true" />
            <CardTitle className="text-base font-semibold">Periode Tagihan</CardTitle>
          </div>
          <CardDescription>
            Pemasukan dikelompokkan menurut bulan tagihan yang dibayar, bukan tanggal uang diterima.
            Grafik dan rincian di bawah mengikuti pilihan ini.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="pemasukan-tahun">Tahun</Label>
              <Select value={String(year)} onValueChange={(v) => setYear(Number(v))}>
                <SelectTrigger id="pemasukan-tahun">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {yearOptions.map((y) => (
                    <SelectItem key={y} value={String(y)}>
                      {y}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pemasukan-bulan">Bulan</Label>
              <Select
                value={month ? String(month) : SEMUA_BULAN}
                onValueChange={(v) => setMonth(v === SEMUA_BULAN ? null : Number(v))}
              >
                <SelectTrigger id="pemasukan-bulan">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={SEMUA_BULAN}>Semua bulan (setahun)</SelectItem>
                  {NAMA_BULAN.map((nama, i) => (
                    <SelectItem key={nama} value={String(i + 1)}>
                      {nama}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      {isError ? (
        <ErrorState
          title="Laporan pemasukan gagal dimuat"
          message={errorMessage(error)}
          onRetry={() => void refetch()}
          isRetrying={isFetching}
        />
      ) : (
        <>
          <Card className="border-slate-200">
            <CardHeader>
              <div className="flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-slate-500" aria-hidden="true" />
                <CardTitle className="text-base font-semibold">
                  Grafik 12 Bulan
                  {chartAwal && chartAkhir
                    ? ` — ${formatPeriode(chartAwal.year, chartAwal.month, true)} s.d. ${formatPeriode(chartAkhir.year, chartAkhir.month, true)}`
                    : ''}
                </CardTitle>
              </div>
              <CardDescription>
                Total pembayaran yang sah per bulan tagihan, berakhir di periode yang dipilih.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <Skeleton className="h-64 w-full" />
              ) : !hasChartData ? (
                <EmptyState
                  icon={FileBarChart}
                  title="Belum ada pemasukan pada 12 bulan ini"
                  description="Belum ada pembayaran tercatat untuk tagihan di rentang ini."
                />
              ) : (
                <LineChart
                  data={chartData}
                  xKey="label"
                  yKey="total"
                  ariaLabel="Grafik pemasukan 12 bulan per bulan tagihan"
                  rowLabel={(d) => `${d.label} ${d.year}`}
                  tooltipLabelFormatter={(label, payload) => {
                    const first = Array.isArray(payload) ? payload[0] : undefined;
                    const datum = (
                      first as { payload?: { year?: number; month?: number } } | undefined
                    )?.payload;
                    return datum?.year && datum.month
                      ? formatPeriode(datum.year, datum.month)
                      : String(label ?? '');
                  }}
                />
              )}
            </CardContent>
          </Card>

          <Card className="border-slate-200">
            <CardHeader className="flex flex-row items-start justify-between gap-4">
              <div className="space-y-1">
                <CardTitle className="text-base font-semibold">
                  Rincian per Cabang — {periodeLabel}
                </CardTitle>
                <CardDescription>
                  {isLoading
                    ? 'Memuat…'
                    : `${formatAngka(data?.transaksi ?? 0)} transaksi · ${formatRupiah(data?.totalAmount ?? 0)} · biaya admin ${formatRupiah(data?.totalAdm ?? 0)}`}
                </CardDescription>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={handleExport}
                disabled={isLoading || breakdown.length === 0}
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Unduh CSV
              </Button>
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <div className="space-y-2">
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-10 w-full" />
                </div>
              ) : !data || breakdown.length === 0 ? (
                <EmptyState
                  icon={FileBarChart}
                  title="Tidak ada transaksi"
                  description={`Belum ada pembayaran tercatat untuk tagihan ${periodeLabel}.`}
                />
              ) : (
                <div className="overflow-x-auto rounded-md border border-slate-200 bg-white">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-slate-50/60">
                        <TableHead>Kode Cabang / Kanal</TableHead>
                        <TableHead className="text-right">Jumlah Transaksi</TableHead>
                        <TableHead className="text-right">Nominal</TableHead>
                        <TableHead className="text-right">Biaya Admin</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {breakdown.map((row) => (
                        <TableRow key={row.kodeCabang}>
                          <TableCell className="font-mono text-xs text-slate-700">
                            {row.kodeCabang === '—' ? 'Tanpa kode (input manual)' : row.kodeCabang}
                          </TableCell>
                          <TableCell className="text-right font-mono tabular-nums text-slate-700">
                            {formatAngka(row.transaksi)}
                          </TableCell>
                          <TableCell className="text-right font-mono tabular-nums text-slate-900">
                            {formatRupiah(row.totalAmount)}
                          </TableCell>
                          <TableCell className="text-right font-mono tabular-nums text-slate-600">
                            {formatRupiah(row.totalAdm)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                    <TableFooter>
                      <TableRow>
                        <TableCell className="font-semibold">Total</TableCell>
                        <TableCell className="text-right font-mono font-semibold tabular-nums">
                          {formatAngka(data.transaksi)}
                        </TableCell>
                        <TableCell className="text-right font-mono font-semibold tabular-nums">
                          {formatRupiah(data.totalAmount)}
                        </TableCell>
                        <TableCell className="text-right font-mono font-semibold tabular-nums">
                          {formatRupiah(data.totalAdm)}
                        </TableCell>
                      </TableRow>
                    </TableFooter>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
