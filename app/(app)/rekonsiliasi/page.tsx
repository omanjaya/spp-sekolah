'use client';

import { Suspense, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
  type VisibilityState,
} from '@tanstack/react-table';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Columns3,
  FileDown,
  FileSpreadsheet,
  Inbox,
  Loader2,
  RefreshCw,
  Search,
  StickyNote,
  X,
} from 'lucide-react';
import { toast } from 'sonner';

import { PageHeader } from '@/components/layouts/page-header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Checkbox } from '@/components/ui/checkbox';
import { Skeleton } from '@/components/ui/skeleton';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { apiFetch, HttpError } from '@/lib/http';
import type { PembayaranDto } from '@/services/pembayaran.service';
import {
  NAMA_BULAN,
  SUMBER_PEMBAYARAN_LABEL,
  formatAngka,
  formatPeriode,
  formatRupiah,
  formatTanggalWaktuNaif,
  hariIniWita,
} from '@/lib/format';
import { cn } from '@/lib/utils';
import { useDebounce } from '@/hooks/use-debounce';

/**
 * Baris tabel. Mode "Transaksi" memakai PembayaranDto apa adanya; mode
 * "Semua tagihan" memakai bentuk yang sama, tetapi baris yang belum terbayar
 * tidak punya tanggal/no. bukti/sumber.
 */
type RekonRow = Omit<PembayaranDto, 'statusBayar' | 'tanggalTransaksi' | 'source'> & {
  statusBayar: 'TERBAYAR' | 'DIBATALKAN' | 'BELUM' | 'KERINGANAN' | 'PELUNASAN';
  tanggalTransaksi: string | null;
  source: PembayaranDto['source'] | null;
  ditagihBpd?: boolean;
};

interface Ringkasan {
  status: RekonRow['statusBayar'];
  jumlah: number;
  nominal: number;
}

interface ListResponse {
  data: RekonRow[];
  meta: { page: number; limit: number; total: number; totalPages: number };
  ringkasan?: Ringkasan[];
}

type Mode = 'transaksi' | 'tagihan';

const STATUS_BADGE: Record<RekonRow['statusBayar'], { label: string; className: string }> = {
  TERBAYAR: { label: 'Terbayar', className: 'border-success/40 bg-success/10 text-success' },
  DIBATALKAN: {
    label: 'Dibatalkan',
    className: 'border-destructive/40 bg-destructive/10 text-destructive',
  },
  BELUM: {
    label: 'Belum terbayar',
    className: 'border-destructive/40 bg-destructive/10 text-destructive',
  },
  KERINGANAN: { label: 'Keringanan', className: 'border-slate-300 bg-slate-100 text-slate-700' },
  PELUNASAN: { label: 'Pelunasan', className: 'border-slate-300 bg-slate-100 text-slate-700' },
};

interface TahunAjaranLite {
  id: string;
  kode: string;
  tahunMulai: number;
  isActive: boolean;
}

const MONTHS_ID = NAMA_BULAN;

function fmtRupiah(n: number | string | null | undefined): string {
  return formatRupiah(Number(n ?? 0));
}

/**
 * Tanggal transaksi dari BPD adalah jam WITA apa adanya (wall-clock), disimpan
 * tanpa zona waktu. Formatter "naif" membaca komponen UTC-nya, sehingga jam asli
 * BPD tampil tanpa bergeser mengikuti zona waktu browser.
 */
const fmtDate = formatTanggalWaktuNaif;

function fmtPeriode(year: number, month: number): string {
  return formatPeriode(year, month);
}

/** Kolom yang bisa diurutkan di server (lihat resolveOrderBy di pembayaran.service). */
const SERVER_SORTABLE = new Set([
  'nis',
  'nama',
  'angkatan',
  'periode',
  'amount',
  'biayaAdm',
  'tanggalTransaksi',
  'statusBayar',
  'kodeCabang',
  'tellerUser',
  'noBukti',
  'source',
]);

/** Ambil pesan error dari envelope API; jangan tampilkan JSON/HTML mentah. */
async function readErrorMessage(res: Response, fallback: string): Promise<string> {
  const text = await res.text().catch(() => '');
  try {
    const json = JSON.parse(text) as { error?: { message?: string } };
    if (json.error?.message) return json.error.message;
  } catch {
    // bukan JSON
  }
  return `${fallback} (kode ${res.status}).`;
}

interface Filters {
  mode: Mode;
  q: string;
  angkatan: string;
  rombelId: string;
  tahunAjaranId: string;
  year: string;
  month: string;
  kodeCabang: string;
  status: string;
  duplikat: boolean;
}

const INIT_FILTERS: Filters = {
  mode: 'transaksi',
  q: '',
  angkatan: '',
  rombelId: '',
  tahunAjaranId: '',
  year: '',
  month: '',
  kodeCabang: '',
  status: '',
  duplikat: false,
};

// Columns hidden by default (konstan / jarang dilihat). User can toggle via popover.
const DEFAULT_HIDDEN: VisibilityState = {
  alamat: false,
  biayaAdm: false,
  source: false,
  catatan: false,
  catatanSiswa: false,
  ditagihBpd: false,
};

export default function RekonsiliasiPage() {
  return (
    <Suspense fallback={null}>
      <RekonsiliasiContent />
    </Suspense>
  );
}

