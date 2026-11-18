'use client';

import { type ColumnDef } from '@tanstack/react-table';
import { AlertCircle, CheckCircle2, ChevronLeft, ChevronRight, Filter, Plus, Search, SearchX, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';

import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { PelunasanForm } from '@/components/forms/pelunasan-form';
import { PageHeader } from '@/components/layouts/page-header';
import { DataTable } from '@/components/tables/data-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useDebounce } from '@/hooks/use-debounce';
import { useTahunAjaranList } from '@/hooks/use-tahun-ajaran';
import { formatPeriode, formatRupiah, formatTanggalNaifPanjang } from '@/lib/format';
import {
  usePelunasanCreate,
  usePelunasanDelete,
  usePelunasanList,
  type PelunasanDto,
} from '@/hooks/use-pelunasan';
import type { PelunasanCreateInput, PelunasanFilterInput } from '@/lib/validators/pelunasan.schema';

function formatPeriodLabel(ym: string): string {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(ym)) return ym;
  const [year, month] = ym.split('-');
  return formatPeriode(Number(year), Number(month), true);
}

/** `tanggalLunas` datang sebagai "YYYY-MM-DD" (tanggal naif). */
function formatTanggal(iso: string): string {
  return formatTanggalNaifPanjang(`${iso.slice(0, 10)}T00:00:00.000Z`);
}

const PAGE_SIZE = 20;

