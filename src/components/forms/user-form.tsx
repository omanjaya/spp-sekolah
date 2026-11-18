'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2 } from 'lucide-react';
import { useForm } from 'react-hook-form';

import { FormFieldWrapper } from '@/components/forms/form-field-wrapper';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import {
  userCreateSchema,
  userUpdateSchema,
  type UserCreateInput,
  type UserUpdateInput,
} from '@/lib/validators/user.schema';
import { PasswordInput, PETUNJUK_KATA_SANDI } from '@/components/forms/password-input';
import { ROLE_LABEL } from '@/lib/format';
import type { Role } from '@/types/domain';

const ROLE_OPTIONS: Role[] = ['SUPER_ADMIN', 'BENDAHARA', 'TU', 'VIEWER'];

const ROLE_KETERANGAN: Record<Role, string> = {
  SUPER_ADMIN: 'Akses penuh, termasuk pengguna, keringanan, refund, dan backup.',
  BENDAHARA: 'Input dan import pembayaran, kwitansi, laporan.',
  TU: 'Data siswa, rombel, dan tagihan; melihat laporan.',
  VIEWER: 'Hanya melihat data dan laporan.',
};

export interface UserFormProps {
  mode: 'create' | 'edit';
  defaultValues?: Partial<UserCreateInput & UserUpdateInput>;
  onSubmit: (values: UserCreateInput | UserUpdateInput) => Promise<void> | void;
  onCancel?: () => void;
  submitLabel?: string;
  isSubmitting?: boolean;
  /**
   * Alasan role & status dikunci (mis. sedang mengedit akun sendiri atau
   * Super Admin terakhir). Kalau diisi, kedua kontrol dinonaktifkan dan
   * alasannya ditampilkan.
   */
  lockRoleAndStatusReason?: string;
}

export function UserForm({
  mode,
  defaultValues,
  onSubmit,
  onCancel,
  submitLabel,
  isSubmitting,
  lockRoleAndStatusReason,
}: UserFormProps) {
  const locked = !!lockRoleAndStatusReason;
  const schema = mode === 'create' ? userCreateSchema : userUpdateSchema;

  const form = useForm<UserCreateInput & Partial<UserUpdateInput>>({
    resolver: zodResolver(schema) as never,
    defaultValues: {
      email: '',
      nama: '',
      role: 'BENDAHARA',
      password: '',
      isActive: true,
      ...defaultValues,
    },
  });

  const {
    register,
    handleSubmit,
    formState: { errors },
    setValue,
    watch,
  } = form;

  const role = watch('role');
  const isActive = watch('isActive');

  return (
    <form onSubmit={handleSubmit(async (v) => onSubmit(v))} className="space-y-4">
      <FormFieldWrapper label="Email" required error={errors.email?.message}>
        <Input type="email" {...register('email')} autoComplete="off" spellCheck={false} />
      </FormFieldWrapper>

      <FormFieldWrapper label="Nama" required error={errors.nama?.message}>
        <Input {...register('nama')} autoComplete="off" />
      </FormFieldWrapper>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormFieldWrapper
          label="Hak akses"
          htmlFor="user-role"
          required
          hint={ROLE_KETERANGAN[(role ?? 'BENDAHARA') as Role]}
          error={errors.role?.message}
        >
          <Select
            value={role ?? 'BENDAHARA'}
            onValueChange={(v) => setValue('role', v as Role, { shouldDirty: true })}
            disabled={locked}
          >
            <SelectTrigger id="user-role">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ROLE_OPTIONS.map((r) => (
                <SelectItem key={r} value={r}>
                  {ROLE_LABEL[r]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormFieldWrapper>
        <div className="space-y-2">
          <label htmlFor="user-aktif" className="text-sm font-medium leading-none">
            Status akun
          </label>
          <div className="flex items-center gap-3 rounded-md border border-slate-200 px-3 py-2">
            <Switch
              id="user-aktif"
              checked={!!isActive}
              onCheckedChange={(v) => setValue('isActive', v, { shouldDirty: true })}
              disabled={locked}
              aria-describedby="user-aktif-ket"
            />
            <span id="user-aktif-ket" className="text-sm text-slate-700">
              {isActive ? 'Aktif — bisa masuk' : 'Nonaktif — tidak bisa masuk'}
            </span>
          </div>
        </div>
      </div>

      {locked ? (
        <p className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
          {lockRoleAndStatusReason}
        </p>
      ) : null}

      {mode === 'create' ? (
        <FormFieldWrapper
          label="Kata sandi"
          required
          hint={PETUNJUK_KATA_SANDI}
          error={errors.password?.message}
        >
          <PasswordInput autoComplete="new-password" {...register('password')} />
        </FormFieldWrapper>
      ) : null}

      <div className="flex items-center justify-end gap-2 pt-2">
        {onCancel ? (
          <Button type="button" variant="outline" onClick={onCancel} disabled={isSubmitting}>
            Batal
          </Button>
        ) : null}
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : null}
          {submitLabel ?? (mode === 'create' ? 'Buat pengguna' : 'Simpan')}
        </Button>
      </div>
    </form>
  );
}
