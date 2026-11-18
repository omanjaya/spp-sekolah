'use client';

import { Loader2 } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { CurrencyInput } from '@/components/inputs/currency-input';
import { FormFieldWrapper } from '@/components/forms/form-field-wrapper';
import { SiswaCombobox } from '@/components/combobox/siswa-combobox';
import type { SiswaSearchItem } from '@/hooks/use-siswa-search';
import { useCreatePembayaranManual } from '@/hooks/use-pembayaran';
import { useTahunAjaranList } from '@/hooks/use-tahun-ajaran';
import { HttpError } from '@/lib/http';
import { NAMA_BULAN, formatPeriode, formatRupiah, hariIniWita, periodeSekarangWita } from '@/lib/format';

/** Dipakai hanya bila tahun ajaran aktif belum termuat / belum diset. */
const NOMINAL_CADANGAN = 350_000;

type FieldKey = 'siswa' | 'periodYear' | 'periodMonth' | 'amount' | 'biayaAdm' | 'tanggal' | 'kodeCabang' | 'catatan';
type FieldErrors = Partial<Record<FieldKey, string>>;

/** Nama field di server → nama field di form ini. */
const SERVER_FIELD_MAP: Record<string, FieldKey> = {
  siswaId: 'siswa',
  periodYear: 'periodYear',
  periodMonth: 'periodMonth',
  amount: 'amount',
  biayaAdm: 'biayaAdm',
  tanggalTransaksi: 'tanggal',
  kodeCabang: 'kodeCabang',
  catatan: 'catatan',
};

