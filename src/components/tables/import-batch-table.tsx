'use client';

import { useMemo, useState, type ReactNode } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Inbox,
  Loader2,
  TriangleAlert,
  XCircle,
  type LucideIcon,
} from 'lucide-react';
import { DataTable } from '@/components/tables/data-table';
import { EmptyState } from '@/components/feedback/empty-state';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { formatAngka, formatPeriode, formatRupiah, formatWaktuWita } from '@/lib/format';
import { cn } from '@/lib/utils';

export interface ImportBatchTableRow {
  id: string;
  fileName: string;
  fileSize: number;
  uploadedAt: string;
  uploadedByNama: string;
  totalRows: number;
  successCount: number;
  duplicateCount: number;
  errorCount: number;
  status: string;
  errorDetails: unknown;
}

interface ImportBatchTableProps {
  data: ImportBatchTableRow[];
  isLoading?: boolean;
  pageSize?: number;
  /** `true` bila halaman mem-paginasi di server dan merender pager sendiri. */
  serverPaginated?: boolean;
  /** Ganti tampilan kosong bawaan (mis. saat filter aktif). */
  emptyState?: ReactNode;
}

const STATUS_META: Record<
  string,
  { label: string; variant: BadgeProps['variant']; icon: LucideIcon }
> = {
  PENDING: { label: 'Menunggu', variant: 'outline', icon: Clock },
  PROCESSING: { label: 'Memproses', variant: 'secondary', icon: Loader2 },
  COMPLETED: { label: 'Berhasil', variant: 'success', icon: CheckCircle2 },
  FAILED: { label: 'Gagal', variant: 'destructive', icon: XCircle },
  PARTIAL: { label: 'Sebagian gagal', variant: 'warning', icon: TriangleAlert },
};

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function ImportBatchTable({
  data,
  isLoading,
  pageSize = 20,
  serverPaginated,
  emptyState,
}: ImportBatchTableProps) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const columns = useMemo<ColumnDef<ImportBatchTableRow>[]>(
    () => [
      {
        id: 'expand',
        header: '',
        cell: ({ row }) => {
          const isOpen = Boolean(expanded[row.original.id]);
          const Icon = isOpen ? ChevronDown : ChevronRight;
          return (
            <button
              type="button"
              onClick={() =>
                setExpanded((prev) => ({ ...prev, [row.original.id]: !prev[row.original.id] }))
              }
              aria-expanded={isOpen}
              aria-label={`${isOpen ? 'Tutup' : 'Buka'} rincian baris gagal untuk ${row.original.fileName}`}
              title={isOpen ? 'Tutup rincian' : 'Lihat rincian baris gagal'}
              className="flex h-7 w-7 items-center justify-center rounded-sm text-slate-500 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
            </button>
          );
        },
      },
      {
        accessorKey: 'fileName',
        header: 'File',
        cell: ({ row }) => (
          <div className="min-w-0 space-y-0.5">
            <p className="truncate text-sm font-medium text-slate-900">{row.original.fileName}</p>
            <p className="text-xs text-slate-500">{formatSize(row.original.fileSize)}</p>
          </div>
        ),
      },
      {
        accessorKey: 'uploadedAt',
        header: 'Waktu',
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-xs text-slate-600">
            {formatWaktuWita(row.original.uploadedAt)}
          </span>
        ),
      },
      {
        accessorKey: 'uploadedByNama',
        header: 'Oleh',
        cell: ({ row }) => <span className="text-sm text-slate-700">{row.original.uploadedByNama}</span>,
      },
      {
        accessorKey: 'totalRows',
        header: 'Baris',
        cell: ({ row }) => (
          <div className="text-xs text-slate-600">
            <span className="font-mono tabular-nums text-slate-900">
              {formatAngka(row.original.totalRows)}
            </span>{' '}
            baris
            <div className="flex flex-wrap gap-x-2 text-[11px]">
              <span className="text-success">{formatAngka(row.original.successCount)} tersimpan</span>
              <span className="text-slate-500">{formatAngka(row.original.duplicateCount)} dilewati</span>
              <span className={row.original.errorCount > 0 ? 'font-semibold text-destructive' : 'text-slate-500'}>
                {formatAngka(row.original.errorCount)} gagal
              </span>
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'status',
        header: 'Status',
        cell: ({ row }) => {
          const meta = STATUS_META[row.original.status] ?? {
            label: row.original.status,
            variant: 'outline' as const,
            icon: AlertCircle,
          };
          const Icon = meta.icon;
          return (
            <Badge variant={meta.variant} className="gap-1">
              <Icon
                className={cn('h-3 w-3', row.original.status === 'PROCESSING' && 'animate-spin')}
                aria-hidden="true"
              />
              {meta.label}
            </Badge>
          );
        },
      },
    ],
    [expanded],
  );

  return (
    <DataTable
      columns={columns}
      data={data}
      isLoading={isLoading}
      pageSize={pageSize}
      serverPaginated={serverPaginated}
      renderSubRow={(r) =>
        expanded[r.id] ? (
          <div className="px-4 py-3 text-sm">
            <div className="mb-2 flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-slate-600">
              <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
              Rincian baris gagal
            </div>
            <ErrorDetails details={r.errorDetails} />
          </div>
        ) : null
      }
      emptyState={
        emptyState ?? (
          <EmptyState
            icon={Inbox}
            title="Belum ada riwayat import"
            description="Unggah Excel pembayaran untuk mulai mencatat riwayat import."
          />
        )
      }
    />
  );
}

