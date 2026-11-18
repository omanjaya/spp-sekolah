'use client';

import { Loader2 } from 'lucide-react';
import { useMemo, useState } from 'react';

import { SiswaCombobox } from '@/components/combobox/siswa-combobox';
import { FormFieldWrapper } from '@/components/forms/form-field-wrapper';
import {
  AlasanPresetButtons,
  JENIS_OPTIONS,
  KeringananCheckWarnings,
} from '@/components/forms/keringanan-shared';
import {
  MonthRangePicker,
  countMonthsInRange,
  enumerateMonthRange,
  type MonthRangeValue,
} from '@/components/pickers/month-range-picker';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useKeringananCheck } from '@/hooks/use-keringanan';
import { useSiswaDetail } from '@/hooks/use-siswa';
import { periodeSekarangWita } from '@/lib/format';
import {
  type JenisKeringanan,
  type KeringananBulkAssignInput,
} from '@/lib/validators/keringanan.schema';

export interface KeringananFormSingleValue {
  siswaId: string;
  range: MonthRangeValue | null;
  jenis: JenisKeringanan;
  persentase: number;
  alasan: string;
}

export interface KeringananFormProps {
  onSubmit: (
    payload: KeringananBulkAssignInput,
    meta: { label: string },
  ) => Promise<void> | void;
  isSubmitting?: boolean;
  onCancel?: () => void;
  initialSiswaId?: string;
}

/** Batas server: maksimal 60 bulan per simpan. */
const MAX_BULAN = 60;

/**
 * Form keringanan satu siswa untuk satu rentang bulan (boleh lintas tahun,
 * mis. 36 bulan sampai tamat). Rentang diubah menjadi payload bulk
 * (siswaIds=[satu], periods=[...]) sehingga endpoint yang sama menangani
 * keduanya dan bulan yang sudah terisi tidak pernah ditimpa.
 */
