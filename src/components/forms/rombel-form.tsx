'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2 } from 'lucide-react';
import { useRef } from 'react';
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
import { rombelCreateSchema, type RombelCreateInput } from '@/lib/validators/rombel.schema';
import type { TahunAjaranDTO } from '@/types/domain';

export interface RombelFormProps {
  tahunAjaranOptions: TahunAjaranDTO[];
  defaultValues?: Partial<RombelCreateInput>;
  onSubmit: (values: RombelCreateInput) => Promise<void> | void;
  onCancel?: () => void;
  submitLabel?: string;
  isSubmitting?: boolean;
}

export function RombelForm({
  tahunAjaranOptions,
  defaultValues,
  onSubmit,
  onCancel,
  submitLabel = 'Simpan',
  isSubmitting,
}: RombelFormProps) {
  const initGrade = defaultValues?.grade ?? 'X';
  const initNomor = defaultValues?.nomor ?? 1;
  const initKode = defaultValues?.kode || `${initGrade}.${initNomor}`;

  const form = useForm<RombelCreateInput>({
    resolver: zodResolver(rombelCreateSchema),
    defaultValues: {
      // Rombel baru: tawarkan tahun ajaran aktif, bukan sekadar yang pertama di daftar.
      tahunAjaranId:
        (tahunAjaranOptions.find((t) => t.isActive) ?? tahunAjaranOptions[0])?.id ?? '',
      waliKelas: '',
      ...defaultValues,
      grade: initGrade,
      nomor: initNomor,
      kode: initKode,
    },
  });

  const {
    register,
    handleSubmit,
    formState: { errors },
    setValue,
    watch,
  } = form;

  const tahunAjaranId = watch('tahunAjaranId');
  const grade = watch('grade');
  const nomor = watch('nomor');

  // Kode mengikuti Tingkat + Nomor selama belum diubah manual. Dihitung dari
  // nilai BARU (bukan state lama) supaya memilih "XI" tidak menghasilkan "X.1".
  const currentKode = watch('kode');
  const lastAutoKode = useRef<string>(initKode === `${initGrade}.${initNomor}` ? initKode : '');
  function syncAutoKode(nextGrade: string, nextNomor: number) {
    if (!Number.isFinite(nextNomor) || nextNomor < 1) return;
    const kodeMasihOtomatis = !currentKode || currentKode === lastAutoKode.current;
    if (!kodeMasihOtomatis) return;
    const auto = `${nextGrade}.${nextNomor}`;
    lastAutoKode.current = auto;
    setValue('kode', auto, { shouldDirty: true, shouldValidate: true });
  }
  const kodeBedaDariOtomatis =
    !!currentKode && Number.isFinite(nomor) && currentKode !== `${grade}.${nomor}`;

  return (
    <form onSubmit={handleSubmit(async (v) => onSubmit(v))} className="space-y-4">
      <FormFieldWrapper
        label="Tahun Ajaran"
        htmlFor="rombel-tahun-ajaran"
        required
        error={errors.tahunAjaranId?.message}
      >
        <Select
          value={tahunAjaranId}
          onValueChange={(v) => setValue('tahunAjaranId', v, { shouldDirty: true })}
        >
          <SelectTrigger id="rombel-tahun-ajaran">
            <SelectValue placeholder="Pilih tahun ajaran" />
          </SelectTrigger>
          <SelectContent>
            {tahunAjaranOptions.length === 0 ? (
              <SelectItem value="__none" disabled>
                Belum ada tahun ajaran
              </SelectItem>
            ) : (
              tahunAjaranOptions.map((t) => (
                <SelectItem key={t.id} value={t.id}>
                  {t.kode} {t.isActive ? '(Aktif)' : ''}
                </SelectItem>
              ))
            )}
          </SelectContent>
        </Select>
      </FormFieldWrapper>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormFieldWrapper label="Tingkat" htmlFor="rombel-tingkat" required error={errors.grade?.message}>
          <Select
            value={grade}
            onValueChange={(v) => {
              setValue('grade', v as 'X' | 'XI' | 'XII', { shouldDirty: true });
              syncAutoKode(v, Number(nomor));
            }}
          >
            <SelectTrigger id="rombel-tingkat">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="X">X</SelectItem>
              <SelectItem value="XI">XI</SelectItem>
              <SelectItem value="XII">XII</SelectItem>
            </SelectContent>
          </Select>
        </FormFieldWrapper>
        <FormFieldWrapper label="Nomor" required error={errors.nomor?.message}>
          <Input
            type="number"
            min={1}
            max={30}
            {...register('nomor', {
              valueAsNumber: true,
              onChange: (e) => syncAutoKode(grade, Number(e.target.value)),
            })}
          />
        </FormFieldWrapper>
      </div>

      <FormFieldWrapper
        label="Kode Rombel"
        required
        hint={
          kodeBedaDariOtomatis
            ? `Kode berbeda dari Tingkat + Nomor (${grade}.${nomor}). Pastikan memang disengaja — kode harus sama dengan kolom kelas di Excel BPD.`
            : 'Terisi otomatis dari Tingkat + Nomor. Harus sama dengan kolom kelas di Excel BPD (asik.bpdbali), contoh: XII.4.'
        }
        error={errors.kode?.message}
      >
        <Input {...register('kode')} placeholder="XII.4" className="font-mono" />
      </FormFieldWrapper>

      <FormFieldWrapper label="Wali Kelas" error={errors.waliKelas?.message}>
        <Input {...register('waliKelas')} placeholder="Nama wali kelas (opsional)" />
      </FormFieldWrapper>

      <div className="flex items-center justify-end gap-2 pt-2">
        {onCancel ? (
          <Button type="button" variant="outline" onClick={onCancel} disabled={isSubmitting}>
            Batal
          </Button>
        ) : null}
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : null}
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