export default function PelunasanPage() {
  const [extra, setExtra] = useState<Pick<Partial<PelunasanFilterInput>, 'angkatan' | 'tahun'>>({});
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const q = debouncedSearch.trim();
  const [formOpen, setFormOpen] = useState(false);
  const [toDelete, setToDelete] = useState<PelunasanDto | null>(null);

  // Pencarian dilakukan di server (seluruh data), bukan menyaring 20 baris
  // yang sedang tampil. Kata kunci berubah → kembali ke halaman 1.
  useEffect(() => {
    setPage(1);
  }, [q]);

  const filter = useMemo<Partial<PelunasanFilterInput>>(
    () => ({ limit: PAGE_SIZE, page, q: q || undefined, ...extra }),
    [page, q, extra],
  );
  const { data, isLoading, isFetching, isError, error, refetch } = usePelunasanList(filter);

  const rows = data?.data ?? [];
  const total = data?.meta?.total ?? rows.length;
  const totalPages = data?.meta?.totalPages ?? 1;
  const currentPage = page;
  const adaFilter = !!q || extra.angkatan !== undefined || extra.tahun !== undefined;

  useEffect(() => {
    const last = data?.meta?.totalPages;
    if (last !== undefined && page > last) setPage(Math.max(1, last));
  }, [data?.meta?.totalPages, page]);

  // Nominal per bulan untuk estimasi di form mengikuti tahun ajaran aktif.
  const { data: tahunAjaranList } = useTahunAjaranList();
  const nominalBulanan =
    Number(tahunAjaranList?.find((ta) => ta.isActive)?.nominalSppDefault) || undefined;

  const createMutation = usePelunasanCreate({
    onError: (err) => toast.error(err.message),
    onSuccess: () => {
      toast.success('Pelunasan dicatat.');
      setFormOpen(false);
    },
  });

  const deleteMutation = usePelunasanDelete({
    onError: (err) => toast.error(err.message),
    onSuccess: () => {
      toast.success('Pelunasan dihapus.');
      setToDelete(null);
    },
  });

  async function handleSubmit(payload: PelunasanCreateInput) {
    await createMutation.mutateAsync(payload);
  }

  const columns = useMemo<ColumnDef<PelunasanDto>[]>(
    () => [
      {
        header: 'Tanggal',
        accessorKey: 'tanggalLunas',
        cell: ({ row }) => (
          <span className="text-sm">{formatTanggal(row.original.tanggalLunas)}</span>
        ),
      },
      {
        header: 'Siswa',
        id: 'siswa',
        accessorFn: (r) => r.siswa?.nama ?? '',
        cell: ({ row }) => (
          <div className="flex flex-col">
            <span className="font-medium text-slate-900">{row.original.siswa?.nama ?? '-'}</span>
            <span className="font-mono text-xs text-slate-500">
              {row.original.siswa?.nis ?? '-'}
            </span>
          </div>
        ),
      },
      {
        header: 'Periode',
        accessorKey: 'periodeMulai',
        cell: ({ row }) => (
          <div className="text-xs">
            <span className="font-medium text-slate-900">
              {formatPeriodLabel(row.original.periodeMulai)}
            </span>
            <span className="mx-1 text-slate-400">→</span>
            <span className="font-medium text-slate-900">
              {formatPeriodLabel(row.original.periodeAkhir)}
            </span>
          </div>
        ),
      },
      {
        header: 'Nominal',
        accessorKey: 'nominalTotal',
        cell: ({ row }) => (
          <span className="block text-right font-mono text-sm font-medium font-tabular text-slate-900">
            {formatRupiah(row.original.nominalTotal)}
          </span>
        ),
      },
      {
        header: 'Metode',
        accessorKey: 'metodeLabel',
        cell: ({ row }) =>
          row.original.metodeLabel ? (
            <Badge variant="secondary" className="font-normal">
              {row.original.metodeLabel}
            </Badge>
          ) : (
            <span className="text-xs text-slate-400">-</span>
          ),
      },
      {
        header: 'No. Bukti',
        accessorKey: 'noBukti',
        cell: ({ row }) => (
          <span className="font-mono text-xs text-slate-600">{row.original.noBukti ?? '-'}</span>
        ),
      },
      {
        id: 'actions',
        header: () => <span className="sr-only">Aksi</span>,
        enableSorting: false,
        cell: ({ row }) => (
          <div className="flex items-center justify-end gap-1">
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-slate-500 hover:text-destructive"
              onClick={() => setToDelete(row.original)}
              aria-label={`Hapus pelunasan ${row.original.siswa?.nama ?? ''}`}
              title="Hapus pelunasan"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        ),
      },
    ],
    [],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pelunasan Sekaligus"
        description="Catat pembayaran lunas untuk rentang periode (mis. lunas 3 tahun sekaligus)."
        actions={
          <Button onClick={() => setFormOpen(true)}>
            <Plus className="mr-1 h-4 w-4" aria-hidden="true" />
            Catat Pelunasan
          </Button>
        }
      />

      <div className="space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <Input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari NIS atau nama siswa (seluruh data pelunasan)"
            className="pl-9"
            aria-label="Cari pelunasan berdasarkan NIS atau nama siswa"
          />
        </div>
        <FilterBar
          filter={extra}
          onChange={(n) => {
            setExtra((p) => ({ ...p, ...n }));
            setPage(1);
          }}
        />
      </div>

      {isError ? (
        <div
          role="alert"
          className="flex flex-col items-center gap-3 rounded-md border border-destructive/30 bg-destructive/5 py-10 text-center text-sm"
        >
          <AlertCircle className="h-8 w-8 text-destructive" aria-hidden="true" />
          <p className="font-medium text-destructive">Gagal memuat data pelunasan</p>
          <p className="text-slate-600">{error instanceof Error ? error.message : 'Coba lagi beberapa saat.'}</p>
          <Button variant="outline" size="sm" onClick={() => void refetch()}>
            Coba lagi
          </Button>
        </div>
      ) : (
        <DataTable
          columns={columns}
          data={rows}
          isLoading={isLoading}
          serverPaginated
          emptyState={
            adaFilter ? (
              <div className="flex flex-col items-center gap-2 py-8 text-sm text-slate-500">
                <SearchX className="h-8 w-8 text-slate-300" aria-hidden="true" />
                Tidak ada pelunasan yang cocok dengan pencarian/filter. Pencarian ini sudah mencakup
                seluruh data.
              </div>
            ) : (
              <div className="flex flex-col items-center gap-2 py-8 text-sm text-slate-500">
                <CheckCircle2 className="h-8 w-8 text-slate-300" aria-hidden="true" />
                Belum ada catatan pelunasan.
              </div>
            )
          }
        />
      )}

      {!isError && !isLoading ? (
        <p className="text-xs text-slate-500" aria-live="polite">
          {total.toLocaleString('id-ID')} pelunasan{adaFilter ? ' sesuai pencarian/filter' : ''}
          {isFetching ? ' · memperbarui…' : ''}
        </p>
      ) : null}

      {!isError && totalPages > 1 && (
        <div className="flex items-center justify-end gap-3 text-sm text-slate-600">
          <Button
            variant="outline"
            size="sm"
            className="h-8 w-8 p-0"
            disabled={currentPage <= 1 || isLoading}
            onClick={() => setPage(currentPage - 1)}
            aria-label="Halaman sebelumnya"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </Button>
          <span className="tabular-nums">Halaman {currentPage} dari {totalPages}</span>
          <Button
            variant="outline"
            size="sm"
            className="h-8 w-8 p-0"
            disabled={currentPage >= totalPages || isLoading}
            onClick={() => setPage(currentPage + 1)}
            aria-label="Halaman berikutnya"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      )}

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Catat Pelunasan</DialogTitle>
            <DialogDescription>
              Pelunasan menandai siswa sebagai lunas untuk seluruh rentang periode tersebut dan
              dicatat sebagai satu transaksi (tidak membuat baris pembayaran per bulan).
            </DialogDescription>
          </DialogHeader>
          <PelunasanForm
            onSubmit={handleSubmit}
            onCancel={() => setFormOpen(false)}
            isSubmitting={createMutation.isPending}
            defaultNominalBulanan={nominalBulanan}
          />
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(open) => {
          if (!open) setToDelete(null);
        }}
        title="Hapus catatan pelunasan?"
        description={
          toDelete ? (
            <span>
              Pelunasan <span className="font-semibold">{toDelete.siswa?.nama ?? '—'}</span> untuk
              periode {formatPeriodLabel(toDelete.periodeMulai)} –{' '}
              {formatPeriodLabel(toDelete.periodeAkhir)} senilai{' '}
              <span className="font-semibold">{formatRupiah(toDelete.nominalTotal)}</span> akan dihapus
              permanen. Bulan-bulan dalam rentang itu akan kembali dihitung <strong>belum lunas</strong>{' '}
              (kecuali sudah ada pembayaran atau keringanannya).
            </span>
          ) : null
        }
        confirmLabel="Hapus pelunasan"
        variant="destructive"
        isLoading={deleteMutation.isPending}
        onConfirm={async () => {
          if (toDelete) await deleteMutation.mutateAsync(toDelete.id);
        }}
      />
    </div>
  );
}