export function KeringananForm({
  onSubmit,
  isSubmitting,
  onCancel,
  initialSiswaId,
}: KeringananFormProps) {
  const [siswaId, setSiswaId] = useState<string>(initialSiswaId ?? '');
  const [range, setRange] = useState<MonthRangeValue | null>(null);
  // Sengaja kosong: jenis harus dipilih, tidak diam-diam "Juara Lomba".
  const [jenis, setJenis] = useState<JenisKeringanan | ''>('');
  const [persentase, setPersentase] = useState<string>('100');
  const [alasan, setAlasan] = useState<string>('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Angkatan siswa dipakai untuk pintasan "sampai tamat".
  const siswaQuery = useSiswaDetail(siswaId || null);
  const angkatan = siswaQuery.data?.angkatan;

  const monthCount = countMonthsInRange(range);
  const periods = useMemo(() => enumerateMonthRange(range), [range]);
  const persenNum = Number(persentase);

  const shortcuts = useMemo(() => {
    const { year, month } = periodeSekarangWita();
    // Tahun ajaran berjalan: Juli–Juni.
    const taMulai = month >= 7 ? year : year - 1;
    const list: Array<{ label: string; value: MonthRangeValue; title?: string }> = [
      {
        label: `Tahun ajaran ini (Jul ${taMulai} – Jun ${taMulai + 1})`,
        value: { start: `${taMulai}-07`, end: `${taMulai + 1}-06` },
      },
    ];
    if (angkatan) {
      list.push({
        label: `Sampai tamat (Jul ${angkatan} – Jun ${angkatan + 3}, 36 bulan)`,
        value: { start: `${angkatan}-07`, end: `${angkatan + 3}-06` },
        title: `Tiga tahun sejak Juli tahun masuk (angkatan ${angkatan})`,
      });
    }
    return list;
  }, [angkatan]);

  const checkInput =
    siswaId && periods.length > 0 && periods.length <= MAX_BULAN
      ? { siswaIds: [siswaId], periods }
      : null;
  const check = useKeringananCheck(checkInput);
  const akanDibuat = monthCount - (check.data?.existing.length ?? 0);

  function validate(): boolean {
    const next: Record<string, string> = {};
    if (!siswaId) next.siswaId = 'Pilih siswa terlebih dahulu.';
    if (!range || monthCount <= 0) next.range = 'Lengkapi periode mulai dan periode akhir.';
    else if (monthCount > MAX_BULAN)
      next.range = `Maksimal ${MAX_BULAN} bulan sekali simpan (terpilih ${monthCount}).`;
    if (!jenis) next.jenis = 'Pilih jenis keringanan.';
    if (persentase.trim() === '' || !Number.isInteger(persenNum) || persenNum < 1 || persenNum > 100)
      next.persentase = 'Isi angka bulat 1–100.';
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!validate()) return;
    if (!range || !jenis) return;

    const payload: KeringananBulkAssignInput = {
      siswaIds: [siswaId],
      periods,
      jenis,
      persentase: persenNum,
      alasan: alasan.trim() || undefined,
    };
    await onSubmit(payload, { label: `${monthCount} bulan` });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      <FormFieldWrapper label="Siswa" required error={errors.siswaId}>
        <SiswaCombobox value={siswaId} onChange={(id) => setSiswaId(id)} disabled={isSubmitting} />
      </FormFieldWrapper>

      <FormFieldWrapper
        label="Rentang periode"
        required
        hint="Bulan mulai sampai bulan akhir, keduanya ikut dihitung. Boleh lintas tahun."
        error={errors.range}
      >
        <MonthRangePicker
          value={range}
          onChange={setRange}
          shortcuts={shortcuts}
          minYear={angkatan ? Math.min(angkatan, new Date().getFullYear() - 3) : undefined}
          disabled={isSubmitting}
        />
      </FormFieldWrapper>

      <AlasanPresetButtons
        disabled={isSubmitting}
        onPick={(p) => {
          setJenis(p.jenis);
          setPersentase(String(p.persentase));
          setAlasan(p.alasan);
        }}
      />

      <div className="grid gap-4 sm:grid-cols-2">
        <FormFieldWrapper
          label="Jenis keringanan"
          htmlFor="keringanan-jenis"
          required
          error={errors.jenis}
        >
          <Select
            value={jenis}
            onValueChange={(v) => setJenis(v as JenisKeringanan)}
            disabled={isSubmitting}
          >
            <SelectTrigger id="keringanan-jenis" aria-invalid={errors.jenis ? true : undefined}>
              <SelectValue placeholder="Pilih jenis…" />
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

        <FormFieldWrapper
          label="Potongan (%)"
          required
          hint="100 = bebas penuh. 50 = bayar setengah."
          error={errors.persentase}
        >
          <Input
            type="number"
            inputMode="numeric"
            min={1}
            max={100}
            step={1}
            value={persentase}
            onChange={(e) => setPersentase(e.target.value)}
            disabled={isSubmitting}
          />
        </FormFieldWrapper>
      </div>

      <FormFieldWrapper
        label="Alasan / catatan"
        hint="Disarankan diisi, mis. “Juara 1 Olimpiade Matematika”. Sama untuk semua bulan."
      >
        <Textarea
          value={alasan}
          onChange={(e) => setAlasan(e.target.value)}
          rows={2}
          maxLength={500}
          disabled={isSubmitting}
        />
      </FormFieldWrapper>

      <KeringananCheckWarnings
        check={check.data}
        isChecking={check.isFetching && !check.data}
        isError={check.isError}
      />

      {range && monthCount > 0 && monthCount <= MAX_BULAN ? (
        <div
          className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600"
          role="status"
        >
          Akan membuat{' '}
          <span className="font-semibold text-slate-900">{Math.max(akanDibuat, 0)}</span> entri
          keringanan
          {siswaQuery.data ? (
            <>
              {' '}
              untuk <span className="font-semibold text-slate-900">{siswaQuery.data.nama}</span>
            </>
          ) : null}
          {akanDibuat !== monthCount ? ` (dari ${monthCount} bulan yang dipilih)` : ''}.
        </div>
      ) : null}

      <div className="flex items-center justify-end gap-2 pt-2">
        {onCancel ? (
          <Button type="button" variant="outline" onClick={onCancel} disabled={isSubmitting}>
            Batal
          </Button>
        ) : null}
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden="true" /> : null}
          Simpan keringanan
        </Button>
      </div>
    </form>
  );
}
