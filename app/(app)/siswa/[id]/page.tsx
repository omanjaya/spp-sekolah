'use client';

import {
  AlertCircle,
  ArrowLeftRight,
  Award,
  CreditCard,
  LayoutGrid,
  Pencil,
  RefreshCw,
  StickyNote,
  User,
} from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';

import { PageHeader } from '@/components/layouts/page-header';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  PindahRombelDialog,
  type PindahRombelTarget,
} from '@/components/forms/pindah-rombel-dialog';
import { RombelCombobox } from '@/components/combobox/rombel-combobox';
import { useDaftarRombel, useSiswaEnrollments } from '@/hooks/use-enrollment';
import { useTahunAjaranList } from '@/hooks/use-tahun-ajaran';
import { useSiswaDetail } from '@/hooks/use-siswa';
import {
  NAMA_BULAN_SINGKAT,
  STATUS_SISWA_LABEL,
  SUMBER_PEMBAYARAN_LABEL,
  formatPeriode,
  formatRupiah,
  formatTanggalNaif,
  labelJenisKeringanan,
  periodeSekarangWita,
} from '@/lib/format';
import { cn } from '@/lib/utils';
import type { SiswaDTO } from '@/types/domain';
import type { MatrixData, MatrixCell } from '@/services/matrix-data.service';
import type { PembayaranDto } from '@/services/pembayaran.service';

// ─── Constants ────────────────────────────────────────────────────────────────

/** Urutan bulan dalam satu tahun ajaran: Juli … Juni. */
const BULAN_TAHUN_AJARAN = [7, 8, 9, 10, 11, 12, 1, 2, 3, 4, 5, 6] as const;

// ─── Helpers ──────────────────────────────────────────────────────────────────

function Field({ label, value }: { label: string; value: string | number | null | undefined }) {
  return (
    <div className="space-y-1">
      <div className="text-xs uppercase tracking-wide text-slate-500">{label}</div>
      <div className="text-sm text-slate-900">
        {value === null || value === undefined || value === '' ? (
          <span className="text-slate-400">—</span>
        ) : value}
      </div>
    </div>
  );
}

/** Periode pendek untuk tabel: "Nov 2026". */
function formatPeriod(year: number, month: number): string {
  return formatPeriode(year, month, true);
}

// `tanggalTransaksi` disimpan sebagai jam dinding WITA tanpa zona waktu, jadi
// diformat dengan helper *Naif* (komponen UTC = jam WITA). Jangan dikonversi.
const formatDate = formatTanggalNaif;

function formatDateShort(iso: string | Date): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${String(d.getUTCFullYear()).slice(2)}`;
}

function sourceLabel(source: PembayaranDto['source']): string {
  return SUMBER_PEMBAYARAN_LABEL[source] ?? source;
}

function periodKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`;
}

// ─── Shared components ────────────────────────────────────────────────────────

function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <Card className="border-destructive/30 bg-destructive/5" role="alert">
      <CardContent className="flex items-center justify-between gap-4 p-5">
        <div className="flex items-center gap-3 text-sm text-destructive">
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          {message}
        </div>
        <Button variant="outline" size="sm" onClick={onRetry}>
          <RefreshCw className="mr-2 h-3.5 w-3.5" aria-hidden="true" />
          Coba Lagi
        </Button>
      </CardContent>
    </Card>
  );
}

function CatatanBanner({ catatan }: { catatan: string }) {
  return (
    <div className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-slate-800">
      <StickyNote className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
      <span>
        <span className="font-semibold">Catatan siswa: </span>
        {catatan}
      </span>
    </div>
  );
}

// ─── Tab: Pembayaran ──────────────────────────────────────────────────────────

async function fetchPembayaran(siswaId: string): Promise<PembayaranDto[]> {
  const params = new URLSearchParams({
    siswaId,
    limit: '100',
    sortBy: 'periode',
    sortOrder: 'asc',
  });
  const res = await fetch(`/api/v1/pembayaran?${params.toString()}`);
  const json = await res.json() as { success: boolean; data?: PembayaranDto[]; error?: { message?: string } };
  if (!res.ok || !json.success) {
    throw new Error(json.error?.message ?? `Gagal memuat data pembayaran (${res.status})`);
  }
  return json.data ?? [];
}

