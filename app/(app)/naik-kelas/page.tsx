'use client';

import {
  AlertCircle,
  AlertTriangle,
  ArrowUpCircle,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Loader2,
  Plus,
  Search,
  UserPlus,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';

import { PageHeader } from '@/components/layouts/page-header';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { ExcelUploader } from '@/components/uploaders/excel-uploader';
import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { apiFetch, HttpError } from '@/lib/http';
import { useTahunAjaranList } from '@/hooks/use-tahun-ajaran';
import { useRombelList } from '@/hooks/use-rombel';
import { formatAngka, formatWaktuWita } from '@/lib/format';
import {
  usePreviewNaikKelas,
  useConfirmNaikKelas,
  useManualNaikKelas,
  type AnalyzedRow,
  type NaikKelasConfirmResult,
  type NaikKelasManualResult,
  type NaikKelasAction,
  type NaikKelasPreviewResult,
  type NaikKelasSelection,
  type NaikKelasStatus,
} from '@/hooks/use-naik-kelas';

// ---------- Types -----------------------------------------------------------

type ActionState = Record<number, NaikKelasAction>;

// ---------- Helpers ---------------------------------------------------------

function defaultActions(rows: AnalyzedRow[]): ActionState {
  const out: ActionState = {};
  for (const r of rows) {
    out[r.rowIndex] = r.defaultAction;
  }
  return out;
}

function statusLabel(status: NaikKelasStatus): string {
  switch (status) {
    case 'MATCH':
      return 'Cocok';
    case 'NAMA_BEDA':
      return 'Nama Beda';
    case 'NIS_TIDAK_DIKENAL':
      return 'NIS Baru';
    case 'SUDAH_ASSIGN':
      return 'Sudah Punya Kelas';
  }
}

// ---------- Sub-components --------------------------------------------------

function StatusBadge({ status }: { status: NaikKelasStatus }) {
  const variants: Record<NaikKelasStatus, string> = {
    MATCH: 'bg-success/10 text-success border-success/30',
    NAMA_BEDA: 'bg-warning/10 text-slate-800 border-warning/50',
    NIS_TIDAK_DIKENAL: 'bg-destructive/10 text-destructive border-destructive/30',
    SUDAH_ASSIGN: 'bg-slate-100 text-slate-600 border-slate-200',
  };
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${variants[status]}`}
    >
      {statusLabel(status)}
    </span>
  );
}

interface RowActionProps {
  row: AnalyzedRow;
  action: NaikKelasAction;
  onChange: (rowIndex: number, action: NaikKelasAction) => void;
}

function RowAction({ row, action, onChange }: RowActionProps) {
  if (row.status === 'MATCH') {
    return <span className="text-xs text-slate-500">Masuk otomatis</span>;
  }

  if (row.status === 'SUDAH_ASSIGN') {
    return (
      <Badge variant="outline" className="text-slate-500">
        Dilewati (sudah punya kelas)
      </Badge>
    );
  }

  if (row.status === 'NAMA_BEDA') {
    return (
      <Select value={action} onValueChange={(v) => onChange(row.rowIndex, v as NaikKelasAction)}>
        <SelectTrigger className="h-8 w-56 text-xs" aria-label={`Tindakan untuk NIS ${row.nis}`}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="pakai_db">Pakai nama di sistem</SelectItem>
          <SelectItem value="pakai_excel">Pakai nama Excel (ubah nama di sistem)</SelectItem>
          <SelectItem value="skip">Lewati</SelectItem>
        </SelectContent>
      </Select>
    );
  }

  if (row.status === 'NIS_TIDAK_DIKENAL') {
    return (
      <Select value={action} onValueChange={(v) => onChange(row.rowIndex, v as NaikKelasAction)}>
        <SelectTrigger className="h-8 w-44 text-xs" aria-label={`Tindakan untuk NIS ${row.nis}`}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="buat_baru">Buat siswa baru</SelectItem>
          <SelectItem value="skip">Lewati</SelectItem>
        </SelectContent>
      </Select>
    );
  }

  return null;
}

interface PreviewRowProps {
  row: AnalyzedRow;
  action: NaikKelasAction;
  onActionChange: (rowIndex: number, action: NaikKelasAction) => void;
}

function PreviewRow({ row, action, onActionChange }: PreviewRowProps) {
  const isDimmed = row.status === 'SUDAH_ASSIGN';

  return (
    <TableRow className={isDimmed ? 'opacity-50' : undefined}>
      <TableCell>
        <StatusBadge status={row.status} />
      </TableCell>
      <TableCell className="font-mono text-xs">{row.nis}</TableCell>
      <TableCell>
        {row.status === 'NAMA_BEDA' ? (
          <div className="space-y-0.5">
            <p className="text-xs font-medium text-slate-900">{row.namaExcel}</p>
            <p className="text-xs text-slate-500">{row.namaDb ?? '—'}</p>
          </div>
        ) : (
          <span className="text-sm">{row.namaExcel}</span>
        )}
      </TableCell>
      <TableCell className="text-sm text-slate-600">{row.namaDb ?? '—'}</TableCell>
      <TableCell className="font-mono text-xs text-slate-500">{row.rombelKodeAsal ?? '—'}</TableCell>
      <TableCell className="font-mono text-xs">
        {row.rombelKodeTujuan}
        {row.rombelBaru ? (
          <Badge variant="warning" className="ml-1.5 px-1 py-0 text-[10px]" title="Rombel ini belum ada dan akan dibuat">
            rombel baru
          </Badge>
        ) : null}
      </TableCell>
      <TableCell>
        <RowAction row={row} action={action} onChange={onActionChange} />
      </TableCell>
    </TableRow>
  );
}

interface PreviewTableProps {
  rows: AnalyzedRow[];
  actions: ActionState;
  onActionChange: (rowIndex: number, action: NaikKelasAction) => void;
}

const PREVIEW_PAGE_SIZE = 100;

function PreviewTable({ rows, actions, onActionChange }: PreviewTableProps) {
  const [page, setPage] = useState(1);
  useEffect(() => {
    setPage(1);
  }, [rows]);

  if (rows.length === 0) {
    return (
      <p className="py-8 text-center text-sm text-slate-500">Tidak ada data pada tab ini.</p>
    );
  }

  const pageCount = Math.max(1, Math.ceil(rows.length / PREVIEW_PAGE_SIZE));
  const current = Math.min(page, pageCount);
  const pageRows = rows.slice((current - 1) * PREVIEW_PAGE_SIZE, current * PREVIEW_PAGE_SIZE);

  return (
    <div className="space-y-2">
    <div className="overflow-x-auto rounded-md border border-slate-200">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-28">Status</TableHead>
            <TableHead className="w-28">NIS</TableHead>
            <TableHead>Nama di Excel</TableHead>
            <TableHead>Nama di Sistem</TableHead>
            <TableHead className="w-32">Rombel Asal</TableHead>
            <TableHead className="w-40">Rombel Tujuan</TableHead>
            <TableHead className="w-60">Tindakan</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {pageRows.map((row) => (
            <PreviewRow
              key={row.rowIndex}
              row={row}
              action={actions[row.rowIndex] ?? row.defaultAction}
              onActionChange={onActionChange}
            />
          ))}
        </TableBody>
      </Table>
    </div>
      {pageCount > 1 ? (
        <div className="flex items-center justify-between text-xs text-slate-500">
          <span>
            Baris {formatAngka((current - 1) * PREVIEW_PAGE_SIZE + 1)}–
            {formatAngka(Math.min(current * PREVIEW_PAGE_SIZE, rows.length))} dari {formatAngka(rows.length)}
          </span>
          <div className="flex items-center gap-2">
            <span>
              Halaman {current} dari {pageCount}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 w-8 p-0"
              onClick={() => setPage(current - 1)}
              disabled={current <= 1}
              aria-label="Halaman sebelumnya"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 w-8 p-0"
              onClick={() => setPage(current + 1)}
              disabled={current >= pageCount}
              aria-label="Halaman berikutnya"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

// ---------- Warning panel ---------------------------------------------------

interface WarningPanelProps {
  items: Array<{ nis: string; nama: string }>;
}

function WarningPanel({ items }: WarningPanelProps) {
  const [open, setOpen] = useState(false);

  if (items.length === 0) return null;

  return (
    <div className="rounded-md border border-warning/40 bg-warning/10 p-4 text-sm text-slate-800">
      <div className="flex items-start gap-3">
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-warning" aria-hidden="true" />
        <div className="flex-1">
          <p className="font-medium">
            {items.length} siswa di tahun ajaran sebelumnya tidak ada di file Excel, jadi belum
            mendapat kelas baru:
          </p>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            className="mt-1 flex items-center gap-1 text-xs font-medium text-slate-700 underline-offset-2 hover:underline"
          >
            {open ? (
              <>
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" /> Sembunyikan daftar
              </>
            ) : (
              <>
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" /> Tampilkan daftar
              </>
            )}
          </button>
          {open ? (
            <ul className="mt-2 space-y-1 text-xs">
              {items.map((item) => (
                <li key={item.nis} className="flex gap-2">
                  <span className="font-mono text-slate-800">{item.nis}</span>
                  <span className="text-slate-700">{item.nama}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
    </div>
  );
}

// ---------- Summary cards ---------------------------------------------------

interface PlanCounts {
  willAssign: number;
  namaUpdate: number;
  siswaCreated: number;
  skipped: number;
  sudahAssign: number;
  /** Kode rombel yang belum ada dan akan dibuat oleh baris yang diproses. */
  rombelBaru: string[];
}

function computePlan(preview: NaikKelasPreviewResult, actions: ActionState): PlanCounts {
  let willAssign = 0;
  let namaUpdate = 0;
  let siswaCreated = 0;
  let skipped = 0;
  let sudahAssign = 0;
  const rombelBaru = new Set<string>();

  for (const row of preview.rows) {
    const action = actions[row.rowIndex] ?? row.defaultAction;
    if (row.status === 'SUDAH_ASSIGN') {
      sudahAssign += 1;
      continue;
    }
    if (action === 'skip') {
      skipped += 1;
      continue;
    }
    willAssign += 1;
    if (action === 'pakai_excel') namaUpdate += 1;
    if (action === 'buat_baru') siswaCreated += 1;
    if (row.rombelBaru) rombelBaru.add(row.rombelKodeTujuan);
  }

  return { willAssign, namaUpdate, siswaCreated, skipped, sudahAssign, rombelBaru: [...rombelBaru].sort() };
}

function SummaryCards({ counts }: { counts: PlanCounts }) {
  const cards = [
    { label: 'Siswa masuk kelas baru', value: counts.willAssign, color: 'text-success' },
    { label: 'Nama di sistem diubah', value: counts.namaUpdate, color: counts.namaUpdate > 0 ? 'text-warning' : 'text-slate-600' },
    { label: 'Siswa baru dibuat', value: counts.siswaCreated, color: counts.siswaCreated > 0 ? 'text-warning' : 'text-slate-600' },
    { label: 'Rombel baru dibuat', value: counts.rombelBaru.length, color: counts.rombelBaru.length > 0 ? 'text-warning' : 'text-slate-600' },
    { label: 'Dilewati', value: counts.skipped + counts.sudahAssign, color: 'text-slate-600' },
  ] as const;

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {cards.map((c) => (
        <Card key={c.label} className="border-slate-200">
          <CardContent className="pt-4">
            <p className={`font-mono text-3xl font-bold tabular-nums ${c.color}`}>{formatAngka(c.value)}</p>
            <p className="mt-1 text-xs text-slate-500">{c.label}</p>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

// ---------- Manual Assign Section ------------------------------------------

interface SiswaLookup {
  id: string;
  nis: string;
  nama: string;
  angkatan: number;
  enrollmentAktif?: { rombel?: { kode: string } | null } | null;
}

const KODE_ROMBEL = /^(XII|XI|X)[.\-](\d{1,2})$/;
const ROMBEL_BARU = '__baru__';

function ManualAssignSection() {
  const { data: tahunAjaranList, isLoading: loadingTahun } = useTahunAjaranList();
  const manualMut = useManualNaikKelas();
  const [tahunAjaranId, setTahunAjaranId] = useState('');
  const [nis, setNis] = useState('');
  const [siswa, setSiswa] = useState<SiswaLookup | null>(null);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [rombelPilihan, setRombelPilihan] = useState('');
  const [rombelBaruKode, setRombelBaruKode] = useState('');
  const [setujuBuat, setSetujuBuat] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [riwayat, setRiwayat] = useState<NaikKelasManualResult[]>([]);

  // Default ke tahun ajaran aktif supaya tidak perlu memilih tiap kali.
  useEffect(() => {
    if (tahunAjaranId || !tahunAjaranList) return;
    const aktif = tahunAjaranList.find((t) => t.isActive);
    if (aktif) setTahunAjaranId(aktif.id);
  }, [tahunAjaranList, tahunAjaranId]);

  const rombelQuery = useRombelList(
    tahunAjaranId ? { tahunAjaranId, page: 1, limit: 100 } : { page: 1, limit: 1 },
  );
  const rombelList = useMemo(() => {
    if (!tahunAjaranId) return [];
    return [...(rombelQuery.data?.items ?? [])].sort((a, b) =>
      a.kode.localeCompare(b.kode, 'id', { numeric: true }),
    );
  }, [rombelQuery.data, tahunAjaranId]);

  const taKode = tahunAjaranList?.find((t) => t.id === tahunAjaranId)?.kode ?? '';
  const buatBaru = rombelPilihan === ROMBEL_BARU;
  const kodeBaru = rombelBaruKode.trim().toUpperCase();
  const kodeBaruValid = KODE_ROMBEL.test(kodeBaru);
  const kodeBaruSudahAda = rombelList.some((r) => r.kode.toUpperCase() === kodeBaru.replace('-', '.'));
  const rombelTujuan = buatBaru ? kodeBaru : rombelPilihan;
  const siap =
    !!siswa &&
    !!tahunAjaranId &&
    !!rombelTujuan &&
    (!buatBaru || (kodeBaruValid && !kodeBaruSudahAda && setujuBuat));

  function onNisChange(value: string) {
    setNis(value);
    // NIS berubah → siswa hasil pencarian sebelumnya tidak berlaku lagi.
    setSiswa(null);
    setLookupError(null);
    setSubmitError(null);
  }

  function onTahunAjaranChange(value: string) {
    setTahunAjaranId(value);
    setRombelPilihan('');
    setRombelBaruKode('');
    setSetujuBuat(false);
    setSubmitError(null);
  }

  async function lookupSiswa() {
    const target = nis.trim();
    if (!target) {
      setLookupError('Ketik NIS dulu.');
      return;
    }
    setLookupLoading(true);
    setLookupError(null);
    setSiswa(null);
    try {
      const items = await apiFetch<SiswaLookup[]>('/api/v1/siswa', {
        searchParams: { search: target, limit: 5 },
      });
      const exact = items.find((s) => s.nis === target);
      if (exact) {
        setSiswa(exact);
      } else {
        setLookupError(`Siswa dengan NIS ${target} tidak ditemukan.`);
      }
    } catch (err) {
      setLookupError(err instanceof HttpError ? err.message : 'Gagal mencari siswa.');
    } finally {
      setLookupLoading(false);
    }
  }

  async function handleAssign() {
    if (!siswa || !siap) return;
    setSubmitError(null);
    try {
      const res = await manualMut.mutateAsync({
        siswaId: siswa.id,
        rombelKode: rombelTujuan,
        tahunAjaranId,
        buatRombelBaru: buatBaru,
      });
      setRiwayat((prev) => [res, ...prev].slice(0, 10));
      toast.success(`${res.nama} (${res.nis}) masuk ${res.rombelKode} di tahun ajaran ${res.tahunAjaran}.`);
      setConfirmOpen(false);
      setNis('');
      setSiswa(null);
      setRombelPilihan('');
      setRombelBaruKode('');
      setSetujuBuat(false);
    } catch (err) {
      setConfirmOpen(false);
      const message = err instanceof HttpError ? err.message : 'Gagal menempatkan siswa.';
      setSubmitError(message);
      toast.error(message);
    }
  }

  return (
    <Card className="border-slate-200">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <UserPlus className="h-4 w-4 text-slate-500" aria-hidden="true" />
          Tempatkan Satu Siswa
        </CardTitle>
        <CardDescription>
          Untuk siswa yang <span className="font-medium">belum punya kelas</span> di tahun ajaran yang
          dipilih. Siswa yang sudah punya kelas dan ingin dipindah: buka halaman detail siswa, lalu pakai
          “Pindah Rombel”.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-2">
            <label htmlFor="manual-ta" className="text-sm font-medium text-slate-700">
              Tahun Ajaran
            </label>
            <Select value={tahunAjaranId} onValueChange={onTahunAjaranChange} disabled={loadingTahun}>
              <SelectTrigger id="manual-ta">
                <SelectValue placeholder={loadingTahun ? 'Memuat…' : 'Pilih tahun ajaran'} />
              </SelectTrigger>
              <SelectContent>
                {(tahunAjaranList ?? []).map((ta) => (
                  <SelectItem key={ta.id} value={ta.id}>
                    {ta.kode}
                    {ta.isActive ? ' (Aktif)' : ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <label htmlFor="manual-nis" className="text-sm font-medium text-slate-700">
              NIS Siswa
            </label>
            <div className="flex gap-2">
              <Input
                id="manual-nis"
                value={nis}
                onChange={(e) => onNisChange(e.target.value)}
                placeholder="Contoh: 25683"
                className="font-mono"
                inputMode="numeric"
                aria-describedby="manual-nis-status"
                aria-invalid={lookupError ? true : undefined}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void lookupSiswa();
                }}
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => void lookupSiswa()}
                disabled={lookupLoading || !nis.trim()}
                aria-label="Cari siswa berdasarkan NIS"
                title="Cari siswa"
              >
                {lookupLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Search className="h-4 w-4" aria-hidden="true" />
                )}
              </Button>
            </div>
          </div>

          <div className="space-y-2">
            <label htmlFor="manual-rombel" className="text-sm font-medium text-slate-700">
              Rombel Tujuan
            </label>
            <Select
              value={rombelPilihan}
              onValueChange={(v) => {
                setRombelPilihan(v);
                setSetujuBuat(false);
                setSubmitError(null);
              }}
              disabled={!tahunAjaranId || rombelQuery.isLoading}
            >
              <SelectTrigger id="manual-rombel" className="font-mono">
                <SelectValue
                  placeholder={
                    !tahunAjaranId
                      ? 'Pilih tahun ajaran dulu'
                      : rombelQuery.isLoading
                        ? 'Memuat rombel…'
                        : 'Pilih rombel'
                  }
                />
              </SelectTrigger>
              <SelectContent>
                {rombelList.map((r) => (
                  <SelectItem key={r.id} value={r.kode} className="font-mono">
                    {r.kode}
                    {typeof r.jumlahSiswa === 'number' ? ` · ${r.jumlahSiswa} siswa` : ''}
                  </SelectItem>
                ))}
                <SelectItem value={ROMBEL_BARU}>+ Buat rombel baru…</SelectItem>
              </SelectContent>
            </Select>
            {rombelQuery.isError ? (
              <p role="alert" className="text-xs text-destructive">
                Daftar rombel gagal dimuat.{' '}
                <button type="button" className="underline" onClick={() => void rombelQuery.refetch()}>
                  Coba lagi
                </button>
              </p>
            ) : null}
          </div>

          <div className="flex items-end">
            <Button onClick={() => setConfirmOpen(true)} disabled={!siap || manualMut.isPending} className="w-full gap-2">
              {manualMut.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Plus className="h-4 w-4" aria-hidden="true" />
              )}
              Tempatkan
            </Button>
          </div>
        </div>

        {buatBaru ? (
          <div className="space-y-3 rounded-md border border-warning/50 bg-warning/10 p-4">
            <p className="flex items-center gap-2 text-sm font-medium text-slate-900">
              <AlertTriangle className="h-4 w-4 text-warning" aria-hidden="true" />
              Membuat rombel baru di tahun ajaran {taKode || '—'}
            </p>
            <div className="max-w-xs space-y-1.5">
              <label htmlFor="manual-rombel-baru" className="text-sm font-medium text-slate-700">
                Kode rombel baru
              </label>
              <Input
                id="manual-rombel-baru"
                value={rombelBaruKode}
                onChange={(e) => {
                  setRombelBaruKode(e.target.value);
                  setSetujuBuat(false);
                }}
                placeholder="Contoh: XI.13"
                className="bg-white font-mono"
                aria-describedby="manual-rombel-baru-hint"
                aria-invalid={kodeBaru !== '' && (!kodeBaruValid || kodeBaruSudahAda) ? true : undefined}
              />
              <p
                id="manual-rombel-baru-hint"
                className={
                  kodeBaru !== '' && (!kodeBaruValid || kodeBaruSudahAda)
                    ? 'text-xs text-destructive'
                    : 'text-xs text-slate-600'
                }
              >
                {kodeBaru === ''
                  ? 'Format: X.1, XI.6, XII.12.'
                  : !kodeBaruValid
                    ? 'Format kode tidak dikenali. Contoh yang benar: X.1, XI.6, XII.12.'
                    : kodeBaruSudahAda
                      ? `Rombel ${kodeBaru} sudah ada — pilih dari daftar Rombel Tujuan.`
                      : `Rombel ${kodeBaru} belum ada dan akan dibuat.`}
              </p>
            </div>
            <label className="flex items-start gap-2 text-sm text-slate-800">
              <Checkbox
                checked={setujuBuat}
                onCheckedChange={(v) => setSetujuBuat(v === true)}
                disabled={!kodeBaruValid || kodeBaruSudahAda}
                className="mt-0.5"
              />
              <span>
                Ya, buat rombel baru <span className="font-mono font-semibold">{kodeBaru || '…'}</span>. Ini
                bukan salah ketik.
              </span>
            </label>
          </div>
        ) : null}

        <div id="manual-nis-status" aria-live="polite">
          {lookupError ? (
            <p role="alert" className="text-xs text-destructive">
              {lookupError}
            </p>
          ) : null}

          {siswa ? (
            <div className="rounded-md border border-success/30 bg-success/10 px-4 py-2.5 text-sm text-slate-800">
              <span className="font-mono">{siswa.nis}</span>
              <span className="mx-2 text-slate-400">·</span>
              <span className="font-medium text-slate-900">{siswa.nama}</span>
              <span className="mx-2 text-slate-400">·</span>
              <span>
                Angkatan {siswa.angkatan}
                {siswa.enrollmentAktif?.rombel
                  ? ` · Kelas saat ini (tahun ajaran aktif): ${siswa.enrollmentAktif.rombel.kode}`
                  : ' · Belum punya kelas di tahun ajaran aktif'}
              </span>
              <Link href={`/siswa/${siswa.id}`} className="ml-2 text-xs underline">
                Detail siswa
              </Link>
            </div>
          ) : nis.trim() && !lookupError && !lookupLoading ? (
            <p className="text-xs text-slate-500">Tekan Enter atau tombol cari untuk mencari siswa.</p>
          ) : null}
        </div>

        {submitError ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 px-4 py-2.5 text-sm text-slate-800"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
            <span>
              {submitError}
              {siswa ? (
                <>
                  {' '}
                  <Link href={`/siswa/${siswa.id}`} className="underline">
                    Buka detail siswa
                  </Link>
                </>
              ) : null}
            </span>
          </div>
        ) : null}

        {riwayat.length > 0 ? (
          <div className="rounded-md border border-slate-200 p-3" role="status">
            <p className="mb-1 text-xs font-medium text-slate-700">Baru saja ditempatkan (sesi ini):</p>
            <ul className="space-y-0.5 text-xs text-slate-600">
              {riwayat.map((r) => (
                <li key={r.enrollmentId} className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                  <span className="font-mono">{r.nis}</span> {r.nama} → <span className="font-mono">{r.rombelKode}</span>{' '}
                  ({r.tahunAjaran}){r.rombelDibuat ? ' · rombel baru dibuat' : ''}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <ConfirmDialog
          open={confirmOpen}
          onOpenChange={setConfirmOpen}
          title="Tempatkan siswa ke rombel?"
          variant={buatBaru ? 'destructive' : 'default'}
          description={
            <span className="block space-y-2 text-left">
              <span className="block">
                <span className="font-medium text-slate-900">{siswa?.nama}</span> (NIS{' '}
                <span className="font-mono">{siswa?.nis}</span>) akan masuk rombel{' '}
                <span className="font-mono font-semibold text-slate-900">{rombelTujuan}</span> di tahun ajaran{' '}
                <span className="font-semibold text-slate-900">{taKode}</span>.
              </span>
              {buatBaru ? (
                <span className="block text-destructive">
                  Rombel {rombelTujuan} belum ada dan akan DIBUAT sebagai rombel baru.
                </span>
              ) : null}
            </span>
          }
          confirmLabel={buatBaru ? `Ya, buat ${rombelTujuan} dan tempatkan` : 'Ya, tempatkan'}
          onConfirm={handleAssign}
          isLoading={manualMut.isPending}
        />
      </CardContent>
    </Card>
  );
}

// ---------- Hasil naik kelas (ringkasan permanen) ---------------------------

interface BulkOutcome {
  fileName: string;
  tahunAjaran: string;
  finishedAt: Date;
  result: NaikKelasConfirmResult;
  failed: Array<{ rowIndex: number; message: string; row?: AnalyzedRow }>;
}

function BulkResultCard({ outcome, onDismiss }: { outcome: BulkOutcome; onDismiss: () => void }) {
  const { result, failed } = outcome;
  const hasFailed = failed.length > 0;
  const stats = [
    { label: 'Siswa masuk kelas baru', value: result.assigned },
    { label: 'Nama di sistem diubah', value: result.namaUpdated },
    { label: 'Siswa baru dibuat', value: result.siswaCreated },
    { label: 'Dilewati', value: result.skipped },
    { label: 'Gagal', value: failed.length },
  ];
  return (
    <Card className={hasFailed ? 'border-warning/50' : 'border-success/40'} role="status" aria-live="polite">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          {hasFailed ? (
            <AlertTriangle className="h-4 w-4 text-warning" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="h-4 w-4 text-success" aria-hidden="true" />
          )}
          {hasFailed ? 'Naik kelas selesai dengan baris gagal' : 'Naik kelas selesai'}
        </CardTitle>
        <CardDescription>
          File <span className="font-medium">{outcome.fileName}</span> · tahun ajaran {outcome.tahunAjaran} ·{' '}
          {formatWaktuWita(outcome.finishedAt)}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {stats.map((st) => (
            <div key={st.label} className="rounded-md border border-slate-200 px-3 py-2">
              <dt className="text-xs text-slate-500">{st.label}</dt>
              <dd
                className={`font-mono text-lg font-semibold tabular-nums ${
                  st.label === 'Gagal' && hasFailed ? 'text-destructive' : 'text-slate-900'
                }`}
              >
                {formatAngka(st.value)}
              </dd>
            </div>
          ))}
        </dl>
        {hasFailed ? (
          <div className="space-y-2">
            <p className="text-sm font-medium text-slate-800">
              Baris yang gagal ({formatAngka(failed.length)}) — siswa ini belum mendapat kelas:
            </p>
            <div className="max-h-80 overflow-auto rounded-md border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th scope="col" className="px-3 py-2 font-medium">Baris</th>
                    <th scope="col" className="px-3 py-2 font-medium">NIS</th>
                    <th scope="col" className="px-3 py-2 font-medium">Nama</th>
                    <th scope="col" className="px-3 py-2 font-medium">Rombel Tujuan</th>
                    <th scope="col" className="px-3 py-2 font-medium">Penyebab</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {failed.map((f) => (
                    <tr key={f.rowIndex}>
                      <td className="px-3 py-2 font-mono">{f.rowIndex + 1}</td>
                      <td className="px-3 py-2 font-mono">{f.row?.nis ?? '—'}</td>
                      <td className="px-3 py-2">{f.row?.namaDb ?? f.row?.namaExcel ?? '—'}</td>
                      <td className="px-3 py-2 font-mono">{f.row?.rombelKodeTujuan ?? '—'}</td>
                      <td className="px-3 py-2 text-destructive">{f.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link href="/rombel">Lihat Rombel</Link>
          </Button>
          <Button variant="ghost" size="sm" onClick={onDismiss}>
            Tutup ringkasan
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

// ---------- Page ------------------------------------------------------------

export default function NaikKelasPage() {
  const [file, setFile] = useState<File | null>(null);
  const [tahunAjaranId, setTahunAjaranId] = useState<string>('');
  const [preview, setPreview] = useState<NaikKelasPreviewResult | null>(null);
  const [actions, setActions] = useState<ActionState>({});
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [outcome, setOutcome] = useState<BulkOutcome | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);

  const { data: tahunAjaranList, isLoading: loadingTahun } = useTahunAjaranList();
  const previewMut = usePreviewNaikKelas();
  const confirmMut = useConfirmNaikKelas();

  const taKode = tahunAjaranList?.find((t) => t.id === tahunAjaranId)?.kode ?? '';

  function handleActionChange(rowIndex: number, action: NaikKelasAction) {
    setActions((prev) => ({ ...prev, [rowIndex]: action }));
  }

  /** Ganti/hapus file → pratinjau lama tidak berlaku, buang supaya tidak terproses. */
  function onFileChange(next: File | null) {
    setFile(next);
    setPreview(null);
    setActions({});
    setConfirmOpen(false);
  }

  async function runAnalysis() {
    if (!file) {
      toast.error('Pilih file Excel terlebih dahulu.');
      return;
    }
    if (!tahunAjaranId) {
      toast.error('Pilih tahun ajaran tujuan terlebih dahulu.');
      return;
    }
    try {
      const res = await previewMut.mutateAsync({ file, tahunAjaranId });
      setOutcome(null);
      setFailure(null);
      setPreview(res);
      setActions(defaultActions(res.rows));
      setTimeout(() => {
        previewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 100);
    } catch (err) {
      toast.error(err instanceof HttpError ? err.message : 'Gagal menganalisis file.');
    }
  }

  function reset() {
    setPreview(null);
    setActions({});
    setFile(null);
  }

  const plan = useMemo(() => (preview ? computePlan(preview, actions) : null), [preview, actions]);

  async function onConfirm() {
    if (!preview || !tahunAjaranId) return;

    const selections: NaikKelasSelection[] = preview.rows
      .filter((r) => r.status !== 'SUDAH_ASSIGN')
      .map((r) => ({
        rowIndex: r.rowIndex,
        action: actions[r.rowIndex] ?? r.defaultAction,
      }));

    try {
      const res = await confirmMut.mutateAsync({
        batchId: preview.batchId,
        tahunAjaranId,
        selections,
      });
      const rowByIndex = new Map(preview.rows.map((r) => [r.rowIndex, r]));
      const failed = res.errors.map((e) => ({ ...e, row: rowByIndex.get(e.rowIndex) }));
      setOutcome({
        fileName: preview.fileName,
        tahunAjaran: taKode,
        finishedAt: new Date(),
        result: res,
        failed,
      });
      setFailure(null);
      if (failed.length > 0) {
        toast.warning(`Naik kelas selesai, tetapi ${failed.length} baris gagal. Lihat rinciannya di halaman ini.`);
      } else {
        toast.success(`${res.assigned} siswa berhasil masuk kelas baru.`);
      }
      setConfirmOpen(false);
      reset();
      setTimeout(() => {
        resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 100);
    } catch (err) {
      setConfirmOpen(false);
      const message = err instanceof HttpError ? err.message : 'Gagal menyimpan data naik kelas.';
      setFailure(message);
      toast.error(message);
    }
  }

  // Group rows per tab
  const rowsByTab = useMemo(() => {
    if (!preview) return null;
    return {
      semua: preview.rows,
      siap: preview.rows.filter((r) => r.status === 'MATCH'),
      namaBeda: preview.rows.filter((r) => r.status === 'NAMA_BEDA'),
      nisBaru: preview.rows.filter((r) => r.status === 'NIS_TIDAK_DIKENAL'),
      sudahAssign: preview.rows.filter((r) => r.status === 'SUDAH_ASSIGN'),
    };
  }, [preview]);

  const tabs = rowsByTab
    ? ([
        { value: 'semua', label: 'Semua', rows: rowsByTab.semua },
        { value: 'siap', label: 'Cocok', rows: rowsByTab.siap },
        { value: 'nama-beda', label: 'Nama Beda', rows: rowsByTab.namaBeda },
        { value: 'nis-baru', label: 'NIS Baru', rows: rowsByTab.nisBaru },
        { value: 'sudah-assign', label: 'Sudah Punya Kelas', rows: rowsByTab.sudahAssign },
      ] as const)
    : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Naik Kelas"
        description="Tempatkan siswa ke rombel tahun ajaran baru — satu per satu, atau banyak sekaligus lewat file Excel."
      />

      {/* Satu siswa */}
      <ManualAssignSection />

      {/* Banyak siswa lewat Excel */}
      <Card className="border-slate-200">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ArrowUpCircle className="h-4 w-4 text-slate-500" aria-hidden="true" />
            Naik Kelas Massal lewat Excel
          </CardTitle>
          <CardDescription>
            Unggah file Excel berisi pembagian rombel baru. Tidak ada yang disimpan sebelum Anda menekan
            “Naikkan Kelas” dan mengonfirmasi.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <label className="text-sm font-medium text-slate-700" htmlFor="tahun-ajaran-select">
              Tahun Ajaran Tujuan
            </label>
            <Select
              value={tahunAjaranId}
              onValueChange={setTahunAjaranId}
              disabled={loadingTahun || previewMut.isPending || confirmMut.isPending || preview !== null}
            >
              <SelectTrigger id="tahun-ajaran-select" className="w-64" aria-describedby="tahun-ajaran-hint">
                <SelectValue placeholder={loadingTahun ? 'Memuat…' : 'Pilih tahun ajaran'} />
              </SelectTrigger>
              <SelectContent>
                {(tahunAjaranList ?? []).map((ta) => (
                  <SelectItem key={ta.id} value={ta.id}>
                    {ta.kode}
                    {ta.isActive ? ' (Aktif)' : ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p id="tahun-ajaran-hint" className="text-xs text-slate-500">
              {preview
                ? 'Terkunci karena pratinjau di bawah dihitung untuk tahun ajaran ini. Tekan “Mulai Ulang” untuk menggantinya.'
                : 'Tahun ajaran tempat siswa akan ditempatkan.'}
            </p>
          </div>

          <ExcelUploader
            file={file}
            onChange={onFileChange}
            disabled={previewMut.isPending || confirmMut.isPending}
          />

          <div className="flex items-center justify-end gap-2">
            {preview ? (
              <Button variant="outline" onClick={reset} disabled={confirmMut.isPending}>
                Mulai Ulang
              </Button>
            ) : null}
            <Button
              onClick={() => void runAnalysis()}
              disabled={!file || !tahunAjaranId || previewMut.isPending || preview !== null}
            >
              {previewMut.isPending ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
              ) : null}
              Analisis File
            </Button>
          </div>
        </CardContent>
      </Card>

      {failure ? (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-md border border-destructive/40 bg-destructive/5 p-4 text-sm"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" aria-hidden="true" />
          <div className="space-y-1">
            <p className="font-medium text-destructive">Naik kelas tidak selesai</p>
            <p className="text-slate-700">{failure}</p>
          </div>
        </div>
      ) : null}

      {outcome ? (
        <div ref={resultRef}>
          <BulkResultCard outcome={outcome} onDismiss={() => setOutcome(null)} />
        </div>
      ) : null}

      {preview && rowsByTab && plan ? (
        <div ref={previewRef} className="space-y-6">
          <Card className="border-slate-200">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Users className="h-4 w-4 text-slate-500" aria-hidden="true" />
                Pratinjau
              </CardTitle>
              <CardDescription>
                {formatAngka(preview.totalRows)} baris dari{' '}
                <span className="font-medium">{preview.fileName}</span> untuk tahun ajaran{' '}
                <span className="font-medium">{taKode}</span>. Tinjau setiap baris sebelum konfirmasi.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Tabs defaultValue="semua">
                <TabsList className="mb-4 flex h-auto flex-wrap justify-start gap-1">
                  {tabs.map((t) => (
                    <TabsTrigger key={t.value} value={t.value}>
                      {t.label} ({formatAngka(t.rows.length)})
                    </TabsTrigger>
                  ))}
                </TabsList>
                {tabs.map((t) => (
                  <TabsContent key={t.value} value={t.value}>
                    <PreviewTable rows={t.rows} actions={actions} onActionChange={handleActionChange} />
                  </TabsContent>
                ))}
              </Tabs>
            </CardContent>
          </Card>

          <WarningPanel items={preview.tidakTerassign} />

          <Card className="border-slate-200">
            <CardHeader>
              <CardTitle className="text-base">Ringkasan</CardTitle>
              <CardDescription>
                Pastikan jumlah di bawah sudah sesuai sebelum konfirmasi.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <SummaryCards counts={plan} />
              {plan.rombelBaru.length > 0 ? (
                <div className="flex items-start gap-2 rounded-md border border-warning/50 bg-warning/10 px-4 py-2.5 text-sm text-slate-800">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
                  <span>
                    {plan.rombelBaru.length} rombel belum ada di tahun ajaran {taKode} dan akan dibuat:{' '}
                    <span className="font-mono">{plan.rombelBaru.join(', ')}</span>. Bila ini salah ketik
                    di Excel, perbaiki file lalu unggah ulang.
                  </span>
                </div>
              ) : null}
              <div className="flex items-center justify-end gap-3">
                {plan.willAssign === 0 ? (
                  <span className="text-xs text-slate-500">
                    Tidak ada siswa yang akan ditempatkan — semua baris dilewati.
                  </span>
                ) : null}
                <Button
                  onClick={() => setConfirmOpen(true)}
                  disabled={confirmMut.isPending || plan.willAssign === 0}
                  className="gap-2"
                >
                  {confirmMut.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <ArrowUpCircle className="h-4 w-4" aria-hidden="true" />
                  )}
                  Naikkan Kelas
                </Button>
              </div>
            </CardContent>
          </Card>

          <ConfirmDialog
            open={confirmOpen}
            onOpenChange={setConfirmOpen}
            title={`Naikkan ${formatAngka(plan.willAssign)} siswa ke tahun ajaran ${taKode}?`}
            variant={plan.namaUpdate > 0 || plan.rombelBaru.length > 0 ? 'destructive' : 'default'}
            description={
              <span className="block space-y-2 text-left">
                <span className="block">
                  Dari file <span className="font-medium text-slate-900">{preview.fileName}</span>:
                </span>
                <span className="block rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-slate-700">
                  <span className="block">
                    • {formatAngka(plan.willAssign)} siswa masuk kelas baru di {taKode}
                  </span>
                  <span className={plan.namaUpdate > 0 ? 'block font-semibold text-destructive' : 'block'}>
                    • {formatAngka(plan.namaUpdate)} nama siswa di sistem DIGANTI dengan nama dari Excel
                  </span>
                  <span className="block">• {formatAngka(plan.siswaCreated)} siswa baru dibuat</span>
                  <span className={plan.rombelBaru.length > 0 ? 'block font-semibold text-destructive' : 'block'}>
                    • {formatAngka(plan.rombelBaru.length)} rombel baru dibuat
                    {plan.rombelBaru.length > 0 ? ` (${plan.rombelBaru.join(', ')})` : ''}
                  </span>
                  <span className="block">
                    • {formatAngka(plan.skipped + plan.sudahAssign)} baris dilewati
                  </span>
                </span>
                <span className="block">
                  Penempatan ini tidak bisa dibatalkan sekaligus; koreksi setelahnya dilakukan per siswa.
                  Lanjutkan?
                </span>
              </span>
            }
            confirmLabel={`Ya, naikkan ${formatAngka(plan.willAssign)} siswa`}
            onConfirm={onConfirm}
            isLoading={confirmMut.isPending}
          />
        </div>
      ) : null}
    </div>
  );
}
