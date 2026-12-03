'use client';

import { Fragment, useState } from 'react';
import { ChevronDown, ChevronRight, History } from 'lucide-react';
import { EmptyState } from '@/components/feedback/empty-state';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatWaktuWita } from '@/lib/format';

export interface AuditLogTableRow {
  id: string;
  userNama: string;
  action: string;
  entity: string | null;
  entityId: string | null;
  metadata: unknown;
  ipAddress: string | null;
  userAgent?: string | null;
  createdAt: string;
}

interface AuditLogTableProps {
  data: AuditLogTableRow[];
  isLoading?: boolean;
  /** Dipertahankan demi kompatibilitas; paginasi dilakukan halaman pemanggil. */
  pageSize?: number;
}

/** Label mudah-baca untuk kode aksi audit. Kode yang belum terdaftar ditampilkan apa adanya (dirapikan). */
export const AKSI_AUDIT_LABEL: Record<string, string> = {
  LOGIN_SUCCESS: 'Masuk (berhasil)',
  LOGIN_FAILED: 'Masuk (gagal)',
  LOGOUT: 'Keluar',
  PEMBAYARAN_CREATE_MANUAL: 'Input pembayaran manual',
  PEMBAYARAN_UPDATE: 'Ubah pembayaran',
  PEMBAYARAN_CANCEL: 'Batalkan pembayaran',
  PEMBAYARAN_IMPORT_CONFIRM: 'Import pembayaran',
  IMPORT_PDF_MANUAL_PAYMENTS: 'Import pembayaran dari arsip PDF',
  IMPORT_PDF_WAIVERS: 'Import keringanan dari arsip PDF',
  KERINGANAN_CREATE_BULK: 'Tambah keringanan (banyak bulan)',
  ENROLLMENT_PINDAH_ROMBEL: 'Pindah rombel',
  NAIK_KELAS_CONFIRM: 'Naik kelas (massal)',
  NAIK_KELAS_MANUAL: 'Naik kelas (manual)',
  EXPORT_PDF: 'Unduh laporan PDF',
  EXPORT_EXCEL: 'Unduh laporan Excel',
  EXPORT_BATCH: 'Unduh laporan (banyak rombel)',
  EXPORT_PREVIEW_PDF: 'Pratinjau laporan PDF',
  EXPORT_REKONSILIASI_PDF: 'Unduh rekonsiliasi PDF',
  EXPORT_REKONSILIASI_EXCEL: 'Unduh rekonsiliasi Excel',
  EXPORT_REKAP_TAGIHAN_EXCEL: 'Unduh semua tagihan Excel',
  EXPORT_TAGIHAN_MASTER: 'Unduh tagihan BPD',
  BACKUP_DOWNLOAD: 'Unduh backup',
  FIX_DUPLICATE_PAYMENTS: 'Perbaikan data: pembayaran ganda',
  FIX_FUTURE_DATES: 'Perbaikan data: tanggal masa depan',
  FIX_SWAPPED_DATES: 'Perbaikan data: tanggal tertukar',
};

export const ENTITAS_AUDIT_LABEL: Record<string, string> = {
  auth: 'Akun / login',
  Pembayaran: 'Pembayaran',
  Keringanan: 'Keringanan',
  Enrollment: 'Penempatan kelas',
  Rombel: 'Rombel',
  Angkatan: 'Angkatan',
  ImportBatch: 'Riwayat import',
  Tagihan: 'Tagihan BPD',
  Siswa: 'Siswa',
  User: 'Pengguna',
};

export function labelAksiAudit(action: string): string {
  return (
    AKSI_AUDIT_LABEL[action] ??
    action
      .toLowerCase()
      .replace(/_/g, ' ')
      .replace(/^./, (c) => c.toUpperCase())
  );
}

export function labelEntitasAudit(entity: string | null): string {
  if (!entity) return '—';
  return ENTITAS_AUDIT_LABEL[entity] ?? entity;
}

function hasMetadata(metadata: unknown): boolean {
  if (metadata === null || metadata === undefined) return false;
  if (typeof metadata === 'object') return Object.keys(metadata as object).length > 0;
  return true;
}

function formatMetadataValue(value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return JSON.stringify(value);
}

