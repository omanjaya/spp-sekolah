'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useSession } from 'next-auth/react';
import { CreditCard, Download, Loader2, Upload, User, type LucideIcon } from 'lucide-react';
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from '@/components/ui/command';
import { DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { NAV, filterNav, flattenNav } from '@/components/layouts/nav-config';
import { type Role } from '@/core/constants';
import { useDebounce } from '@/hooks/use-debounce';
import { apiFetch } from '@/lib/http';
import { useCommandStore } from '@/store/command-store';

interface QuickAction {
  label: string;
  href: string;
  icon: LucideIcon;
}

const QUICK_ACTIONS: QuickAction[] = [
  { label: 'Input pembayaran manual', href: '/pembayaran/manual', icon: CreditCard },
  { label: 'Import Excel BPD (rekonsiliasi)', href: '/rekonsiliasi/import', icon: Upload },
  { label: 'Cetak Laporan Komite', href: '/ekspor', icon: Download },
];

interface SiswaHit {
  id: string;
  nis: string;
  nama: string;
  angkatan: number;
  enrollmentAktif?: { rombel?: { kode: string } | null } | null;
}

const MIN_CHARS = 2;

export function CommandPalette() {
  const router = useRouter();
  const { open, setOpen, toggle } = useCommandStore();
  const { data: session } = useSession();
  const role = session?.user?.role as Role | undefined;

  const [query, setQuery] = useState('');
  const debounced = useDebounce(query.trim(), 250);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        toggle();
      }
    };
    document.addEventListener('keydown', down);
    return () => document.removeEventListener('keydown', down);
  }, [toggle]);

  // Kosongkan kata kunci saat ditutup supaya tidak terbawa ke pencarian berikutnya.
  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  const siswaQuery = useQuery({
    queryKey: ['siswa', 'search', debounced, 8],
    queryFn: () =>
      apiFetch<SiswaHit[]>('/api/v1/siswa', { searchParams: { search: debounced, limit: 8 } }),
    enabled: open && debounced.length >= MIN_CHARS,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });

  const menuItems = flattenNav(filterNav(NAV, role));
  const showSiswa = debounced.length >= MIN_CHARS;
  const siswa = showSiswa ? (siswaQuery.data ?? []) : [];

  function go(href: string) {
    setOpen(false);
    router.push(href);
  }

  return (
    <CommandDialog open={open} onOpenChange={setOpen}>
      <DialogTitle className="sr-only">Pencarian</DialogTitle>
      <DialogDescription className="sr-only">
        Cari siswa berdasarkan NIS atau nama, atau lompat ke menu.
      </DialogDescription>
      <CommandInput
        placeholder="Ketik NIS / nama siswa, atau nama menu…"
        value={query}
        onValueChange={setQuery}
      />
      <CommandList>
        <CommandEmpty>
          {showSiswa && siswaQuery.isFetching ? 'Mencari…' : 'Tidak ada hasil.'}
        </CommandEmpty>

        {showSiswa ? (
          <CommandGroup heading="Siswa">
            {siswaQuery.isError ? (
              <p className="px-2 py-3 text-sm text-destructive" role="alert">
                Gagal mencari siswa. Coba lagi.
              </p>
            ) : null}
            {siswaQuery.isFetching && siswa.length === 0 ? (
              <p className="flex items-center gap-2 px-2 py-3 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Mencari siswa…
              </p>
            ) : null}
            {siswa.map((s) => {
              const kelas = s.enrollmentAktif?.rombel?.kode;
              return (
                <CommandItem
                  key={s.id}
                  // `value` memuat kata kunci supaya cmdk tidak menyaring hasil server.
                  value={`siswa ${s.nis} ${s.nama} ${query}`}
                  onSelect={() => go(`/siswa/${s.id}`)}
                  className="cursor-pointer"
                >
                  <User className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  <span className="font-mono text-xs text-muted-foreground">{s.nis}</span>
                  <span className="truncate">{s.nama}</span>
                  <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                    {kelas ?? `Angkatan ${s.angkatan}`}
                  </span>
                </CommandItem>
              );
            })}
          </CommandGroup>
        ) : null}

        {showSiswa ? <CommandSeparator /> : null}

        <CommandGroup heading="Menu">
          {menuItems.map((item) => {
            const Icon = item.icon;
            return (
              <CommandItem
                key={`${item.group ?? 'root'}-${item.href}`}
                value={`${item.group ?? ''} ${item.label}`}
                onSelect={() => go(item.href)}
                className="cursor-pointer"
              >
                <Icon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                <span>{item.label}</span>
                {item.group ? (
                  <span className="ml-auto text-xs text-muted-foreground">{item.group}</span>
                ) : null}
              </CommandItem>
            );
          })}
        </CommandGroup>
        <CommandSeparator />
        <CommandGroup heading="Aksi Cepat">
          {QUICK_ACTIONS.map((item) => {
            const Icon = item.icon;
            return (
              <CommandItem
                key={`quick-${item.href}`}
                value={`aksi ${item.label}`}
                onSelect={() => go(item.href)}
                className="cursor-pointer"
              >
                <Icon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                <span>{item.label}</span>
              </CommandItem>
            );
          })}
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
