'use client';

import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type ColumnFiltersState,
  type PaginationState,
  type RowSelectionState,
  type SortingState,
  type Table as TanstackTable,
} from '@tanstack/react-table';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Inbox } from 'lucide-react';
import { Fragment, type ReactNode, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

interface DataTableProps<TData, TValue> {
  columns: ColumnDef<TData, TValue>[];
  data: TData[];
  isLoading?: boolean;
  toolbar?: (table: TanstackTable<TData>) => ReactNode;
  emptyState?: ReactNode;
  pageSize?: number;
  enableRowSelection?: boolean;
  onRowClick?: (row: TData) => void;
  className?: string;
  /**
   * Set `true` bila halaman sudah mem-paginasi di server dan merender pager
   * sendiri: semua baris `data` ditampilkan dan pager bawaan disembunyikan
   * (supaya tidak muncul dua pager yang saling bertentangan).
   */
  serverPaginated?: boolean;
  /** Matikan klik-header untuk mengurutkan (default aktif untuk kolom ber-accessor). */
  disableSorting?: boolean;
  /** Konten tambahan tepat di bawah sebuah baris (mis. rincian yang dibuka). Null = tidak ada. */
  renderSubRow?: (row: TData) => ReactNode | null;
}

export function DataTable<TData, TValue>({
  columns,
  data,
  isLoading,
  toolbar,
  emptyState,
  pageSize = 20,
  enableRowSelection,
  onRowClick,
  className,
  serverPaginated = false,
  disableSorting = false,
  renderSubRow,
}: DataTableProps<TData, TValue>) {
  const [sorting, setSorting] = useState<SortingState>([]);
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 0, pageSize });

  const table = useReactTable({
    data,
    columns,
    state: { sorting, columnFilters, rowSelection, pagination },
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,
    onRowSelectionChange: setRowSelection,
    onPaginationChange: setPagination,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: serverPaginated ? undefined : getPaginationRowModel(),
    manualPagination: serverPaginated,
    enableSorting: !disableSorting,
    enableRowSelection,
  });

  return (
    <div className={cn('space-y-3', className)}>
      {toolbar?.(table)}
      <div className="overflow-x-auto rounded-md border border-slate-200 bg-white">
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((group) => (
              <TableRow key={group.id} className="bg-slate-50/60">
                {group.headers.map((header) => {
                  const canSort = !header.isPlaceholder && header.column.getCanSort();
                  const sorted = header.column.getIsSorted();
                  const content = header.isPlaceholder
                    ? null
                    : flexRender(header.column.columnDef.header, header.getContext());
                  return (
                    <TableHead
                      key={header.id}
                      className="h-10 text-xs font-medium text-slate-700"
                      aria-sort={
                        canSort
                          ? sorted === 'asc'
                            ? 'ascending'
                            : sorted === 'desc'
                              ? 'descending'
                              : 'none'
                          : undefined
                      }
                    >
                      {canSort ? (
                        <button
                          type="button"
                          onClick={header.column.getToggleSortingHandler()}
                          className="-mx-1 inline-flex items-center gap-1 rounded px-1 py-0.5 text-left hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          title={serverPaginated ? 'Urutkan baris di halaman ini' : 'Urutkan'}
                        >
                          {content}
                          {sorted === 'asc' ? (
                            <ArrowUp className="h-3 w-3" aria-hidden="true" />
                          ) : sorted === 'desc' ? (
                            <ArrowDown className="h-3 w-3" aria-hidden="true" />
                          ) : (
                            <ArrowUpDown className="h-3 w-3 text-slate-300" aria-hidden="true" />
                          )}
                        </button>
                      ) : (
                        content
                      )}
                    </TableHead>
                  );
                })}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {isLoading ? (
              Array.from({ length: 5 }).map((_, idx) => (
                <TableRow key={`skeleton-${idx}`}>
                  {columns.map((_col, colIdx) => (
                    <TableCell key={`skeleton-cell-${colIdx}`}>
                      <Skeleton className="h-4 w-full" />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : table.getRowModel().rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={columns.length} className="h-40 text-center">
                  {emptyState ?? (
                    <div className="flex flex-col items-center justify-center gap-2 py-6 text-sm text-slate-500">
                      <Inbox className="h-8 w-8 text-slate-300" aria-hidden="true" />
                      Belum ada data.
                    </div>
                  )}
                </TableCell>
              </TableRow>
            ) : (
              table.getRowModel().rows.map((row) => {
                const sub = renderSubRow?.(row.original) ?? null;
                return (
                  <Fragment key={row.id}>
                    <TableRow
                      data-state={row.getIsSelected() ? 'selected' : undefined}
                      onClick={onRowClick ? () => onRowClick(row.original) : undefined}
                      className={cn(onRowClick && 'cursor-pointer hover:bg-slate-50')}
                    >
                      {row.getVisibleCells().map((cell) => (
                        <TableCell key={cell.id} className="py-2.5">
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </TableCell>
                      ))}
                    </TableRow>
                    {sub !== null ? (
                      <TableRow className="hover:bg-transparent">
                        <TableCell colSpan={row.getVisibleCells().length} className="bg-slate-50/60 p-0">
                          {sub}
                        </TableCell>
                      </TableRow>
                    ) : null}
                  </Fragment>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>
      {serverPaginated ? null : <DataTablePagination table={table} />}
    </div>
  );
}

function DataTablePagination<TData>({ table }: { table: TanstackTable<TData> }) {
  const page = table.getState().pagination.pageIndex + 1;
  const total = table.getPageCount();
  const rowCount = table.getFilteredRowModel().rows.length;
  return (
    <div className="flex flex-col gap-2 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
      <span>
        {rowCount === 0 ? 'Tidak ada hasil' : `${rowCount} baris`}
        {table.getIsSomeRowsSelected() || table.getIsAllRowsSelected()
          ? ` · ${Object.keys(table.getState().rowSelection).length} dipilih`
          : ''}
      </span>
      <div className="flex items-center gap-2">
        <span>
          Halaman {page} dari {Math.max(total, 1)}
        </span>
        <Button
          variant="outline"
          size="sm"
          className="h-9 w-9 p-0"
          onClick={() => table.previousPage()}
          disabled={!table.getCanPreviousPage()}
          aria-label="Halaman sebelumnya"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="h-9 w-9 p-0"
          onClick={() => table.nextPage()}
          disabled={!table.getCanNextPage()}
          aria-label="Halaman berikutnya"
        >
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
