'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import type { ColumnDef } from '@tanstack/react-table';
import { ArrowUpRight, CheckCircle2 } from 'lucide-react';
import { DataTable } from '@/components/tables/data-table';
import { EmptyState } from '@/components/feedback/empty-state';
import { Badge } from '@/components/ui/badge';
import { formatPeriode, formatRupiah } from '@/lib/format';

export interface TunggakanTableRow {
  siswaId: string;
  nis: string;
  nama: string;
  angkatan: number;
  rombelKode: string | null;
  bulanTunggak: number;
  totalTunggakan: number;
  periodeTerlama: string | null;
}

interface TunggakanTableProps {
  data: TunggakanTableRow[];
  isLoading?: boolean;
  pageSize?: number;
  showSiswaLink?: boolean;
  /** Judul & keterangan saat daftar kosong (mis. saat pencarian tidak menemukan apa pun). */
  emptyTitle?: string;
  emptyDescription?: string;
}

/** `2026-07` → `Juli 2026`. */
function formatPeriodeKey(key: string | null): string {
  if (!key) return '—';
  const [y, m] = key.split('-').map(Number);
  if (!y || !m) return key;
  return formatPeriode(y, m);
}

export function TunggakanTable({
  data,
  isLoading,
  pageSize = 20,
  showSiswaLink = true,
  emptyTitle = 'Tidak ada tunggakan',
  emptyDescription = 'Semua siswa dalam filter ini sudah lunas sampai bulan berjalan.',
}: TunggakanTableProps) {
  const columns = useMemo<ColumnDef<TunggakanTableRow>[]>(
    () => [
      {
        accessorKey: 'nis',
        header: 'NIS',
        cell: ({ row }) => (
          <span className="font-mono text-xs tabular-nums text-slate-700">{row.original.nis}</span>
        ),
      },
      {
        accessorKey: 'nama',
        header: 'Nama',
        cell: ({ row }) => (
          <div className="min-w-0 space-y-0.5">
            <p className="text-sm font-medium text-slate-900">{row.original.nama}</p>
            <p className="text-xs text-slate-500">
              Angkatan {row.original.angkatan}
              {row.original.rombelKode ? ` · Kelas ${row.original.rombelKode}` : ''}
            </p>
          </div>
        ),
      },
      {
        accessorKey: 'bulanTunggak',
        header: 'Jumlah Bulan',
        cell: ({ row }) => (
          <Badge variant={row.original.bulanTunggak >= 3 ? 'destructive' : 'warning'}>
            {row.original.bulanTunggak} bulan
          </Badge>
        ),
      },
      {
        accessorKey: 'periodeTerlama',
        header: 'Menunggak Sejak',
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-xs text-slate-600">
            {formatPeriodeKey(row.original.periodeTerlama)}
          </span>
        ),
      },
      {
        accessorKey: 'totalTunggakan',
        header: () => <span className="block text-right">Perkiraan Tunggakan</span>,
        cell: ({ row }) => (
          <span className="block whitespace-nowrap text-right font-mono text-sm tabular-nums text-slate-900">
            {formatRupiah(row.original.totalTunggakan)}
          </span>
        ),
      },
      ...(showSiswaLink
        ? [
            {
              id: 'actions',
              header: () => <span className="sr-only">Aksi</span>,
              enableSorting: false,
              cell: ({ row }) => (
                <Link
                  href={`/siswa/${row.original.siswaId}`}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
                  aria-label={`Buka detail ${row.original.nama}`}
                >
                  Detail
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              ),
            } satisfies ColumnDef<TunggakanTableRow>,
          ]
        : []),
    ],
    [showSiswaLink],
  );

  return (
    <DataTable
      columns={columns}
      data={data}
      isLoading={isLoading}
      pageSize={pageSize}
      emptyState={
        <EmptyState icon={CheckCircle2} title={emptyTitle} description={emptyDescription} />
      }
    />
  );
}
