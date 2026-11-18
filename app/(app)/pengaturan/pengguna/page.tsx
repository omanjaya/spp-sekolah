'use client';

import { KeyRound, Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { useSession } from 'next-auth/react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import type { ColumnDef } from '@tanstack/react-table';

import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { DataTable } from '@/components/tables/data-table';
import { FormFieldWrapper } from '@/components/forms/form-field-wrapper';
import { UserForm } from '@/components/forms/user-form';
import { PageHeader } from '@/components/layouts/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ErrorState, errorMessage } from '@/components/feedback/error-state';
import { PasswordInput, PETUNJUK_KATA_SANDI } from '@/components/forms/password-input';
import { Skeleton } from '@/components/ui/skeleton';
import { ROLE_LABEL, formatWaktuWita } from '@/lib/format';
import { adminChangePasswordSchema } from '@/lib/validators/user.schema';
import {
  useAdminChangePassword,
  useCreateUser,
  useDeleteUser,
  useUpdateUser,
  useUserList,
} from '@/hooks/use-users';
import { HttpError } from '@/lib/http';
import type { UserDTO } from '@/types/domain';
import type {
  UserCreateInput,
  UserUpdateInput,
} from '@/lib/validators/user.schema';

export default function PenggunaPage() {
  const { data: session, status } = useSession();
  const role = session?.user?.role;
  const isSuperAdmin = role === 'SUPER_ADMIN';

  const myId = session?.user?.userId;

  const { data, isLoading, isError, error, refetch, isFetching } = useUserList();
  const superAdminAktif = (data ?? []).filter((u) => u.role === 'SUPER_ADMIN' && u.isActive);

  /** Alasan sebuah akun tidak boleh dihapus/diturunkan; `null` bila boleh. */
  function alasanTerkunci(u: UserDTO): string | null {
    if (u.id === myId) {
      return 'Ini akun Anda sendiri. Hak akses dan status akun sendiri tidak bisa diubah, dan akun sendiri tidak bisa dihapus.';
    }
    if (u.role === 'SUPER_ADMIN' && u.isActive && superAdminAktif.length <= 1) {
      return 'Ini satu-satunya Super Admin yang aktif. Jadikan pengguna lain Super Admin terlebih dahulu.';
    }
    return null;
  }
  const createUser = useCreateUser();
  const updateUser = useUpdateUser();
  const deleteUser = useDeleteUser();
  const adminChangePassword = useAdminChangePassword();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<UserDTO | null>(null);
  const [pendingDelete, setPendingDelete] = useState<UserDTO | null>(null);
  const [pwTarget, setPwTarget] = useState<UserDTO | null>(null);
  const [pwValue, setPwValue] = useState('');
  const [pwConfirm, setPwConfirm] = useState('');
  const [pwTouched, setPwTouched] = useState(false);

  const pwPolicy = adminChangePasswordSchema.safeParse({ newPassword: pwValue });
  const pwError = pwPolicy.success ? undefined : pwPolicy.error.issues[0]?.message;
  const pwConfirmError =
    pwConfirm.length > 0 && pwConfirm !== pwValue ? 'Kedua kata sandi tidak sama.' : undefined;
  const pwValid = pwPolicy.success && pwConfirm === pwValue;

  function closePwDialog() {
    setPwTarget(null);
    setPwValue('');
    setPwConfirm('');
    setPwTouched(false);
  }

  const columns = useMemo<ColumnDef<UserDTO>[]>(
    () => [
      {
        accessorKey: 'email',
        header: 'Email',
        cell: ({ row }) => <span className="font-mono text-xs">{row.original.email}</span>,
      },
      { accessorKey: 'nama', header: 'Nama' },
      {
        accessorKey: 'role',
        header: 'Hak Akses',
        cell: ({ row }) => (
          <span className="text-xs font-medium">
            {ROLE_LABEL[row.original.role] ?? row.original.role}
            {row.original.id === myId ? (
              <span className="ml-1 font-normal text-slate-500">(Anda)</span>
            ) : null}
          </span>
        ),
      },
      {
        accessorKey: 'isActive',
        header: 'Status',
        cell: ({ row }) =>
          row.original.isActive ? (
            <Badge variant="success">Aktif</Badge>
          ) : (
            <Badge variant="secondary">Nonaktif</Badge>
          ),
      },
      {
        accessorKey: 'lastLoginAt',
        header: 'Terakhir Masuk',
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-xs text-slate-600">
            {row.original.lastLoginAt ? formatWaktuWita(row.original.lastLoginAt) : 'Belum pernah'}
          </span>
        ),
      },
      {
        id: 'actions',
        header: () => <span className="sr-only">Aksi</span>,
        cell: ({ row }) => {
          const u = row.original;
          const terkunci = alasanTerkunci(u);
          return (
            <div className="flex items-center justify-end gap-1">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setPwTarget(u);
                  setPwValue('');
                  setPwConfirm('');
                  setPwTouched(false);
                }}
                aria-label={`Atur ulang kata sandi ${u.nama}`}
                title="Atur ulang kata sandi"
              >
                <KeyRound className="h-4 w-4" aria-hidden="true" />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setEditTarget(u);
                  setDialogOpen(true);
                }}
                aria-label={`Ubah pengguna ${u.nama}`}
                title="Ubah"
              >
                <Pencil className="h-4 w-4" aria-hidden="true" />
              </Button>
              <span title={terkunci ?? 'Hapus'}>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setPendingDelete(u)}
                  aria-label={
                    terkunci ? `Hapus pengguna ${u.nama} (tidak bisa: ${terkunci})` : `Hapus pengguna ${u.nama}`
                  }
                  disabled={!!terkunci}
                >
                  <Trash2 className="h-4 w-4 text-destructive" aria-hidden="true" />
                </Button>
              </span>
            </div>
          );
        },
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [myId, superAdminAktif.length],
  );

  if (status === 'loading') {
    return (
      <div className="space-y-3" aria-busy="true">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  if (!isSuperAdmin) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-slate-500">
          Hanya Super Admin yang dapat mengelola pengguna.
        </CardContent>
      </Card>
    );
  }

  async function handleSubmit(values: UserCreateInput | UserUpdateInput) {
    try {
      if (editTarget) {
        await updateUser.mutateAsync({ id: editTarget.id, input: values });
        toast.success('Pengguna diperbarui.');
      } else {
        await createUser.mutateAsync(values as UserCreateInput);
        toast.success('Pengguna dibuat.');
      }
      setDialogOpen(false);
      setEditTarget(null);
    } catch (err) {
      const msg = err instanceof HttpError ? err.message : 'Gagal menyimpan pengguna.';
      toast.error(msg);
    }
  }

  async function handleDelete() {
    if (!pendingDelete) return;
    try {
      const res = await deleteUser.mutateAsync(pendingDelete.id);
      if (res.deactivated) {
        toast.success(
          `Akun ${pendingDelete.email} dinonaktifkan (tidak dihapus karena punya riwayat aktivitas).`,
        );
      } else {
        toast.success(`Akun ${pendingDelete.email} dihapus.`);
      }
      setPendingDelete(null);
    } catch (err) {
      const msg = err instanceof HttpError ? err.message : 'Gagal menghapus pengguna.';
      toast.error(msg);
    }
  }

  async function handleResetPassword() {
    if (!pwTarget) return;
    setPwTouched(true);
    if (!pwValid) return;
    try {
      await adminChangePassword.mutateAsync({
        id: pwTarget.id,
        input: { newPassword: pwValue },
      });
      toast.success(`Kata sandi ${pwTarget.nama} diperbarui.`);
      closePwDialog();
    } catch (err) {
      const msg = err instanceof HttpError ? err.message : 'Gagal mengatur ulang kata sandi.';
      toast.error(msg);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pengguna"
        description="Kelola akun pengguna dan hak akses."
        actions={
          <Button
            onClick={() => {
              setEditTarget(null);
              setDialogOpen(true);
            }}
          >
            <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
            Tambah Pengguna
          </Button>
        }
      />

      {isError ? (
        <ErrorState
          title="Daftar pengguna gagal dimuat"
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
            <DialogTitle>{editTarget ? 'Ubah Pengguna' : 'Tambah Pengguna'}</DialogTitle>
            <DialogDescription>
              {editTarget
                ? `Perbarui data pengguna ${editTarget.email}.`
                : 'Tambah akun baru.'}
            </DialogDescription>
          </DialogHeader>
          <UserForm
            mode={editTarget ? 'edit' : 'create'}
            defaultValues={
              editTarget
                ? {
                    email: editTarget.email,
                    nama: editTarget.nama,
                    role: editTarget.role,
                    isActive: editTarget.isActive,
                  }
                : undefined
            }
            lockRoleAndStatusReason={editTarget ? (alasanTerkunci(editTarget) ?? undefined) : undefined}
            isSubmitting={createUser.isPending || updateUser.isPending}
            onSubmit={handleSubmit}
            onCancel={() => {
              setDialogOpen(false);
              setEditTarget(null);
            }}
          />
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!pendingDelete}
        onOpenChange={(open) => !open && setPendingDelete(null)}
        title={pendingDelete ? `Hapus akun ${pendingDelete.nama}?` : 'Hapus pengguna?'}
        description={
          pendingDelete
            ? `Akun ${pendingDelete.email} tidak akan bisa masuk lagi. Bila akun ini pernah mengimport atau mengubah data, akunnya tidak dihapus tetapi dinonaktifkan supaya riwayatnya tetap tersimpan. Akun yang benar-benar dihapus tidak bisa dikembalikan.`
            : null
        }
        variant="destructive"
        confirmLabel="Hapus akun"
        isLoading={deleteUser.isPending}
        onConfirm={handleDelete}
      />

      <Dialog
        open={!!pwTarget}
        onOpenChange={(open) => {
          if (!open) closePwDialog();
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Atur Ulang Kata Sandi</DialogTitle>
            <DialogDescription>
              Buat kata sandi baru untuk {pwTarget?.nama} ({pwTarget?.email}). Sampaikan kata sandi
              ini langsung kepada yang bersangkutan; kata sandi lama langsung tidak berlaku.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              void handleResetPassword();
            }}
          >
            <FormFieldWrapper
              label="Kata sandi baru"
              htmlFor="new-password"
              required
              hint={PETUNJUK_KATA_SANDI}
              error={pwTouched || pwValue.length > 0 ? pwError : undefined}
            >
              <PasswordInput
                id="new-password"
                value={pwValue}
                onChange={(e) => setPwValue(e.target.value)}
                autoComplete="new-password"
                autoFocus
              />
            </FormFieldWrapper>
            <FormFieldWrapper
              label="Ulangi kata sandi baru"
              htmlFor="new-password-confirm"
              required
              error={
                pwConfirmError ??
                (pwTouched && pwConfirm.length === 0 ? 'Ulangi kata sandi baru.' : undefined)
              }
            >
              <PasswordInput
                id="new-password-confirm"
                value={pwConfirm}
                onChange={(e) => setPwConfirm(e.target.value)}
                autoComplete="new-password"
              />
            </FormFieldWrapper>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={closePwDialog}
                disabled={adminChangePassword.isPending}
              >
                Batal
              </Button>
              <Button type="submit" disabled={adminChangePassword.isPending}>
                {adminChangePassword.isPending ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                ) : null}
                Simpan kata sandi
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