interface ErrorEntry {
  rowIndex?: unknown;
  row?: unknown;
  message?: unknown;
  nis?: unknown;
  nama?: unknown;
  periodYear?: unknown;
  periodMonth?: unknown;
  noBukti?: unknown;
  amount?: unknown;
}

/** Identitas baris (siswa, bulan, no. bukti, nominal) — hanya ada di import baru. */
function describeContext(entry: unknown): string | null {
  if (!entry || typeof entry !== 'object') return null;
  const e = entry as ErrorEntry;
  const parts: string[] = [];
  if (typeof e.nis === 'string' && e.nis) {
    parts.push(typeof e.nama === 'string' && e.nama ? `${e.nis} — ${e.nama}` : `NIS ${e.nis}`);
  }
  if (typeof e.periodYear === 'number' && typeof e.periodMonth === 'number') {
    parts.push(formatPeriode(e.periodYear, e.periodMonth));
  }
  if (typeof e.noBukti === 'string' && e.noBukti) parts.push(`No. bukti ${e.noBukti}`);
  if (typeof e.amount === 'number') parts.push(formatRupiah(e.amount));
  return parts.length > 0 ? parts.join(' · ') : null;
}

function describeEntry(entry: unknown): string {
  if (typeof entry === 'string') return entry;
  if (entry && typeof entry === 'object') {
    const e = entry as { rowIndex?: unknown; row?: unknown; message?: unknown };
    const idx = typeof e.rowIndex === 'number' ? e.rowIndex + 1 : typeof e.row === 'number' ? e.row : null;
    if (typeof e.message === 'string') {
      return idx !== null ? `Baris ${idx}: ${e.message}` : e.message;
    }
  }
  return JSON.stringify(entry);
}

function ErrorDetails({ details }: { details: unknown }) {
  if (!details || (Array.isArray(details) && details.length === 0)) {
    return <p className="text-xs text-slate-500">Tidak ada baris gagal yang tercatat untuk import ini.</p>;
  }
  if (Array.isArray(details)) {
    const MAX = 100;
    return (
      <div className="space-y-1">
        <ul className="max-h-64 space-y-2 overflow-auto">
          {details.slice(0, MAX).map((entry, idx) => (
            <li key={idx} className="text-xs text-slate-700">
              {describeContext(entry) ? (
                <span className="block font-medium text-slate-900">{describeContext(entry)}</span>
              ) : null}
              {describeEntry(entry)}
            </li>
          ))}
        </ul>
        {details.length > MAX ? (
          <p className="text-xs text-slate-500">
            …dan {formatAngka(details.length - MAX)} baris gagal lainnya tidak ditampilkan.
          </p>
        ) : null}
      </div>
    );
  }
  return (
    <pre className="max-h-64 overflow-auto rounded bg-white p-2 text-[11px] text-slate-700 ring-1 ring-slate-200">
      {JSON.stringify(details, null, 2)}
    </pre>
  );
}
