'use client';

import { type ColumnDef } from '@tanstack/react-table';
import {
  AlertCircle,
  Award,
  ChevronLeft,
  ChevronRight,
  Filter,
  ListX,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Users2,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';

import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { FormFieldWrapper } from '@/components/forms/form-field-wrapper';
import { KeringananBulkForm } from '@/components/forms/keringanan-bulk-form';
import { KeringananForm } from '@/components/forms/keringanan-form';
import { JENIS_OPTIONS, PeriodeList } from '@/components/forms/keringanan-shared';
import { PageHeader } from '@/components/layouts/page-header';
import { DataTable } from '@/components/tables/data-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useDebounce } from '@/hooks/use-debounce';
import {
  useKeringananBulkAssign,
  useKeringananBulkDelete,
  useKeringananDelete,
  useKeringananList,
  useKeringananUpdate,
  type KeringananBulkAssignResult,
  type KeringananBulkDeleteResult,
  type KeringananDto,
} from '@/hooks/use-keringanan';
import { useSiswaDetail } from '@/hooks/use-siswa';
import { NAMA_BULAN, formatAngka, formatPeriode, labelJenisKeringanan } from '@/lib/format';
import type {
  JenisKeringanan,
  KeringananBulkAssignInput,
  KeringananBulkDeleteInput,
  KeringananFilterInput,
} from '@/lib/validators/keringanan.schema';

const PAGE_SIZE = 20;

/** Warna badge hanya pemanis — jenis selalu ditulis sebagai teks. */
const JENIS_TONE: Record<string, 'default' | 'secondary' | 'success' | 'warning' | 'outline'> = {
  JUARA: 'success',
  OSN: 'default',
  JUARA_UMUM: 'default',
  BEASISWA: 'secondary',
  KELUARGA_TIDAK_MAMPU: 'warning',
  PINDAHAN: 'secondary',
  IJAZAH: 'secondary',
  LAINNYA: 'outline',
};

/** Teks filter tahun/angkatan → angka hanya bila sudah 4 digit yang wajar. */
function tahunValid(text: string): number | undefined {
  if (!/^\d{4}$/.test(text)) return undefined;
  const n = Number(text);
  return n >= 2000 && n <= 2100 ? n : undefined;
}

interface FilterText {
  search: string;
  angkatan: string;
  year: string;
}

type BulkDeleteRequest = {
  input: Partial<KeringananBulkDeleteInput>;
  preview: KeringananBulkDeleteResult;
  judul: string;
};

export default function KeringananPage() {
  // useSearchParams butuh Suspense di App Router.
  return (
    <Suspense fallback={null}>
      <KeringananInner />
    </Suspense>
  );
}

function KeringananInner() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  // Dibuka dari detail siswa: /keringanan?siswaId=…
  const siswaId = searchParams.get('siswaId') ?? '';
  const siswaQuery = useSiswaDetail(siswaId || null);

  const [text, setText] = useState<FilterText>({ search: '', angkatan: '', year: '' });
  const debounced = useDebounce(text, 350);
  const [jenis, setJenis] = useState<JenisKeringanan | undefined>(undefined);
  const [month, setMonth] = useState<number | undefined>(undefined);
  const [page, setPage] = useState(1);

  const [singleOpen, setSingleOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [toDelete, setToDelete] = useState<KeringananDto | null>(null);
  const [toEdit, setToEdit] = useState<KeringananDto | null>(null);
  const [bulkDelete, setBulkDelete] = useState<BulkDeleteRequest | null>(null);
  const [assignResult, setAssignResult] = useState<KeringananBulkAssignResult | null>(null);
  /** Dinaikkan setelah hapus massal supaya centang di tabel dikosongkan. */
  const [selectionEpoch, setSelectionEpoch] = useState(0);

  const filter = useMemo<Partial<KeringananFilterInput>>(
    () => ({
      limit: PAGE_SIZE,
      page,
      siswaId: siswaId || undefined,
      search: siswaId ? undefined : debounced.search.trim() || undefined,
      angkatan: tahunValid(debounced.angkatan.trim()),
      year: tahunValid(debounced.year.trim()),
      jenis,
      month,
    }),
    [page, siswaId, debounced, jenis, month],
  );

  // Filter berubah → kembali ke halaman 1.
  const filterKey = JSON.stringify({ ...filter, page: undefined });
  useEffect(() => {
    setPage(1);
  }, [filterKey]);

  const { data, isLoading, isError, error, isFetching, refetch } = useKeringananList(filter);

  const total = data?.meta?.total ?? 0;
  const totalPages = data?.meta?.totalPages ?? 1;
  const hasFilter =
    text.search !== '' ||
    text.angkatan !== '' ||
    text.year !== '' ||
    jenis !== undefined ||
    month !== undefined;

  const bulkMutation = useKeringananBulkAssign({
    onError: (err) => toast.error(err.message),
  });
  const deleteMutation = useKeringananDelete({
    onError: (err) => toast.error(err.message),
    onSuccess: () => {
      toast.success('Keringanan dihapus.');
      setToDelete(null);
    },
  });
  const bulkDeleteMutation = useKeringananBulkDelete();

  function clearSiswaFilter() {
    router.replace(pathname, { scroll: false });
  }

  async function runAssign(payload: KeringananBulkAssignInput, close: () => void) {
    const result = await bulkMutation.mutateAsync(payload);
    if (result.skipped > 0) {
      // Ada yang dilewati → tampilkan rinciannya, jangan hanya toast yang hilang.
      setAssignResult(result);
    } else {
      toast.success(`${result.created} entri keringanan disimpan.`);
    }
    close();
  }

  async function requestBulkDelete(input: Partial<KeringananBulkDeleteInput>, judul: string) {
    try {
      const preview = await bulkDeleteMutation.mutateAsync({ ...input, dryRun: true });
      if (preview.count === 0) {
        toast.info('Tidak ada entri yang cocok untuk dihapus.');
        return;
      }
      setBulkDelete({ input, preview, judul });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal menghitung entri yang akan dihapus.');
    }
  }

  async function confirmBulkDelete() {
    if (!bulkDelete) return;
    try {
      const res = await bulkDeleteMutation.mutateAsync({ ...bulkDelete.input, dryRun: false });
      toast.success(`${res.count} entri keringanan dihapus.`);
      setBulkDelete(null);
      setSelectionEpoch((n) => n + 1);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal menghapus keringanan.');
    }
  }

  const columns = useMemo<ColumnDef<KeringananDto>[]>(
    () => [
      {
        id: 'select',
        enableSorting: false,
        header: ({ table }) => (
          <Checkbox
            checked={
              table.getIsAllRowsSelected()
                ? true
                : table.getIsSomeRowsSelected()
                  ? 'indeterminate'
                  : false
            }
            onCheckedChange={(v) => table.toggleAllRowsSelected(v === true)}
            aria-label="Pilih semua baris di halaman ini"
          />
        ),
        cell: ({ row }) => (
          <Checkbox
            checked={row.getIsSelected()}
            onCheckedChange={(v) => row.toggleSelected(v === true)}
            aria-label={`Pilih keringanan ${row.original.siswa?.nama ?? ''} ${formatPeriode(
              row.original.periodYear,
              row.original.periodMonth,
            )}`}
          />
        ),
      },
      {
        id: 'nis',
        header: 'NIS',
        accessorFn: (row) => row.siswa?.nis ?? '',
        cell: ({ row }) =>
          row.original.siswa ? (
            <Link
              href={`/siswa/${row.original.siswa.id}`}
              className="font-mono text-xs text-slate-700 hover:underline"
            >
              {row.original.siswa.nis}
            </Link>
          ) : (
            <span className="text-xs text-slate-400">—</span>
          ),
      },
      {
        id: 'nama',
        header: 'Nama',
        accessorFn: (row) => row.siswa?.nama ?? '',
        cell: ({ row }) => (
          <div className="flex flex-col">
            <span className="font-medium text-slate-900">{row.original.siswa?.nama ?? '—'}</span>
            {row.original.siswa?.angkatan ? (
              <span className="text-xs text-slate-500">Angkatan {row.original.siswa.angkatan}</span>
            ) : null}
          </div>
        ),
      },
      {
        id: 'periode',
        header: 'Periode',
        accessorFn: (row) => row.periodYear * 100 + row.periodMonth,
        cell: ({ row }) => formatPeriode(row.original.periodYear, row.original.periodMonth),
      },
      {
        header: 'Jenis',
        accessorKey: 'jenis',
        cell: ({ row }) => (
          <Badge variant={JENIS_TONE[row.original.jenis] ?? 'outline'}>
            {labelJenisKeringanan(row.original.jenis)}
          </Badge>
        ),
      },
      {
        header: 'Potongan',
        accessorKey: 'persentase',
        cell: ({ row }) => (
          <span className="font-mono text-sm tabular-nums">{row.original.persentase}%</span>
        ),
      },
      {
        header: 'Alasan',
        accessorKey: 'alasan',
        cell: ({ row }) => (
          <span
            className="line-clamp-1 max-w-xs text-xs text-slate-600"
            title={row.original.alasan ?? undefined}
          >
            {row.original.alasan ?? '—'}
          </span>
        ),
      },
      {
        id: 'actions',
        enableSorting: false,
        header: () => <span className="sr-only">Aksi</span>,
        cell: ({ row }) => {
          const k = row.original;
          const siapa = `${k.siswa?.nama ?? 'siswa'} ${formatPeriode(k.periodYear, k.periodMonth)}`;
          return (
            <div className="flex items-center justify-end gap-1">
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-slate-500 hover:text-slate-900"
                onClick={() => setToEdit(k)}
                aria-label={`Ubah keringanan ${siapa}`}
                title="Ubah jenis, potongan, atau alasan"
              >
                <Pencil className="h-4 w-4" aria-hidden="true" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-slate-500 hover:text-destructive"
                onClick={() => setToDelete(k)}
                aria-label={`Hapus keringanan ${siapa}`}
                title="Hapus entri bulan ini"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-slate-500 hover:text-destructive"
                onClick={() =>
                  void requestBulkDelete(
                    { match: { siswaId: k.siswaId, jenis: k.jenis as JenisKeringanan, alasan: k.alasan } },
                    `Hapus semua bulan ${k.siswa?.nama ?? 'siswa ini'} dengan jenis & alasan ini?`,
                  )
                }
                aria-label={`Hapus semua bulan ${k.siswa?.nama ?? 'siswa ini'} dengan jenis dan alasan yang sama`}
                title="Hapus semua bulan siswa ini dengan jenis & alasan yang sama"
              >
                <ListX className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          );
        },
      },
    ],
    // requestBulkDelete hanya memakai mutation yang stabil.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const namaSiswaFilter = siswaQuery.data
    ? `${siswaQuery.data.nama} (NIS ${siswaQuery.data.nis})`
    : 'siswa terpilih';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Keringanan Sumbangan Komite"
        description="Pencatatan bebas biaya / potongan Sumbangan Komite per bulan (juara, OSN, beasiswa, anak guru, dll). Tidak menambah penerimaan."
        actions={
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={() => setBulkOpen(true)}>
              <Users2 className="mr-1 h-4 w-4" aria-hidden="true" />
              Banyak Siswa Sekaligus
            </Button>
            <Button onClick={() => setSingleOpen(true)}>
              <Plus className="mr-1 h-4 w-4" aria-hidden="true" />
              Tambah Keringanan
            </Button>
          </div>
        }
      />

      {siswaId ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
          <span>
            Menampilkan keringanan untuk{' '}
            <span className="font-semibold text-slate-900">{namaSiswaFilter}</span> saja.
          </span>
          <div className="flex items-center gap-2">
            <Button asChild variant="outline" size="sm">
              <Link href={`/siswa/${siswaId}`}>Kembali ke detail siswa</Link>
            </Button>
            <Button variant="ghost" size="sm" onClick={clearSiswaFilter}>
              <X className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
              Tampilkan semua siswa
            </Button>
          </div>
        </div>
      ) : null}

      {assignResult ? (
        <div
          className="space-y-2 rounded-md border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-slate-800"
          role="status"
        >
          <div className="flex items-start justify-between gap-3">
            <p>
              <span className="font-semibold">{assignResult.created} entri disimpan</span>,{' '}
              <span className="font-semibold">{assignResult.skipped} bulan dilewati</span> karena
              sudah punya keringanan (tidak ditimpa).
            </p>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 shrink-0"
              onClick={() => setAssignResult(null)}
            >
              Tutup
            </Button>
          </div>
          {assignResult.skippedDetail && assignResult.skippedDetail.length > 0 ? (
            <div className="text-xs text-slate-700">
              Bulan yang dilewati:
              <PeriodeList rows={assignResult.skippedDetail} max={20} />
            </div>
          ) : null}
        </div>
      ) : null}

      <FilterBar
        text={text}
        onText={(next) => setText((prev) => ({ ...prev, ...next }))}
        jenis={jenis}
        onJenis={setJenis}
        month={month}
        onMonth={setMonth}
        hideSearch={!!siswaId}
        hasFilter={hasFilter}
        onReset={() => {
          setText({ search: '', angkatan: '', year: '' });
          setJenis(undefined);
          setMonth(undefined);
        }}
      />

      {isError ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-4 rounded-md border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            {error instanceof Error ? error.message : 'Gagal memuat data keringanan.'}
          </div>
          <Button variant="outline" size="sm" onClick={() => void refetch()}>
            <RefreshCw className="mr-2 h-3.5 w-3.5" aria-hidden="true" />
            Coba lagi
          </Button>
        </div>
      ) : (
        <>
          <DataTable
            // Centang direset saat halaman/filter berganti atau setelah hapus massal.
            key={`${filterKey}:${page}:${selectionEpoch}`}
            columns={columns}
            data={data?.data ?? []}
            isLoading={isLoading}
            serverPaginated
            enableRowSelection
            toolbar={(table) => {
              const selected = table.getSelectedRowModel().rows.map((r) => r.original);
              if (selected.length === 0) return null;
              return (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
                  <span>
                    <span className="font-semibold">{selected.length}</span> entri dipilih
                  </span>
                  <div className="flex items-center gap-2">
                    <Button variant="ghost" size="sm" onClick={() => table.resetRowSelection()}>
                      Batal pilih
                    </Button>
                    <Button
                      variant="destructive"
                      size="sm"
                      disabled={bulkDeleteMutation.isPending}
                      onClick={() =>
                        void requestBulkDelete(
                          { ids: selected.map((k) => k.id) },
                          `Hapus ${selected.length} keringanan yang dipilih?`,
                        )
                      }
                    >
                      <Trash2 className="mr-1 h-4 w-4" aria-hidden="true" />
                      Hapus yang dipilih
                    </Button>
                  </div>
                </div>
              );
            }}
            emptyState={
              <div className="flex flex-col items-center gap-2 py-8 text-sm text-slate-500">
                <Award className="h-8 w-8 text-slate-300" aria-hidden="true" />
                {hasFilter || siswaId
                  ? 'Tidak ada keringanan yang cocok dengan pencarian/saringan ini.'
                  : 'Belum ada keringanan tercatat.'}
              </div>
            }
          />

          <div className="flex flex-col gap-2 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
            <span aria-live="polite">
              {isLoading
                ? 'Memuat…'
                : total === 0
                  ? 'Tidak ada entri'
                  : `Menampilkan ${formatAngka((page - 1) * PAGE_SIZE + 1)}–${formatAngka(
                      Math.min(page * PAGE_SIZE, total),
                    )} dari ${formatAngka(total)} entri (satu entri = satu bulan)`}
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
                disabled={page <= 1 || isLoading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                aria-label="Halaman sebelumnya"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-9 w-9 p-0"
                disabled={page >= totalPages || isLoading}
                onClick={() => setPage((p) => p + 1)}
                aria-label="Halaman berikutnya"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </div>
        </>
      )}

      <Dialog open={singleOpen} onOpenChange={setSingleOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Tambah Keringanan</DialogTitle>
            <DialogDescription>
              Catat keringanan untuk satu siswa pada satu rentang bulan (boleh sampai tamat).
            </DialogDescription>
          </DialogHeader>
          <KeringananForm
            // Form dibuat ulang tiap dibuka supaya isian lama tidak terbawa.
            key={`single-${singleOpen}-${siswaId}`}
            initialSiswaId={siswaId || undefined}
            onSubmit={(payload) => runAssign(payload, () => setSingleOpen(false))}
            onCancel={() => setSingleOpen(false)}
            isSubmitting={bulkMutation.isPending}
          />
        </DialogContent>
      </Dialog>

      <Dialog open={bulkOpen} onOpenChange={setBulkOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Keringanan untuk Banyak Siswa</DialogTitle>
            <DialogDescription>
              Terapkan jenis &amp; potongan yang sama ke beberapa siswa dan beberapa bulan sekaligus.
            </DialogDescription>
          </DialogHeader>
          <KeringananBulkForm
            key={`bulk-${bulkOpen}`}
            onSubmit={(payload) => runAssign(payload, () => setBulkOpen(false))}
            onCancel={() => setBulkOpen(false)}
            isSubmitting={bulkMutation.isPending}
          />
        </DialogContent>
      </Dialog>

      <EditKeringananDialog target={toEdit} onClose={() => setToEdit(null)} />

      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(open) => {
          if (!open) setToDelete(null);
        }}
        title="Hapus keringanan?"
        description={
          toDelete ? (
            <span>
              Keringanan {labelJenisKeringanan(toDelete.jenis)} ({toDelete.persentase}%) untuk{' '}
              <span className="font-semibold">{toDelete.siswa?.nama ?? '—'}</span> periode{' '}
              <span className="font-semibold">
                {formatPeriode(toDelete.periodYear, toDelete.periodMonth)}
              </span>{' '}
              akan dihapus permanen. Bulan itu kembali dihitung sebagai tagihan.
            </span>
          ) : null
        }
        confirmLabel="Hapus"
        variant="destructive"
        isLoading={deleteMutation.isPending}
        onConfirm={async () => {
          if (toDelete) await deleteMutation.mutateAsync(toDelete.id);
        }}
      />

      <ConfirmDialog
        open={bulkDelete !== null}
        onOpenChange={(open) => {
          if (!open && !bulkDeleteMutation.isPending) setBulkDelete(null);
        }}
        title={bulkDelete?.judul ?? 'Hapus keringanan?'}
        description={
          bulkDelete ? (
            <span className="block space-y-2">
              <span className="block">
                <span className="font-semibold">{bulkDelete.preview.count} entri</span> (bulan) akan
                dihapus permanen
                {bulkDelete.preview.periodStart && bulkDelete.preview.periodEnd
                  ? `, periode ${formatPeriode(
                      bulkDelete.preview.periodStart.year,
                      bulkDelete.preview.periodStart.month,
                    )} s.d. ${formatPeriode(
                      bulkDelete.preview.periodEnd.year,
                      bulkDelete.preview.periodEnd.month,
                    )}`
                  : ''}
                :
              </span>
              <span className="block text-xs">
                {bulkDelete.preview.siswa.slice(0, 6).map((s) => (
                  <span key={s.id} className="block">
                    <span className="font-mono">{s.nis}</span> {s.nama} — {s.count} bulan
                  </span>
                ))}
                {bulkDelete.preview.siswa.length > 6 ? (
                  <span className="block">
                    … dan {bulkDelete.preview.siswa.length - 6} siswa lainnya.
                  </span>
                ) : null}
              </span>
              <span className="block">
                Bulan-bulan itu kembali dihitung sebagai tagihan. Penghapusan dicatat di Audit Log.
              </span>
            </span>
          ) : null
        }
        confirmLabel={bulkDelete ? `Hapus ${bulkDelete.preview.count} entri` : 'Hapus'}
        variant="destructive"
        isLoading={bulkDeleteMutation.isPending}
        onConfirm={confirmBulkDelete}
      />
    </div>
  );
}

function EditKeringananDialog({
  target,
  onClose,
}: {
  target: KeringananDto | null;
  onClose: () => void;
}) {
  const [jenis, setJenis] = useState<JenisKeringanan>('LAINNYA');
  const [persentase, setPersentase] = useState('100');
  const [alasan, setAlasan] = useState('');
  const [applyAll, setApplyAll] = useState(false);
  const [saving, setSaving] = useState(false);
  const [persenError, setPersenError] = useState<string | undefined>(undefined);

  const targetId = target?.id;
  useEffect(() => {
    if (!target) return;
    setJenis(target.jenis as JenisKeringanan);
    setPersentase(String(target.persentase));
    setAlasan(target.alasan ?? '');
    setApplyAll(false);
    setPersenError(undefined);
    // Hanya saat entri yang diubah berganti.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetId]);

  // Bulan lain milik siswa yang sama dengan jenis & alasan sama (mis. 36 bulan anak guru).
  const siblingsQuery = useKeringananList(
    target ? { siswaId: target.siswaId, limit: 100, page: 1 } : {},
    { enabled: !!target },
  );
  const siblings = useMemo(
    () =>
      target
        ? (siblingsQuery.data?.data ?? []).filter(
            (k) =>
              k.siswaId === target.siswaId &&
              k.id !== target.id &&
              k.jenis === target.jenis &&
              (k.alasan ?? '') === (target.alasan ?? ''),
          )
        : [],
    [siblingsQuery.data, target],
  );

  const update = useKeringananUpdate();

  if (!target) return null;

  async function handleSave() {
    if (!target) return;
    const persen = Number(persentase);
    if (persentase.trim() === '' || !Number.isInteger(persen) || persen < 1 || persen > 100) {
      setPersenError('Isi angka bulat 1–100.');
      return;
    }
    setPersenError(undefined);
    const body = { jenis, persentase: persen, alasan: alasan.trim() };
    const ids = [target.id, ...(applyAll ? siblings.map((k) => k.id) : [])];
    setSaving(true);
    let ok = 0;
    try {
      for (const id of ids) {
        await update.mutateAsync({ id, data: body });
        ok += 1;
      }
      toast.success(ok > 1 ? `${ok} entri keringanan diperbarui.` : 'Keringanan diperbarui.');
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal memperbarui keringanan.';
      toast.error(ok > 0 ? `${ok} dari ${ids.length} entri diperbarui, lalu gagal: ${msg}` : msg);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Ubah Keringanan</DialogTitle>
          <DialogDescription>
            <span className="font-semibold text-slate-900">{target.siswa?.nama ?? 'Siswa'}</span> —{' '}
            {formatPeriode(target.periodYear, target.periodMonth)}. Siswa dan bulan tidak bisa
            diubah; hapus lalu buat baru bila salah bulan.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <FormFieldWrapper label="Jenis keringanan" htmlFor="edit-keringanan-jenis" required>
              <Select value={jenis} onValueChange={(v) => setJenis(v as JenisKeringanan)} disabled={saving}>
                <SelectTrigger id="edit-keringanan-jenis">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {JENIS_OPTIONS.map((j) => (
                    <SelectItem key={j.value} value={j.value}>
                      {j.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormFieldWrapper>
            <FormFieldWrapper label="Potongan (%)" required error={persenError} hint="100 = bebas penuh.">
              <Input
                type="number"
                inputMode="numeric"
                min={1}
                max={100}
                step={1}
                value={persentase}
                onChange={(e) => setPersentase(e.target.value)}
                disabled={saving}
              />
            </FormFieldWrapper>
          </div>
          <FormFieldWrapper label="Alasan / catatan">
            <Textarea
              value={alasan}
              onChange={(e) => setAlasan(e.target.value)}
              rows={2}
              maxLength={500}
              disabled={saving}
            />
          </FormFieldWrapper>

          {siblings.length > 0 ? (
            <label className="flex cursor-pointer items-start gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
              <Checkbox
                checked={applyAll}
                onCheckedChange={(v) => setApplyAll(v === true)}
                disabled={saving}
                className="mt-0.5"
              />
              <span>
                Terapkan juga ke <span className="font-semibold">{siblings.length} bulan lain</span>{' '}
                siswa ini yang jenis &amp; alasannya sama.
              </span>
            </label>
          ) : null}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Batal
          </Button>
          <Button onClick={() => void handleSave()} disabled={saving}>
            {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : null}
            {applyAll && siblings.length > 0
              ? `Simpan ke ${siblings.length + 1} bulan`
              : 'Simpan perubahan'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function FilterBar({
  text,
  onText,
  jenis,
  onJenis,
  month,
  onMonth,
  hideSearch,
  hasFilter,
  onReset,
}: {
  text: FilterText;
  onText: (next: Partial<FilterText>) => void;
  jenis: JenisKeringanan | undefined;
  onJenis: (v: JenisKeringanan | undefined) => void;
  month: number | undefined;
  onMonth: (v: number | undefined) => void;
  hideSearch: boolean;
  hasFilter: boolean;
  onReset: () => void;
}) {
  const angkatanInvalid = text.angkatan !== '' && tahunValid(text.angkatan.trim()) === undefined;
  const yearInvalid = text.year !== '' && tahunValid(text.year.trim()) === undefined;

  return (
    <div className="flex flex-wrap items-end gap-3 rounded-md border border-slate-200 bg-white p-3">
      <div className="flex items-center gap-2 pb-2 text-xs font-medium text-slate-600">
        <Filter className="h-4 w-4" aria-hidden="true" />
        Saring
      </div>
      {hideSearch ? null : (
        <div className="flex min-w-[220px] flex-1 flex-col gap-1">
          <label className="text-xs text-slate-500" htmlFor="filter-search">
            Siswa
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <Input
              id="filter-search"
              placeholder="Cari NIS atau nama…"
              className="h-8 pl-8 text-xs"
              value={text.search}
              onChange={(e) => onText({ search: e.target.value })}
            />
          </div>
        </div>
      )}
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
          value={text.angkatan}
          aria-invalid={angkatanInvalid || undefined}
          onChange={(e) => onText({ angkatan: e.target.value.replace(/\D/g, '') })}
        />
      </div>
      <div className="flex flex-col gap-1">
        <label className="text-xs text-slate-500" htmlFor="filter-jenis">
          Jenis
        </label>
        <Select
          value={jenis ?? 'all'}
          onValueChange={(v) => onJenis(v === 'all' ? undefined : (v as JenisKeringanan))}
        >
          <SelectTrigger id="filter-jenis" className="h-8 w-44 text-xs">
            <SelectValue placeholder="Semua jenis" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Semua jenis</SelectItem>
            {JENIS_OPTIONS.map((j) => (
              <SelectItem key={j.value} value={j.value}>
                {j.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex flex-col gap-1">
        <label className="text-xs text-slate-500" htmlFor="filter-year">
          Tahun periode
        </label>
        <Input
          id="filter-year"
          inputMode="numeric"
          maxLength={4}
          placeholder="mis. 2026"
          className="h-8 w-28 text-xs"
          value={text.year}
          aria-invalid={yearInvalid || undefined}
          onChange={(e) => onText({ year: e.target.value.replace(/\D/g, '') })}
        />
      </div>
      <div className="flex flex-col gap-1">
        <label className="text-xs text-slate-500" htmlFor="filter-month">
          Bulan periode
        </label>
        <Select
          value={month ? String(month) : 'all'}
          onValueChange={(v) => onMonth(v === 'all' ? undefined : Number(v))}
        >
          <SelectTrigger id="filter-month" className="h-8 w-36 text-xs">
            <SelectValue placeholder="Semua bulan" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Semua bulan</SelectItem>
            {NAMA_BULAN.map((label, idx) => (
              <SelectItem key={label} value={String(idx + 1)}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {hasFilter ? (
        <Button variant="ghost" size="sm" className="h-8 text-xs" onClick={onReset}>
          Hapus saringan
        </Button>
      ) : null}
      {angkatanInvalid || yearInvalid ? (
        <p className="w-full text-xs text-slate-500">
          Angkatan dan tahun diterapkan setelah diisi 4 angka (2000–2100).
        </p>
      ) : null}
    </div>
  );
}
