'use client';

import { CheckCircle2, Loader2, Upload } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';

import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { PageHeader } from '@/components/layouts/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useBulkImportSiswa } from '@/hooks/use-siswa';
import { HttpError, apiFetch } from '@/lib/http';
import type { BulkResult } from '@/types/domain';
import type { SiswaBulkImportItem } from '@/lib/validators/siswa.schema';

interface ParsedRow extends SiswaBulkImportItem {
  _error?: string;
  _line: number;
}

const TEMPLATE = `NIS\tNama\tAngkatan\tGender\tAlamat\tKontakOrtu
2023001\tBudi Santoso\t2023\tL\tJl. Melati 5\t08123456789
2023002\tSari Dewi\t2023\tP\tJl. Mawar 2\t08123456790`;

/**
 * Pecah satu baris menjadi kolom.
 * - Ada TAB (hasil salin dari Excel/Sheets) → hanya TAB yang jadi pemisah,
 *   jadi koma di dalam alamat ("Jl. Melati 5, Denpasar") tetap utuh.
 * - Tanpa TAB → dianggap CSV dengan pemisah `delimiter`, menghormati tanda
 *   kutip ("Jl. Melati 5, Denpasar" tetap satu kolom).
 */
function splitColumns(line: string, delimiter: ';' | ','): string[] {
  if (line.includes('\t')) return line.split('\t').map((c) => c.trim());
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delimiter) {
      out.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

function parseLine(line: string, index: number, delimiter: ';' | ','): ParsedRow | null {
  const cols = splitColumns(line, delimiter);
  if (cols.length === 0 || cols.every((c) => c === '')) return null;

  const [nisRaw, namaRaw, angkatanRaw, genderRaw, alamatRaw, kontakRaw] = cols;
  const row: ParsedRow = {
    _line: index + 1,
    nis: nisRaw ?? '',
    nama: namaRaw ?? '',
    angkatan: 0,
    jenisKelamin: null,
    alamat: alamatRaw || null,
    kontakOrtu: kontakRaw || null,
  };

  if (cols.length > 6) row._error = `Terbaca ${cols.length} kolom (maksimal 6). Periksa pemisah kolom.`;
  else if (!row.nis) row._error = 'NIS kosong.';
  else if (!/^[0-9A-Za-z.-]+$/.test(row.nis) || row.nis.length > 32) row._error = 'Format NIS tidak valid.';
  else if (!row.nama) row._error = 'Nama kosong.';
  else if (row.nama.length < 2) row._error = 'Nama terlalu pendek.';
  else {
    const angkatanNum = Number((angkatanRaw ?? '').replace(/\D/g, ''));
    if (!Number.isFinite(angkatanNum) || angkatanNum < 1990 || angkatanNum > 2100) {
      row._error = 'Angkatan tidak valid.';
    } else {
      row.angkatan = angkatanNum;
    }
  }

  if (genderRaw) {
    const g = genderRaw.toUpperCase();
    if (g === 'L' || g === 'LAKI-LAKI' || g === 'LAKI') row.jenisKelamin = 'L';
    else if (g === 'P' || g === 'PEREMPUAN') row.jenisKelamin = 'P';
    else if (!row._error) row._error = `Gender "${genderRaw}" tidak dikenal (isi L atau P).`;
  }

  return row;
}

interface ExistingSiswa {
  nis: string;
  nama: string;
  angkatan: number;
}

/** Batas pemeriksaan "sudah ada / baru" per NIS sebelum import. */
const MAX_CEK = 600;

/**
 * Cari siswa yang NIS-nya sudah terdaftar (hanya membaca). Memakai pencarian
 * awalan NIS yang sudah ada, beberapa permintaan sekaligus.
 */
async function cariYangSudahAda(nisList: string[]): Promise<Map<string, ExistingSiswa>> {
  const found = new Map<string, ExistingSiswa>();
  const queue = [...nisList];
  async function worker() {
    for (;;) {
      const nis = queue.shift();
      if (nis === undefined) return;
      const hasil = await apiFetch<ExistingSiswa[]>('/api/v1/siswa', {
        searchParams: { search: nis, limit: 20 },
      });
      const match = hasil.find((s) => s.nis === nis);
      if (match) found.set(nis, match);
    }
  }
  await Promise.all(Array.from({ length: 6 }, () => worker()));
  return found;
}

interface Rencana {
  /** null = terlalu banyak baris / NIS bukan angka, tidak bisa dipastikan. */
  existing: Map<string, ExistingSiswa> | null;
  baru: number;
  diperbarui: ParsedRow[];
}

export default function SiswaPasteImportPage() {
  const [raw, setRaw] = useState('');
  const [result, setResult] = useState<BulkResult | null>(null);
  const [rencana, setRencana] = useState<Rencana | null>(null);
  const [memeriksa, setMemeriksa] = useState(false);
  const bulkImport = useBulkImportSiswa();

  const rows = useMemo<ParsedRow[]>(() => {
    if (!raw.trim()) return [];
    const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
    const parsed: ParsedRow[] = [];
    // Tanpa TAB: tebak pemisah CSV dari baris pertama.
    const first = lines[0] ?? '';
    const delimiter: ';' | ',' =
      (first.match(/;/g)?.length ?? 0) >= (first.match(/,/g)?.length ?? 0) ? ';' : ',';
    // Lewati baris judul bila terdeteksi.
    const startIdx = first && /nis/i.test(first) && /nama/i.test(first) ? 1 : 0;
    const seen = new Map<string, number>();
    for (let i = startIdx; i < lines.length; i++) {
      const line = lines[i];
      if (!line) continue;
      const r = parseLine(line, i, delimiter);
      if (!r) continue;
      if (!r._error && r.nis) {
        const dulu = seen.get(r.nis);
        if (dulu !== undefined) r._error = `NIS sama dengan baris ${dulu}.`;
        else seen.set(r.nis, r._line);
      }
      parsed.push(r);
    }
    return parsed;
  }, [raw]);

  const validRows = rows.filter((r) => !r._error);
  const invalidRows = rows.filter((r) => r._error);

  /** Langkah 1: hitung berapa siswa baru vs yang akan DIPERBARUI, lalu minta konfirmasi. */
  async function handlePeriksa() {
    if (validRows.length === 0) {
      toast.error('Tidak ada baris valid untuk diimpor.');
      return;
    }
    const semuaAngka = validRows.every((r) => /^\d+$/.test(r.nis));
    if (validRows.length > MAX_CEK || !semuaAngka) {
      setRencana({ existing: null, baru: 0, diperbarui: [] });
      return;
    }
    setMemeriksa(true);
    try {
      const existing = await cariYangSudahAda(validRows.map((r) => r.nis));
      const diperbarui = validRows.filter((r) => existing.has(r.nis));
      setRencana({ existing, baru: validRows.length - diperbarui.length, diperbarui });
    } catch (err) {
      toast.error(
        err instanceof HttpError ? err.message : 'Gagal memeriksa data yang sudah ada. Coba lagi.',
      );
    } finally {
      setMemeriksa(false);
    }
  }

  /** Langkah 2: import sungguhan, hanya setelah dikonfirmasi. */
  async function handleSubmit() {
    try {
      const res = await bulkImport.mutateAsync({
        items: validRows.map((r) => ({
          nis: r.nis,
          nama: r.nama,
          angkatan: r.angkatan,
          jenisKelamin: r.jenisKelamin ?? null,
          alamat: r.alamat ?? null,
          kontakOrtu: r.kontakOrtu ?? null,
        })),
      });
      setResult(res);
      setRencana(null);
      // Kosongkan supaya data yang sama tidak terkirim dua kali.
      setRaw('');
      toast.success(`${res.created} siswa baru dibuat, ${res.updated} siswa diperbarui.`);
    } catch (err) {
      const msg = err instanceof HttpError ? err.message : 'Gagal mengimpor siswa.';
      toast.error(msg);
    }
  }

  const sibuk = memeriksa || bulkImport.isPending;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Import Siswa (Tempel dari Excel)"
        description="Salin baris dari Excel/Google Sheets lalu tempel di sini. Urutan kolom: NIS, Nama, Angkatan, Gender (L/P), Alamat, Kontak Orang Tua."
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Tempel data</CardTitle>
          <CardDescription>
            Kolom dipisah TAB (otomatis saat menyalin dari Excel). Baris pertama boleh judul kolom.
            Siswa yang NIS-nya sudah ada akan <strong>diperbarui</strong>, bukan dibuat ganda —
            jumlahnya ditampilkan untuk dikonfirmasi sebelum disimpan.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-2">
            <Label htmlFor="paste-siswa">Data siswa</Label>
            <Textarea
              id="paste-siswa"
              value={raw}
              onChange={(e) => {
                setRaw(e.target.value);
                setResult(null);
              }}
              rows={10}
              placeholder={TEMPLATE}
              className="font-mono text-xs"
              disabled={sibuk}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-slate-500" aria-live="polite">
              {rows.length === 0
                ? 'Belum ada baris.'
                : `${rows.length} baris terbaca — ${validRows.length} valid, ${invalidRows.length} bermasalah`}
            </div>
            <Button onClick={() => void handlePeriksa()} disabled={sibuk || validRows.length === 0}>
              {sibuk ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Upload className="mr-2 h-4 w-4" aria-hidden="true" />
              )}
              {memeriksa ? 'Memeriksa…' : `Periksa & import ${validRows.length} siswa`}
            </Button>
          </div>
        </CardContent>
      </Card>

      {rows.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Pratinjau</CardTitle>
            <CardDescription>
              Baris bermasalah diberi keterangan di kolom terakhir dan tidak akan diimpor.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="border-b border-slate-200 text-left text-slate-500">
                  <tr>
                    <th className="px-2 py-2">Baris</th>
                    <th className="px-2 py-2">NIS</th>
                    <th className="px-2 py-2">Nama</th>
                    <th className="px-2 py-2">Angkatan</th>
                    <th className="px-2 py-2">Gender</th>
                    <th className="px-2 py-2">Alamat</th>
                    <th className="px-2 py-2">Kontak</th>
                    <th className="px-2 py-2">Masalah</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, idx) => (
                    <tr
                      key={`${idx}-${r.nis}`}
                      className={r._error ? 'bg-destructive/10' : undefined}
                    >
                      <td className="px-2 py-1 text-slate-500">{r._line}</td>
                      <td className="px-2 py-1 font-mono">{r.nis}</td>
                      <td className="px-2 py-1">{r.nama}</td>
                      <td className="px-2 py-1 font-mono">{r.angkatan || '—'}</td>
                      <td className="px-2 py-1">{r.jenisKelamin ?? '—'}</td>
                      <td className="px-2 py-1">{r.alamat ?? '—'}</td>
                      <td className="px-2 py-1">{r.kontakOrtu ?? '—'}</td>
                      <td className="px-2 py-1 text-destructive">{r._error ?? ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {result ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <CheckCircle2 className="h-4 w-4 text-success" aria-hidden="true" />
              Hasil Import
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 text-sm text-slate-700 sm:grid-cols-4">
            <div>
              <div className="text-xs text-slate-500">Total</div>
              <div className="font-semibold">{result.total}</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Dibuat</div>
              <div className="font-semibold text-slate-900">{result.created}</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Diperbarui</div>
              <div className="font-semibold text-slate-900">{result.updated}</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Dilewati</div>
              <div className="font-semibold text-slate-900">{result.skipped}</div>
            </div>
            {result.errors.length > 0 ? (
              <div className="sm:col-span-4">
                <div className="text-xs font-semibold text-destructive">
                  {result.errors.length} baris gagal:
                </div>
                <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs text-slate-700">
                  {result.errors.slice(0, 50).map((e) => (
                    <li key={e.row}>
                      Baris ke-{e.row}: {e.message}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      <ConfirmDialog
        open={rencana !== null}
        onOpenChange={(open) => {
          if (!open && !bulkImport.isPending) setRencana(null);
        }}
        title={`Import ${validRows.length} siswa?`}
        description={
          rencana ? (
            <span className="block space-y-2">
              {rencana.existing ? (
                <>
                  <span className="block">
                    <span className="font-semibold">{rencana.baru} siswa baru</span> akan dibuat dan{' '}
                    <span className="font-semibold">
                      {rencana.diperbarui.length} siswa yang sudah ada akan diperbarui
                    </span>{' '}
                    (nama, angkatan, gender, alamat, kontak ditimpa dengan isi tempelan).
                  </span>
                  {rencana.diperbarui.length > 0 ? (
                    <span className="block max-h-40 overflow-y-auto rounded border border-slate-200 p-2 text-xs">
                      {rencana.diperbarui.slice(0, 100).map((r) => {
                        const lama = rencana.existing?.get(r.nis);
                        const namaBeda = lama && lama.nama !== r.nama;
                        return (
                          <span key={r.nis} className="block">
                            <span className="font-mono">{r.nis}</span>{' '}
                            {namaBeda ? `${lama?.nama} → ${r.nama}` : r.nama}
                            {lama && lama.angkatan !== r.angkatan
                              ? ` (angkatan ${lama.angkatan} → ${r.angkatan})`
                              : ''}
                          </span>
                        );
                      })}
                      {rencana.diperbarui.length > 100 ? (
                        <span className="block">… dan {rencana.diperbarui.length - 100} lainnya.</span>
                      ) : null}
                    </span>
                  ) : null}
                </>
              ) : (
                <span className="block">
                  Jumlah siswa baru dan yang sudah ada tidak bisa dihitung lebih dulu (lebih dari{' '}
                  {MAX_CEK} baris, atau ada NIS yang bukan angka). Siswa yang NIS-nya sudah terdaftar
                  akan <span className="font-semibold">diperbarui</span> (nama, angkatan, gender,
                  alamat, kontak ditimpa); sisanya dibuat baru.
                </span>
              )}
              {invalidRows.length > 0 ? (
                <span className="block">{invalidRows.length} baris bermasalah tidak ikut diimpor.</span>
              ) : null}
              <span className="block">Pembayaran, kelas, dan keringanan siswa tidak berubah.</span>
            </span>
          ) : null
        }
        confirmLabel="Ya, import"
        isLoading={bulkImport.isPending}
        onConfirm={handleSubmit}
      />
    </div>
  );
}
