'use client';

import { CheckCircle2, Pencil, Plus, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import type { ColumnDef } from '@tanstack/react-table';

import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { DataTable } from '@/components/tables/data-table';
import { TahunAjaranForm } from '@/components/forms/tahun-ajaran-form';
import { PageHeader } from '@/components/layouts/page-header';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  useActivateTahunAjaran,
  useCreateTahunAjaran,
  useDeleteTahunAjaran,
  useTahunAjaranList,
  useUpdateTahunAjaran,
} from '@/hooks/use-tahun-ajaran';
import { ErrorState, errorMessage } from '@/components/feedback/error-state';
import { Badge } from '@/components/ui/badge';
import { formatRupiah, formatTanggalNaifPanjang } from '@/lib/format';
import { HttpError } from '@/lib/http';
import type { TahunAjaranDTO } from '@/types/domain';
import type { TahunAjaranCreateInput } from '@/lib/validators/tahun-ajaran.schema';

const AKIBAT_AKTIVASI =
  'Ringkasan, laporan tunggakan, kolektibilitas, dan daftar rombel akan berpindah ke tahun ajaran ini. Tahun ajaran yang sekarang aktif menjadi tidak aktif. Data pembayaran tidak berubah.';

export default function TahunAjaranPage() {
  const { data, isLoading, isError, error, refetch, isFetching } = useTahunAjaranList();
  const createTA = useCreateTahunAjaran();
  const updateTA = useUpdateTahunAjaran();
  const deleteTA = useDeleteTahunAjaran();
  const activateTA = useActivateTahunAjaran();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<TahunAjaranDTO | null>(null);
  const [pendingDelete, setPendingDelete] = useState<TahunAjaranDTO | null>(null);
  const [pendingActivate, setPendingActivate] = useState<TahunAjaranDTO | null>(null);
  /** Tahun ajaran baru yang dicentang "jadikan aktif" — menunggu konfirmasi. */
  const [pendingCreateActive, setPendingCreateActive] = useState<TahunAjaranCreateInput | null>(null);
  const activeKode = data?.find((t) => t.isActive)?.kode ?? null;

  const columns = useMemo<ColumnDef<TahunAjaranDTO>[]>(
    () => [
      {
        accessorKey: 'kode',
        header: 'Kode',
        cell: ({ row }) => (
          <div className="flex items-center gap-2">
            <span className="font-mono font-medium">{row.original.kode}</span>
            {row.original.isActive ? (
              <Badge variant="success" className="gap-1">
                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                Aktif
              </Badge>
            ) : null}
          </div>
        ),
      },
      {
        id: 'periode',
        header: 'Periode',
        cell: ({ row }) => (
          <span className="text-xs text-slate-600">
            {formatTanggalNaifPanjang(row.original.tanggalMulai)} –{' '}
            {formatTanggalNaifPanjang(row.original.tanggalAkhir)}
          </span>
        ),
      },
      {
        accessorKey: 'nominalSppDefault',
        header: () => <span className="block text-right">Nominal per Bulan</span>,
        cell: ({ row }) => (
          <span className="block text-right font-mono tabular-nums">
            {formatRupiah(row.original.nominalSppDefault)}
          </span>
        ),
      },
      {
        id: 'actions',
        header: () => <span className="sr-only">Aksi</span>,
        cell: ({ row }) => (
          <div className="flex items-center justify-end gap-1">
            {!row.original.isActive ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPendingActivate(row.original)}
              >
                Aktifkan
              </Button>
            ) : null}
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setEditTarget(row.original);
                setDialogOpen(true);
              }}
              aria-label={`Ubah tahun ajaran ${row.original.kode}`}
              title="Ubah"
            >
              <Pencil className="h-4 w-4" aria-hidden="true" />
            </Button>
            <span
              title={
                row.original.isActive
                  ? 'Tahun ajaran aktif tidak bisa dihapus. Aktifkan tahun ajaran lain dulu.'
                  : 'Hapus'
              }
            >
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setPendingDelete(row.original)}
                aria-label={
                  row.original.isActive
                    ? `Hapus tahun ajaran ${row.original.kode} (tidak bisa: sedang aktif)`
                    : `Hapus tahun ajaran ${row.original.kode}`
                }
                disabled={row.original.isActive}
              >
                <Trash2 className="h-4 w-4 text-destructive" aria-hidden="true" />
              </Button>
            </span>
          </div>
        ),
      },
    ],
    [],
  );

  async function save(values: TahunAjaranCreateInput) {
    try {
      if (editTarget) {
        // Status aktif tidak diubah lewat form edit — pakai tombol "Aktifkan".
        const { isActive: _ignored, ...input } = values;
        void _ignored;
        await updateTA.mutateAsync({ id: editTarget.id, input });
        toast.success('Tahun ajaran diperbarui.');
      } else {
        await createTA.mutateAsync(values);
        toast.success(
          values.isActive
            ? `Tahun ajaran ${values.kode} dibuat dan diaktifkan.`
            : 'Tahun ajaran dibuat.',
        );
      }
      setDialogOpen(false);
      setEditTarget(null);
      setPendingCreateActive(null);
    } catch (err) {
      const msg = err instanceof HttpError ? err.message : 'Gagal menyimpan tahun ajaran.';
      toast.error(msg);
    }
  }

  async function handleSubmit(values: TahunAjaranCreateInput) {
    if (!editTarget && values.isActive) {
      // Mengaktifkan tahun ajaran selalu lewat konfirmasi yang sama.
      setPendingCreateActive(values);
      return;
    }
    await save(values);
  }

  async function handleDelete() {
    if (!pendingDelete) return;
    try {
      await deleteTA.mutateAsync(pendingDelete.id);
      toast.success('Tahun ajaran dihapus.');
      setPendingDelete(null);
    } catch (err) {
      const msg = err instanceof HttpError ? err.message : 'Gagal menghapus.';
      toast.error(msg);
    }
  }

  async function handleActivate() {
    if (!pendingActivate) return;
    try {
      await activateTA.mutateAsync(pendingActivate.id);
      toast.success(`Tahun ajaran ${pendingActivate.kode} diaktifkan.`);
      setPendingActivate(null);
    } catch (err) {
      const msg = err instanceof HttpError ? err.message : 'Gagal mengaktifkan tahun ajaran.';
      toast.error(msg);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tahun Ajaran"
        description="Kelola periode akademik dan nominal Sumbangan Komite per bulan."
        actions={
          <Button
            onClick={() => {
              setEditTarget(null);
              setDialogOpen(true);
            }}
          >
            <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
            Tambah Tahun Ajaran
          </Button>
        }
      />

      {isError ? (
        <ErrorState
          title="Daftar tahun ajaran gagal dimuat"
          message={errorMessage(error)}
          onRetry={() => void refetch()}
          isRetrying={isFetching}
        />
      ) : (
        <DataTable columns={columns} data={data ?? []} isLoading={isLoading} />
      )}

      <Dialog
        open={dialogOpen}
        onOpenChange={(open) => {
          setDialogOpen(open);
          if (!open) setEditTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {editTarget ? 'Ubah Tahun Ajaran' : 'Tambah Tahun Ajaran'}
            </DialogTitle>
            <DialogDescription>
              {editTarget
                ? `Perbarui tahun ajaran ${editTarget.kode}. Status aktif diubah lewat tombol "Aktifkan" di daftar.`
                : 'Buat periode akademik baru.'}
            </DialogDescription>
          </DialogHeader>
          <TahunAjaranForm
            defaultValues={
              editTarget
                ? {
                    kode: editTarget.kode,
                    tahunMulai: editTarget.tahunMulai,
                    tahunAkhir: editTarget.tahunAkhir,
                    tanggalMulai: editTarget.tanggalMulai.slice(0, 10),
                    tanggalAkhir: editTarget.tanggalAkhir.slice(0, 10),
                    nominalSppDefault: editTarget.nominalSppDefault,
                    isActive: editTarget.isActive,
                  }
                : undefined
            }
            onSubmit={handleSubmit}
            onCancel={() => {
              setDialogOpen(false);
              setEditTarget(null);
            }}
            showActiveToggle={!editTarget}
            submitLabel={editTarget ? 'Simpan perubahan' : 'Simpan'}
            isSubmitting={createTA.isPending || updateTA.isPending}
          />
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!pendingDelete}
        onOpenChange={(open) => !open && setPendingDelete(null)}
        title="Hapus tahun ajaran?"
        description={
          pendingDelete
            ? `Tahun ajaran ${pendingDelete.kode} akan dihapus permanen. Hanya bisa dihapus bila belum punya rombel atau siswa terdaftar; data pembayaran tidak ikut terhapus.`
            : null
        }
        variant="destructive"
        confirmLabel="Hapus"
        isLoading={deleteTA.isPending}
        onConfirm={handleDelete}
      />

      <ConfirmDialog
        open={!!pendingActivate}
        onOpenChange={(open) => !open && setPendingActivate(null)}
        title={pendingActivate ? `Aktifkan tahun ajaran ${pendingActivate.kode}?` : 'Aktifkan tahun ajaran?'}
        description={
          pendingActivate
            ? `${AKIBAT_AKTIVASI}${activeKode ? ` (Sekarang aktif: ${activeKode}.)` : ''}`
            : null
        }
        confirmLabel="Aktifkan"
        isLoading={activateTA.isPending}
        onConfirm={handleActivate}
      />

      <ConfirmDialog
        open={!!pendingCreateActive}
        onOpenChange={(open) => !open && setPendingCreateActive(null)}
        title={
          pendingCreateActive
            ? `Buat dan aktifkan tahun ajaran ${pendingCreateActive.kode}?`
            : 'Aktifkan tahun ajaran?'
        }
        description={
          pendingCreateActive
            ? `${AKIBAT_AKTIVASI}${activeKode ? ` (Sekarang aktif: ${activeKode}.)` : ''}`
            : null
        }
        confirmLabel="Buat dan aktifkan"
        isLoading={createTA.isPending}
        onConfirm={() => (pendingCreateActive ? save(pendingCreateActive) : undefined)}
      />
    </div>
  );
}
