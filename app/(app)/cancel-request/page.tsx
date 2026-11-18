'use client';

import { Suspense, useEffect, useId, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, CheckCircle, ChevronLeft, ChevronRight, Loader2, Plus, X } from 'lucide-react';
import { useSession } from 'next-auth/react';
import { toast } from 'sonner';

import { PageHeader } from '@/components/layouts/page-header';
import { SiswaCombobox } from '@/components/combobox/siswa-combobox';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { ROLES } from '@/core/constants';
import { usePembayaranList } from '@/hooks/use-pembayaran';
import type { SiswaSearchItem } from '@/hooks/use-siswa-search';
import { apiFetch } from '@/lib/http';
import { formatPeriode, formatRupiah, formatTanggalNaif, formatWaktuWita } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { CancelRequestDto } from '@/services/cancel-request.service';

const PAGE_SIZE = 20;
const MIN_ALASAN = 5;

type Tab = 'PENDING' | 'PROCESSED';

function StatusBadge({ status }: { status: string }) {
  if (status === 'PENDING') return <Badge variant="warning">Menunggu</Badge>;
  if (status === 'APPROVED') return <Badge variant="success">Disetujui</Badge>;
  return <Badge variant="destructive">Ditolak</Badge>;
}

interface ListResult {
  items: CancelRequestDto[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

function useCancelRequests(status: Tab, page: number) {
  return useQuery({
    queryKey: ['cancel-requests', status, page],
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<ListResult> => {
      const qs = new URLSearchParams({ status, page: String(page), limit: String(PAGE_SIZE) });
      const res = await fetch(`/api/v1/cancel-request?${qs.toString()}`, { credentials: 'include' });
      const json = (await res.json().catch(() => null)) as
        | { success: true; data: CancelRequestDto[]; meta: ListResult['meta'] }
        | { success: false; error: { message: string } }
        | null;
      if (!res.ok || !json || !json.success) {
        const msg = json && !json.success ? json.error.message : `Gagal memuat (${res.status}).`;
        throw new Error(msg);
      }
      return { items: json.data, meta: json.meta };
    },
  });
}

// ─── Buat permintaan ─────────────────────────────────────────────────────────

function NewRequestDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const [siswa, setSiswa] = useState<SiswaSearchItem | null>(null);
  const [pembayaranId, setPembayaranId] = useState('');
  const [alasan, setAlasan] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Reset setiap kali dialog dibuka.
  useEffect(() => {
    if (!open) return;
    setSiswa(null);
    setPembayaranId('');
    setAlasan('');
    setError(null);
  }, [open]);

  // Hanya pembayaran berstatus Terbayar milik siswa terpilih yang bisa dibatalkan.
  const pembayaranQuery = usePembayaranList(
    {
      siswaId: siswa?.id,
      status: 'TERBAYAR',
      limit: 100,
      sortBy: 'tanggalTransaksi',
      sortOrder: 'desc',
    },
    { enabled: open && !!siswa },
  );
  const pembayaranList = siswa ? (pembayaranQuery.data?.items ?? []) : [];

  const mutation = useMutation({
    mutationFn: (data: { pembayaranId: string; alasan: string }) =>
      apiFetch<CancelRequestDto>('/api/v1/cancel-request', { method: 'POST', body: data }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['cancel-requests'] });
      toast.success('Permintaan pembatalan terkirim dan menunggu persetujuan Super Admin.');
      onClose();
    },
    onError: (e: Error) => setError(e.message),
  });

  const alasanValid = alasan.trim().length >= MIN_ALASAN;
  const groupId = useId();

  return (
    <Dialog open={open} onOpenChange={(v) => !v && !mutation.isPending && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Buat Permintaan Pembatalan</DialogTitle>
          <DialogDescription>
            Cari siswa, pilih pembayaran yang ingin dibatalkan, lalu tulis alasannya. Pembayaran baru
            benar-benar dibatalkan setelah disetujui Super Admin.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label id={`${groupId}-siswa`}>1. Siswa</Label>
            <div aria-labelledby={`${groupId}-siswa`}>
              <SiswaCombobox
                value={siswa?.id}
                onChange={(_id, item) => {
                  setSiswa(item);
                  setPembayaranId('');
                  setError(null);
                }}
                placeholder="Cari NIS atau nama siswa"
                allowClear
              />
            </div>
          </div>

          <fieldset className="space-y-1.5" disabled={!siswa}>
            <legend className="text-sm font-medium leading-none">2. Pembayaran yang dibatalkan</legend>
            {!siswa ? (
              <p className="rounded-md border border-dashed border-slate-200 px-3 py-4 text-center text-sm text-slate-500">
                Pilih siswa terlebih dahulu.
              </p>
            ) : pembayaranQuery.isLoading ? (
              <p className="flex items-center justify-center gap-2 rounded-md border border-slate-200 px-3 py-4 text-sm text-slate-500" role="status">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Memuat pembayaran {siswa.nama}…
              </p>
            ) : pembayaranQuery.isError ? (
              <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-3 text-sm text-destructive">
                Gagal memuat pembayaran siswa.{' '}
                <button type="button" className="underline" onClick={() => void pembayaranQuery.refetch()}>
                  Coba lagi
                </button>
              </p>
            ) : pembayaranList.length === 0 ? (
              <p className="rounded-md border border-dashed border-slate-200 px-3 py-4 text-center text-sm text-slate-500">
                {siswa.nama} tidak punya pembayaran berstatus Terbayar.
              </p>
            ) : (
              <div
                role="radiogroup"
                aria-label="Pembayaran yang dibatalkan"
                className="max-h-56 space-y-1 overflow-y-auto rounded-md border border-slate-200 p-1"
              >
                {pembayaranList.map((p) => {
                  const checked = p.id === pembayaranId;
                  return (
                    <label
                      key={p.id}
                      className={cn(
                        'flex cursor-pointer items-center gap-3 rounded px-2 py-2 text-sm hover:bg-slate-50',
                        checked && 'bg-slate-100',
                      )}
                    >
                      <input
                        type="radio"
                        name={`${groupId}-pembayaran`}
                        className="h-4 w-4 accent-slate-900"
                        checked={checked}
                        onChange={() => {
                          setPembayaranId(p.id);
                          setError(null);
                        }}
                      />
                      <span className="flex-1">
                        <span className="font-medium text-slate-900">
                          {formatPeriode(p.periodYear, p.periodMonth)}
                        </span>
                        <span className="block text-xs text-slate-500">
                          Dibayar {formatTanggalNaif(p.tanggalTransaksi)}
                          {p.noBukti ? ` · No. bukti ${p.noBukti}` : ''}
                        </span>
                      </span>
                      <span className="font-mono text-sm font-tabular">{formatRupiah(p.amount)}</span>
                    </label>
                  );
                })}
              </div>
            )}
          </fieldset>

          <div className="space-y-1.5">
            <Label htmlFor={`${groupId}-alasan`}>3. Alasan pembatalan</Label>
            <Textarea
              id={`${groupId}-alasan`}
              placeholder="Misal: salah input bulan, pembayaran dobel, salah siswa…"
              rows={3}
              maxLength={500}
              value={alasan}
              onChange={(e) => setAlasan(e.target.value)}
              aria-describedby={`${groupId}-alasan-hint`}
            />
            <p id={`${groupId}-alasan-hint`} className="text-xs text-slate-500">
              Minimal {MIN_ALASAN} karakter.
            </p>
          </div>
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose} disabled={mutation.isPending}>
            Batal
          </Button>
          <Button
            onClick={() => mutation.mutate({ pembayaranId, alasan: alasan.trim() })}
            disabled={mutation.isPending || !pembayaranId || !alasanValid}
          >
            {mutation.isPending ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
            ) : null}
            Kirim Permintaan
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── Setujui / tolak ─────────────────────────────────────────────────────────

