'use client';

import { Check, ChevronsUpDown, Loader2, Search, X } from 'lucide-react';
import { useEffect, useState } from 'react';

import { Button } from '@/components/ui/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useQuery } from '@tanstack/react-query';

import { useSiswaSearch, type SiswaSearchItem } from '@/hooks/use-siswa-search';
import { apiFetch } from '@/lib/http';
import { cn } from '@/lib/utils';

export interface SiswaComboboxProps {
  value?: string;
  onChange: (id: string, siswa: SiswaSearchItem | null) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  /** When true, clear button is shown next to the trigger. */
  allowClear?: boolean;
  /** Diteruskan ke tombol pemicu supaya `<label htmlFor>` bisa menunjuk ke sini. */
  id?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
}

/**
 * Async siswa picker powered by `/api/v1/siswa?search=...`.
 *
 * - Debounce 250ms (handled by `useSiswaSearch`).
 * - `keepPreviousData` keeps list stable while user types.
 * - Shows "NIS — Nama" in both trigger and list items.
 */
export function SiswaCombobox({
  value,
  onChange,
  placeholder = 'Cari siswa (NIS atau nama)…',
  disabled,
  className,
  allowClear = true,
  id,
  'aria-describedby': ariaDescribedBy,
  'aria-invalid': ariaInvalid,
}: SiswaComboboxProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<SiswaSearchItem | null>(null);

  const { data, isFetching } = useSiswaSearch(query, {
    enabled: open,
    alwaysFetch: true,
    limit: 20,
  });

  // `value` diisi dari luar (mis. dibuka dari halaman detail siswa) dan siswanya
  // belum ada di hasil pencarian → ambil langsung berdasarkan id.
  const needsLookup = !!value && selected?.id !== value;
  const { data: byId } = useQuery({
    queryKey: ['siswa', 'detail', value ?? ''],
    queryFn: () => apiFetch<SiswaSearchItem>(`/api/v1/siswa/${value}`),
    enabled: needsLookup,
    staleTime: 60_000,
  });

  useEffect(() => {
    if (!value) {
      setSelected(null);
      return;
    }
    if (selected?.id === value) return;
    const fromList = data?.find((item) => item.id === value) ?? null;
    if (fromList) setSelected(fromList);
    else if (byId && byId.id === value) setSelected(byId);
  }, [value, data, byId, selected?.id]);

  function handleSelect(item: SiswaSearchItem) {
    setSelected(item);
    onChange(item.id, item);
    setOpen(false);
  }

  function handleClear() {
    setSelected(null);
    onChange('', null);
  }

  const showClear = allowClear && !!selected && !disabled;

  const display = selected ? `${selected.nis} — ${selected.nama}` : placeholder;

  return (
    <div className={cn('relative', className)}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            role="combobox"
            id={id}
            aria-expanded={open}
            aria-describedby={ariaDescribedBy}
            aria-invalid={ariaInvalid}
            disabled={disabled}
            className={cn(
              'w-full justify-between font-normal',
              !selected && 'text-muted-foreground',
              showClear && 'pr-14',
            )}
          >
            <span className="flex min-w-0 items-center gap-2 truncate">
              <Search className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
              <span className="truncate">{display}</span>
            </span>
            <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
          <Command shouldFilter={false}>
            <CommandInput
              value={query}
              onValueChange={setQuery}
              placeholder="Ketik NIS atau nama…"
            />
            <CommandList>
              {isFetching ? (
                <div className="flex items-center justify-center gap-2 py-4 text-xs text-slate-500">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  Memuat…
                </div>
              ) : null}
              <CommandEmpty>Tidak ada siswa.</CommandEmpty>
              <CommandGroup>
                {(data ?? []).map((item) => {
                  const active = item.id === value;
                  return (
                    <CommandItem
                      key={item.id}
                      value={item.id}
                      onSelect={() => handleSelect(item)}
                    >
                      <Check
                        className={cn(
                          'mr-2 h-4 w-4',
                          active ? 'opacity-100' : 'opacity-0',
                        )}
                        aria-hidden="true"
                      />
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate font-mono text-xs text-slate-500">
                          {item.nis}
                        </span>
                        <span className="truncate text-sm text-slate-900">{item.nama}</span>
                      </span>
                      <span className="ml-auto text-xs text-slate-400">
                        Angkatan {item.angkatan}
                      </span>
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {/* Tombol hapus di luar tombol pemicu (tombol di dalam tombol tidak valid
          dan tidak terjangkau keyboard). */}
      {showClear ? (
        <button
          type="button"
          onClick={handleClear}
          aria-label={`Hapus pilihan ${selected?.nama ?? ''}`.trim()}
          className="absolute right-8 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}
