'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useSession } from 'next-auth/react';
import type { ReactNode } from 'react';

import { ROLES, type Role } from '@/core/constants';
import { cn } from '@/lib/utils';

const ADMIN_ONLY: ReadonlyArray<Role> = [ROLES.SUPER_ADMIN];

const SUB_NAV: Array<{ href: string; label: string; allow?: ReadonlyArray<Role> }> = [
  { href: '/pengaturan/profil', label: 'Profil Saya' },
  { href: '/pengaturan/tahun-ajaran', label: 'Tahun Ajaran' },
  { href: '/pengaturan/periode-lock', label: 'Kunci Periode', allow: ADMIN_ONLY },
  { href: '/pengaturan/pengguna', label: 'Pengguna', allow: ADMIN_ONLY },
  { href: '/pengaturan/sistem', label: 'Sistem', allow: ADMIN_ONLY },
];

export default function PengaturanLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { data: session } = useSession();
  const role = session?.user?.role as Role | undefined;
  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const items = SUB_NAV.filter(
    (item) => !item.allow || (role && item.allow.includes(role)) || isActive(item.href),
  );

  return (
    <div className="grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
      <aside>
        <nav aria-label="Pengaturan" className="flex gap-1 overflow-x-auto lg:block lg:space-y-1">
          {items.map((item) => {
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'block whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium transition-colors',
                  active
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </aside>
      <section className="min-w-0">{children}</section>
    </div>
  );
}