function PembayaranTab({ siswaId, catatanSiswa }: { siswaId: string; catatanSiswa?: string | null }) {
  const query = useQuery<PembayaranDto[]>({
    queryKey: ['pembayaran', 'siswa', siswaId],
    queryFn: () => fetchPembayaran(siswaId),
    enabled: Boolean(siswaId),
    staleTime: 30_000,
  });

  if (query.isLoading) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-10 w-full" />
        {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-9 w-full" />)}
      </div>
    );
  }

  if (query.isError) {
    return (
      <LoadError
        message={query.error instanceof Error ? query.error.message : 'Gagal memuat data pembayaran.'}
        onRetry={() => void query.refetch()}
      />
    );
  }

  const items = query.data ?? [];
  // Pembayaran yang dibatalkan tetap ditampilkan (ditandai), tapi TIDAK dihitung.
  const aktif = items.filter((p) => p.statusBayar !== 'DIBATALKAN');
  const jumlahBatal = items.length - aktif.length;

  return (
    <div className="space-y-3">
      {/* Catatan siswa */}
      {catatanSiswa && <CatatanBanner catatan={catatanSiswa} />}

      {items.length === 0 ? (
        <Card>
          <CardContent className="flex min-h-[180px] items-center justify-center text-sm text-slate-500">
            Belum ada data pembayaran untuk siswa ini.
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Summary */}
          <div className="flex flex-wrap gap-2 text-sm">
            <div className="rounded-md border border-slate-200 bg-white px-3 py-1.5">
              <span className="text-slate-500">Transaksi terbayar</span>
              <span className="ml-1.5 font-semibold text-slate-900">{aktif.length}</span>
            </div>
            {jumlahBatal > 0 ? (
              <div className="rounded-md border border-slate-200 bg-white px-3 py-1.5">
                <span className="text-slate-500">Dibatalkan (tidak dihitung)</span>
                <span className="ml-1.5 font-semibold text-slate-900">{jumlahBatal}</span>
              </div>
            ) : null}
            <div className="rounded-md border border-slate-200 bg-white px-3 py-1.5">
              <span className="text-slate-500">Total terbayar</span>
              <span className="ml-1.5 font-semibold text-slate-900">
                {formatRupiah(aktif.reduce((s, p) => s + p.amount, 0))}
              </span>
            </div>
            {aktif.some(p => p.biayaAdm > 0) && (
              <div className="rounded-md border border-slate-200 bg-white px-3 py-1.5">
                <span className="text-slate-500">Biaya admin</span>
                <span className="ml-1.5 font-semibold text-slate-900">
                  {formatRupiah(aktif.reduce((s, p) => s + p.biayaAdm, 0))}
                </span>
              </div>
            )}
          </div>

          {/* Table */}
          <div className="overflow-auto rounded-md border border-slate-200 bg-white">
            <table className="w-full border-collapse text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-600">
                <tr>
                  <th className="border-b border-slate-200 px-3 py-2 text-left font-medium">Periode</th>
                  <th className="border-b border-slate-200 px-3 py-2 text-left font-medium">Status</th>
                  <th className="border-b border-slate-200 px-3 py-2 text-left font-medium">Tgl Transaksi</th>
                  <th className="border-b border-slate-200 px-3 py-2 text-right font-medium">Nominal</th>
                  <th className="border-b border-slate-200 px-3 py-2 text-right font-medium">Biaya Admin</th>
                  <th className="border-b border-slate-200 px-3 py-2 text-left font-medium">No Bukti</th>
                  <th className="border-b border-slate-200 px-3 py-2 text-left font-medium">Teller</th>
                  <th className="border-b border-slate-200 px-3 py-2 text-left font-medium">Sumber</th>
                  <th className="border-b border-slate-200 px-3 py-2 text-left font-medium">Catatan</th>
                </tr>
              </thead>
              <tbody>
                {items.map((p, i) => {
                  const batal = p.statusBayar === 'DIBATALKAN';
                  return (
                  <tr
                    key={p.id}
                    className={cn(i % 2 === 1 ? 'bg-slate-50/40' : 'bg-white', batal && 'text-slate-400')}
                  >
                    <td className="border-b border-slate-100 px-3 py-2 font-mono text-xs font-semibold text-slate-800">
                      {formatPeriod(p.periodYear, p.periodMonth)}
                    </td>
                    <td className="border-b border-slate-100 px-3 py-2">
                      <Badge variant={batal ? 'destructive' : 'success'} className="text-[10px]">
                        {batal ? 'Dibatalkan' : 'Terbayar'}
                      </Badge>
                    </td>
                    <td className="border-b border-slate-100 px-3 py-2 font-mono text-xs text-slate-600">
                      {formatDate(p.tanggalTransaksi)}
                    </td>
                    <td
                      className={cn(
                        'border-b border-slate-100 px-3 py-2 text-right font-mono text-xs text-slate-900',
                        batal && 'text-slate-400 line-through',
                      )}
                    >
                      {formatRupiah(p.amount)}
                    </td>
                    <td className="border-b border-slate-100 px-3 py-2 text-right font-mono text-xs text-slate-500">
                      {p.biayaAdm > 0 ? formatRupiah(p.biayaAdm) : <span className="text-slate-300">—</span>}
                    </td>
                    <td className="border-b border-slate-100 px-3 py-2 font-mono text-xs text-slate-500">
                      {p.noBukti || <span className="text-slate-300">—</span>}
                    </td>
                    <td className="border-b border-slate-100 px-3 py-2 text-xs text-slate-500">
                      {p.tellerUser || <span className="text-slate-300">—</span>}
                    </td>
                    <td className="border-b border-slate-100 px-3 py-2">
                      <Badge variant="outline" className="text-[10px] font-normal">
                        {sourceLabel(p.source)}
                      </Badge>
                    </td>
                    <td className="border-b border-slate-100 px-3 py-2 max-w-[200px] text-xs text-slate-600">
                      {p.catatan ? (
                        <span className="block truncate" title={p.catatan}>{p.catatan}</span>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

// ─── Tab: Matriks (compact year-by-year) ─────────────────────────────────────

/** Return the 12 academic-year periods for a given kode like "2022/2023". */
function getAcademicYearPeriods(tahunAjaranKode: string): Array<{ year: number; month: number }> {
  const startYear = parseInt(tahunAjaranKode.split('/')[0] ?? '2022', 10);
  const periods: Array<{ year: number; month: number }> = [];
  for (let m = 7; m <= 12; m++) periods.push({ year: startYear, month: m });
  for (let m = 1; m <= 6; m++) periods.push({ year: startYear + 1, month: m });
  return periods;
}

/** Kode pendek di sel matriks; nama lengkapnya dari `labelJenisKeringanan`. */
const KODE_KERINGANAN: Record<string, string> = {
  JUARA_UMUM: 'JU',
  JUARA: 'JR',
  OSN: 'OSN',
  BEASISWA: 'BEA',
  KELUARGA_TIDAK_MAMPU: 'KTM',
  PINDAHAN: 'PDH',
  IJAZAH: 'IJZ',
  LAINNYA: 'BBS',
};

/** Nama yang tampil di legenda/tooltip. LAINNYA = dibebaskan dengan alasan lain. */
function namaKeringanan(jenis: string): string {
  return jenis === 'LAINNYA' ? 'Bebas (alasan lain)' : labelJenisKeringanan(jenis);
}

const SEL_DASAR = 'border border-slate-200 px-1 py-1 text-center text-[10px] whitespace-nowrap';

function MatrixCellView({
  cell,
  year,
  month,
}: {
  cell: MatrixCell | undefined;
  year: number;
  month: number;
}) {
  const periode = formatPeriode(year, month);
  if (!cell || cell.status === 'BELUM') {
    const now = periodeSekarangWita();
    const sudahJatuhTempo = year * 12 + month <= now.year * 12 + now.month;
    if (sudahJatuhTempo) {
      return (
        <td
          className={cn(SEL_DASAR, 'bg-destructive/10 font-semibold text-destructive')}
          title={`${periode}: belum dibayar`}
        >
          Belum
        </td>
      );
    }
    return (
      <td className={cn(SEL_DASAR, 'text-slate-500')} title={`${periode}: belum jatuh tempo`}>
        <span aria-hidden="true">·</span>
        <span className="sr-only">Belum jatuh tempo</span>
      </td>
    );
  }
  if (cell.status === 'LUNAS') {
    return (
      <td
        className={cn(SEL_DASAR, 'bg-success/10 text-slate-800')}
        title={`${periode}: lunas${cell.date ? ` pada ${formatTanggalNaif(cell.date)}` : ''}`}
      >
        {cell.date ? formatDateShort(cell.date) : 'Lunas'}
      </td>
    );
  }
  // Keringanan — dibedakan dengan kode teks, bukan warna saja.
  return (
    <td
      className={cn(SEL_DASAR, 'bg-secondary font-semibold text-secondary-foreground')}
      title={`${periode}: ${namaKeringanan(cell.status)}`}
    >
      {KODE_KERINGANAN[cell.status] ?? cell.status}
    </td>
  );
}

function SingleStudentMatrix({ data }: { data: MatrixData }) {
  const siswa = data.rombels[0]?.siswa[0];
  if (!siswa) return <p className="text-sm text-slate-500">Tidak ada data.</p>;

  return (
    <div className="space-y-3">
      <div className="overflow-auto rounded-md border border-slate-200 bg-white">
        <table className="border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50">
              <th className="border border-slate-200 px-3 py-2 text-left text-xs font-medium text-slate-600 whitespace-nowrap">
                Tahun Ajaran
              </th>
              <th className="border border-slate-200 px-3 py-2 text-left text-xs font-medium text-slate-600">
                Kelas
              </th>
              {/* 12 bulan tahun ajaran: Jul … Jun */}
              {BULAN_TAHUN_AJARAN.map((month) => (
                <th
                  key={month}
                  scope="col"
                  className="min-w-[48px] border border-slate-200 px-1 py-2 text-center text-[10px] font-medium text-slate-600"
                >
                  {NAMA_BULAN_SINGKAT[month - 1]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.rombels.map((rombel) => {
              const periods = getAcademicYearPeriods(rombel.tahunAjaranKode);
              const cells = rombel.siswa[0]?.cells ?? {};
              return (
                <tr key={rombel.rombelId}>
                  <td className="border border-slate-200 px-3 py-2 text-xs text-slate-700 whitespace-nowrap font-medium">
                    {rombel.tahunAjaranKode}
                  </td>
                  <td className="border border-slate-200 px-3 py-2 text-xs font-mono text-slate-700 whitespace-nowrap">
                    {rombel.grade} {rombel.nomor}
                    {rombel.waliKelas ? (
                      <span className="block text-[10px] font-normal text-slate-400">
                        {rombel.waliKelas}
                      </span>
                    ) : null}
                  </td>
                  {periods.map((p) => (
                    <MatrixCellView
                      key={periodKey(p.year, p.month)}
                      cell={cells[periodKey(p.year, p.month)]}
                      year={p.year}
                      month={p.month}
                    />
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Keterangan — lengkap untuk semua isi sel */}
      <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-slate-600">
        <span className="flex items-center gap-1.5">
          <span className="rounded-sm bg-success/10 px-1.5 py-0.5 text-[10px] ring-1 ring-success/30">tgl</span>
          Lunas (tanggal bayar)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="rounded-sm bg-destructive/10 px-1.5 py-0.5 text-[10px] font-semibold text-destructive ring-1 ring-destructive/30">
            Belum
          </span>
          Belum dibayar
        </span>
        <span className="flex items-center gap-1.5">
          <span className="rounded-sm px-1.5 py-0.5 text-[10px] ring-1 ring-slate-200">·</span>
          Belum jatuh tempo
        </span>
        {Object.entries(KODE_KERINGANAN).map(([jenis, kode]) => (
          <span key={jenis} className="flex items-center gap-1.5">
            <span className="rounded-sm bg-secondary px-1.5 py-0.5 text-[10px] font-semibold text-secondary-foreground ring-1 ring-slate-200">
              {kode}
            </span>
            {namaKeringanan(jenis)}
          </span>
        ))}
      </div>
    </div>
  );
}

function MatriksTab({ siswaId }: { siswaId: string }) {
  const query = useQuery<MatrixData>({
    queryKey: ['siswa', siswaId, 'matrix'],
    queryFn: async () => {
      const res = await fetch(`/api/v1/siswa/${siswaId}/matrix`);
      const json = await res.json() as { success: boolean; data?: MatrixData; error?: { message?: string } };
      if (!res.ok || !json.success) throw new Error(json.error?.message ?? 'Gagal memuat matriks');
      return json.data!;
    },
    enabled: Boolean(siswaId),
    staleTime: 30_000,
  });

  if (query.isLoading) {
    return (
      <div className="space-y-2">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    );
  }

  if (query.isError) {
    return (
      <LoadError
        message={query.error instanceof Error ? query.error.message : 'Gagal memuat data matriks.'}
        onRetry={() => void query.refetch()}
      />
    );
  }

  if (!query.data || query.data.rombels.length === 0) {
    return (
      <Card>
        <CardContent className="flex min-h-[180px] items-center justify-center text-sm text-slate-500">
          Belum ada data matriks untuk siswa ini.
        </CardContent>
      </Card>
    );
  }

  return <SingleStudentMatrix data={query.data} />;
}

// ─── Tab: Keringanan ─────────────────────────────────────────────────────────

interface KeringananDto {
  id: string;
  siswaId: string;
  periodYear: number;
  periodMonth: number;
  jenis: string;
  persentase: number;
  alasan: string | null;
}

async function fetchKeringanan(siswaId: string): Promise<KeringananDto[]> {
  const params = new URLSearchParams({ siswaId, limit: '100' });
  const res = await fetch(`/api/v1/keringanan?${params.toString()}`);
  const json = await res.json() as { success: boolean; data?: KeringananDto[]; error?: { message?: string } };
  if (!res.ok || !json.success) throw new Error(json.error?.message ?? 'Gagal memuat keringanan');
  return json.data ?? [];
}

function KeringananTab({ siswaId }: { siswaId: string }) {
  const query = useQuery<KeringananDto[]>({
    queryKey: ['keringanan', 'siswa', siswaId],
    queryFn: () => fetchKeringanan(siswaId),
    enabled: Boolean(siswaId),
    staleTime: 30_000,
  });

  const items = query.data ?? [];
  // Menu Keringanan hanya untuk Super Admin (lihat middleware.ts).
  const { data: session } = useSession();
  const bolehKelola = session?.user?.role === 'SUPER_ADMIN';

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-500">
          {query.isLoading
            ? 'Memuat...'
            : query.isError
              ? ''
              : `${items.length} bulan dengan keringanan`}
        </p>
        {bolehKelola ? (
          <Button asChild variant="outline" size="sm">
            <Link href={`/keringanan?siswaId=${siswaId}`}>
              <Award className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              Tambah / Kelola Keringanan
            </Link>
          </Button>
        ) : null}
      </div>

      {query.isError ? (
        <LoadError
          message={query.error instanceof Error ? query.error.message : 'Gagal memuat data keringanan.'}
          onRetry={() => void query.refetch()}
        />
      ) : items.length === 0 && !query.isLoading ? (
        <Card>
          <CardContent className="flex min-h-[120px] items-center justify-center text-sm text-slate-500">
            Tidak ada keringanan untuk siswa ini.
          </CardContent>
        </Card>
      ) : (
        <div className="overflow-auto rounded-md border border-slate-200 bg-white">
          <table className="w-full border-collapse text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-600">
              <tr>
                <th className="border-b border-slate-200 px-3 py-2 text-left font-medium">Periode</th>
                <th className="border-b border-slate-200 px-3 py-2 text-left font-medium">Jenis</th>
                <th className="border-b border-slate-200 px-3 py-2 text-right font-medium">Potongan</th>
                <th className="border-b border-slate-200 px-3 py-2 text-left font-medium">Alasan</th>
              </tr>
            </thead>
            <tbody>
              {items.map((k, i) => {
                return (
                  <tr key={k.id} className={i % 2 === 1 ? 'bg-slate-50/40' : 'bg-white'}>
                    <td className="border-b border-slate-100 px-3 py-2 font-mono text-xs font-semibold text-slate-800">
                      {formatPeriod(k.periodYear, k.periodMonth)}
                    </td>
                    <td className="border-b border-slate-100 px-3 py-2">
                      <Badge variant="secondary" className="text-[10px]">
                        {labelJenisKeringanan(k.jenis)}
                      </Badge>
                    </td>
                    <td className="border-b border-slate-100 px-3 py-2 text-right font-mono text-xs text-slate-700">
                      {k.persentase}%
                    </td>
                    <td className="border-b border-slate-100 px-3 py-2 max-w-[240px] text-xs text-slate-600">
                      {k.alasan
                        ? <span className="block truncate" title={k.alasan}>{k.alasan}</span>
                        : <span className="text-slate-300">—</span>
                      }
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ─── Kelas / rombel ───────────────────────────────────────────────────────────

function RiwayatKelasCard({
  siswa,
  onPindah,
}: {
  siswa: SiswaDTO;
  onPindah: (target: PindahRombelTarget) => void;
}) {
  const query = useSiswaEnrollments(siswa.id);
  const items = query.data?.items ?? [];

  // Siswa belum punya kelas di tahun ajaran aktif → tawarkan pendaftaran langsung.
  const tahunAjaran = useTahunAjaranList();
  const taAktif = tahunAjaran.data?.find((t) => t.isActive) ?? null;
  const belumDiTaAktif =
    !!taAktif && query.isSuccess && !items.some((e) => e.tahunAjaranId === taAktif.id);
  const [rombelBaru, setRombelBaru] = useState<{ id: string; kode: string } | null>(null);
  const daftar = useDaftarRombel();

  async function handleDaftar() {
    if (!taAktif || !rombelBaru) return;
    try {
      const res = await daftar.mutateAsync({
        siswaId: siswa.id,
        rombelId: rombelBaru.id,
        tahunAjaranId: taAktif.id,
      });
      if (res.created + res.updated > 0) {
        toast.success(`${siswa.nama} didaftarkan ke ${rombelBaru.kode} (${taAktif.kode}).`);
        setRombelBaru(null);
      } else {
        toast.error(res.errors[0]?.message ?? 'Siswa tidak berhasil didaftarkan ke rombel.');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal mendaftarkan siswa ke rombel.');
    }
  }

  return (
    <Card className="mt-4">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <ArrowLeftRight className="h-4 w-4 text-slate-500" aria-hidden="true" />
          Kelas (Rombel)
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {query.isLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-full" />
          </div>
        ) : query.isError ? (
          <LoadError
            message={query.error instanceof Error ? query.error.message : 'Gagal memuat data kelas.'}
            onRetry={() => void query.refetch()}
          />
        ) : items.length === 0 ? (
          <p className="text-sm text-slate-500">Siswa ini belum terdaftar di rombel mana pun.</p>
        ) : (
          <div className="overflow-x-auto rounded-md border border-slate-200">
            <table className="w-full border-collapse text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-600">
                <tr>
                  <th scope="col" className="border-b border-slate-200 px-3 py-2 text-left font-medium">Tahun Ajaran</th>
                  <th scope="col" className="border-b border-slate-200 px-3 py-2 text-left font-medium">Rombel</th>
                  <th scope="col" className="border-b border-slate-200 px-3 py-2 text-left font-medium">Wali Kelas</th>
                  <th scope="col" className="border-b border-slate-200 px-3 py-2 text-right font-medium">
                    <span className="sr-only">Aksi</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {items.map((e) => (
                  <tr key={e.id} className="border-b border-slate-100 last:border-b-0">
                    <td className="px-3 py-2 text-slate-700">
                      {e.tahunAjaran?.kode ?? '—'}
                      {e.tahunAjaran?.isActive ? (
                        <Badge variant="success" className="ml-2 text-[10px]">
                          Aktif
                        </Badge>
                      ) : null}
                    </td>
                    <td className="px-3 py-2 font-mono font-semibold text-slate-900">
                      {e.rombel?.kode ?? '—'}
                    </td>
                    <td className="px-3 py-2 text-slate-600">{e.rombel?.waliKelas || '—'}</td>
                    <td className="px-3 py-2 text-right">
                      {e.rombel ? (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            onPindah({
                              siswa: { id: siswa.id, nis: siswa.nis, nama: siswa.nama },
                              enrollment: {
                                id: e.id,
                                rombelId: e.rombelId,
                                rombelKode: e.rombel?.kode ?? '—',
                                tahunAjaranId: e.tahunAjaranId,
                                tahunAjaranKode: e.tahunAjaran?.kode ?? null,
                              },
                            })
                          }
                          aria-label={`Pindah rombel ${siswa.nama} untuk tahun ajaran ${e.tahunAjaran?.kode ?? ''}`}
                        >
                          <ArrowLeftRight className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                          Pindah Rombel
                        </Button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {belumDiTaAktif && taAktif ? (
          <div className="space-y-2 rounded-md border border-warning/40 bg-warning/10 p-3">
            <p className="text-sm text-slate-800">
              Belum punya kelas di tahun ajaran aktif{' '}
              <span className="font-semibold">{taAktif.kode}</span>. Tanpa kelas, siswa tidak muncul
              di laporan per rombel dan tagihan BPD.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <RombelCombobox
                className="w-full sm:w-64"
                value={rombelBaru?.id ?? ''}
                onChange={(_id, item) => setRombelBaru(item ? { id: item.id, kode: item.kode } : null)}
                tahunAjaranId={taAktif.id}
                placeholder={`Pilih rombel ${taAktif.kode}…`}
                disabled={daftar.isPending}
              />
              <Button
                size="sm"
                onClick={() => void handleDaftar()}
                disabled={!rombelBaru || daftar.isPending}
              >
                {rombelBaru ? `Daftarkan ke ${rombelBaru.kode}` : 'Daftarkan'}
              </Button>
            </div>
          </div>
        ) : null}
        <p className="text-xs text-slate-500">
          Salah kelas? Pakai &quot;Pindah Rombel&quot; pada baris tahun ajarannya. Kenaikan kelas
          massal dilakukan lewat menu Naik Kelas.
        </p>
      </CardContent>
    </Card>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function SiswaDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id;
  const { data, isLoading, isError, error, refetch } = useSiswaDetail(id);
  const [pindahTarget, setPindahTarget] = useState<PindahRombelTarget | null>(null);

  if (!id) return null;

  if (isError) {
    const message = error instanceof Error ? error.message : 'Terjadi kesalahan saat memuat data siswa.';
    return (
      <div className="space-y-6">
        <PageHeader title="Detail Siswa" description="Gagal memuat data" />
        <LoadError message={message} onRetry={() => void refetch()} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={data?.nama ?? 'Detail Siswa'}
        description={
          data
            ? `NIS ${data.nis} · Angkatan ${data.angkatan}${
                data.enrollmentAktif?.rombel?.kode ? ` · Kelas ${data.enrollmentAktif.rombel.kode}` : ''
              }`
            : 'Memuat data siswa...'
        }
        actions={
          data ? (
            <Button asChild>
              <Link href={`/siswa/${id}/edit`}>
                <Pencil className="mr-2 h-4 w-4" aria-hidden="true" />
                Ubah
              </Link>
            </Button>
          ) : null
        }
      />

      {isLoading || !data ? (
        <Card>
          <CardContent className="space-y-4 pt-6">
            <Skeleton className="h-6 w-48" />
            <Skeleton className="h-6 w-64" />
            <Skeleton className="h-6 w-40" />
          </CardContent>
        </Card>
      ) : (
        <Tabs defaultValue="profil">
          <TabsList>
            <TabsTrigger value="profil">
              <User className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              Profil
            </TabsTrigger>
            <TabsTrigger value="pembayaran">
              <CreditCard className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              Pembayaran
            </TabsTrigger>
            <TabsTrigger value="keringanan">
              <Award className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              Keringanan
            </TabsTrigger>
            <TabsTrigger value="matriks">
              <LayoutGrid className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              Matriks
            </TabsTrigger>
          </TabsList>

          {/* ── Profil ── */}
          <TabsContent value="profil" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <User className="h-4 w-4 text-slate-500" aria-hidden="true" />
                  Informasi Siswa
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {data.catatan && <CatatanBanner catatan={data.catatan} />}
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="NIS" value={data.nis} />
                  <Field label="Nama" value={data.nama} />
                  <Field label="Angkatan" value={data.angkatan} />
                  <Field
                    label="Jenis Kelamin"
                    value={data.jenisKelamin === 'L' ? 'Laki-laki' : data.jenisKelamin === 'P' ? 'Perempuan' : null}
                  />
                  <Field
                    label="Status"
                    value={STATUS_SISWA_LABEL[data.statusSiswa] ?? data.statusSiswa}
                  />
                  <Field label="Kontak Orang Tua" value={data.kontakOrtu} />
                  <Field label="Alamat" value={data.alamat} />
                </div>
              </CardContent>
            </Card>

            <RiwayatKelasCard siswa={data} onPindah={setPindahTarget} />
          </TabsContent>

          {/* ── Pembayaran ── */}
          <TabsContent value="pembayaran" className="mt-4">
            <PembayaranTab siswaId={id} catatanSiswa={data.catatan} />
          </TabsContent>

          {/* ── Keringanan ── */}
          <TabsContent value="keringanan" className="mt-4">
            <KeringananTab siswaId={id} />
          </TabsContent>

          {/* ── Matriks ── */}
          <TabsContent value="matriks" className="mt-4">
            <MatriksTab siswaId={id} />
          </TabsContent>
        </Tabs>
      )}

      <PindahRombelDialog
        target={pindahTarget}
        onOpenChange={(open) => {
          if (!open) setPindahTarget(null);
        }}
      />
    </div>
  );
}