function SiswaDetailPanel({
  row,
  onClose,
}: {
  row: RekonRow | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [catatan, setCatatan] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);

  // Sync catatan ke state saat row berubah
  useEffect(() => {
    setCatatan(row?.siswa?.catatan ?? '');
    setSaveError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [row?.siswa?.id]);

  async function saveCatatan() {
    if (!row?.siswa?.id) return;
    setSaving(true);
    setSaveError(null);
    try {
      // apiFetch sudah men-JSON-kan body — kirim objek, bukan string.
      await apiFetch(`/api/v1/siswa/${row.siswa.id}`, {
        method: 'PATCH',
        body: { catatan: catatan.trim() || null },
      });
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['pembayaran'] }),
        qc.invalidateQueries({ queryKey: ['siswa'] }),
      ]);
      toast.success('Catatan siswa disimpan.');
    } catch (err) {
      const message =
        err instanceof HttpError ? err.message : 'Gagal menyimpan catatan. Periksa koneksi lalu coba lagi.';
      setSaveError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  }

  if (!row) return null;
  const s = row.siswa;

  return (
    <Sheet open={!!row} onOpenChange={(open) => { if (!open) onClose(); }}>
      <SheetContent
        side="right"
        className="flex w-80 flex-col p-0"
        aria-describedby={undefined}
        onOpenAutoFocus={(e) => {
          // Fokus ke judul panel dulu, bukan langsung ke kotak catatan.
          e.preventDefault();
          (e.currentTarget as HTMLElement).focus();
        }}
      >
        <SheetHeader className="border-b border-slate-200 px-5 py-4">
          <SheetTitle className="text-sm font-semibold text-slate-900">Detail Transaksi & Siswa</SheetTitle>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* Info siswa */}
          <div className="space-y-1">
            <p className="text-xs text-slate-500">NIS</p>
            <p className="font-mono text-sm font-semibold">{s?.nis ?? '—'}</p>
          </div>
          <div className="space-y-1">
            <p className="text-xs text-slate-500">Nama</p>
            <p className="text-sm font-medium text-slate-900">{s?.nama ?? '—'}</p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <p className="text-xs text-slate-500">Angkatan</p>
              <p className="font-mono text-sm">{s?.angkatan ?? '—'}</p>
            </div>
            <div className="space-y-1">
              <p className="text-xs text-slate-500">Kelas</p>
              <p className="font-mono text-sm">{row.rombel?.kode ?? '—'}</p>
            </div>
          </div>
          <div className="space-y-1">
            <p className="text-xs text-slate-500">Periode Bayar</p>
            <p className="text-sm">{fmtPeriode(row.periodYear, row.periodMonth)}</p>
          </div>
          <div className="space-y-1">
            <p className="text-xs text-slate-500">No. Bukti</p>
            <p className="font-mono text-xs text-slate-700">{row.noBukti ?? '—'}</p>
          </div>
          <div className="space-y-1">
            <p className="text-xs text-slate-500">Cabang</p>
            <p className="text-sm">{row.kodeCabang ?? '—'}</p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <p className="text-xs text-slate-500">Nominal</p>
              <p className="font-mono text-sm">{fmtRupiah(row.amount)}</p>
            </div>
            <div className="space-y-1">
              <p className="text-xs text-slate-500">Tgl. Transaksi</p>
              <p className="font-mono text-xs">{fmtDate(row.tanggalTransaksi)}</p>
            </div>
          </div>
          <div className="space-y-1">
            <p className="text-xs text-slate-500">Catatan transaksi (dari import, tidak bisa diubah di sini)</p>
            <p className="text-sm text-slate-700">{row.catatan || '—'}</p>
          </div>

          <div className="border-t border-slate-100 pt-4 space-y-2">
            <label
              htmlFor="rekon-catatan-siswa"
              className="flex items-center gap-1.5 text-xs font-medium text-slate-700"
            >
              <StickyNote className="h-3.5 w-3.5" aria-hidden="true" />
              Catatan Siswa
            </label>
            <p id="rekon-catatan-siswa-hint" className="text-xs text-slate-500">
              Menempel pada siswa (bukan pada transaksi ini) dan tampil di kolom “Catatan Siswa”.
            </p>
            <textarea
              id="rekon-catatan-siswa"
              aria-describedby="rekon-catatan-siswa-hint"
              ref={textRef}
              value={catatan}
              onChange={(e) => setCatatan(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void saveCatatan();
              }}
              placeholder="Tulis catatan… (Ctrl+Enter untuk simpan)"
              rows={5}
              className="w-full resize-none rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
            {saveError ? (
              <p role="alert" className="text-xs text-destructive">
                {saveError}
              </p>
            ) : null}
            <Button
              size="sm"
              className="w-full"
              onClick={() => void saveCatatan()}
              disabled={saving || !s?.id || catatan === (s?.catatan ?? '')}
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : null}
              Simpan Catatan
            </Button>
          </div>

          {s?.id && (
            <Link
              href={`/siswa/${s.id}`}
              className="block text-center text-xs text-slate-500 hover:text-slate-900 underline"
            >
              Lihat detail lengkap siswa →
            </Link>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

function RekonsiliasiContent() {
  const searchParams = useSearchParams();
  const [filters, setFilters] = useState<Filters>(() => ({
    ...INIT_FILTERS,
    duplikat: searchParams.get('duplikat') === 'true',
  }));
  const [search, setSearch] = useState('');
  // Debounce so each keystroke doesn't spawn an API call.
  const debouncedSearch = useDebounce(search, 300);
  const [page, setPage] = useState(1);
  // Reset to page 1 when a new search term is applied, otherwise the user
  // might get "no results" because they're still on page 3 of the old term.
  useEffect(() => {
    setPage(1);
  }, [debouncedSearch]);
  const [limit, setLimit] = useState(50);
  const [selectedRow, setSelectedRow] = useState<RekonRow | null>(null);

  useEffect(() => {
    const wantDup = searchParams.get('duplikat') === 'true';
    setFilters((f) => (f.duplikat === wantDup ? f : { ...f, duplikat: wantDup }));
  }, [searchParams]);
  // Default: ASC by tanggalTransaksi — sesuai urutan file BPD supaya mudah
  // ditelusuri baris per baris saat verifikasi import.
  const [sorting, setSorting] = useState<SortingState>([
    { id: 'tanggalTransaksi', desc: false },
  ]);
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>(DEFAULT_HIDDEN);

  const activeFilters = useMemo(() => {
    const out: Record<string, string | number> = {
      page,
      limit,
      sortBy: sorting[0]?.id ?? 'tanggalTransaksi',
      sortOrder: sorting[0]?.desc ? 'desc' : 'asc',
    };
    if (debouncedSearch.trim()) out.q = debouncedSearch.trim();
    if (filters.angkatan) out.angkatan = filters.angkatan;
    if (filters.rombelId) out.rombelId = filters.rombelId;
    if (filters.tahunAjaranId) out.tahunAjaranId = filters.tahunAjaranId;
    if (filters.year) out.year = filters.year;
    if (filters.month) out.month = filters.month;
    if (filters.status) out.status = filters.status;
    // Cabang & duplikat hanya berlaku untuk daftar transaksi.
    if (filters.mode === 'transaksi') {
      if (filters.kodeCabang) out.kodeCabang = filters.kodeCabang;
      if (filters.duplikat) out.duplikat = 'true';
    }
    return out;
  }, [filters, debouncedSearch, page, limit, sorting]);

  const { data, isLoading, isFetching, isError, error, refetch } = useQuery<ListResponse>({
    // Awalan 'pembayaran' dipertahankan supaya invalidasi cache (mis. setelah
    // simpan catatan siswa) ikut memuat ulang kedua mode.
    queryKey: ['pembayaran', filters.mode, activeFilters],
    queryFn: async () => {
      const qs = new URLSearchParams(
        Object.entries(activeFilters).map(([k, v]) => [k, String(v)]),
      ).toString();
      const endpoint =
        filters.mode === 'tagihan' ? '/api/v1/rekonsiliasi/tagihan' : '/api/v1/pembayaran';
      const res = await fetch(`${endpoint}?${qs}`, {
        credentials: 'include',
      });
      if (!res.ok) {
        throw new Error(await readErrorMessage(res, 'Gagal memuat data'));
      }
      const meta = (await res.clone().json()) as { meta: ListResponse['meta'] };
      if (filters.mode === 'tagihan') {
        const body = (await res.json()) as {
          data: { items: RekonRow[]; ringkasan: Ringkasan[] };
        };
        return {
          data: body.data?.items ?? [],
          meta: meta.meta,
          ringkasan: body.data?.ringkasan ?? [],
        };
      }
      const body = (await res.json()) as { data: RekonRow[] };
      return { data: body.data ?? [], meta: meta.meta };
    },
  });

  const rows = data?.data ?? [];
  const meta = data?.meta;
  // Sync local page state to server-returned page to avoid divergence.
  useEffect(() => {
    if (meta?.page !== undefined && meta.page !== page) {
      setPage(meta.page);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meta?.page]);
  // Totals: sum of visible page (since API doesn't yet return totals in envelope);
  // we'll show page-visible totals.
  const totalAmount = rows.reduce((s, r) => s + Number(r.amount), 0);
  const totalBiaya = rows.reduce((s, r) => s + Number(r.biayaAdm), 0);

  // Load tahun ajaran for filter dropdown
  const { data: taList } = useQuery<TahunAjaranLite[]>({
    queryKey: ['tahun-ajaran', 'all'],
    queryFn: () => apiFetch<TahunAjaranLite[]>('/api/v1/tahun-ajaran'),
    staleTime: 5 * 60_000,
  });

  // Columns
  const columns = useMemo<ColumnDef<RekonRow>[]>(
    () => [
      {
        id: 'no',
        header: 'No',
        size: 56,
        cell: ({ row }) => (
          <span className="text-xs text-slate-500 tabular-nums">
            {((meta?.page ?? page) - 1) * limit + row.index + 1}
          </span>
        ),
        enableSorting: false,
      },
      {
        id: 'nis',
        header: 'NIS',
        size: 84,
        accessorFn: (r) => r.siswa?.nis ?? '',
        cell: ({ row }) => {
          const s = row.original.siswa;
          return s ? (
            <Link
              href={`/siswa/${s.id}`}
              className="font-mono text-xs text-slate-700 underline-offset-2 hover:text-slate-900 hover:underline"
              title="Buka halaman detail siswa"
              // Jangan ikut membuka panel samping saat tautan diklik / ditekan Enter.
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => e.stopPropagation()}
            >
              {s.nis}
            </Link>
          ) : (
            <span className="text-slate-400">—</span>
          );
        },
      },
      {
        id: 'nama',
        header: 'Nama',
        size: 220,
        accessorFn: (r) => r.siswa?.nama ?? '',
        cell: ({ row }) => (
          <span className="block truncate text-sm text-slate-800" title={row.original.siswa?.nama ?? undefined}>
            {row.original.siswa?.nama ?? '—'}
          </span>
        ),
      },
      {
        id: 'angkatan',
        header: 'Angkatan',
        accessorFn: (r) => r.siswa?.angkatan ?? '',
        cell: ({ row }) => (
          <span className="font-mono text-xs text-slate-600">
            {row.original.siswa?.angkatan ?? '—'}
          </span>
        ),
      },
      {
        id: 'kelas',
        header: 'Kelas',
        enableSorting: false,
        accessorFn: (r) => r.rombel?.grade ?? '',
        cell: ({ row }) => row.original.rombel?.grade ?? '—',
      },
      {
        id: 'rombel',
        header: 'Rombel',
        enableSorting: false,
        accessorFn: (r) => r.rombel?.kode ?? '',
        cell: ({ row }) => (
          <span className="font-mono text-xs">{row.original.rombel?.kode ?? '—'}</span>
        ),
      },
      {
        id: 'periode',
        header: 'Periode',
        accessorFn: (r) => `${r.periodYear}-${String(r.periodMonth).padStart(2, '0')}`,
        cell: ({ row }) => (
          <span className="whitespace-nowrap">
            {fmtPeriode(row.original.periodYear, row.original.periodMonth)}
          </span>
        ),
      },
      {
        id: 'amount',
        header: 'Tagihan',
        accessorKey: 'amount',
        cell: ({ row }) => (
          <span className="block text-right font-mono tabular-nums">
            {fmtRupiah(row.original.amount)}
          </span>
        ),
      },
      {
        id: 'biayaAdm',
        header: 'Biaya Admin',
        accessorKey: 'biayaAdm',
        cell: ({ row }) => (
          <span className="block text-right font-mono tabular-nums text-slate-500">
            {fmtRupiah(row.original.biayaAdm)}
          </span>
        ),
      },
      {
        id: 'tanggalTransaksi',
        header: 'Tgl. Transaksi',
        accessorKey: 'tanggalTransaksi',
        cell: ({ row }) => (
          <span className="whitespace-nowrap font-mono text-xs">
            {fmtDate(row.original.tanggalTransaksi)}
          </span>
        ),
      },
      {
        id: 'statusBayar',
        header: 'Status',
        accessorKey: 'statusBayar',
        cell: ({ row }) => {
          const badge = STATUS_BADGE[row.original.statusBayar] ?? STATUS_BADGE.BELUM;
          return (
            <Badge variant="outline" className={cn('whitespace-nowrap', badge.className)}>
              {badge.label}
            </Badge>
          );
        },
      },
      {
        id: 'ditagihBpd',
        header: 'Masih Ditagih BPD',
        enableSorting: false,
        accessorFn: (r) => (r.ditagihBpd ? 'Ya' : 'Tidak'),
        cell: ({ row }) =>
          row.original.ditagihBpd === undefined ? (
            '—'
          ) : (
            <span className="text-xs text-slate-600">{row.original.ditagihBpd ? 'Ya' : 'Tidak'}</span>
          ),
      },
      {
        id: 'kodeCabang',
        header: 'Cabang',
        accessorKey: 'kodeCabang',
        cell: ({ row }) => row.original.kodeCabang ?? '—',
      },
      {
        id: 'tellerUser',
        header: 'Teller',
        accessorKey: 'tellerUser',
        cell: ({ row }) => (
          <span className="font-mono text-xs text-slate-600">
            {row.original.tellerUser ?? '—'}
          </span>
        ),
      },
      {
        id: 'noBukti',
        header: 'No. Bukti',
        accessorKey: 'noBukti',
        cell: ({ row }) => (
          <span className="font-mono text-xs">{row.original.noBukti ?? '—'}</span>
        ),
      },
      {
        id: 'source',
        header: 'Sumber',
        accessorKey: 'source',
        cell: ({ row }) => (
          <span className="text-xs text-slate-500">
            {row.original.source
              ? (SUMBER_PEMBAYARAN_LABEL[row.original.source] ?? row.original.source)
              : '—'}
          </span>
        ),
      },
      {
        id: 'alamat',
        header: 'Alamat',
        enableSorting: false,
        accessorFn: (r) => r.siswa?.alamat ?? '',
        cell: ({ row }) => (
          <span className="text-xs text-slate-500">{row.original.siswa?.alamat ?? '—'}</span>
        ),
      },
      {
        id: 'catatan',
        header: 'Catatan Transaksi',
        enableSorting: false,
        accessorKey: 'catatan',
        cell: ({ row }) => (
          <span className="text-xs text-slate-500">{row.original.catatan ?? '—'}</span>
        ),
      },
      {
        id: 'catatanSiswa',
        header: 'Catatan Siswa',
        enableSorting: false,
        accessorFn: (r) => r.siswa?.catatan ?? '',
        cell: ({ row }) => (
          <span className="text-xs text-slate-500">{row.original.siswa?.catatan || '—'}</span>
        ),
      },
    ],
    [meta?.page, page, limit],
  );

  const table = useReactTable({
    data: rows,
    columns,
    state: { sorting, columnVisibility },
    onSortingChange: (updater) => {
      setSorting(updater);
      setPage(1);
    },
    onColumnVisibilityChange: setColumnVisibility,
    getCoreRowModel: getCoreRowModel(),
    // Pengurutan dilakukan server atas SELURUH data (bukan hanya halaman ini),
    // jadi hanya kolom yang didukung server yang bisa diklik.
    manualSorting: true,
    enableSortingRemoval: false,
    manualPagination: true,
  });

  const [exporting, setExporting] = useState<'excel' | 'pdf' | null>(null);

  async function onExport(format: 'excel' | 'pdf') {
    if (exporting) return;
    setExporting(format);
    try {
      const qs = new URLSearchParams(
        Object.entries(activeFilters)
          .filter(([k]) => k !== 'page' && k !== 'limit')
          .map(([k, v]) => [k, String(v)]),
      );
      const tagihan = filters.mode === 'tagihan';
      const endpoint = tagihan
        ? '/api/v1/rekonsiliasi/tagihan/export-excel'
        : format === 'excel'
          ? '/api/v1/rekonsiliasi/export-excel'
          : '/api/v1/rekonsiliasi/export-pdf';
      const ext = format === 'excel' ? 'xlsx' : 'pdf';
      const res = await fetch(`${endpoint}?${qs.toString()}`);
      if (!res.ok) {
        throw new Error(await readErrorMessage(res, 'Gagal mengunduh'));
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${tagihan ? 'semua-tagihan' : 'rekonsiliasi'}-${hariIniWita()}.${ext}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success(`${format === 'excel' ? 'Excel' : 'PDF'} berhasil diunduh.`);
    } catch (err) {
      toast.error(
        err instanceof Error && err.message
          ? err.message
          : `Gagal mengunduh ${format === 'excel' ? 'Excel' : 'PDF'}.`,
      );
    } finally {
      setExporting(null);
    }
  }

  const isTagihan = filters.mode === 'tagihan';
  const satuan = isTagihan ? 'tagihan' : 'transaksi';

  function changeMode(mode: Mode) {
    // Pilihan status berbeda antar mode, jadi status direset.
    setFilters((f) => ({ ...f, mode, status: '' }));
    setColumnVisibility((v) => ({ ...v, ditagihBpd: mode === 'tagihan' }));
    setSorting(
      mode === 'tagihan' ? [{ id: 'nis', desc: false }] : [{ id: 'tanggalTransaksi', desc: false }],
    );
    setSelectedRow(null);
    setPage(1);
  }

  const hasFilters =
    !!search ||
    !!filters.angkatan ||
    !!filters.rombelId ||
    !!filters.tahunAjaranId ||
    !!filters.year ||
    !!filters.month ||
    !!filters.kodeCabang ||
    !!filters.status ||
    filters.duplikat;

  function resetFilters() {
    setFilters((f) => ({ ...INIT_FILTERS, mode: f.mode }));
    setSearch('');
    setPage(1);
  }

  // 2019 s.d. tiga tahun ke depan (pelunasan bisa mencakup periode mendatang).
  const years = useMemo(() => {
    const last = Number(hariIniWita().slice(0, 4)) + 3;
    return Array.from({ length: last - 2019 + 1 }, (_, i) => 2019 + i);
  }, []);
  const totalRecords = meta?.total ?? 0;
  const totalPages = meta?.totalPages ?? 1;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Data Rekonsiliasi"
        description={
          isError
            ? 'Data gagal dimuat.'
            : `${formatAngka(totalRecords)} ${satuan}${hasFilters ? ' sesuai filter' : ' tercatat'}`
        }
        actions={
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => refetch()}>
              <RefreshCw className={cn('h-4 w-4', isFetching && 'animate-spin')} aria-hidden="true" />
              Muat Ulang
            </Button>
            {isTagihan ? null : (
              <Button
                variant="outline"
                size="sm"
                onClick={() => onExport('pdf')}
                disabled={exporting !== null}
                title="Unduh PDF sesuai filter yang sedang aktif"
              >
                {exporting === 'pdf' ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <FileDown className="h-4 w-4" aria-hidden="true" />
                )}
                PDF
              </Button>
            )}
            <Button
              size="sm"
              onClick={() => onExport('excel')}
              disabled={exporting !== null}
              title="Unduh Excel sesuai filter yang sedang aktif"
            >
              {exporting === 'excel' ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
              )}
              Excel
            </Button>
          </div>
        }
      />

      {/* Filters */}
      <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-[170px]">
            <label htmlFor="rekon-f-mode" className="mb-1 block text-xs text-slate-500">Data</label>
            <Select value={filters.mode} onValueChange={(v) => changeMode(v as Mode)}>
              <SelectTrigger id="rekon-f-mode">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="transaksi">Transaksi</SelectItem>
                <SelectItem value="tagihan">Semua tagihan</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="relative min-w-[240px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Cari NIS, nama, atau no. bukti"
              className="pl-9"
              aria-label="Cari transaksi: ketik angka untuk cari NIS, atau teks untuk cari nama/nomor bukti"
            />
          </div>

          <div className="w-[140px]">
            <label htmlFor="rekon-f-angkatan" className="mb-1 block text-xs text-slate-500">Angkatan</label>
            <Select
              value={filters.angkatan || 'all'}
              onValueChange={(v) => {
                setFilters((f) => ({ ...f, angkatan: v === 'all' ? '' : v }));
                setPage(1);
              }}
            >
              <SelectTrigger id="rekon-f-angkatan">
                <SelectValue placeholder="Semua" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Semua</SelectItem>
                {years.map((y) => (
                  <SelectItem key={y} value={String(y)}>
                    {y}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="w-[180px]">
            <label htmlFor="rekon-f-ta" className="mb-1 block text-xs text-slate-500">Tahun Ajaran</label>
            <Select
              value={filters.tahunAjaranId || 'all'}
              onValueChange={(v) => {
                setFilters((f) => ({ ...f, tahunAjaranId: v === 'all' ? '' : v }));
                setPage(1);
              }}
            >
              <SelectTrigger id="rekon-f-ta">
                <SelectValue placeholder="Semua" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Semua</SelectItem>
                {taList?.map((ta) => (
                  <SelectItem key={ta.id} value={ta.id}>
                    {ta.kode}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="w-[120px]">
            <label htmlFor="rekon-f-tahun" className="mb-1 block text-xs text-slate-500">Tahun Periode</label>
            <Select
              value={filters.year || 'all'}
              onValueChange={(v) => {
                setFilters((f) => ({ ...f, year: v === 'all' ? '' : v }));
                setPage(1);
              }}
            >
              <SelectTrigger id="rekon-f-tahun">
                <SelectValue placeholder="Semua" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Semua</SelectItem>
                {years.map((y) => (
                  <SelectItem key={y} value={String(y)}>
                    {y}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="w-[140px]">
            <label htmlFor="rekon-f-bulan" className="mb-1 block text-xs text-slate-500">Bulan Periode</label>
            <Select
              value={filters.month || 'all'}
              onValueChange={(v) => {
                setFilters((f) => ({ ...f, month: v === 'all' ? '' : v }));
                setPage(1);
              }}
            >
              <SelectTrigger id="rekon-f-bulan">
                <SelectValue placeholder="Semua" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Semua</SelectItem>
                {MONTHS_ID.map((m, i) => (
                  <SelectItem key={i + 1} value={String(i + 1)}>
                    {m}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {isTagihan ? null : (
            <div className="w-[120px]">
              <label htmlFor="rekon-f-cabang" className="mb-1 block text-xs text-slate-500">
                Cabang
              </label>
              <Input
                id="rekon-f-cabang"
                value={filters.kodeCabang}
                onChange={(e) => {
                  setFilters((f) => ({ ...f, kodeCabang: e.target.value }));
                  setPage(1);
                }}
                placeholder="EB / GAPURA"
              />
            </div>
          )}

          <div className="w-[160px]">
            <label htmlFor="rekon-f-status" className="mb-1 block text-xs text-slate-500">Status</label>
            <Select
              value={filters.status || 'all'}
              onValueChange={(v) => {
                setFilters((f) => ({ ...f, status: v === 'all' ? '' : v }));
                setPage(1);
              }}
            >
              <SelectTrigger id="rekon-f-status">
                <SelectValue placeholder="Semua" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Semua</SelectItem>
                <SelectItem value="TERBAYAR">Terbayar</SelectItem>
                {isTagihan ? (
                  <>
                    <SelectItem value="BELUM">Belum terbayar</SelectItem>
                    <SelectItem value="KERINGANAN">Keringanan</SelectItem>
                    <SelectItem value="PELUNASAN">Pelunasan</SelectItem>
                  </>
                ) : (
                  <SelectItem value="DIBATALKAN">Dibatalkan</SelectItem>
                )}
              </SelectContent>
            </Select>
          </div>

          {isTagihan ? null : (
            <label className="flex items-center gap-2 text-xs text-slate-600">
              <Checkbox
                checked={filters.duplikat}
                onCheckedChange={(v) => {
                  setFilters((f) => ({ ...f, duplikat: v === true }));
                  setPage(1);
                }}
              />
              Hanya duplikat bayar
            </label>
          )}

          {hasFilters ? (
            <Button variant="ghost" size="sm" onClick={resetFilters}>
              <X className="h-4 w-4" aria-hidden="true" />
              Hapus Filter
            </Button>
          ) : null}

          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" size="sm">
                <Columns3 className="h-4 w-4" aria-hidden="true" />
                Kolom
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-56">
              <div className="space-y-2">
                <p className="text-xs font-medium text-slate-700">Tampilkan kolom</p>
                {table.getAllLeafColumns().map((col) => (
                  <label
                    key={col.id}
                    className="flex items-center gap-2 text-sm text-slate-700"
                  >
                    <Checkbox
                      checked={col.getIsVisible()}
                      onCheckedChange={(v) => col.toggleVisibility(!!v)}
                    />
                    {typeof col.columnDef.header === 'string' ? col.columnDef.header : col.id}
                  </label>
                ))}
              </div>
            </PopoverContent>
          </Popover>
        </div>
        {isTagihan ? (
          <p className="text-xs text-slate-500">
            Satu baris per siswa per bulan iuran (36 bulan sejak Juli tahun angkatan), baik yang
            sudah terbayar maupun belum. Bulan yang belum jatuh tempo tidak ditampilkan sebagai belum
            terbayar. Tombol Excel mengunduh seluruh baris sesuai filter.
          </p>
        ) : null}
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        {/* Satu kontainer gulir (vertikal + horizontal) supaya header tetap terlihat. */}
        <div
          className="max-h-[calc(100vh-16rem)] min-h-[16rem] overflow-auto"
          tabIndex={0}
          role="region"
          aria-label="Tabel transaksi — gulir untuk melihat kolom lain"
        >
          <table className="w-full min-w-max caption-bottom border-separate border-spacing-0 text-sm">
            <caption className="sr-only">
              Daftar transaksi pembayaran. Tekan Enter pada sebuah baris untuk membuka detail dan catatan siswa.
            </caption>
            <TableHeader>
              {table.getHeaderGroups().map((group) => {
                // Compute cumulative left offsets for sticky columns from actual visible sizes.
                let acc = 0;
                const stickyOffsets: number[] = [];
                group.headers.slice(0, 3).forEach((h) => {
                  stickyOffsets.push(acc);
                  acc += h.getSize() || 0;
                });
                return (
                  <TableRow key={group.id} className="bg-slate-50">
                    {group.headers.map((header, idx) => {
                      const size = header.getSize();
                      const isSticky = idx <= 2;
                      const leftOffset = isSticky ? stickyOffsets[idx] : undefined;
                      const canSort = header.column.getCanSort() && SERVER_SORTABLE.has(header.column.id);
                      const sorted = header.column.getIsSorted();
                      const label = header.isPlaceholder
                        ? null
                        : flexRender(header.column.columnDef.header, header.getContext());
                      return (
                        <TableHead
                          key={header.id}
                          scope="col"
                          style={{
                            width: size ? `${size}px` : undefined,
                            minWidth: size ? `${size}px` : undefined,
                            maxWidth: size ? `${size}px` : undefined,
                            ...(isSticky ? ({ '--sticky-left': `${leftOffset ?? 0}px` } as CSSProperties) : {}),
                          }}
                          aria-sort={
                            canSort
                              ? sorted === 'asc'
                                ? 'ascending'
                                : sorted === 'desc'
                                  ? 'descending'
                                  : 'none'
                              : undefined
                          }
                          className={cn(
                            // Header selalu menempel di atas; 3 kolom pertama juga menempel di kiri (mulai layar md).
                            'sticky top-0 z-20 h-9 whitespace-nowrap border-b border-slate-200 bg-slate-50 px-3 text-xs font-semibold uppercase tracking-wide text-slate-700',
                            isSticky && 'md:left-[var(--sticky-left)] md:z-30',
                            idx === 2 &&
                              'md:border-r md:border-slate-200 md:shadow-[2px_0_4px_-2px_rgba(15,23,42,0.08)]',
                          )}
                        >
                          {canSort ? (
                            <button
                              type="button"
                              onClick={header.column.getToggleSortingHandler()}
                              className="-mx-1 inline-flex items-center gap-1 rounded px-1 py-0.5 uppercase hover:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              title="Urutkan seluruh data berdasarkan kolom ini"
                            >
                              {label}
                              {sorted === 'asc' ? (
                                <ArrowUp className="h-3 w-3" aria-hidden="true" />
                              ) : sorted === 'desc' ? (
                                <ArrowDown className="h-3 w-3" aria-hidden="true" />
                              ) : (
                                <ArrowUpDown className="h-3 w-3 text-slate-300" aria-hidden="true" />
                              )}
                            </button>
                          ) : (
                            label
                          )}
                        </TableHead>
                      );
                    })}
                  </TableRow>
                );
              })}
            </TableHeader>
            <TableBody>
              {isLoading ? (
                Array.from({ length: 8 }).map((_, i) => (
                  <TableRow key={`s-${i}`}>
                    {table.getVisibleLeafColumns().map((c) => (
                      <TableCell key={c.id}>
                        <Skeleton className="h-4 w-full" />
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              ) : isError ? (
                <TableRow>
                  <TableCell colSpan={table.getVisibleLeafColumns().length} className="h-40 text-center">
                    <div
                      role="alert"
                      className="flex flex-col items-center gap-2 py-6 text-sm text-slate-600"
                    >
                      <AlertTriangle className="h-8 w-8 text-destructive" aria-hidden="true" />
                      <p className="font-medium text-slate-900">Data {satuan} gagal dimuat</p>
                      <p className="max-w-md text-xs text-slate-500">
                        {error instanceof Error ? error.message : 'Terjadi kesalahan.'} Ini bukan berarti
                        tidak ada {satuan}.
                      </p>
                      <Button variant="outline" size="sm" onClick={() => void refetch()}>
                        <RefreshCw className="h-4 w-4" aria-hidden="true" />
                        Coba Lagi
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ) : rows.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={table.getVisibleLeafColumns().length}
                    className="h-40 text-center"
                  >
                    <div className="flex flex-col items-center gap-2 py-6 text-sm text-slate-500">
                      <Inbox className="h-8 w-8 text-slate-300" aria-hidden="true" />
                      {hasFilters ? `Tidak ada ${satuan} yang cocok dengan filter.` : `Belum ada ${satuan}.`}
                      {hasFilters ? (
                        <Button variant="outline" size="sm" onClick={resetFilters}>
                          Hapus Filter
                        </Button>
                      ) : null}
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                table.getRowModel().rows.map((row) => {
                  // Compute cumulative left offsets for sticky columns from actual visible sizes.
                  let acc = 0;
                  const stickyOffsets: number[] = [];
                  row.getVisibleCells().slice(0, 3).forEach((c) => {
                    stickyOffsets.push(acc);
                    acc += c.column.getSize() || 0;
                  });
                  const siswa = row.original.siswa;
                  return (
                    <TableRow
                      key={row.id}
                      className="group cursor-pointer focus-visible:outline-none"
                      tabIndex={0}
                      aria-label={`Buka detail ${siswa?.nama ?? 'transaksi'}${siswa?.nis ? ` (NIS ${siswa.nis})` : ''}, ${fmtPeriode(row.original.periodYear, row.original.periodMonth)}`}
                      onClick={() => setSelectedRow(row.original)}
                      onKeyDown={(e) => {
                        if (e.target !== e.currentTarget) return;
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedRow(row.original);
                        }
                      }}
                    >
                      {row.getVisibleCells().map((cell, idx) => {
                        const size = cell.column.getSize();
                        const isSticky = idx <= 2;
                        const leftOffset = isSticky ? stickyOffsets[idx] : undefined;
                        return (
                          <TableCell
                            key={cell.id}
                            style={{
                              width: size ? `${size}px` : undefined,
                              minWidth: size ? `${size}px` : undefined,
                              maxWidth: size ? `${size}px` : undefined,
                              ...(isSticky ? ({ '--sticky-left': `${leftOffset ?? 0}px` } as CSSProperties) : {}),
                            }}
                            className={cn(
                              'border-b border-slate-100 px-3 py-1.5 text-sm group-hover:bg-slate-50 group-focus-visible:bg-slate-100',
                              isSticky && 'bg-white md:sticky md:left-[var(--sticky-left)] md:z-10',
                              idx === 2 &&
                                'md:border-r md:border-slate-200 md:shadow-[2px_0_4px_-2px_rgba(15,23,42,0.08)]',
                            )}
                          >
                            {flexRender(cell.column.columnDef.cell, cell.getContext())}
                          </TableCell>
                        );
                      })}
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </table>
        </div>

        {/* Footer: totals + pagination */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 bg-slate-50/50 px-4 py-3 text-xs text-slate-600">
          <div className="flex flex-wrap items-center gap-5">
            <span>
              <strong className="text-slate-900">{rows.length}</strong> baris di halaman ini
              {totalRecords > 0 ? ` dari ${formatAngka(totalRecords)} total` : ''}
            </span>
            {isTagihan ? (
              (['TERBAYAR', 'BELUM'] as const).map((st) => {
                const r = data?.ringkasan?.find((x) => x.status === st);
                return (
                  <span key={st} className="font-mono">
                    {STATUS_BADGE[st].label} (sesuai filter):{' '}
                    <strong className="text-slate-900">
                      {formatAngka(r?.jumlah ?? 0)} · {fmtRupiah(r?.nominal ?? 0)}
                    </strong>
                  </span>
                );
              })
            ) : (
              <span className="font-mono">
                Total tagihan (halaman ini):{' '}
                <strong className="text-slate-900">{fmtRupiah(totalAmount)}</strong>
              </span>
            )}
            {totalBiaya > 0 ? (
              <span className="font-mono">
                Biaya admin (halaman ini):{' '}
                <strong className="text-slate-900">{fmtRupiah(totalBiaya)}</strong>
              </span>
            ) : null}
          </div>

          <div className="flex items-center gap-3">
            <Select value={String(limit)} onValueChange={(v) => { setLimit(Number(v)); setPage(1); }}>
              <SelectTrigger className="h-8 w-[100px]" aria-label="Jumlah baris per halaman">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[25, 50, 100, 200].map((n) => (
                  <SelectItem key={n} value={String(n)}>
                    {n} / hal
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <span className="tabular-nums">
              Halaman {meta?.page ?? page} dari {Math.max(totalPages, 1)}
            </span>
            <Button
              variant="outline"
              size="sm"
              className="h-8 w-8 p-0"
              disabled={(meta?.page ?? page) <= 1 || isFetching}
              onClick={() => setPage(1)}
              aria-label="Halaman pertama"
              title="Halaman pertama"
            >
              <ChevronsLeft className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 w-8 p-0"
              disabled={(meta?.page ?? page) <= 1 || isFetching}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              aria-label="Halaman sebelumnya"
              title="Halaman sebelumnya"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 w-8 p-0"
              disabled={(meta?.page ?? page) >= totalPages || isFetching}
              onClick={() => setPage((p) => p + 1)}
              aria-label="Halaman berikutnya"
              title="Halaman berikutnya"
            >
              {isFetching ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              )}
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 w-8 p-0"
              disabled={(meta?.page ?? page) >= totalPages || isFetching || totalPages < 1}
              onClick={() => setPage(totalPages)}
              aria-label="Halaman terakhir"
              title="Halaman terakhir — cek transaksi terbaru"
            >
              <ChevronsRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </div>

      <SiswaDetailPanel row={selectedRow} onClose={() => setSelectedRow(null)} />
    </div>
  );
}
