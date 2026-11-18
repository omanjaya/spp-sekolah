'use client';

import { useState } from 'react';
import { useSession } from 'next-auth/react';
import { toast } from 'sonner';
import { ChevronLeft, ChevronRight, Download, Filter, Loader2, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ErrorState, errorMessage } from '@/components/feedback/error-state';
import {
  AKSI_AUDIT_LABEL,
  AuditLogTable,
  ENTITAS_AUDIT_LABEL,
  labelAksiAudit,
  labelEntitasAudit,
} from '@/components/tables/audit-log-table';
import { fetchAuditLog, useAuditLog, type UseAuditLogParams } from '@/hooks/use-audit-log';
import { ROLES } from '@/core/constants';
import { formatAngka, formatWaktuWita, hariIniWita } from '@/lib/format';
import { unduhCsv } from '../_lib/csv';

const PAGE_SIZE = 50;
const SEMUA = 'SEMUA';
/** Batas baris yang diunduh sekaligus, supaya peramban tidak macet. */
const MAKS_UNDUH = 5000;

const AKSI_OPTIONS = Object.entries(AKSI_AUDIT_LABEL).sort((a, b) => a[1].localeCompare(b[1], 'id'));
const ENTITAS_OPTIONS = Object.entries(ENTITAS_AUDIT_LABEL).sort((a, b) =>
  a[1].localeCompare(b[1], 'id'),
);