function ReviewDialog({
  item,
  action,
  onClose,
}: {
  item: CancelRequestDto | null;
  action: 'approve' | 'reject' | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const noteId = useId();

  useEffect(() => {
    setNote('');
    setError(null);
  }, [item?.id, action]);

  const mutation = useMutation({
    mutationFn: (data: { note: string }) => {
      if (!item || !action) throw new Error('Tidak ada permintaan yang dipilih.');
      const endpoint = `/api/v1/cancel-request/${item.id}/${action}`;
      const body =
        action === 'reject' ? { reviewNote: data.note } : { reviewNote: data.note || undefined };
      return apiFetch<CancelRequestDto>(endpoint, { method: 'PATCH', body });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['cancel-requests'] });
      if (action === 'approve') {
        // Pembayaran berubah jadi Dibatalkan → segarkan semua tampilan terkait.
        void qc.invalidateQueries({ queryKey: ['pembayaran'] });
        void qc.invalidateQueries({ queryKey: ['siswa'] });
        void qc.invalidateQueries({ queryKey: ['reports'] });
        toast.success('Permintaan disetujui. Pembayaran sudah dibatalkan.');
      } else {
        toast.success('Permintaan ditolak. Pembayaran tetap berlaku.');
      }
      onClose();
    },
    onError: (e: Error) => setError(e.message),
  });

  const isOpen = !!item && !!action;
  const p = item?.pembayaran ?? null;

  return (
    <Dialog open={isOpen} onOpenChange={(v) => !v && !mutation.isPending && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {action === 'approve' ? 'Setujui pembatalan pembayaran?' : 'Tolak permintaan pembatalan?'}
          </DialogTitle>
          <DialogDescription>
            {action === 'approve'
              ? 'Pembayaran di bawah ini akan ditandai Dibatalkan dan bulan tersebut kembali dihitung belum bayar.'
              : 'Pembayaran tetap berlaku. Tulis alasan penolakan untuk pemohon.'}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {item ? (
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-md bg-slate-50 p-3 text-sm">
              <dt className="text-slate-500">Siswa</dt>
              <dd className="font-medium text-slate-900">
                {p?.siswa?.nama ?? '—'}{' '}
                <span className="font-mono text-xs font-normal text-slate-500">{p?.siswa?.nis ?? ''}</span>
              </dd>
              <dt className="text-slate-500">Periode</dt>
              <dd className="font-medium text-slate-900">
                {p ? formatPeriode(p.periodYear, p.periodMonth) : '—'}
              </dd>
              <dt className="text-slate-500">Nominal</dt>
              <dd className="font-mono font-medium text-slate-900">{p ? formatRupiah(p.amount) : '—'}</dd>
              {p?.noBukti ? (
                <>
                  <dt className="text-slate-500">No. bukti</dt>
                  <dd className="font-mono text-xs">{p.noBukti}</dd>
                </>
              ) : null}
              <dt className="text-slate-500">Pemohon</dt>
              <dd>{item.requestedBy?.nama ?? '—'}</dd>
              <dt className="text-slate-500">Alasan</dt>
              <dd className="text-slate-700">{item.alasan}</dd>
            </dl>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor={noteId}>
              Catatan {action === 'reject' ? `(wajib, min. ${MIN_ALASAN} karakter)` : '(boleh dikosongkan)'}
            </Label>
            <Textarea
              id={noteId}
              placeholder="Catatan untuk pemohon…"
              rows={3}
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose} disabled={mutation.isPending}>
            Kembali
          </Button>
          <Button
            variant="destructive"
            onClick={() => mutation.mutate({ note: note.trim() })}
            disabled={mutation.isPending || (action === 'reject' && note.trim().length < MIN_ALASAN)}
          >
            {mutation.isPending ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
            ) : null}
            {action === 'approve' ? 'Ya, batalkan pembayaran' : 'Tolak permintaan'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── Tabel ───────────────────────────────────────────────────────────────────

function CancelRequestTable({
  tab,
  canReview,
}: {
  tab: Tab;
  canReview: boolean;
}) {
  const [page, setPage] = useState(1);
  const query = useCancelRequests(tab, page);
  const [reviewItem, setReviewItem] = useState<CancelRequestDto | null>(null);
  const [reviewAction, setReviewAction] = useState<'approve' | 'reject' | null>(null);

  const items = query.data?.items ?? [];
  const meta = query.data?.meta;
  const showActions = tab === 'PENDING' && canReview;
  const processed = tab === 'PROCESSED';

  useEffect(() => {
    if (meta && page > meta.totalPages) setPage(Math.max(1, meta.totalPages));
  }, [meta, page]);

  if (query.isLoading) {
    return (
      <p className="py-8 text-center text-sm text-slate-500" role="status">
        Memuat permintaan…
      </p>
    );
  }

  if (query.isError) {
    return (
      <div role="alert" className="flex flex-col items-center gap-3 py-8 text-center text-sm">
        <AlertCircle className="h-7 w-7 text-destructive" aria-hidden="true" />
        <p className="font-medium text-destructive">Gagal memuat permintaan pembatalan</p>
        <p className="text-slate-500">
          {query.error instanceof Error ? query.error.message : 'Coba lagi beberapa saat.'}
        </p>
        <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
          Coba lagi
        </Button>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <p className="py-8 text-center text-sm text-slate-500">
        {processed
          ? 'Belum ada permintaan yang diproses.'
          : 'Tidak ada permintaan yang menunggu persetujuan.'}
      </p>
    );
  }

  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs font-medium text-slate-500">
              <th scope="col" className="pb-2 pr-4">Siswa</th>
              <th scope="col" className="pb-2 pr-4">Periode</th>
              <th scope="col" className="pb-2 pr-4 text-right">Nominal</th>
              <th scope="col" className="pb-2 pr-4">Alasan</th>
              <th scope="col" className="pb-2 pr-4">Diajukan</th>
              <th scope="col" className="pb-2 pr-4">Status</th>
              {processed ? <th scope="col" className="pb-2 pr-4">Keputusan</th> : null}
              {showActions ? <th scope="col" className="pb-2">Aksi</th> : null}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.map((item) => (
              <tr key={item.id} className="align-top hover:bg-slate-50">
                <td className="py-2.5 pr-4">
                  <div className="font-medium text-slate-900">{item.pembayaran?.siswa?.nama ?? '—'}</div>
                  <div className="font-mono text-xs text-slate-500">{item.pembayaran?.siswa?.nis ?? '—'}</div>
                </td>
                <td className="whitespace-nowrap py-2.5 pr-4 text-xs">
                  {item.pembayaran
                    ? formatPeriode(item.pembayaran.periodYear, item.pembayaran.periodMonth, true)
                    : '—'}
                </td>
                <td className="whitespace-nowrap py-2.5 pr-4 text-right font-mono text-xs font-tabular">
                  {item.pembayaran ? formatRupiah(item.pembayaran.amount) : '—'}
                </td>
                <td className="max-w-[240px] py-2.5 pr-4">
                  <span className="line-clamp-3 text-slate-600" title={item.alasan}>
                    {item.alasan}
                  </span>
                  {item.requestedBy?.nama ? (
                    <span className="block text-xs text-slate-400">oleh {item.requestedBy.nama}</span>
                  ) : null}
                </td>
                <td className="whitespace-nowrap py-2.5 pr-4 text-xs text-slate-500">
                  {formatWaktuWita(item.createdAt)}
                </td>
                <td className="py-2.5 pr-4">
                  <StatusBadge status={item.status} />
                </td>
                {processed ? (
                  <td className="max-w-[220px] py-2.5 pr-4 text-xs text-slate-600">
                    <span className="block whitespace-nowrap text-slate-500">
                      {formatWaktuWita(item.reviewedAt ?? item.updatedAt)}
                    </span>
                    <span className="line-clamp-3" title={item.reviewNote ?? undefined}>
                      {item.reviewNote ? `Catatan: ${item.reviewNote}` : 'Tanpa catatan'}
                    </span>
                  </td>
                ) : null}
                {showActions ? (
                  <td className="py-2.5">
                    <div className="flex items-center gap-1">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 gap-1"
                        onClick={() => {
                          setReviewItem(item);
                          setReviewAction('approve');
                        }}
                      >
                        <CheckCircle className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                        Setujui
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 gap-1 text-destructive hover:bg-destructive/10 hover:text-destructive"
                        onClick={() => {
                          setReviewItem(item);
                          setReviewAction('reject');
                        }}
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                        Tolak
                      </Button>
                    </div>
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {meta && meta.totalPages > 1 ? (
        <div className="mt-4 flex items-center justify-between gap-3 text-sm text-slate-600">
          <span>
            {meta.total.toLocaleString('id-ID')} permintaan · Halaman {meta.page} dari {meta.totalPages}
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              className="h-8 w-8 p-0"
              disabled={meta.page <= 1 || query.isFetching}
              onClick={() => setPage(meta.page - 1)}
              aria-label="Halaman sebelumnya"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 w-8 p-0"
              disabled={meta.page >= meta.totalPages || query.isFetching}
              onClick={() => setPage(meta.page + 1)}
              aria-label="Halaman berikutnya"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      ) : null}

      {tab === 'PENDING' && !canReview ? (
        <p className="mt-3 text-xs text-slate-500">
          Hanya Super Admin yang dapat menyetujui atau menolak permintaan.
        </p>
      ) : null}

      <ReviewDialog
        item={reviewItem}
        action={reviewAction}
        onClose={() => {
          setReviewItem(null);
          setReviewAction(null);
        }}
      />
    </>
  );
}

// ─── Halaman ─────────────────────────────────────────────────────────────────

function CancelRequestContent() {
  const [tab, setTab] = useState<Tab>('PENDING');
  const [showNew, setShowNew] = useState(false);
  const { data: session } = useSession();
  const canReview = session?.user?.role === ROLES.SUPER_ADMIN;
  const baseId = useId();

  // Jumlah yang menunggu, untuk lencana di tab (berbagi cache dengan halaman 1).
  const pendingCount = useCancelRequests('PENDING', 1).data?.meta.total ?? 0;

  const tabs: Array<{ key: Tab; label: string }> = [
    { key: 'PENDING', label: 'Menunggu' },
    { key: 'PROCESSED', label: 'Sudah diproses' },
  ];

  function onTabKeyDown(e: React.KeyboardEvent<HTMLButtonElement>) {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const next: Tab = tab === 'PENDING' ? 'PROCESSED' : 'PENDING';
    setTab(next);
    document.getElementById(`${baseId}-tab-${next}`)?.focus();
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Permintaan Pembatalan Pembayaran"
        description="Ajukan pembatalan pembayaran yang salah catat. Pembayaran baru dibatalkan setelah disetujui Super Admin."
        actions={
          <Button onClick={() => setShowNew(true)} className="gap-1.5">
            <Plus className="h-4 w-4" aria-hidden="true" />
            Buat Permintaan
          </Button>
        }
      />

      <Card className="border-slate-200">
        <CardHeader className="pb-3">
          <div
            role="tablist"
            aria-label="Status permintaan"
            className="inline-flex w-fit gap-1 rounded-md bg-slate-100 p-1"
          >
            {tabs.map((t) => {
              const selected = tab === t.key;
              return (
                <button
                  key={t.key}
                  id={`${baseId}-tab-${t.key}`}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls={`${baseId}-panel`}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => setTab(t.key)}
                  onKeyDown={onTabKeyDown}
                  className={cn(
                    'rounded px-3 py-1 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    selected ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900',
                  )}
                >
                  {t.label}
                  {t.key === 'PENDING' && pendingCount > 0 ? (
                    <span className="ml-1.5 rounded-full bg-warning px-1.5 py-0.5 text-xs font-medium text-warning-foreground">
                      {pendingCount}
                      <span className="sr-only"> permintaan menunggu</span>
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </CardHeader>
        <CardContent
          id={`${baseId}-panel`}
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-${tab}`}
        >
          {/* key → halaman kembali ke 1 saat pindah tab */}
          <CancelRequestTable key={tab} tab={tab} canReview={canReview} />
        </CardContent>
      </Card>

      <NewRequestDialog open={showNew} onClose={() => setShowNew(false)} />
    </div>
  );
}

export default function CancelRequestPage() {
  return (
    <Suspense>
      <CancelRequestContent />
    </Suspense>
  );
}
