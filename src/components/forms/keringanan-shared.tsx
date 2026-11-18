'use client';

import { AlertTriangle, Info } from 'lucide-react';

import { Button } from '@/components/ui/button';
import type { KeringananCheckResult, KeringananPeriodeInfo } from '@/hooks/use-keringanan';
import { JENIS_KERINGANAN_LABEL, formatPeriode } from '@/lib/format';
import { JENIS_KERINGANAN, type JenisKeringanan } from '@/lib/validators/keringanan.schema';

/** Pilihan jenis untuk dropdown — label dari satu sumber (`@/lib/format`). */
export const JENIS_OPTIONS: Array<{ value: JenisKeringanan; label: string }> = JENIS_KERINGANAN.map(
  (j) => ({ value: j, label: JENIS_KERINGANAN_LABEL[j] ?? j }),
);

export interface AlasanPreset {
  label: string;
  jenis: JenisKeringanan;
  persentase: number;
  alasan: string;
}

/**
 * Isian cepat untuk kasus yang sering muncul. Tidak menambah jenis baru di
 * database — "anak guru" dicatat sebagai jenis Lainnya dengan alasan baku
 * supaya mudah dicari dan konsisten antar entri.
 */
export const ALASAN_PRESETS: AlasanPreset[] = [
  {
    label: 'Anak guru/pegawai sekolah',
    jenis: 'LAINNYA',
    persentase: 100,
    alasan: 'Anak guru/pegawai sekolah — bebas sumbangan komite',
  },
  {
    label: 'Jalur afirmasi',
    jenis: 'KELUARGA_TIDAK_MAMPU',
    persentase: 100,
    alasan: 'Jalur afirmasi — bebas sumbangan komite',
  },
];

export function AlasanPresetButtons({
  onPick,
  disabled,
}: {
  onPick: (preset: AlasanPreset) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-xs text-slate-500">Isi cepat:</span>
      {ALASAN_PRESETS.map((p) => (
        <Button
          key={p.label}
          type="button"
          variant="outline"
          size="sm"
          className="h-7 px-2 text-xs"
          disabled={disabled}
          onClick={() => onPick(p)}
          title={`Jenis: ${JENIS_KERINGANAN_LABEL[p.jenis]}, ${p.persentase}%, alasan: ${p.alasan}`}
        >
          {p.label}
        </Button>
      ))}
    </div>
  );
}

/** Kelompokkan per siswa → "26600 Nama: Jul 2026, Agu 2026, …". */
function groupBySiswa(rows: KeringananPeriodeInfo[]) {
  const map = new Map<string, { nis: string; nama: string; periods: KeringananPeriodeInfo[] }>();
  for (const r of rows) {
    const cur = map.get(r.siswaId) ?? { nis: r.nis, nama: r.nama, periods: [] };
    cur.periods.push(r);
    map.set(r.siswaId, cur);
  }
  return Array.from(map.values());
}

export function PeriodeList({ rows, max = 8 }: { rows: KeringananPeriodeInfo[]; max?: number }) {
  const groups = groupBySiswa(rows);
  return (
    <ul className="mt-1 space-y-0.5">
      {groups.slice(0, max).map((g) => (
        <li key={g.nis}>
          <span className="font-mono">{g.nis}</span> {g.nama}:{' '}
          {g.periods.map((p) => formatPeriode(p.year, p.month, true)).join(', ')}
        </li>
      ))}
      {groups.length > max ? <li>… dan {groups.length - max} siswa lainnya.</li> : null}
    </ul>
  );
}

/**
 * Peringatan sebelum menyimpan: bulan yang sudah punya keringanan (akan
 * dilewati, tidak ditimpa) dan bulan yang sudah ada pembayarannya.
 */
export function KeringananCheckWarnings({
  check,
  isChecking,
  isError,
}: {
  check: KeringananCheckResult | undefined;
  isChecking: boolean;
  isError: boolean;
}) {
  if (isChecking) {
    return <p className="text-xs text-slate-500">Memeriksa bulan yang sudah terisi…</p>;
  }
  if (isError) {
    return (
      <p className="text-xs text-destructive" role="alert">
        Gagal memeriksa bulan yang sudah terisi. Anda tetap bisa menyimpan; bulan yang sudah punya
        keringanan akan dilewati.
      </p>
    );
  }
  if (!check || (check.existing.length === 0 && check.paid.length === 0)) return null;
  return (
    <div className="space-y-2">
      {check.existing.length > 0 ? (
        <div
          className="flex gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700"
          role="status"
        >
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
          <div>
            <span className="font-semibold">
              {check.existing.length} bulan sudah punya keringanan dan akan dilewati
            </span>{' '}
            (tidak ditimpa). Untuk menggantinya, ubah atau hapus dulu entri lamanya.
            <PeriodeList rows={check.existing} />
          </div>
        </div>
      ) : null}
      {check.paid.length > 0 ? (
        <div
          className="flex gap-2 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-slate-800"
          role="alert"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
          <div>
            <span className="font-semibold">
              {check.paid.length} bulan sudah ada pembayarannya.
            </span>{' '}
            Keringanan tetap bisa dicatat, tetapi pembayaran itu tidak dikembalikan otomatis —
            pastikan memang disengaja (atau proses lewat menu Refund).
            <PeriodeList rows={check.paid} />
          </div>
        </div>
      ) : null}
    </div>
  );
}
