'use client';

import { type ColumnDef } from '@tanstack/react-table';
import { AlertCircle, ChevronLeft, ChevronRight, Loader2, Plus, RotateCcw, Search, SearchX, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';

import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { FormFieldWrapper } from '@/components/forms/form-field-wrapper';
import { SiswaCombobox } from '@/components/combobox/siswa-combobox';
import { CurrencyInput } from '@/components/inputs/currency-input';
import { PageHeader } from '@/components/layouts/page-header';
import { DataTable } from '@/components/tables/data-table';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  useRefundCreate,
  useRefundDelete,
  useRefundList,
  type RefundDto,
} from '@/hooks/use-refund';
import { usePembayaranList } from '@/hooks/use-pembayaran';
import type { SiswaSearchItem } from '@/hooks/use-siswa-search';
import type { RefundFilterInput } from '@/lib/validators/refund.schema';
import { useDebounce } from '@/hooks/use-debounce';
import {
  formatPeriode,
  formatRupiah,
  formatTanggalNaif,
  hariIniWita,
} from '@/lib/format';

// ─── Helpers ─────────────────────────────────────────────────────────────────

const PAGE_SIZE = 20;
const TANPA_PEMBAYARAN = '__none__';

/** `tanggal` refund datang sebagai "YYYY-MM-DD" (tanggal naif). */
function formatTanggal(iso: string): string {
  return formatTanggalNaif(`${iso.slice(0, 10)}T00:00:00.000Z`);
}

function periodLabel(year: number, month: number): string {
  return formatPeriode(year, month, true);
}

// ─── Refund Form (inline dialog) ─────────────────────────────────────────────

interface RefundFormState {
  siswaId: string;
  pembayaranId: string;
  amount: number | null;
  alasan: string;
  tanggal: string;
  noBukti: string;
}

interface RefundFormProps {
  onSubmit: (payload: {
    siswaId: string;
    pembayaranId?: string;
    amount: number;
    alasan: string;
    tanggal: Date;
    noBukti?: string;
  }) => Promise<void>;
  onCancel: () => void;
  isSubmitting?: boolean;
}

