'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ChevronDown, GraduationCap, Menu } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useSession } from 'next-auth/react';
import { apiFetch } from '@/lib/http';
import { type Role } from '@/core/constants';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { NAV, activeChildHref, filterNav, isItemActive } from './nav-config';

interface TahunAjaranLite {
  id: string;
  kode: string;
  isActive: boolean;
}

function NavList({
  pathname,
  role,
  onNavigate,
}: {
  pathname: string;
  role: Role | undefined;
  onNavigate?: () => void;
}) {
  const items = filterNav(NAV, role);
  // Grup yang dibuka manual oleh pengguna (grup halaman aktif selalu terbuka).
  const [opened, setOpened] = useState<Record<string, boolean>>({});

  return (
    <ul className="space-y-1">
      {items.map((item) => {
        const Icon = item.icon;
        const active = isItemActive(pathname, item);

        if (!item.children || item.children.length === 0) {
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? 'page' : undefined}
                onClick={onNavigate}
                className={cn(
                  'flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors',
                  active
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
                )}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            </li>
          );
        }

        const expanded = opened[item.label] ?? active;
        const currentChild = activeChildHref(pathname, item);
        const groupId = `nav-group-${item.label.replace(/\s+/g, '-').toLowerCase()}`;
        return (
          <li key={item.label}>
            <button
              type="button"
              aria-expanded={expanded}
              aria-controls={groupId}
              onClick={() => setOpened((prev) => ({ ...prev, [item.label]: !expanded }))}
              className={cn(
                'flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm font-medium transition-colors hover:bg-slate-100 hover:text-slate-900',
                active ? 'text-slate-900' : 'text-slate-600',
              )}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              <span className="flex-1">{item.label}</span>
              <ChevronDown
                className={cn('h-4 w-4 text-slate-400 transition-transform', expanded && 'rotate-180')}
                aria-hidden="true"
              />
            </button>
            {expanded ? (
              <ul id={groupId} className="ml-5 mt-1 space-y-1 border-l border-slate-200 pl-3">
                {item.children.map((child) => {
                  const childActive = currentChild === child.href;
                  const ChildIcon = child.icon;
                  return (
                    <li key={child.href}>
                      <Link
                        href={child.href}
                        aria-current={childActive ? 'page' : undefined}
                        onClick={onNavigate}
                        className={cn(
                          'flex items-center gap-2 rounded-md px-2 py-1.5 text-[13px] font-medium transition-colors',
                          childActive
                            ? 'bg-slate-900 text-white'
                            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
                        )}
                      >
                        <ChildIcon className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{child.label}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

function SidebarBrand() {
  return (
    <div className="flex items-center gap-3 border-b border-slate-200 px-5 py-4">
      <div className="flex h-9 w-9 items-center justify-center rounded-md bg-slate-900 text-white">
        <GraduationCap className="h-5 w-5" aria-hidden="true" />
      </div>
      <div className="flex min-w-0 flex-col">
        <span className="truncate text-sm font-semibold text-slate-900">SMAN 1 Denpasar</span>
        <span className="truncate text-xs text-slate-500">Sistem Pembayaran Sumbangan Komite</span>
      </div>
    </div>
  );
}

function TahunAjaranFooter({
  activeTahun,
  isLoading,
  isError,
}: {
  activeTahun?: TahunAjaranLite | null;
  isLoading: boolean;
  isError: boolean;
}) {
  const label = isLoading
    ? 'Memuat...'
    : isError
      ? 'Gagal memuat'
      : (activeTahun?.kode ?? 'Belum diset');

  return (
    <div className="border-t border-slate-200 px-5 py-4 text-xs text-slate-500">
      <p className="font-medium text-slate-700">Tahun Ajaran</p>
      <p className={cn('font-mono', isError && 'text-destructive')}>{label}</p>
    </div>
  );
}

export function Sidebar() {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  // Tutup menu HP setiap kali pindah halaman.
  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  const { data: session } = useSession();
  const role = session?.user?.role as Role | undefined;
  const {
    data: activeTahun,
    isLoading: tahunLoading,
    isError: tahunError,
  } = useQuery<TahunAjaranLite | null>({
    queryKey: ['tahun-ajaran', 'active'],
    queryFn: async () => {
      const items = await apiFetch<TahunAjaranLite[]>('/api/v1/tahun-ajaran', {
        searchParams: { isActive: 'true' },
      });
      return items.find((t) => t.isActive) ?? null;
    },
    staleTime: 5 * 60_000,
  });

  return (
    <>
      {/* Mobile hamburger — visible only below lg */}
      <div className="fixed left-4 top-3.5 z-40 lg:hidden">
        <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
          <SheetTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="Buka menu navigasi">
              <Menu className="h-5 w-5" />
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="flex w-64 flex-col p-0">
            <SheetTitle className="sr-only">Menu navigasi</SheetTitle>
            <SidebarBrand />
            <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="Navigasi utama">
              <NavList pathname={pathname} role={role} onNavigate={() => setMobileOpen(false)} />
            </nav>
            <TahunAjaranFooter
              activeTahun={activeTahun}
              isLoading={tahunLoading}
              isError={tahunError}
            />
          </SheetContent>
        </Sheet>
      </div>

      {/* Desktop sidebar — hidden below lg */}
      <aside
        aria-label="Navigasi utama"
        className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-slate-200 bg-white lg:flex"
      >
        <SidebarBrand />

        <nav className="flex-1 overflow-y-auto px-3 py-4">
          <NavList pathname={pathname} role={role} />
        </nav>

        <TahunAjaranFooter
          activeTahun={activeTahun}
          isLoading={tahunLoading}
          isError={tahunError}
        />
      </aside>
    </>
  );
}
