'use client';

import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  ClipboardPaste,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import type { ColumnDef } from '@tanstack/react-table';

import { DataTable } from '@/components/tables/data-table';
import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { PageHeader } from '@/components/layouts/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useDeleteSiswa, useSiswaList } from '@/hooks/use-siswa';
import { STATUS_SISWA_LABEL, formatAngka, periodeSekarangWita } from '@/lib/format';
import { HttpError } from '@/lib/http';
import type { SiswaDTO } from '@/types/domain';
import type { SiswaFilterInput } from '@/lib/validators/siswa.schema';

const STATUS_OPTIONS: Array<{ value: NonNullable<SiswaFilterInput['status']> | 'ALL'; label: string }> = [
  { value: 'ALL', label: 'Semua status' },
  ...(['AKTIF', 'PINDAH', 'LULUS', 'DO', 'CUTI'] as const).map((v) => ({
    value: v,
    label: STATUS_SISWA_LABEL[v] ?? v,
  })),
];

const PAGE_SIZE = 20;
/** Tahun ajaran tertua di sistem adalah 2019/2020; beri sedikit kelonggaran. */
const ANGKATAN_TERTUA = 2015;

function angkatanOptions(selected: string): number[] {
  const { year } = periodeSekarangWita();
  const out: number[] = [];
  for (let y = year + 1; y >= ANGKATAN_TERTUA; y--) out.push(y);
  const sel = Number(selected);
  if (selected !== 'ALL' && Number.isFinite(sel) && !out.includes(sel)) out.push(sel);
  return out.sort((a, b) => b - a);
}

export default function SiswaListPage() {
  // useSearchParams butuh Suspense di App Router.
  return (
    <Suspense fallback={null}>
      <SiswaListInner />
    </Suspense>
  );
}