function DetailPanel({ row }: { row: AuditLogTableRow }) {
  const entries =
    row.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
      ? Object.entries(row.metadata as Record<string, unknown>)
      : hasMetadata(row.metadata)
        ? [['data', row.metadata] as [string, unknown]]
        : [];
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-xs sm:grid-cols-[max-content_1fr]">
      <dt className="font-medium text-slate-500">Kode aksi</dt>
      <dd className="font-mono text-slate-700">{row.action}</dd>
      {row.entityId ? (
        <>
          <dt className="font-medium text-slate-500">ID data</dt>
          <dd className="break-all font-mono text-slate-700">{row.entityId}</dd>
        </>
      ) : null}
      {entries.map(([key, value]) => (
        <Fragment key={key}>
          <dt className="font-medium text-slate-500">{key}</dt>
          <dd className="break-words font-mono text-slate-700">{formatMetadataValue(value)}</dd>
        </Fragment>
      ))}
      {row.userAgent ? (
        <>
          <dt className="font-medium text-slate-500">Peramban</dt>
          <dd className="break-words text-slate-600">{row.userAgent}</dd>
        </>
      ) : null}
      {entries.length === 0 && !row.entityId && !row.userAgent ? (
        <dd className="text-slate-500 sm:col-span-2">Tidak ada rincian tambahan.</dd>
      ) : null}
    </dl>
  );
}

export function AuditLogTable({ data, isLoading }: AuditLogTableProps) {
  const [openId, setOpenId] = useState<string | null>(null);

  if (!isLoading && data.length === 0) {
    return (
      <EmptyState
        icon={History}
        title="Tidak ada catatan audit"
        description="Tidak ada aktivitas yang cocok dengan filter ini."
      />
    );
  }

  return (
    <div className="overflow-x-auto rounded-md border border-slate-200 bg-white">
      <Table>
        <TableHeader>
          <TableRow className="bg-slate-50/60">
            <TableHead className="w-10">
              <span className="sr-only">Rincian</span>
            </TableHead>
            <TableHead>Waktu</TableHead>
            <TableHead>Pengguna</TableHead>
            <TableHead>Aksi</TableHead>
            <TableHead>Data</TableHead>
            <TableHead>Alamat IP</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {isLoading
            ? Array.from({ length: 6 }).map((_, i) => (
                <TableRow key={`sk-${i}`}>
                  {Array.from({ length: 6 }).map((__, j) => (
                    <TableCell key={j}>
                      <Skeleton className="h-4 w-full" />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            : data.map((row) => {
                const open = openId === row.id;
                const panelId = `audit-detail-${row.id}`;
                return (
                  <Fragment key={row.id}>
                    <TableRow>
                      <TableCell className="py-2">
                        <button
                          type="button"
                          onClick={() => setOpenId(open ? null : row.id)}
                          aria-expanded={open}
                          aria-controls={panelId}
                          aria-label={`${open ? 'Tutup' : 'Lihat'} rincian: ${labelAksiAudit(row.action)} oleh ${row.userNama}`}
                          className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {open ? (
                            <ChevronDown className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <ChevronRight className="h-4 w-4" aria-hidden="true" />
                          )}
                        </button>
                      </TableCell>
                      <TableCell className="whitespace-nowrap py-2 font-mono text-[11px] tabular-nums text-slate-700">
                        {formatWaktuWita(row.createdAt)}
                      </TableCell>
                      <TableCell className="py-2 text-sm text-slate-900">{row.userNama}</TableCell>
                      <TableCell className="py-2">
                        <Badge variant="outline">{labelAksiAudit(row.action)}</Badge>
                      </TableCell>
                      <TableCell className="py-2 text-xs text-slate-700">
                        {labelEntitasAudit(row.entity)}
                      </TableCell>
                      <TableCell className="py-2 font-mono text-[11px] text-slate-500">
                        {row.ipAddress ?? '—'}
                      </TableCell>
                    </TableRow>
                    {open ? (
                      <TableRow id={panelId} className="bg-slate-50/60 hover:bg-slate-50/60">
                        <TableCell />
                        <TableCell colSpan={5} className="py-3">
                          <DetailPanel row={row} />
                        </TableCell>
                      </TableRow>
                    ) : null}
                  </Fragment>
                );
              })}
        </TableBody>
      </Table>
    </div>
  );
}
