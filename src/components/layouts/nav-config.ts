import {
  ArrowUpCircle,
  Archive,
  Award,
  CheckCircle2,
  Clipboard,
  ClipboardList,
  CreditCard,
  Download,
  FileBarChart,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  History,
  LayoutDashboard,
  ListChecks,
  Lock,
  PencilLine,
  Receipt,
  RotateCcw,
  School,
  Settings,
  Table2,
  TrendingDown,
  TrendingUp,
  Upload,
  Users,
  XCircle,
  type LucideIcon,
} from 'lucide-react';
import { ROLES, type Role } from '@/core/constants';

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  children?: NavItem[];
  /** Roles yang boleh melihat item ini. Kalau undefined, semua role bisa. */
  allow?: ReadonlyArray<Role>;
}

const ADMIN_ONLY: ReadonlyArray<Role> = [ROLES.SUPER_ADMIN];
const ADMIN_BENDAHARA: ReadonlyArray<Role> = [ROLES.SUPER_ADMIN, ROLES.BENDAHARA];

/**
 * Satu sumber navigasi untuk sidebar DAN pencarian (Ctrl+K).
 * `allow` harus selaras dengan ROLE_GUARDS di middleware.ts.
 */
export const NAV: NavItem[] = [
  { label: 'Ringkasan', href: '/', icon: LayoutDashboard },
  {
    label: 'Master Data',
    href: '/siswa',
    icon: Users,
    children: [
      { label: 'Data Siswa', href: '/siswa', icon: Users },
      { label: 'Rombel', href: '/rombel', icon: School },
      { label: 'Naik Kelas', href: '/naik-kelas', icon: ArrowUpCircle, allow: ADMIN_ONLY },
      { label: 'Tagihan BPD', href: '/master-data/tagihan', icon: FileSpreadsheet },
    ],
  },
  {
    label: 'Pembayaran',
    href: '/pembayaran',
    icon: CreditCard,
    children: [
      { label: 'Data Pembayaran', href: '/pembayaran', icon: ListChecks },
      { label: 'Input Manual', href: '/pembayaran/manual', icon: PencilLine },
      { label: 'Tempel Data', href: '/pembayaran/paste', icon: Clipboard },
      { label: 'Import Excel', href: '/pembayaran/import', icon: Upload },
      {
        label: 'Permintaan Pembatalan',
        href: '/cancel-request',
        icon: XCircle,
        allow: ADMIN_BENDAHARA,
      },
    ],
  },
  {
    label: 'Rekonsiliasi',
    href: '/rekonsiliasi',
    icon: Receipt,
    children: [
      { label: 'Data Transaksi', href: '/rekonsiliasi', icon: Table2 },
      { label: 'Import Excel BPD', href: '/rekonsiliasi/import', icon: Upload },
    ],
  },
  {
    label: 'Transaksi Khusus',
    href: '/keringanan',
    icon: Award,
    allow: ADMIN_ONLY,
    children: [
      { label: 'Keringanan', href: '/keringanan', icon: Award },
      { label: 'Pelunasan', href: '/pelunasan', icon: CheckCircle2 },
      { label: 'Refund', href: '/refund', icon: RotateCcw },
    ],
  },
  { label: 'Kwitansi', href: '/kwitansi', icon: FileText },
  {
    label: 'Laporan',
    href: '/ekspor',
    icon: FileBarChart,
    children: [
      { label: 'Laporan Komite', href: '/ekspor', icon: Download },
      { label: 'Tunggakan', href: '/laporan/tunggakan', icon: TrendingDown },
      { label: 'Pemasukan', href: '/laporan/pemasukan', icon: TrendingUp },
      { label: 'Per Rombel', href: '/laporan/per-rombel', icon: GraduationCap },
      { label: 'Audit Log', href: '/laporan/audit', icon: ClipboardList, allow: ADMIN_ONLY },
      { label: 'Riwayat Import', href: '/laporan/import-batches', icon: History },
    ],
  },
  {
    label: 'Pengaturan',
    href: '/pengaturan',
    icon: Settings,
    children: [
      { label: 'Umum', href: '/pengaturan', icon: Settings },
      {
        label: 'Kunci Periode',
        href: '/pengaturan/periode-lock',
        icon: Lock,
        allow: ADMIN_ONLY,
      },
      { label: 'Backup Data', href: '/backup', icon: Archive, allow: ADMIN_ONLY },
    ],
  },
];

export function canSee(item: NavItem, role: Role | undefined): boolean {
  if (!item.allow) return true;
  if (!role) return false;
  return item.allow.includes(role);
}

export function filterNav(items: NavItem[], role: Role | undefined): NavItem[] {
  return items
    .filter((it) => canSee(it, role))
    .map((it) =>
      it.children ? { ...it, children: it.children.filter((c) => canSee(c, role)) } : it,
    );
}

function matches(pathname: string, href: string): boolean {
  if (href === '/') return pathname === '/';
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * Anak menu yang aktif = yang href-nya cocok PALING spesifik. Jadi di
 * `/pembayaran/manual` hanya "Input Manual" yang menyala (bukan juga
 * "Data Pembayaran"), dan di `/siswa/123` "Data Siswa" tetap menyala.
 */
export function activeChildHref(pathname: string, item: NavItem): string | null {
  if (!item.children) return null;
  let best: string | null = null;
  for (const child of item.children) {
    if (matches(pathname, child.href) && (best === null || child.href.length > best.length)) {
      best = child.href;
    }
  }
  return best;
}

export function isItemActive(pathname: string, item: NavItem): boolean {
  if (item.children) return activeChildHref(pathname, item) !== null;
  return matches(pathname, item.href);
}

/** Daftar datar (induk tanpa anak + semua anak) untuk pencarian menu. */
export function flattenNav(items: NavItem[]): Array<NavItem & { group?: string }> {
  const out: Array<NavItem & { group?: string }> = [];
  for (const item of items) {
    if (!item.children) {
      out.push(item);
      continue;
    }
    for (const child of item.children) out.push({ ...child, group: item.label });
  }
  return out;
}
