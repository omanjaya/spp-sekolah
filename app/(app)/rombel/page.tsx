'use client';

import { ArrowLeftRight, Pencil, Plus, Trash2, Users } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import type { ColumnDef } from '@tanstack/react-table';

import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { DataTable } from '@/components/tables/data-table';
import {
  PindahRombelDialog,
  type PindahRombelTarget,
} from '@/components/forms/pindah-rombel-dialog';
import { RombelForm } from '@/components/forms/rombel-form';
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { useRombelMembers } from '@/hooks/use-enrollment';
import {
  useCreateRombel,
  useDeleteRombel,
  useRombelListAll,
  useUpdateRombel,
} from '@/hooks/use-rombel';
import { useTahunAjaranList } from '@/hooks/use-tahun-ajaran';
import { HttpError } from '@/lib/http';
import type { RombelDTO } from '@/types/domain';
import type {
  RombelCreateInput,
  RombelUpdateInput,
} from '@/lib/validators/rombel.schema';

export default function RombelPage() {
  // Kosong = belum dipilih; diisi tahun ajaran aktif begitu daftar termuat.
  const [tahunAjaranId, setTahunAjaranId] = useState<string>('');
  const [membersOf, setMembersOf] = useState<RombelDTO | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<RombelDTO | null>(null);
  const [pendingDelete, setPendingDelete] = useState<RombelDTO | null>(null);

  const tahunAjaranQuery = useTahunAjaranList();
  const tahunAjaranOptions = tahunAjaranQuery.data ?? [];
  const tahunAjaranError = tahunAjaranQuery.error;

  useEffect(() => {
    if (tahunAjaranId !== '' || !tahunAjaranQuery.data) return;
    const aktif = tahunAjaranQuery.data.find((t) => t.isActive);
    setTahunAjaranId(aktif?.id ?? 'ALL');
  }, [tahunAjaranId, tahunAjaranQuery.data]);

  const filter = useMemo(
    () => ({
      tahunAjaranId: tahunAjaranId !== 'ALL' && tahunAjaranId !== '' ? tahunAjaranId : undefined,
    }),
    [tahunAjaranId],
  );

  // Semua halaman digabung — daftar tidak lagi terpotong di 100 rombel.
  const { data, isLoading, error: rombelError, refetch } = useRombelListAll(filter);
  const createRombel = useCreateRombel();
  const updateRombel = useUpdateRombel();
  const deleteRombel = useDeleteRombel();

  const columns = useMemo<ColumnDef<RombelDTO>[]>(
    () => [
      {
        accessorKey: 'kode',
        header: 'Kode',
        cell: ({ row }) => <span className="font-mono font-medium">{row.original.kode}</span>,
      },
      {
        accessorKey: 'grade',
        header: 'Tingkat',
      },
      {
        id: 'tahunAjaran',
        header: 'Tahun Ajaran',
        accessorFn: (row) => row.tahunAjaran?.kode ?? '',
        cell: ({ row }) => row.original.tahunAjaran?.kode ?? '—',
      },
      {
        accessorKey: 'waliKelas',
        header: 'Wali Kelas',
        cell: ({ row }) => row.original.waliKelas || <span className="text-slate-400">—</span>,
      },
      {
        id: 'jumlahSiswa',
        header: 'Jumlah Siswa',
        accessorFn: (row) => row.jumlahSiswa ?? 0,
        cell: ({ row }) => (
          <span className="font-mono tabular-nums">{row.original.jumlahSiswa ?? 0}</span>
        ),
      },
      {
        id: 'actions',
        header: () => <span className="sr-only">Aksi</span>,
        enableSorting: false,
        cell: ({ row }) => (
          <div className="flex items-center justify-end gap-1">
            <Button
              variant="outline"
              size="sm"
              onClick={(e) => {
                e.stopPropagation();
                setMembersOf(row.original);
              }}
              aria-label={`Lihat siswa rombel ${row.original.kode}`}
            >
              <Users className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              Lihat siswa
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={(e) => {
                e.stopPropagation();
                setEditTarget(row.original);
                setDialogOpen(true);
              }}
              aria-label={`Ubah rombel ${row.original.kode}`}
              title="Ubah rombel"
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
              aria-label={`Hapus rombel ${row.original.kode}`}
              title="Hapus rombel"
            >
              <Trash2 className="h-4 w-4 text-destructive" aria-hidden="true" />
            </Button>
          </div>
        ),
      },
    ],
    [],
  );

  async function handleSubmit(values: RombelCreateInput | RombelUpdateInput) {
    try {
      if (editTarget) {
        await updateRombel.mutateAsync({ id: editTarget.id, input: values });
        toast.success('Rombel diperbarui.');
      } else {
        await createRombel.mutateAsync(values as RombelCreateInput);
        toast.success('Rombel dibuat.');
      }
      setDialogOpen(false);
      setEditTarget(null);
    } catch (err) {
      const msg = err instanceof HttpError ? err.message : 'Gagal menyimpan rombel.';
      toast.error(msg);
    }
  }

  async function handleDelete() {
    if (!pendingDelete) return;
    try {
      await deleteRombel.mutateAsync(pendingDelete.id);
      toast.success('Rombel dihapus.');
      setPendingDelete(null);
    } catch (err) {
      const msg = err instanceof HttpError ? err.message : 'Gagal menghapus rombel.';
      toast.error(msg);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Rombel"
        description="Kelola rombongan belajar (kelas) per tahun ajaran. Klik sebuah rombel untuk melihat siswanya dan memindahkan siswa."
        actions={
          <Button
            onClick={() => {
              setEditTarget(null);
              setDialogOpen(true);
            }}
            disabled={tahunAjaranOptions.length === 0}
            title={tahunAjaranOptions.length === 0 ? 'Tambahkan tahun ajaran terlebih dahulu' : undefined}
          >
            <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
            Tambah Rombel
          </Button>
        }
      />

      {tahunAjaranError ? (
        <p className="text-sm text-destructive" role="alert">
          Gagal memuat daftar tahun ajaran. Coba muat ulang halaman.
        </p>
      ) : null}

      <div className="flex items-center gap-3">
        <Select value={tahunAjaranId || 'ALL'} onValueChange={setTahunAjaranId}>
          <SelectTrigger className="w-[220px]" aria-label="Saring tahun ajaran">
            <SelectValue placeholder="Pilih tahun ajaran" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">Semua tahun ajaran</SelectItem>
            {tahunAjaranOptions.map((t) => (
              <SelectItem key={t.id} value={t.id}>
                {t.kode} {t.isActive ? '(Aktif)' : ''}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {!isLoading && data ? (
          <span className="text-xs text-slate-500">{data.items.length} rombel</span>
        ) : null}
      </div>

      {rombelError ? (
        <div
          className="flex items-center justify-between gap-3 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"
          role="alert"
        >
          <span>Gagal memuat daftar rombel. Daftar di bawah mungkin tidak lengkap.</span>
          <Button variant="outline" size="sm" onClick={() => void refetch()}>
            Coba lagi
          </Button>
        </div>
      ) : null}

      {!rombelError || data ? (
        <DataTable
          columns={columns}
          data={data?.items ?? []}
          isLoading={isLoading || tahunAjaranId === ''}
          pageSize={50}
          onRowClick={(row) => setMembersOf(row)}
        />
      ) : null}

      <Dialog
        open={dialogOpen}
        onOpenChange={(open) => {
          setDialogOpen(open);
          if (!open) setEditTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editTarget ? 'Ubah Rombel' : 'Tambah Rombel'}</DialogTitle>
            <DialogDescription>
              {editTarget
                ? `Perbarui data rombel ${editTarget.kode}.`
                : 'Buat rombel baru untuk tahun ajaran.'}
            </DialogDescription>
          </DialogHeader>
          <RombelForm
            tahunAjaranOptions={tahunAjaranOptions}
            defaultValues={
              editTarget
                ? {
                    tahunAjaranId: editTarget.tahunAjaranId,
                    grade: editTarget.grade,
                    nomor: editTarget.nomor,
                    kode: editTarget.kode,
                    waliKelas: editTarget.waliKelas ?? '',
                  }
                : undefined
            }
            onSubmit={handleSubmit}
            onCancel={() => {
              setDialogOpen(false);
              setEditTarget(null);
            }}
            submitLabel={editTarget ? 'Simpan perubahan' : 'Simpan rombel'}
            isSubmitting={createRombel.isPending || updateRombel.isPending}
          />
        </DialogContent>
      </Dialog>

      <RombelMembersDialog rombel={membersOf} onClose={() => setMembersOf(null)} />

      <ConfirmDialog
        open={!!pendingDelete}
        onOpenChange={(open) => !open && setPendingDelete(null)}
        title="Hapus rombel?"
        description={
          pendingDelete
            ? `Rombel "${pendingDelete.kode}"${
                pendingDelete.tahunAjaran?.kode ? ` (${pendingDelete.tahunAjaran.kode})` : ''
              } akan dihapus permanen. Rombel hanya bisa dihapus bila sudah kosong — saat ini berisi ${
                pendingDelete.jumlahSiswa ?? 0
              } siswa.${
                (pendingDelete.jumlahSiswa ?? 0) > 0
                  ? ' Pindahkan dulu siswanya lewat "Lihat siswa".'
                  : ''
              }`
            : null
        }
        confirmLabel="Hapus"
        variant="destructive"
        isLoading={deleteRombel.isPending}
        onConfirm={handleDelete}
      />
    </div>
  );
}

/** Daftar siswa satu rombel, dengan aksi pindah rombel per siswa. */
function RombelMembersDialog({ rombel, onClose }: { rombel: RombelDTO | null; onClose: () => void }) {
  const query = useRombelMembers(rombel?.id);
  const [pindahTarget, setPindahTarget] = useState<PindahRombelTarget | null>(null);
  const items = query.data?.items ?? [];
  const total = query.data?.total ?? 0;

  return (
    <>
      <Dialog open={!!rombel && !pindahTarget} onOpenChange={(open) => !open && onClose()}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              Siswa rombel <span className="font-mono">{rombel?.kode}</span>
            </DialogTitle>
            <DialogDescription>
              {rombel?.tahunAjaran?.kode ? `Tahun ajaran ${rombel.tahunAjaran.kode}. ` : ''}
              {query.isLoading ? 'Memuat…' : `${total} siswa.`}
              {rombel?.waliKelas ? ` Wali kelas: ${rombel.waliKelas}.` : ''}
            </DialogDescription>
          </DialogHeader>

          {query.isLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-8 w-full" />
              ))}
            </div>
          ) : query.isError ? (
            <div
              role="alert"
              className="flex items-center justify-between gap-3 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"
            >
              <span>
                {query.error instanceof Error ? query.error.message : 'Gagal memuat daftar siswa.'}
              </span>
              <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
                Coba lagi
              </Button>
            </div>
          ) : items.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">Rombel ini belum punya siswa.</p>
          ) : (
            <div className="max-h-[60vh] overflow-auto rounded-md border border-slate-200">
              <table className="w-full border-collapse text-sm">
                <thead className="sticky top-0 bg-slate-50 text-xs uppercase tracking-wide text-slate-600">
                  <tr>
                    <th scope="col" className="border-b border-slate-200 px-3 py-2 text-right font-medium">No</th>
                    <th scope="col" className="border-b border-slate-200 px-3 py-2 text-left font-medium">NIS</th>
                    <th scope="col" className="border-b border-slate-200 px-3 py-2 text-left font-medium">Nama</th>
                    <th scope="col" className="border-b border-slate-200 px-3 py-2 text-right font-medium">
                      <span className="sr-only">Aksi</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((e, idx) => (
                    <tr key={e.id} className="border-b border-slate-100 last:border-b-0">
                      <td className="px-3 py-1.5 text-right tabular-nums text-slate-500">{idx + 1}</td>
                      <td className="px-3 py-1.5 font-mono text-xs">
                        <Link href={`/siswa/${e.siswaId}`} className="text-slate-900 hover:underline">
                          {e.siswa?.nis ?? '—'}
                        </Link>
                      </td>
                      <td className="px-3 py-1.5 text-slate-900">{e.siswa?.nama ?? '—'}</td>
                      <td className="px-3 py-1.5 text-right">
                        {e.siswa && rombel ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 text-xs"
                            onClick={() =>
                              setPindahTarget({
                                siswa: { id: e.siswaId, nis: e.siswa!.nis, nama: e.siswa!.nama },
                                enrollment: {
                                  id: e.id,
                                  rombelId: e.rombelId,
                                  rombelKode: rombel.kode,
                                  tahunAjaranId: e.tahunAjaranId,
                                  tahunAjaranKode: rombel.tahunAjaran?.kode ?? e.tahunAjaran?.kode ?? null,
                                },
                              })
                            }
                            aria-label={`Pindahkan ${e.siswa.nama} ke rombel lain`}
                          >
                            <ArrowLeftRight className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                            Pindah
                          </Button>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {total > items.length ? (
            <p className="text-xs text-slate-500">
              Menampilkan {items.length} dari {total} siswa. Sisanya bisa dicari lewat menu Data Siswa.
            </p>
          ) : null}
        </DialogContent>
      </Dialog>

      <PindahRombelDialog
        target={pindahTarget}
        onOpenChange={(open) => {
          if (!open) setPindahTarget(null);
        }}
      />
    </>
  );
}