export default function LaporanAuditPage() {
  const { data: session } = useSession();
  const isAdmin = session?.user?.role === ROLES.SUPER_ADMIN;

  const [action, setAction] = useState(SEMUA);
  const [entity, setEntity] = useState(SEMUA);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);
  const [exporting, setExporting] = useState(false);

  const dateError =
    dateFrom && dateTo && dateTo < dateFrom
      ? 'Tanggal "Sampai" harus sama dengan atau setelah tanggal "Dari".'
      : '';

  const filter: UseAuditLogParams = {
    action: action !== SEMUA ? action : undefined,
    entity: entity !== SEMUA ? entity : undefined,
    dateFrom: dateError ? undefined : dateFrom || undefined,
    dateTo: dateError ? undefined : dateTo || undefined,
  };

  const { data, isLoading, isFetching, isError, error, refetch } = useAuditLog({
    ...filter,
    page,
    limit: PAGE_SIZE,
  });

  const rows = data?.rows ?? [];
  const total = data?.total ?? 0;
  const totalPages = data?.totalPages ?? 1;
  const hasFilter = action !== SEMUA || entity !== SEMUA || !!dateFrom || !!dateTo;

  function resetFilter() {
    setAction(SEMUA);
    setEntity(SEMUA);
    setDateFrom('');
    setDateTo('');
    setPage(1);
  }

  async function handleExport() {
    setExporting(true);
    try {
      const all: Awaited<ReturnType<typeof fetchAuditLog>>['rows'] = [];
      for (let p = 1; p <= Math.ceil(MAKS_UNDUH / 100); p += 1) {
        const res = await fetchAuditLog({ ...filter, page: p, limit: 100 });
        all.push(...res.rows);
        if (p >= res.totalPages) break;
      }
      unduhCsv(`audit-log-${hariIniWita()}.csv`, [
        ['Waktu (WITA)', 'Pengguna', 'Aksi', 'Kode Aksi', 'Data', 'ID Data', 'Alamat IP', 'Rincian'],
        ...all.map((r) => [
          formatWaktuWita(r.createdAt),
          r.userNama,
          labelAksiAudit(r.action),
          r.action,
          labelEntitasAudit(r.entity),
          r.entityId ?? '',
          r.ipAddress ?? '',
          r.metadata ? JSON.stringify(r.metadata) : '',
        ]),
      ]);
      if (total > all.length) {
        toast.warning(
          `Hanya ${formatAngka(all.length)} dari ${formatAngka(total)} entri yang diunduh. Persempit rentang tanggal untuk sisanya.`,
        );
      }
    } catch (err) {
      toast.error(errorMessage(err) ?? 'Gagal mengunduh audit log.');
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card className="border-slate-200">
        <CardHeader>
          <div className="flex items-center gap-2">
            <Filter className="h-4 w-4 text-slate-500" aria-hidden="true" />
            <CardTitle className="text-base font-semibold">Filter</CardTitle>
          </div>
          <CardDescription>
            {isAdmin
              ? 'Riwayat aktivitas semua pengguna. Filter langsung diterapkan saat diubah.'
              : 'Anda hanya dapat melihat riwayat aktivitas akun Anda sendiri.'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="space-y-1.5">
              <Label htmlFor="audit-aksi">Aksi</Label>
              <Select
                value={action}
                onValueChange={(v) => {
                  setAction(v);
                  setPage(1);
                }}
              >
                <SelectTrigger id="audit-aksi">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={SEMUA}>Semua aksi</SelectItem>
                  {AKSI_OPTIONS.map(([code, label]) => (
                    <SelectItem key={code} value={code}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="audit-entitas">Jenis data</Label>
              <Select
                value={entity}
                onValueChange={(v) => {
                  setEntity(v);
                  setPage(1);
                }}
              >
                <SelectTrigger id="audit-entitas">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={SEMUA}>Semua data</SelectItem>
                  {ENTITAS_OPTIONS.map(([code, label]) => (
                    <SelectItem key={code} value={code}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dateFrom">Dari tanggal</Label>
              <Input
                id="dateFrom"
                type="date"
                value={dateFrom}
                max={dateTo || undefined}
                onChange={(e) => {
                  setDateFrom(e.target.value);
                  setPage(1);
                }}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dateTo">Sampai tanggal</Label>
              <Input
                id="dateTo"
                type="date"
                value={dateTo}
                min={dateFrom || undefined}
                aria-invalid={dateError ? true : undefined}
                aria-describedby={dateError ? 'audit-date-error' : undefined}
                onChange={(e) => {
                  setDateTo(e.target.value);
                  setPage(1);
                }}
              />
            </div>
            <div className="flex items-end">
              <Button variant="ghost" size="sm" onClick={resetFilter} disabled={!hasFilter}>
                Hapus filter
              </Button>
            </div>
          </div>
          {dateError ? (
            <p id="audit-date-error" role="alert" className="mt-2 text-xs text-destructive">
              {dateError}
            </p>
          ) : (
            <p className="mt-2 text-xs text-slate-500">Tanggal dan jam memakai waktu WITA.</p>
          )}
        </CardContent>
      </Card>

      <Card className="border-slate-200">
        <CardHeader className="flex flex-row items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-slate-500" aria-hidden="true" />
              <CardTitle className="text-base font-semibold">Audit Log</CardTitle>
            </div>
            <CardDescription>
              {isError
                ? 'Data gagal dimuat.'
                : isLoading
                  ? 'Memuat…'
                  : `${formatAngka(total)} entri · terbaru di atas · klik panah untuk melihat rincian.`}
            </CardDescription>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void handleExport()}
            disabled={exporting || isError || total === 0}
          >
            {exporting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="h-4 w-4" aria-hidden="true" />
            )}
            {exporting ? 'Menyiapkan…' : 'Unduh CSV'}
          </Button>
        </CardHeader>
        <CardContent className="space-y-3">
          {isError ? (
            <ErrorState
              title="Audit log gagal dimuat"
              message={errorMessage(error)}
              onRetry={() => void refetch()}
              isRetrying={isFetching}
            />
          ) : (
            <>
              <AuditLogTable data={rows} isLoading={isLoading} />
              <div className="flex items-center justify-between gap-3 text-xs text-slate-600">
                <span className="tabular-nums">
                  {total === 0
                    ? ''
                    : `Menampilkan ${formatAngka((page - 1) * PAGE_SIZE + 1)}–${formatAngka(
                        Math.min(page * PAGE_SIZE, total),
                      )} dari ${formatAngka(total)}`}
                </span>
                <div className="flex items-center gap-2">
                  <span className="tabular-nums">
                    Halaman {page} dari {totalPages}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-9 w-9 p-0"
                    disabled={page <= 1 || isFetching}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    aria-label="Halaman sebelumnya"
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-9 w-9 p-0"
                    disabled={page >= totalPages || isFetching}
                    onClick={() => setPage((p) => p + 1)}
                    aria-label="Halaman berikutnya"
                  >
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