function FilterBar({
  filter,
  onChange,
}: {
  filter: Pick<Partial<PelunasanFilterInput>, 'angkatan' | 'tahun'>;
  onChange: (next: Pick<Partial<PelunasanFilterInput>, 'angkatan' | 'tahun'>) => void;
}) {
  // Teks disimpan lokal; filter baru dikirim ke server saat tahun sudah lengkap
  // 4 digit (2000–2100), supaya "2", "20", "202" tidak memicu permintaan gagal.
  const [angkatanText, setAngkatanText] = useState(filter.angkatan ? String(filter.angkatan) : '');
  const [tahunText, setTahunText] = useState(filter.tahun ? String(filter.tahun) : '');

  function tahunValid(v: string): number | undefined {
    const n = Number(v);
    return /^\d{4}$/.test(v) && n >= 2000 && n <= 2100 ? n : undefined;
  }

  return (
    <div className="flex flex-wrap items-end gap-3 rounded-md border border-slate-200 bg-white p-3">
      <div className="flex items-center gap-2 text-xs font-medium text-slate-600">
        <Filter className="h-4 w-4" aria-hidden="true" />
        Filter
      </div>
      <div className="flex flex-col gap-1">
        <label className="text-xs text-slate-500" htmlFor="filter-angkatan">
          Angkatan
        </label>
        <Input
          id="filter-angkatan"
          inputMode="numeric"
          maxLength={4}
          placeholder="mis. 2026"
          className="h-8 w-28 text-xs"
          value={angkatanText}
          onChange={(e) => {
            const v = e.target.value.replace(/\D/g, '').slice(0, 4);
            setAngkatanText(v);
            const n = tahunValid(v);
            if (n !== filter.angkatan && (n !== undefined || v === '')) onChange({ angkatan: n });
          }}
        />
      </div>
      <div className="flex flex-col gap-1">
        <label className="text-xs text-slate-500" htmlFor="filter-tahun">
          Tahun pelunasan
        </label>
        <Input
          id="filter-tahun"
          inputMode="numeric"
          maxLength={4}
          placeholder="mis. 2026"
          className="h-8 w-24 text-xs"
          value={tahunText}
          onChange={(e) => {
            const v = e.target.value.replace(/\D/g, '').slice(0, 4);
            setTahunText(v);
            const n = tahunValid(v);
            if (n !== filter.tahun && (n !== undefined || v === '')) onChange({ tahun: n });
          }}
        />
      </div>
      {filter.angkatan !== undefined || filter.tahun !== undefined || angkatanText || tahunText ? (
        <Button
          variant="ghost"
          size="sm"
          className="h-8 text-xs"
          onClick={() => {
            setAngkatanText('');
            setTahunText('');
            onChange({ angkatan: undefined, tahun: undefined });
          }}
        >
          Hapus filter
        </Button>
      ) : null}
    </div>
  );
}
