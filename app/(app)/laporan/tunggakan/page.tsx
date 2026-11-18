'use client';

import { Suspense, useMemo, useState } from 'react';
import { useSearchParams, useRouter, usePathname } from 'next/navigation';
import { Download, Filter, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ErrorState, errorMessage } from '@/components/feedback/error-state';
import { TunggakanTable } from '@/components/tables/tunggakan-table';
import { useTunggakan, type UseTunggakanParams } from '@/hooks/use-reports';
import { useRombelList } from '@/hooks/use-rombel';
import { useTahunAjaranList } from '@/hooks/use-tahun-ajaran';
import {
  formatAngka,
  formatPeriode,
  formatRupiah,
  formatWaktuWita,
  hariIniWita,
  periodeSekarangWita,
} from '@/lib/format';
import { unduhCsv } from '../_lib/csv';

const SEMUA = 'SEMUA';
/** Cukup besar untuk seluruh siswa aktif; server menghitung semuanya sekaligus. */
const LIMIT = 10000;
const MIN_BULAN_OPTIONS = [1, 2, 3, 6, 12];

function LaporanTunggakanContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  // Filter disimpan di URL supaya bisa di-bookmark / dibagikan.
  const angkatanInput = searchParams.get('angkatan') ?? '';
  const rombelInput = searchParams.get('rombelId') ?? '';
  const minBulanInput = searchParams.get('minBulan') ?? '2';
  const [cari, setCari] = useState('');

  function setFilter(key: string, value: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (value) params.set(key, value);
    else params.delete(key);
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  const { data: tahunAjaranList } = useTahunAjaranList();
  const activeTahun = tahunAjaranList?.find((t) => t.isActive) ?? null;

  const { data: rombelData, isError: rombelError } = useRombelList(
    activeTahun?.id ? { tahunAjaranId: activeTahun.id, limit: 100 } : {},
  );
  const rombelList = useMemo(
    () =>
      [...(activeTahun?.id ? (rombelData?.items ?? []) : [])].sort((a, b) =>
        a.kode.localeCompare(b.kode, 'id', { numeric: true }),
      ),
    [rombelData, activeTahun?.id],
  );

  const angkatanNum = /^\d{4}$/.test(angkatanInput) ? Number(angkatanInput) : undefined;
  const angkatanInvalid = angkatanInput !== '' && angkatanNum === undefined;
  const minBulanNum = Number(minBulanInput);
  const queryParams: UseTunggakanParams = {
    angkatan: angkatanNum,
    rombelId: rombelInput || undefined,
    minBulan: Number.isInteger(minBulanNum) && minBulanNum >= 1 ? minBulanNum : 2,
    limit: LIMIT,
  };

  const { data, isLoading, isFetching, isError, error, refetch, dataUpdatedAt } =
    useTunggakan(queryParams);
  const allRows = useMemo(() => data?.rows ?? [], [data]);
  const totalServer = data?.total ?? 0;
  const terpotong = totalServer > allRows.length;

  const rows = useMemo(() => {
    const q = cari.trim().toLowerCase();
    if (!q) return allRows;
    return allRows.filter((r) => r.nama.toLowerCase().includes(q) || r.nis.toLowerCase().includes(q));
  }, [allRows, cari]);

  const totalTunggakan = rows.reduce((acc, r) => acc + r.totalTunggakan, 0);
  const sekarang = periodeSekarangWita();
  const hasFilter = !!angkatanInput || !!rombelInput || minBulanInput !== '2' || !!cari;

  const handleExport = () => {
    unduhCsv(`tunggakan-${hariIniWita()}.csv`, [
      ['NIS', 'Nama', 'Angkatan', 'Rombel', 'Jumlah Bulan Menunggak', 'Menunggak Sejak', 'Perkiraan Tunggakan (Rp)'],
      ...rows.map((r) => [
        r.nis,
        r.nama,
        r.angkatan,
        r.rombelKode ?? '',
        r.bulanTunggak,
        r.periodeTerlama ?? '',
        r.totalTunggakan,
      ]),
    ]);
  };

  return (
    <div className="space-y-4">
      <Card className="border-slate-200">
        <CardHeader>
          <div className="flex items-center gap-2">
            <Filter className="h-4 w-4 text-slate-500" aria-hidden="true" />
            <CardTitle className="text-base font-semibold">Filter</CardTitle>
          </div>
          <CardDescription>
            {activeTahun
              ? `Tahun ajaran ${activeTahun.kode}, dihitung sampai ${formatPeriode(sekarang.year, sekarang.month)}.`
              : 'Belum ada tahun ajaran aktif — perhitungan memakai 12 bulan terakhir.'}{' '}
            Bulan yang dibayar, mendapat keringanan 100%, atau tercakup pelunasan tidak dihitung
            menunggak.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="space-y-1.5 lg:col-span-2">
              <Label htmlFor="cari">Cari nama atau NIS</Label>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400"
                  aria-hidden="true"
                />
                <Input
                  id="cari"
                  type="search"
                  className="pl-8"
                  placeholder="mis. 26441 atau Komang"
                  value={cari}
                  onChange={(e) => setCari(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rombel">Rombel</Label>
              <Select
                value={rombelInput || SEMUA}
                onValueChange={(v) => setFilter('rombelId', v === SEMUA ? '' : v)}
              >
                <SelectTrigger id="rombel">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={SEMUA}>Semua rombel</SelectItem>
                  {rombelList.map((r) => (
                    <SelectItem key={r.id} value={r.id}>
                      {r.kode}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {rombelError ? (
                <p className="text-xs text-destructive">Daftar rombel gagal dimuat.</p>
              ) : null}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="angkatan">Angkatan (tahun masuk)</Label>
              <Input
                id="angkatan"
                inputMode="numeric"
                maxLength={4}
                placeholder="mis. 2026"
                value={angkatanInput}
                aria-invalid={angkatanInvalid || undefined}
                aria-describedby={angkatanInvalid ? 'angkatan-error' : undefined}
                onChange={(e) => setFilter('angkatan', e.target.value.replace(/\D/g, ''))}
              />
              {angkatanInvalid ? (
                <p id="angkatan-error" className="text-xs text-destructive">
                  Isi 4 angka tahun, mis. 2026.
                </p>
              ) : null}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="minBulan">Menunggak minimal</Label>
              <Select value={String(queryParams.minBulan)} onValueChange={(v) => setFilter('minBulan', v)}>
                <SelectTrigger id="minBulan">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MIN_BULAN_OPTIONS.map((n) => (
                    <SelectItem key={n} value={String(n)}>
                      {n} bulan
                    </SelectItem>
                  ))}
                  {!MIN_BULAN_OPTIONS.includes(queryParams.minBulan ?? 2) ? (
                    <SelectItem value={String(queryParams.minBulan)}>
                      {queryParams.minBulan} bulan
                    </SelectItem>
                  ) : null}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="mt-3">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setCari('');
                router.replace(pathname, { scroll: false });
              }}
              disabled={!hasFilter}
            >
              Hapus semua filter
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card className="border-slate-200">
        <CardHeader className="flex flex-row items-start justify-between gap-4">
          <div className="space-y-1">
            <CardTitle className="text-base font-semibold">
              Daftar Tunggakan
              {isError || isLoading ? '' : ` — ${formatAngka(rows.length)} siswa`}
            </CardTitle>
            <CardDescription>
              {isError ? (
                'Data gagal dimuat.'
              ) : isLoading ? (
                'Menghitung tunggakan…'
              ) : (
                <>
                  Perkiraan total tunggakan:{' '}
                  <span className="font-mono tabular-nums text-slate-900">
                    {formatRupiah(totalTunggakan)}
                  </span>{' '}
                  (jumlah bulan × nominal standar tahun ajaran
                  {activeTahun ? `, ${formatRupiah(activeTahun.nominalSppDefault)}/bulan` : ''}).
                  {dataUpdatedAt ? ` Data per ${formatWaktuWita(new Date(dataUpdatedAt))}.` : ''}
                  {cari.trim() && rows.length !== allRows.length
                    ? ` Disaring dari ${formatAngka(allRows.length)} siswa.`
                    : ''}
                </>
              )}
            </CardDescription>
            {terpotong ? (
              <p role="alert" className="text-xs font-medium text-destructive">
                Hanya {formatAngka(allRows.length)} dari {formatAngka(totalServer)} siswa yang
                ditampilkan — total di atas belum lengkap. Persempit filter.
              </p>
            ) : null}
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={handleExport}
            disabled={isError || rows.length === 0}
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Unduh CSV
          </Button>
        </CardHeader>
        <CardContent>
          {isError ? (
            <ErrorState
              title="Laporan tunggakan gagal dimuat"
              message={errorMessage(error)}
              onRetry={() => void refetch()}
              isRetrying={isFetching}
            />
          ) : (
            <TunggakanTable
              data={rows}
              isLoading={isLoading}
              pageSize={20}
              emptyTitle={cari.trim() && allRows.length > 0 ? 'Siswa tidak ditemukan' : undefined}
              emptyDescription={
                cari.trim() && allRows.length > 0
                  ? `Tidak ada siswa menunggak yang cocok dengan "${cari.trim()}".`
                  : undefined
              }
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function LaporanTunggakanPage() {
  return (
    <Suspense>
      <LaporanTunggakanContent />
    </Suspense>
  );
}
