'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2 } from 'lucide-react';
import { useForm } from 'react-hook-form';

import { FormFieldWrapper } from '@/components/forms/form-field-wrapper';
import { PasswordInput, PETUNJUK_KATA_SANDI } from '@/components/forms/password-input';
import { Button } from '@/components/ui/button';
import {
  selfChangePasswordSchema,
  type SelfChangePasswordInput,
} from '@/lib/validators/user.schema';

export interface ChangePasswordFormProps {
  /**
   * Kembalikan `false` bila penyimpanan gagal supaya isian TIDAK dikosongkan
   * (pengguna cukup membetulkan kolom yang salah). Nilai lain = berhasil.
   */
  onSubmit: (values: SelfChangePasswordInput) => Promise<boolean | void> | boolean | void;
  isSubmitting?: boolean;
  /** Pesan error dari server untuk kolom "kata sandi saat ini". */
  currentPasswordError?: string;
}

export function ChangePasswordForm({
  onSubmit,
  isSubmitting,
  currentPasswordError,
}: ChangePasswordFormProps) {
  const form = useForm<SelfChangePasswordInput>({
    resolver: zodResolver(selfChangePasswordSchema),
    defaultValues: {
      currentPassword: '',
      newPassword: '',
      confirmPassword: '',
    },
  });

  const {
    register,
    handleSubmit,
    formState: { errors },
    reset,
  } = form;

  return (
    <form
      onSubmit={handleSubmit(async (v) => {
        const ok = await onSubmit(v);
        if (ok !== false) reset();
      })}
      className="space-y-4"
    >
      <FormFieldWrapper
        label="Kata sandi saat ini"
        required
        error={errors.currentPassword?.message ?? currentPasswordError}
      >
        <PasswordInput autoComplete="current-password" {...register('currentPassword')} />
      </FormFieldWrapper>

      <FormFieldWrapper
        label="Kata sandi baru"
        required
        hint={PETUNJUK_KATA_SANDI}
        error={errors.newPassword?.message}
      >
        <PasswordInput autoComplete="new-password" {...register('newPassword')} />
      </FormFieldWrapper>

      <FormFieldWrapper
        label="Ulangi kata sandi baru"
        required
        error={errors.confirmPassword?.message}
      >
        <PasswordInput autoComplete="new-password" {...register('confirmPassword')} />
      </FormFieldWrapper>

      <div className="flex items-center justify-end gap-2 pt-2">
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : null}
          Ubah kata sandi
        </Button>
      </div>
    </form>
  );
}