function SiswaListInner() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  // Filter & halaman disimpan di URL supaya bertahan saat kembali dari detail siswa.
  const urlSearch = searchParams.get('q') ?? '';
  const angkatan = searchParams.get('angkatan') ?? 'ALL';
  const status = searchParams.get('status') ?? 'ALL';
  const page = Math.max(1, Number(searchParams.get('page') ?? '1') || 1);

  const [search, setSearch] = useState(urlSearch);
  const [pendingDelete, setPendingDelete] = useState<SiswaDTO | null>(null);

  const setParams = useCallback(
    (next: Record<string, string | null>) => {
      const usp = new URLSearchParams(searchParams.toString());
      for (const [k, v] of Object.entries(next)) {
        if (v === null || v === '' || v === 'ALL') usp.delete(k);
        else usp.set(k, v);
      }
      const qs = usp.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  // Ketikan pencarian → URL setelah jeda 300 ms, sekaligus kembali ke halaman 1.
  useEffect(() => {
    const trimmed = search.trim();
    if (trimmed === urlSearch) return;
    const timer = setTimeout(() => setParams({ q: trimmed || null, page: null }), 300);
    return () => clearTimeout(timer);
  }, [search, urlSearch, setParams]);

  const filter: Partial<SiswaFilterInput> = useMemo(
    () => ({
      search: urlSearch.trim() || undefined,
      angkatan: angkatan !== 'ALL' ? Number(angkatan) : undefined,
      status: status !== 'ALL' ? (status as SiswaFilterInput['status']) : undefined,
      page,
      limit: PAGE_SIZE,
    }),
    [urlSearch, angkatan, status, page],
  );

  const { data, isLoading, isError, error, isFetching, refetch } = useSiswaList(filter);
  const deleteSiswa = useDeleteSiswa();

  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const hasFilter = urlSearch !== '' || angkatan !== 'ALL' || status !== 'ALL';

  // Halaman di URL melewati halaman terakhir (mis. setelah menghapus) → mundur.
  useEffect(() => {
    if (data && page > totalPages) setParams({ page: String(totalPages) });
  }, [data, page, totalPages, setParams]);

  const columns = useMemo<ColumnDef<SiswaDTO>[]>(
    () => [
      {
        accessorKey: 'nis',
        header: 'NIS',
        cell: ({ row }) => (
          <Link
            href={`/siswa/${row.original.id}`}
            className="font-mono text-slate-900 hover:underline"
          >
            {row.original.nis}
          </Link>
        ),
      },
      { accessorKey: 'nama', header: 'Nama' },
      {
        accessorKey: 'angkatan',
        header: 'Angkatan',
        cell: ({ row }) => <span className="font-mono">{row.original.angkatan}</span>,
      },
      {
        id: 'rombel',
        header: 'Rombel',
        accessorFn: (row) => row.enrollmentAktif?.rombel?.kode ?? '',
        cell: ({ row }) =>
          row.original.enrollmentAktif?.rombel?.kode ? (
            <span className="font-mono text-slate-700">
              {row.original.enrollmentAktif.rombel.kode}
            </span>
          ) : (
            <span className="text-xs text-slate-400">—</span>
          ),
      },
      {
        accessorKey: 'statusSiswa',
        header: 'Status',
        cell: ({ row }) => (
          <Badge variant={row.original.statusSiswa === 'AKTIF' ? 'success' : 'secondary'}>
            {STATUS_SISWA_LABEL[row.original.statusSiswa] ?? row.original.statusSiswa}
          </Badge>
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
              size="sm"
              onClick={(e) => {
                e.stopPropagation();
                router.push(`/siswa/${row.original.id}/edit`);
              }}
              aria-label={`Ubah data ${row.original.nama}`}
              title="Ubah data siswa"
            >
              <Pencil className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={(e) => {
                e.stopPropagation();
                setPendingDelete(row.original);
              }}
              aria-label={`Hapus ${row.original.nama}`}
              title="Hapus siswa"
            >
              <Trash2 className="h-4 w-4 text-destructive" aria-hidden="true" />
            </Button>
          </div>
        ),
      },
    ],
    [router],
  );

  async function handleDelete() {
    if (!pendingDelete) return;
    try {
      await deleteSiswa.mutateAsync(pendingDelete.id);
      toast.success('Siswa dihapus.');
      setPendingDelete(null);
    } catch (err) {
      const msg = err instanceof HttpError ? err.message : 'Gagal menghapus siswa.';
      toast.error(msg);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Data Siswa"
        description="Cari dan kelola data siswa. Untuk memindahkan kelas, buka detail siswa lalu pilih Pindah Rombel."
        actions={
          <div className="flex gap-2">
            <Button asChild variant="outline">
              <Link href="/siswa/paste-import">
                <ClipboardPaste className="mr-2 h-4 w-4" aria-hidden="true" />
                Tempel dari Excel
              </Link>
            </Button>
            <Button asChild>
              <Link href="/siswa/new">
                <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
                Tambah Siswa
              </Link>
            </Button>
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[240px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari NIS atau nama..."
            aria-label="Cari siswa berdasarkan NIS atau nama"
            className="pl-9"
          />
        </div>
        <Select value={angkatan} onValueChange={(v) => setParams({ angkatan: v, page: null })}>
          <SelectTrigger className="w-[170px]" aria-label="Saring angkatan">
            <SelectValue placeholder="Angkatan" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">Semua angkatan</SelectItem>
            {angkatanOptions(angkatan).map((y) => (
              <SelectItem key={y} value={String(y)}>
                Angkatan {y}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={status} onValueChange={(v) => setParams({ status: v, page: null })}>
          <SelectTrigger className="w-[160px]" aria-label="Saring status siswa">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            {STATUS_OPTIONS.map((opt) => (
              <SelectItem key={opt.value} value={opt.value}>
                {opt.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {hasFilter ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setSearch('');
              setParams({ q: null, angkatan: null, status: null, page: null });
            }}
          >
            Hapus saringan
          </Button>
        ) : null}
      </div>

      {isError ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-4 rounded-md border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            {error instanceof Error ? error.message : 'Gagal memuat data siswa.'} Data di bawah ini
            mungkin tidak lengkap.
          </div>
          <Button variant="outline" size="sm" onClick={() => void refetch()}>
            <RefreshCw className="mr-2 h-3.5 w-3.5" aria-hidden="true" />
            Coba lagi
          </Button>
        </div>
      ) : null}

      {!isError || data ? (
        <>
          <DataTable
            columns={columns}
            data={data?.items ?? []}
            isLoading={isLoading}
            serverPaginated
            onRowClick={(row) => router.push(`/siswa/${row.id}`)}
            emptyState={
              <div className="flex flex-col items-center justify-center gap-2 py-6 text-sm text-slate-500">
                <Users className="h-8 w-8 text-slate-300" aria-hidden="true" />
                {hasFilter
                  ? 'Tidak ada siswa yang cocok dengan pencarian/saringan ini.'
                  : 'Belum ada data siswa.'}
              </div>
            }
          />

          <div className="flex flex-col gap-2 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
            <span aria-live="polite">
              {isLoading
                ? 'Memuat…'
                : total === 0
                  ? 'Tidak ada siswa'
                  : `Menampilkan ${formatAngka((page - 1) * PAGE_SIZE + 1)}–${formatAngka(
                      Math.min(page * PAGE_SIZE, total),
                    )} dari ${formatAngka(total)} siswa`}
              {isFetching && !isLoading ? ' · memperbarui…' : ''}
            </span>
            <div className="flex items-center gap-2">
              <span className="tabular-nums">
                Halaman {page} dari {totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                className="h-9 w-9 p-0"
                onClick={() => setParams({ page: page - 1 <= 1 ? null : String(page - 1) })}
                disabled={page <= 1 || isLoading}
                aria-label="Halaman sebelumnya"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-9 w-9 p-0"
                onClick={() => setParams({ page: String(page + 1) })}
                disabled={page >= totalPages || isLoading}
                aria-label="Halaman berikutnya"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </div>
        </>
      ) : null}

      <ConfirmDialog
        open={!!pendingDelete}
        onOpenChange={(open) => !open && setPendingDelete(null)}
        title="Hapus siswa?"
        description={
          pendingDelete
            ? `Siswa "${pendingDelete.nama}" (NIS ${pendingDelete.nis}) akan dihapus permanen beserta data kelas dan keringanannya. Siswa yang sudah punya pembayaran, pelunasan, kwitansi, atau refund tidak bisa dihapus — ubah statusnya saja.`
            : null
        }
        confirmLabel="Hapus"
        variant="destructive"
        isLoading={deleteSiswa.isPending}
        onConfirm={handleDelete}
      />
    </div>
  );
}