export function PembayaranManualForm({ onSuccess }: { onSuccess?: () => void }) {
  const create = useCreatePembayaranManual();
  const { data: tahunAjaranList } = useTahunAjaranList();
  const nominalDefault =
    tahunAjaranList?.find((ta) => ta.isActive)?.nominalSppDefault ?? null;

  const [siswa, setSiswa] = useState<SiswaSearchItem | null>(null);

  const sekarang = periodeSekarangWita();
  // Tahun disimpan sebagai teks supaya bisa dikosongkan lalu diketik ulang.
  const [periodYear, setPeriodYear] = useState<string>(String(sekarang.year));
  const [periodMonth, setPeriodMonth] = useState<number>(sekarang.month);
  const [amount, setAmount] = useState<number | null>(null);
  const [biayaAdm, setBiayaAdm] = useState<number | null>(0);
  const [tanggal, setTanggal] = useState<string>(hariIniWita());
  const [kodeCabang, setKodeCabang] = useState('');
  const [catatan, setCatatan] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [lastSaved, setLastSaved] = useState<string | null>(null);

  // Isi nominal dari tahun ajaran aktif begitu datanya tersedia, selama
  // pengguna belum mengetik nominal sendiri.
  const amountTouched = useRef(false);
  useEffect(() => {
    if (amountTouched.current) return;
    if (nominalDefault !== null && Number.isFinite(Number(nominalDefault))) {
      setAmount(Number(nominalDefault));
    }
  }, [nominalDefault]);

  function clearError(key: FieldKey) {
    setErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  function validate(): { ok: true; year: number; amount: number } | { ok: false } {
    const next: FieldErrors = {};
    if (!siswa) next.siswa = 'Pilih siswa terlebih dahulu.';
    const year = Number(periodYear);
    if (!periodYear.trim() || !Number.isInteger(year) || year < 2000 || year > 2100) {
      next.periodYear = 'Isi tahun periode (2000–2100).';
    }
    if (!amount || amount <= 0) next.amount = 'Nominal harus lebih dari 0.';
    if (biayaAdm !== null && biayaAdm < 0) next.biayaAdm = 'Biaya admin tidak boleh negatif.';
    if (!tanggal) next.tanggal = 'Isi tanggal transaksi.';
    else if (tanggal > hariIniWita()) next.tanggal = 'Tanggal transaksi tidak boleh di masa depan.';
    setErrors(next);
    if (Object.keys(next).length > 0 || !amount) return { ok: false };
    return { ok: true, year, amount };
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    const v = validate();
    if (!v.ok || !siswa) return;
    try {
      await create.mutateAsync({
        siswaId: siswa.id,
        periodYear: v.year,
        periodMonth,
        amount: v.amount,
        biayaAdm: biayaAdm ?? 0,
        // Tanggal "YYYY-MM-DD" → tengah malam UTC = tanggal WITA naif.
        tanggalTransaksi: new Date(`${tanggal}T00:00:00.000Z`),
        kodeCabang: kodeCabang.trim() || undefined,
        catatan: catatan.trim() || undefined,
      });
      const ringkas = `${siswa.nama} — ${formatPeriode(v.year, periodMonth)} — ${formatRupiah(v.amount)}`;
      toast.success(`Pembayaran dicatat: ${ringkas}`);
      setLastSaved(ringkas);
      onSuccess?.();
      // Siswa & tanggal dipertahankan supaya beberapa bulan untuk siswa yang
      // sama bisa dicatat berurutan; periode maju ke bulan berikutnya supaya
      // tidak tersimpan dobel ke bulan yang sama.
      if (periodMonth === 12) {
        setPeriodMonth(1);
        setPeriodYear(String(v.year + 1));
      } else {
        setPeriodMonth(periodMonth + 1);
      }
      setCatatan('');
    } catch (err) {
      if (err instanceof HttpError) {
        const next: FieldErrors = {};
        for (const [field, msgs] of Object.entries(err.fields ?? {})) {
          const key = SERVER_FIELD_MAP[field];
          if (key && msgs?.[0]) next[key] = msgs[0];
        }
        if (Object.keys(next).length > 0) setErrors(next);
        setFormError(err.message);
      } else {
        setFormError('Gagal mencatat pembayaran. Periksa koneksi lalu coba lagi.');
      }
    }
  }

  function resetForm() {
    setSiswa(null);
    setPeriodYear(String(sekarang.year));
    setPeriodMonth(sekarang.month);
    setCatatan('');
    setKodeCabang('');
    setErrors({});
    setFormError(null);
    setLastSaved(null);
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5" noValidate>
      {lastSaved ? (
        <p
          role="status"
          className="rounded-md border border-success/30 bg-success/10 px-3 py-2 text-sm text-slate-700"
        >
          Tersimpan: <strong>{lastSaved}</strong>. Periode di bawah sudah dimajukan ke bulan
          berikutnya untuk siswa yang sama.
        </p>
      ) : null}

      <FormFieldWrapper
        label="Siswa"
        required
        error={errors.siswa}
        hint={siswa ? `${siswa.nis} · ${siswa.nama}` : 'Cari siswa berdasarkan NIS atau nama.'}
      >
        <SiswaCombobox
          value={siswa?.id}
          onChange={(_id, item) => {
            setSiswa(item);
            clearError('siswa');
            setLastSaved(null);
          }}
          placeholder="Cari NIS atau nama siswa"
          allowClear
        />
      </FormFieldWrapper>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <FormFieldWrapper label="Bulan Periode" required error={errors.periodMonth}>
          <Select value={String(periodMonth)} onValueChange={(v) => setPeriodMonth(Number(v))}>
            <SelectTrigger aria-label="Bulan periode">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {NAMA_BULAN.map((label, idx) => (
                <SelectItem key={idx + 1} value={String(idx + 1)}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormFieldWrapper>
        <FormFieldWrapper
          label="Tahun Periode"
          required
          error={errors.periodYear}
          hint="Bulan & tahun tagihan yang dibayar, bukan tanggal bayarnya."
        >
          <Input
            inputMode="numeric"
            maxLength={4}
            value={periodYear}
            onChange={(e) => {
              setPeriodYear(e.target.value.replace(/\D/g, '').slice(0, 4));
              clearError('periodYear');
            }}
            placeholder="mis. 2026"
          />
        </FormFieldWrapper>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <FormFieldWrapper
          label="Nominal Sumbangan Komite"
          required
          error={errors.amount}
          hint={
            nominalDefault !== null
              ? `Nominal tahun ajaran aktif: ${formatRupiah(nominalDefault)}`
              : undefined
          }
        >
          <CurrencyInput
            value={amount}
            onChange={(v) => {
              amountTouched.current = true;
              setAmount(v);
              clearError('amount');
            }}
            placeholder={formatRupiah(nominalDefault ?? NOMINAL_CADANGAN).replace(/^Rp\s*/, '')}
          />
        </FormFieldWrapper>
        <FormFieldWrapper label="Biaya Admin" error={errors.biayaAdm}>
          <CurrencyInput
            value={biayaAdm}
            onChange={(v) => {
              setBiayaAdm(v);
              clearError('biayaAdm');
            }}
          />
        </FormFieldWrapper>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <FormFieldWrapper label="Tanggal Transaksi" required error={errors.tanggal}>
          <Input
            type="date"
            value={tanggal}
            max={hariIniWita()}
            onChange={(e) => {
              setTanggal(e.target.value);
              clearError('tanggal');
            }}
          />
        </FormFieldWrapper>
        <FormFieldWrapper label="Kode Cabang" error={errors.kodeCabang} hint="Boleh dikosongkan.">
          <Input
            value={kodeCabang}
            onChange={(e) => setKodeCabang(e.target.value)}
            placeholder="Contoh: GAPURA"
            maxLength={32}
          />
        </FormFieldWrapper>
      </div>

      <FormFieldWrapper label="Catatan" error={errors.catatan} hint="Boleh dikosongkan.">
        <Textarea
          value={catatan}
          onChange={(e) => setCatatan(e.target.value)}
          rows={3}
          maxLength={500}
          placeholder="Misal: bayar tunai di loket."
        />
      </FormFieldWrapper>

      {formError ? (
        <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {formError}
        </p>
      ) : null}

      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={resetForm} disabled={create.isPending}>
          Kosongkan
        </Button>
        <Button type="submit" disabled={create.isPending}>
          {create.isPending ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
          ) : null}
          Simpan Pembayaran
        </Button>
      </div>
    </form>
  );
}
