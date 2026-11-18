'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { FileBarChart, GraduationCap, Inbox, ShieldCheck, TriangleAlert } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { PageHeader } from '@/components/layouts/page-header';
import { ROLES, type Role } from '@/core/constants';
import { cn } from '@/lib/utils';

interface TabItem {
  label: string;
  href: string;
  icon: LucideIcon;
  title: string;
  description: string;
  /** Kalau diisi, tab hanya tampil untuk role ini (selaras dengan sidebar). */
  allow?: ReadonlyArray<Role>;
}

const TABS: TabItem[] = [
  {
    label: 'Tunggakan',
    href: '/laporan/tunggakan',
    icon: TriangleAlert,
    title: 'Laporan Tunggakan',
    description: 'Siswa aktif yang belum membayar Sumbangan Komite pada tahun ajaran aktif.',
  },
  {
    label: 'Pemasukan',
    href: '/laporan/pemasukan',
    icon: FileBarChart,
    title: 'Laporan Pemasukan',
    description: 'Total pembayaran per periode tagihan dan rinciannya per cabang bank.',
  },
  {
    label: 'Per Rombel',
    href: '/laporan/per-rombel',
    icon: GraduationCap,
    title: 'Laporan Per Rombel',
    description: 'Ringkasan pembayaran Sumbangan Komite per siswa dalam satu rombel.',
  },
  {
    label: 'Riwayat Import',
    href: '/laporan/import-batches',
    icon: Inbox,
    title: 'Riwayat Import',
    description: 'Daftar file pembayaran yang pernah diimport beserta hasilnya.',
  },
  {
    label: 'Audit Log',
    href: '/laporan/audit',
    icon: ShieldCheck,
    title: 'Audit Log',
    description: 'Riwayat aktivitas pengguna di sistem pembayaran Sumbangan Komite.',
    allow: [ROLES.SUPER_ADMIN],
  },
];

export default function LaporanLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { data: session } = useSession();
  const role = session?.user?.role as Role | undefined;

  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const current = TABS.find((t) => isActive(t.href));
  // Tab yang sedang dibuka selalu tampil walau role tidak tercantum (halaman
  // sendiri yang membatasi isinya), supaya pengguna tidak "tersesat".
  const visibleTabs = TABS.filter(
    (t) => !t.allow || (role && t.allow.includes(role)) || isActive(t.href),
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title={current?.title ?? 'Laporan'}
        description={
          current?.description ?? 'Tunggakan, pemasukan, per rombel, riwayat import, dan audit log.'
        }
      />

      <div className="overflow-x-auto">
        <nav
          aria-label="Navigasi laporan"
          className="inline-flex min-w-full items-center gap-1 rounded-lg border border-slate-200 bg-white p-1"
        >
          {visibleTabs.map((tab) => {
            const active = isActive(tab.href);
            const Icon = tab.icon;
            return (
              <Link
                key={tab.href}
                href={tab.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'inline-flex items-center gap-2 whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
                  active
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
                )}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span>{tab.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div>{children}</div>
    </div>
  );
}