function RefundForm({ onSubmit, onCancel, isSubmitting }: RefundFormProps) {
  const [form, setForm] = useState<RefundFormState>({
    siswaId: '',
    pembayaranId: '',
    amount: null,
    alasan: '',
    tanggal: hariIniWita(),
    noBukti: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Pembayaran siswa terpilih saja — tidak memuat apa pun sebelum siswa dipilih,
  // dan pembayaran yang sudah dibatalkan tidak ditawarkan.
  const { data: pembayaranData, isLoading: pembayaranLoading } = usePembayaranList(
    {
      siswaId: form.siswaId || undefined,
      status: 'TERBAYAR',
      limit: 100,
      sortBy: 'tanggalTransaksi',
      sortOrder: 'desc',
    },
    { enabled: !!form.siswaId },
  );
  const pembayaranList = form.siswaId ? (pembayaranData?.items ?? []) : [];
  const pembayaranTerpilih = pembayaranList.find((p) => p.id === form.pembayaranId) ?? null;
  const batasRefund = pembayaranTerpilih ? Number(pembayaranTerpilih.amount) : null;

  function set<K extends keyof RefundFormState>(key: K, value: RefundFormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => ({ ...prev, [key]: '' }));
  }

  function handleSiswaChange(id: string, _siswa: SiswaSearchItem | null) {
    setForm((prev) => ({ ...prev, siswaId: id, pembayaranId: '' }));
    setErrors((prev) => ({ ...prev, siswaId: '' }));
  }

  function validate(): boolean {
    const next: Record<string, string> = {};
    if (!form.siswaId) next.siswaId = 'Pilih siswa terlebih dahulu.';
    if (form.amount === null || form.amount <= 0) next.amount = 'Jumlah refund harus lebih dari 0.';
    else if (batasRefund !== null && form.amount > batasRefund) {
      next.amount = `Jumlah refund melebihi nominal pembayaran terkait (${formatRupiah(batasRefund)}).`;
    }
    if (!form.alasan.trim() || form.alasan.trim().length < 5) next.alasan = 'Alasan minimal 5 karakter.';
    if (!form.tanggal) next.tanggal = 'Tanggal wajib diisi.';
    else if (form.tanggal > hariIniWita()) next.tanggal = 'Tanggal tidak boleh di masa depan.';
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!validate() || form.amount === null) return;
    await onSubmit({
      siswaId: form.siswaId,
      pembayaranId: form.pembayaranId || undefined,
      amount: form.amount,
      alasan: form.alasan.trim(),
      tanggal: new Date(`${form.tanggal}T00:00:00.000Z`),
      noBukti: form.noBukti.trim() || undefined,
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <FormFieldWrapper label="Siswa" required error={errors.siswaId}>
        <SiswaCombobox value={form.siswaId} onChange={handleSiswaChange} />
      </FormFieldWrapper>

      <FormFieldWrapper
        label="Pembayaran terkait"
        hint="Boleh dikosongkan. Pilih jika refund berkaitan dengan satu pembayaran tertentu (hanya pembayaran berstatus Terbayar yang ditampilkan)."
      >
        <Select
          value={form.pembayaranId || undefined}
          onValueChange={(v) => set('pembayaranId', v === TANPA_PEMBAYARAN ? '' : v)}
          disabled={!form.siswaId || pembayaranLoading || pembayaranList.length === 0}
        >
          <SelectTrigger aria-label="Pembayaran terkait">
            <SelectValue
              placeholder={
                !form.siswaId
                  ? 'Pilih siswa dahulu'
                  : pembayaranLoading
                    ? 'Memuat pembayaran…'
                    : pembayaranList.length === 0
                      ? 'Siswa ini belum punya pembayaran'
                      : 'Pilih pembayaran…'
              }
            />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={TANPA_PEMBAYARAN}>— Tidak terkait pembayaran —</SelectItem>
            {pembayaranList.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {periodLabel(p.periodYear, p.periodMonth)} — {formatRupiah(p.amount)} — dibayar{' '}
                {formatTanggalNaif(p.tanggalTransaksi)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FormFieldWrapper>

      <FormFieldWrapper
        label="Jumlah refund"
        required
        error={errors.amount}
        hint={batasRefund !== null ? `Maksimal ${formatRupiah(batasRefund)} (nominal pembayaran terkait).` : undefined}
      >
        <CurrencyInput value={form.amount} onChange={(v) => set('amount', v)} />
      </FormFieldWrapper>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormFieldWrapper label="Tanggal" required error={errors.tanggal}>
          <Input
            type="date"
            max={hariIniWita()}
            value={form.tanggal}
            onChange={(e) => set('tanggal', e.target.value)}
          />
        </FormFieldWrapper>

        <FormFieldWrapper label="No. bukti" hint="Boleh dikosongkan.">
          <Input
            value={form.noBukti}
            onChange={(e) => set('noBukti', e.target.value)}
            placeholder="mis. RFD-20261118-001"
            maxLength={64}
          />
        </FormFieldWrapper>
      </div>

      <FormFieldWrapper label="Alasan" required error={errors.alasan} hint="Min. 5, maks. 500 karakter.">
        <Textarea
          value={form.alasan}
          onChange={(e) => set('alasan', e.target.value)}
          rows={3}
          maxLength={500}
          placeholder="Jelaskan alasan kelebihan bayar atau pengembalian dana…"
        />
      </FormFieldWrapper>

      <div className="flex items-center justify-end gap-2 pt-2">
        <Button type="button" variant="outline" onClick={onCancel} disabled={isSubmitting}>
          Batal
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden="true" /> : null}
          Simpan Refund
        </Button>
      </div>
    </form>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function RefundPage() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const q = debouncedSearch.trim();
  const [formOpen, setFormOpen] = useState(false);
  const [toDelete, setToDelete] = useState<RefundDto | null>(null);

  // Pencarian dilakukan di server (seluruh data), bukan menyaring 20 baris
  // yang sedang tampil. Kata kunci berubah → kembali ke halaman 1.
  useEffect(() => {
    setPage(1);
  }, [q]);

  const filter = useMemo<Partial<RefundFilterInput>>(
    () => ({ limit: PAGE_SIZE, page, q: q || undefined }),
    [page, q],
  );
  const { data, isLoading, isFetching, isError, error, refetch } = useRefundList(filter);

  const rows = data?.data ?? [];
  const total = data?.meta?.total ?? rows.length;
  const totalPages = data?.meta?.totalPages ?? 1;
  const currentPage = page;

  useEffect(() => {
    const last = data?.meta?.totalPages;
    if (last !== undefined && page > last) setPage(Math.max(1, last));
  }, [data?.meta?.totalPages, page]);

  const createMutation = useRefundCreate({
    onError: (err) => toast.error(err.message),
    onSuccess: () => {
      toast.success('Refund dicatat.');
      setFormOpen(false);
    },
  });

  const deleteMutation = useRefundDelete({
    onError: (err) => toast.error(err.message),
    onSuccess: () => {
      toast.success('Refund dihapus.');
      setToDelete(null);
    },
  });

  const columns = useMemo<ColumnDef<RefundDto>[]>(
    () => [
      {
        header: 'Tanggal',
        accessorKey: 'tanggal',
        cell: ({ row }) => (
          <span className="text-sm">{formatTanggal(row.original.tanggal)}</span>
        ),
      },
      {
        header: 'Siswa',
        id: 'siswa',
        accessorFn: (r) => r.siswa?.nama ?? '',
        cell: ({ row }) => (
          <div className="flex flex-col">
            <span className="font-medium text-slate-900">{row.original.siswa?.nama ?? '-'}</span>
            <span className="font-mono text-xs text-slate-500">{row.original.siswa?.nis ?? '-'}</span>
          </div>
        ),
      },
      {
        header: 'Pembayaran terkait',
        accessorKey: 'pembayaranId',
        cell: ({ row }) => {
          const p = row.original.pembayaran;
          if (!p) return <span className="text-xs text-slate-400">—</span>;
          return (
            <span className="text-xs text-slate-600">
              {periodLabel(p.periodYear, p.periodMonth)} · {formatRupiah(p.amount)}
            </span>
          );
        },
      },
      {
        header: 'Jumlah',
        accessorKey: 'amount',
        cell: ({ row }) => (
          <span className="block text-right font-mono text-sm font-medium font-tabular text-slate-900">
            {formatRupiah(row.original.amount)}
          </span>
        ),
      },
      {
        header: 'Alasan',
        accessorKey: 'alasan',
        cell: ({ row }) => (
          <span className="max-w-xs truncate text-sm text-slate-700" title={row.original.alasan}>
            {row.original.alasan}
          </span>
        ),
      },
      {
        header: 'No. Bukti',
        accessorKey: 'noBukti',
        cell: ({ row }) => (
          <span className="font-mono text-xs text-slate-600">{row.original.noBukti ?? '-'}</span>
        ),
      },
      {
        id: 'actions',
        header: () => <span className="sr-only">Aksi</span>,
        enableSorting: false,
        cell: ({ row }) => (
          <div className="flex items-center justify-end gap-1">
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-slate-500 hover:text-destructive"
              onClick={() => setToDelete(row.original)}
              aria-label={`Hapus refund ${row.original.siswa?.nama ?? ''} ${formatTanggal(row.original.tanggal)}`}
              title="Hapus refund"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        ),
      },
    ],
    [],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Refund / Kelebihan Bayar"
        description="Catat pengembalian dana karena kelebihan pembayaran siswa."
        actions={
          <Button onClick={() => setFormOpen(true)}>
            <Plus className="mr-1 h-4 w-4" aria-hidden="true" />
            Tambah Refund
          </Button>
        }
      />

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
        <Input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari NIS atau nama siswa (seluruh data refund)"
          className="pl-9"
          aria-label="Cari refund berdasarkan NIS atau nama siswa"
        />
      </div>

      {isError ? (
        <div
          role="alert"
          className="flex flex-col items-center gap-3 rounded-md border border-destructive/30 bg-destructive/5 py-10 text-center text-sm"
        >
          <AlertCircle className="h-8 w-8 text-destructive" aria-hidden="true" />
          <p className="font-medium text-destructive">Gagal memuat data refund</p>
          <p className="text-slate-600">{error instanceof Error ? error.message : 'Coba lagi beberapa saat.'}</p>
          <Button variant="outline" size="sm" onClick={() => void refetch()}>
            Coba lagi
          </Button>
        </div>
      ) : (
        <DataTable
          columns={columns}
          data={rows}
          isLoading={isLoading}
          serverPaginated
          emptyState={
            q ? (
              <div className="flex flex-col items-center gap-2 py-8 text-sm text-slate-500">
                <SearchX className="h-8 w-8 text-slate-300" aria-hidden="true" />
                Tidak ada refund untuk &ldquo;{q}&rdquo;. Pencarian ini sudah mencakup seluruh data.
              </div>
            ) : (
              <div className="flex flex-col items-center gap-2 py-8 text-sm text-slate-500">
                <RotateCcw className="h-8 w-8 text-slate-300" aria-hidden="true" />
                Belum ada catatan refund.
              </div>
            )
          }
        />
      )}

      {!isError && !isLoading ? (
        <p className="text-xs text-slate-500" aria-live="polite">
          {total.toLocaleString('id-ID')} refund{q ? ` cocok dengan "${q}"` : ''}
          {isFetching ? ' · memperbarui…' : ''}
        </p>
      ) : null}

      {!isError && totalPages > 1 && (
        <div className="flex items-center justify-end gap-3 text-sm text-slate-600">
          <Button
            variant="outline"
            size="sm"
            className="h-8 w-8 p-0"
            disabled={currentPage <= 1 || isLoading}
            onClick={() => setPage(currentPage - 1)}
            aria-label="Halaman sebelumnya"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </Button>
          <span className="tabular-nums">Halaman {currentPage} dari {totalPages}</span>
          <Button
            variant="outline"
            size="sm"
            className="h-8 w-8 p-0"
            disabled={currentPage >= totalPages || isLoading}
            onClick={() => setPage(currentPage + 1)}
            aria-label="Halaman berikutnya"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      )}

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Tambah Refund</DialogTitle>
            <DialogDescription>
              Catat pengembalian dana karena kelebihan bayar. Pilih pembayaran terkait jika ada.
            </DialogDescription>
          </DialogHeader>
          <RefundForm
            onSubmit={async (payload) => { await createMutation.mutateAsync(payload); }}
            onCancel={() => setFormOpen(false)}
            isSubmitting={createMutation.isPending}
          />
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(open) => { if (!open) setToDelete(null); }}
        title="Hapus catatan refund?"
        description={
          toDelete ? (
            <span>
              Refund <span className="font-semibold">{toDelete.siswa?.nama ?? '—'}</span> sebesar{' '}
              <span className="font-semibold">{formatRupiah(toDelete.amount)}</span> tertanggal{' '}
              <span className="font-semibold">{formatTanggal(toDelete.tanggal)}</span> akan dihapus dari
              daftar dan tidak lagi dihitung di laporan.
            </span>
          ) : null
        }
        confirmLabel="Hapus refund"
        variant="destructive"
        isLoading={deleteMutation.isPending}
        onConfirm={async () => { if (toDelete) await deleteMutation.mutateAsync(toDelete.id); }}
      />
    </div>
  );
}
