/**
 * Formatter bersama untuk UI. Pakai ini — jangan definisikan ulang
 * `Intl.NumberFormat` / nama bulan / label enum di tiap halaman.
 *
 * Konvensi waktu:
 *  - `Pembayaran.tanggalTransaksi` (dan tanggal "wall-clock" lain dari BPD)
 *    disimpan sebagai WITA naif di kolom tanpa zona waktu, sehingga komponen
 *    UTC-nya ADALAH jam WITA. Format dengan `formatTanggalNaif*` (timeZone UTC).
 *  - `createdAt` / `updatedAt` / audit log adalah instant UTC sungguhan.
 *    Format dengan `formatWaktuWita*` (timeZone Asia/Makassar).
 */

export const ZONA_WITA = 'Asia/Makassar';

export const NAMA_BULAN = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
] as const;

export const NAMA_BULAN_SINGKAT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
] as const;

const rupiahFormatter = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
});

const angkaFormatter = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });

function toNumber(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

/** `350000` → `Rp 350.000`. Nilai kosong/invalid → `—`. */
export function formatRupiah(value: number | string | null | undefined): string {
  const n = toNumber(value);
  return n === null ? '—' : rupiahFormatter.format(n);
}

/** `350000` → `350.000` (tanpa "Rp"). */
export function formatAngka(value: number | string | null | undefined): string {
  const n = toNumber(value);
  return n === null ? '—' : angkaFormatter.format(n);
}

/**
 * Baca input nominal gaya Indonesia: "350.000", "Rp 350.000", "350000",
 * "350.000,50" → 350000 (dibulatkan). Tidak valid → null.
 */
export function parseNominal(input: string | number | null | undefined): number | null {
  if (typeof input === 'number') return Number.isFinite(input) ? Math.round(input) : null;
  if (!input) return null;
  const cleaned = input.replace(/[^\d,.-]/g, '').replace(/\./g, '').replace(',', '.');
  if (cleaned === '' || cleaned === '-') return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? Math.round(n) : null;
}

/** `(2026, 11)` → `November 2026`; `singkat` → `Nov 2026`. */
export function formatPeriode(year: number, month: number, singkat = false): string {
  const nama = (singkat ? NAMA_BULAN_SINGKAT : NAMA_BULAN)[month - 1] ?? String(month);
  return `${nama} ${year}`;
}

function toDate(value: Date | string | number | null | undefined): Date | null {
  if (value === null || value === undefined || value === '') return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function makeFormatter(timeZone: string, withTime: boolean, long: boolean) {
  return new Intl.DateTimeFormat('id-ID', {
    timeZone,
    day: '2-digit',
    month: long ? 'long' : '2-digit',
    year: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit', hour12: false } : {}),
  });
}

const naifTanggal = makeFormatter('UTC', false, false);
const naifTanggalPanjang = makeFormatter('UTC', false, true);
const naifTanggalWaktu = makeFormatter('UTC', true, false);
const witaTanggal = makeFormatter(ZONA_WITA, false, false);
const witaTanggalPanjang = makeFormatter(ZONA_WITA, false, true);
const witaTanggalWaktu = makeFormatter(ZONA_WITA, true, false);

/** Tanggal naif (tanggalTransaksi, tanggalLunas, tanggal kwitansi): `18/11/2026`. */
export function formatTanggalNaif(value: Date | string | null | undefined): string {
  const d = toDate(value);
  return d ? naifTanggal.format(d) : '—';
}

/** Tanggal naif bentuk panjang: `18 November 2026`. */
export function formatTanggalNaifPanjang(value: Date | string | null | undefined): string {
  const d = toDate(value);
  return d ? naifTanggalPanjang.format(d) : '—';
}

/** Tanggal + jam naif: `18/11/2026 09.12`. */
export function formatTanggalWaktuNaif(value: Date | string | null | undefined): string {
  const d = toDate(value);
  return d ? naifTanggalWaktu.format(d) : '—';
}

/** Instant UTC (createdAt, audit log) sebagai tanggal WITA: `18/11/2026`. */
export function formatTanggalWita(value: Date | string | null | undefined): string {
  const d = toDate(value);
  return d ? witaTanggal.format(d) : '—';
}

/** Instant UTC sebagai tanggal WITA bentuk panjang: `18 November 2026`. */
export function formatTanggalWitaPanjang(value: Date | string | null | undefined): string {
  const d = toDate(value);
  return d ? witaTanggalPanjang.format(d) : '—';
}

/** Instant UTC sebagai tanggal + jam WITA: `18/11/2026 09.12 WITA`. */
export function formatWaktuWita(value: Date | string | null | undefined): string {
  const d = toDate(value);
  return d ? `${witaTanggalWaktu.format(d)} WITA` : '—';
}

/**
 * Tanggal hari ini di WITA sebagai `YYYY-MM-DD` — untuk default input tanggal
 * dan nama file unduhan. JANGAN pakai `new Date().toISOString().slice(0, 10)`
 * (itu tanggal UTC: sebelum pukul 08.00 WITA hasilnya kemarin).
 */
export function hariIniWita(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: ZONA_WITA,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/** Tahun dan bulan (1-12) berjalan di WITA. */
export function periodeSekarangWita(now: Date = new Date()): { year: number; month: number } {
  const [y, m] = hariIniWita(now).split('-');
  return { year: Number(y), month: Number(m) };
}

/** Label jenis keringanan — satu sumber untuk form, daftar, dan detail siswa. */
export const JENIS_KERINGANAN_LABEL: Record<string, string> = {
  JUARA: 'Juara Lomba',
  OSN: 'OSN',
  JUARA_UMUM: 'Juara Umum',
  BEASISWA: 'Beasiswa',
  KELUARGA_TIDAK_MAMPU: 'Keluarga Tidak Mampu',
  PINDAHAN: 'Siswa Pindahan',
  IJAZAH: 'Ambil Ijazah',
  LAINNYA: 'Lainnya',
};

export function labelJenisKeringanan(jenis: string | null | undefined): string {
  if (!jenis) return '—';
  return JENIS_KERINGANAN_LABEL[jenis] ?? jenis;
}

export const STATUS_SISWA_LABEL: Record<string, string> = {
  AKTIF: 'Aktif',
  PINDAH: 'Pindah',
  LULUS: 'Lulus',
  DO: 'Keluar (DO)',
  CUTI: 'Cuti',
};

export const ROLE_LABEL: Record<string, string> = {
  SUPER_ADMIN: 'Super Admin',
  BENDAHARA: 'Bendahara',
  TU: 'Tata Usaha',
  VIEWER: 'Hanya Lihat',
};

export const SUMBER_PEMBAYARAN_LABEL: Record<string, string> = {
  IMPORT_EXCEL: 'Import Excel BPD',
  PASTE_SPREADSHEET: 'Tempel Data',
  MANUAL: 'Input Manual',
};
