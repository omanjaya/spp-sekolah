'use client';

import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams, useRouter, usePathname } from 'next/navigation';
import { AlertCircle, Filter, FileSpreadsheet, Loader2, Search, Paperclip, FileCheck, ExternalLink, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';

import { PageHeader } from '@/components/layouts/page-header';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { usePembayaranList } from '@/hooks/use-pembayaran';
import { useTahunAjaranList } from '@/hooks/use-tahun-ajaran';
import type { PembayaranDto } from '@/services/pembayaran.service';
import { useDebounce } from '@/hooks/use-debounce';
import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import {
  NAMA_BULAN,
  SUMBER_PEMBAYARAN_LABEL,
  formatPeriode,
  formatRupiah,
  formatTanggalNaif,
  hariIniWita,
  periodeSekarangWita,
} from '@/lib/format';

/** Nilai penanda "tanpa filter" — Radix Select menolak item ber-value kosong. */
const ALL = 'ALL';

function StatusBadge({ status }: { status: string }) {
  if (status === 'DIBATALKAN') {
    return <Badge variant="destructive">Dibatalkan</Badge>;
  }
  return <Badge variant="success">Terbayar</Badge>;
}

// ─── Upload Bukti Dialog ────────────────────────────────────────────────────

interface UploadBuktiDialogProps {
  pembayaran: PembayaranDto | null;
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

function UploadBuktiDialog({ pembayaran, open, onClose, onSuccess }: UploadBuktiDialogProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!pembayaran) return null;

  const hasBukti = !!pembayaran.buktiUrl;

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    setSelectedFile(file);
  }

  async function handleUpload() {
    if (!selectedFile || !pembayaran) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', selectedFile);
      const res = await fetch(`/api/v1/pembayaran/${pembayaran.id}/upload-bukti`, {
        method: 'POST',
        body: fd,
        credentials: 'include',
      });
      const json = await res.json() as { success: boolean; error?: { message: string } };
      if (!res.ok || !json.success) {
        throw new Error(json.error?.message ?? `Gagal mengunggah (${res.status})`);
      }
      toast.success('Bukti berhasil diunggah.');
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      onSuccess();
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal mengunggah bukti.');
    } finally {
      setUploading(false);
    }
  }

  async function handleDelete() {
    if (!pembayaran) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/v1/pembayaran/${pembayaran.id}/upload-bukti`, {
        method: 'DELETE',
        credentials: 'include',
      });
      const json = await res.json() as { success: boolean; error?: { message: string } };
      if (!res.ok || !json.success) {
        throw new Error(json.error?.message ?? `Gagal hapus (${res.status})`);
      }
      toast.success('Bukti berhasil dihapus.');
      setConfirmDelete(false);
      onSuccess();
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal menghapus bukti.');
    } finally {
      setDeleting(false);
    }
  }

  const isLoading = uploading || deleting;

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v && !isLoading) onClose(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Bukti Bayar</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 pt-1">
          {/* Siswa info */}
          <div className="rounded-md bg-slate-50 px-3 py-2 text-sm">
            <div className="font-medium text-slate-800">{pembayaran.siswa?.nama ?? '—'}</div>
            <div className="font-mono text-xs text-slate-500">
              {pembayaran.siswa?.nis ?? '—'} &middot; {formatPeriode(pembayaran.periodYear, pembayaran.periodMonth)}
            </div>
          </div>

          {/* Existing bukti */}
          {hasBukti && (
            <div className="rounded-md border border-success/30 bg-success/10 p-3 text-sm">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-success">
                  <FileCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="font-medium">Bukti sudah ada</span>
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    asChild
                    variant="ghost"
                    size="sm"
                    className="h-9 gap-1 px-2.5 text-xs text-success hover:bg-success/15"
                  >
                    <a
                      href={`/api/v1/pembayaran/${pembayaran.id}/bukti`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      Lihat
                    </a>
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-9 gap-1 px-2.5 text-xs text-destructive hover:bg-destructive/10"
                    onClick={() => setConfirmDelete(true)}
                    disabled={isLoading}
                  >
                    {deleting ? (
                      <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                    ) : (
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                    )}
                    Hapus
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* Upload new file */}
          <div className="space-y-2">
            <Label htmlFor="bukti-file" className="text-sm font-medium">
              {hasBukti ? 'Ganti Bukti' : 'Unggah Bukti'}
            </Label>
            <Input
              id="bukti-file"
              ref={fileInputRef}
              type="file"
              accept="image/*,application/pdf"
              onChange={handleFileChange}
              disabled={isLoading}
              className="cursor-pointer text-sm"
            />
            <p className="text-xs text-slate-500">
              Format: JPEG, PNG, WebP, atau PDF. Maks. 5 MB.
            </p>
          </div>

          {/* Actions */}
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="outline" size="sm" onClick={onClose} disabled={isLoading}>
              Batal
            </Button>
            <Button
              size="sm"
              onClick={handleUpload}
              disabled={!selectedFile || isLoading}
            >
              {uploading ? (
                <>
                  <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" />
                  Mengunggah...
                </>
              ) : (
                <>
                  <Paperclip className="mr-1.5 h-4 w-4" aria-hidden="true" />
                  Unggah
                </>
              )}
            </Button>
          </div>
        </div>
      </DialogContent>
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={(v) => {
          if (!deleting) setConfirmDelete(v);
        }}
        title="Hapus bukti bayar?"
        description={
          <>
            File bukti bayar <strong>{pembayaran.siswa?.nama ?? '—'}</strong> untuk periode{' '}
            <strong>{formatPeriode(pembayaran.periodYear, pembayaran.periodMonth)}</strong> akan
            dihapus permanen dan tidak bisa dikembalikan. Data pembayarannya sendiri tidak ikut
            terhapus.
          </>
        }
        confirmLabel="Hapus bukti"
        variant="destructive"
        isLoading={deleting}
        onConfirm={handleDelete}
      />
    </Dialog>
  );
}

// ─── Pembayaran Table ───────────────────────────────────────────────────────

function PembayaranTable({
  items,
  isLoading,
  errorMessage,
  hasFilters,
  onRetry,
  onUploadBukti,
}: {
  items: PembayaranDto[];
  isLoading: boolean;
  errorMessage: string | null;
  hasFilters: boolean;
  onRetry: () => void;
  onUploadBukti: (p: PembayaranDto) => void;
}) {
  if (isLoading) {
    return (
      <p className="py-10 text-center text-sm text-slate-500" role="status">
        Memuat data pembayaran…
      </p>
    );
  }
  if (errorMessage) {
    return (
      <div
        role="alert"
        className="flex flex-col items-center gap-3 py-10 text-center text-sm text-destructive"
      >
        <AlertCircle className="h-6 w-6" aria-hidden="true" />
        <p>Gagal memuat data pembayaran: {errorMessage}</p>
        <Button variant="outline" size="sm" onClick={onRetry}>
          Coba lagi
        </Button>
      </div>
    );
  }
  if (items.length === 0) {
    return (
      <p className="py-10 text-center text-sm text-slate-500">
        {hasFilters
          ? 'Tidak ada pembayaran yang cocok dengan pencarian/filter.'
          : 'Belum ada data pembayaran.'}
      </p>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-left text-xs font-medium text-slate-500">
            <th className="pb-2 pr-4">NIS / Nama</th>
            <th className="pb-2 pr-4">Periode</th>
            <th className="pb-2 pr-4 text-right">Jumlah</th>
            <th className="pb-2 pr-4">Tanggal Bayar</th>
            <th className="pb-2 pr-4">No. Bukti</th>
            <th className="pb-2 pr-4">Sumber</th>
            <th className="pb-2 pr-4">Status</th>
            <th className="pb-2">Bukti</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {items.map((p) => (
            <tr key={p.id} className="hover:bg-slate-50">
              <td className="py-2.5 pr-4">
                <div className="font-medium text-slate-900">{p.siswa?.nama ?? '—'}</div>
                <div className="font-mono text-xs text-slate-400">{p.siswa?.nis ?? '—'}</div>
              </td>
              <td className="whitespace-nowrap py-2.5 pr-4 text-xs">
                {formatPeriode(p.periodYear, p.periodMonth, true)}
              </td>
              <td className="whitespace-nowrap py-2.5 pr-4 text-right font-mono text-xs font-tabular">
                {formatRupiah(p.amount)}
              </td>
              <td className="whitespace-nowrap py-2.5 pr-4 text-xs text-slate-600">
                {formatTanggalNaif(p.tanggalTransaksi)}
              </td>
              <td className="py-2.5 pr-4 font-mono text-xs text-slate-500">
                {p.noBukti ?? '—'}
              </td>
              <td className="py-2.5 pr-4 text-xs text-slate-500">
                {SUMBER_PEMBAYARAN_LABEL[p.source] ?? p.source}
              </td>
              <td className="py-2.5 pr-4">
                <StatusBadge status={p.statusBayar} />
              </td>
              <td className="py-2.5">
                <button
                  type="button"
                  onClick={() => onUploadBukti(p)}
                  title={p.buktiUrl ? 'Lihat / ganti bukti' : 'Unggah bukti'}
                  className="inline-flex h-8 items-center justify-center gap-1 rounded px-1.5 text-xs text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {p.buktiUrl ? (
                    <FileCheck className="h-4 w-4 text-success" aria-hidden="true" />
                  ) : (
                    <Paperclip className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>{p.buktiUrl ? 'Ada' : 'Unggah'}</span>
                  <span className="sr-only">
                    {' '}
                    bukti bayar {p.siswa?.nama ?? ''} {formatPeriode(p.periodYear, p.periodMonth)}
                  </span>
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ─── Page Content ───────────────────────────────────────────────────────────

function PembayaranContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState(searchParams.get('q') ?? '');
  const debouncedSearch = useDebounce(search, 300);
  const [page, setPage] = useState(() => {
    const n = Number(searchParams.get('page'));
    return Number.isInteger(n) && n > 0 ? n : 1;
  });
  const [exporting, setExporting] = useState(false);

  // Upload bukti dialog state
  const [buktiTarget, setBuktiTarget] = useState<PembayaranDto | null>(null);
  const [buktiDialogOpen, setBuktiDialogOpen] = useState(false);

  const statusParam = searchParams.get('status') ?? '';
  const yearParam = searchParams.get('year') ?? '';
  const monthParam = searchParams.get('month') ?? '';
  const tahunAjaranId = searchParams.get('tahunAjaranId') ?? '';

  function setFilter(key: string, value: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (value && value !== ALL) params.set(key, value);
    else params.delete(key);
    params.delete('page');
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    setPage(1);
  }

  // Kata kunci ikut disimpan di URL (bisa di-bookmark / dibagikan) dan setiap
  // perubahan kata kunci kembali ke halaman 1.
  const qParam = searchParams.get('q') ?? '';
  useEffect(() => {
    const next = debouncedSearch.trim();
    if (next === qParam) return;
    const params = new URLSearchParams(searchParams.toString());
    if (next) params.set('q', next);
    else params.delete('q');
    params.delete('page');
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    setPage(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);

  function goToPage(next: number) {
    setPage(next);
    const params = new URLSearchParams(searchParams.toString());
    if (next > 1) params.set('page', String(next));
    else params.delete('page');
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  const { data: tahunAjaranList = [] } = useTahunAjaranList();

  const filter = {
    q: debouncedSearch.trim() || undefined,
    status: (statusParam as 'TERBAYAR' | 'DIBATALKAN') || undefined,
    year: yearParam ? Number(yearParam) : undefined,
    month: monthParam ? Number(monthParam) : undefined,
    tahunAjaranId: tahunAjaranId || undefined,
    page,
    limit: 50,
    sortBy: 'tanggalTransaksi',
    sortOrder: 'desc' as const,
  };

  const { data, isLoading, isFetching, isError, error, refetch } = usePembayaranList(filter);
  const items = data?.items ?? [];
  const meta = data?.meta;

  // Halaman yang diminta melewati halaman terakhir (mis. setelah filter
  // menyempit) → mundur ke halaman terakhir, jangan tampilkan tabel kosong.
  useEffect(() => {
    if (meta && meta.totalPages > 0 && page > meta.totalPages) {
      setPage(meta.totalPages);
    }
  }, [meta, page]);

  // Rentang tahun mengikuti tahun ajaran yang terdaftar (bukan daftar tetap).
  const years = useMemo(() => {
    const now = periodeSekarangWita().year;
    let min = now - 6;
    let max = now + 3;
    for (const ta of tahunAjaranList) {
      if (typeof ta.tahunMulai === 'number') min = Math.min(min, ta.tahunMulai);
      if (typeof ta.tahunAkhir === 'number') max = Math.max(max, ta.tahunAkhir);
    }
    const out: number[] = [];
    for (let y = max; y >= min; y -= 1) out.push(y);
    return out;
  }, [tahunAjaranList]);

  async function handleExportExcel() {
    if (exporting) return;
    setExporting(true);
    try {
      const qs = new URLSearchParams();
      if (debouncedSearch.trim()) qs.set('q', debouncedSearch.trim());
      if (statusParam) qs.set('statusBayar', statusParam);
      if (yearParam) qs.set('periodYear', yearParam);
      if (monthParam) qs.set('periodMonth', monthParam);
      if (tahunAjaranId) qs.set('tahunAjaranId', tahunAjaranId);

      const res = await fetch(`/api/v1/pembayaran/export-excel?${qs.toString()}`, {
        credentials: 'include',
      });

      if (!res.ok) {
        throw new Error(`Gagal mengunduh Excel (${res.status})`);
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Pembayaran_${hariIniWita()}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success('File Excel berhasil diunduh.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal mengunduh Excel.');
    } finally {
      setExporting(false);
    }
  }

  function handleOpenBukti(p: PembayaranDto) {
    setBuktiTarget(p);
    setBuktiDialogOpen(true);
  }

  function handleCloseBukti() {
    setBuktiDialogOpen(false);
    setBuktiTarget(null);
  }

  function handleBuktiSuccess() {
    // Invalidate the pembayaran list so buktiUrl reflects the new state
    void queryClient.invalidateQueries({ queryKey: ['pembayaran'] });
  }

  const hasFilters = !!debouncedSearch.trim() || !!statusParam || !!yearParam || !!monthParam || !!tahunAjaranId;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Data Pembayaran"
        description={
          meta
            ? `${meta.total.toLocaleString('id-ID')} transaksi${hasFilters ? ' sesuai filter' : ''}`
            : 'Semua transaksi pembayaran yang tercatat.'
        }
        actions={
          <Button
            size="sm"
            onClick={handleExportExcel}
            disabled={exporting || isLoading || items.length === 0}
          >
            {exporting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
            )}
            Unduh Excel
          </Button>
        }
      />

      {/* Filters */}
      <Card className="border-slate-200">
        <CardHeader className="pb-2">
          <div className="flex items-center gap-2">
            <Filter className="h-4 w-4 text-slate-500" aria-hidden="true" />
            <CardTitle className="text-base font-semibold">Filter</CardTitle>
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap items-end gap-3">
            {/* Search */}
            <div className="min-w-[220px] flex-1 space-y-1">
              <Label htmlFor="pembayaran-cari" className="text-xs">
                Cari
              </Label>
              <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <Input
                id="pembayaran-cari"
                type="search"
                className="h-9 pl-9"
                placeholder="NIS, nama, atau no. bukti…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              </div>
            </div>

            {/* Tahun Ajaran */}
            <div className="space-y-1 min-w-[160px]">
              <Label htmlFor="f-ta" className="text-xs">Tahun Ajaran</Label>
              <Select value={tahunAjaranId || ALL} onValueChange={(v) => setFilter('tahunAjaranId', v)}>
                <SelectTrigger id="f-ta" className="h-9">
                  <SelectValue placeholder="Semua" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>Semua</SelectItem>
                  {tahunAjaranList.map((ta) => (
                    <SelectItem key={ta.id} value={ta.id}>
                      {ta.kode}
                      {ta.isActive && ' (aktif)'}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Tahun */}
            <div className="space-y-1 min-w-[100px]">
              <Label htmlFor="f-tahun" className="text-xs">Tahun</Label>
              <Select value={yearParam || ALL} onValueChange={(v) => setFilter('year', v)}>
                <SelectTrigger id="f-tahun" className="h-9">
                  <SelectValue placeholder="Semua" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>Semua</SelectItem>
                  {years.map((y) => (
                    <SelectItem key={y} value={String(y)}>{y}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Bulan */}
            <div className="space-y-1 min-w-[110px]">
              <Label htmlFor="f-bulan" className="text-xs">Bulan</Label>
              <Select value={monthParam || ALL} onValueChange={(v) => setFilter('month', v)}>
                <SelectTrigger id="f-bulan" className="h-9">
                  <SelectValue placeholder="Semua" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>Semua</SelectItem>
                  {NAMA_BULAN.map((m, i) => (
                    <SelectItem key={i + 1} value={String(i + 1)}>{m}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Status */}
            <div className="space-y-1 min-w-[130px]">
              <Label htmlFor="f-status" className="text-xs">Status</Label>
              <Select value={statusParam || ALL} onValueChange={(v) => setFilter('status', v)}>
                <SelectTrigger id="f-status" className="h-9">
                  <SelectValue placeholder="Semua" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>Semua</SelectItem>
                  <SelectItem value="TERBAYAR">Terbayar</SelectItem>
                  <SelectItem value="DIBATALKAN">Dibatalkan</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {hasFilters && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSearch('');
                  router.replace(pathname, { scroll: false });
                  setPage(1);
                }}
              >
                Hapus filter
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Table */}
      <Card className="border-slate-200">
        <CardHeader className="flex flex-row items-center justify-between pb-2">
          <CardTitle className="text-base font-semibold">
            Data ({items.length}
            {meta && meta.total > items.length ? ` dari ${meta.total.toLocaleString('id-ID')}` : ''})
          </CardTitle>
          {isFetching && !isLoading && (
            <Loader2 className="h-4 w-4 animate-spin text-slate-400" aria-hidden="true" />
          )}
        </CardHeader>
        <CardContent>
          <PembayaranTable
            items={items}
            isLoading={isLoading}
            errorMessage={isError ? (error instanceof Error ? error.message : 'Kesalahan tidak diketahui.') : null}
            hasFilters={hasFilters}
            onRetry={() => void refetch()}
            onUploadBukti={handleOpenBukti}
          />

          {/* Pagination */}
          {meta && meta.totalPages > 1 && (
            <div className="mt-4 flex items-center justify-between text-sm">
              <span className="text-slate-500">
                Halaman {meta.page} dari {meta.totalPages}
              </span>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => goToPage(Math.max(1, page - 1))}
                  disabled={meta.page <= 1}
                >
                  Sebelumnya
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => goToPage(Math.min(meta.totalPages, page + 1))}
                  disabled={meta.page >= meta.totalPages}
                >
                  Berikutnya
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Upload Bukti Dialog */}
      <UploadBuktiDialog
        pembayaran={buktiTarget}
        open={buktiDialogOpen}
        onClose={handleCloseBukti}
        onSuccess={handleBuktiSuccess}
      />
    </div>
  );
}

export default function PembayaranPage() {
  return (
    <Suspense>
      <PembayaranContent />
    </Suspense>
  );
}
